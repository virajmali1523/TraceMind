import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import {
  AIBriefingGenerationMode,
  AIBriefingScopeType,
  AIBriefingStatus,
  AIBriefingType,
  Prisma,
} from '@prisma/client';
import {
  AIBriefingRecord,
  AIBriefingScheduleRecord,
  AIBriefingStructuredContent,
  AuthenticatedUser,
  PaginatedResult,
  PermissionCode,
  SystemRole,
} from '@tracemind/shared-types';
import type { Queue } from 'bullmq';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { RedisService } from '@/common/redis/redis.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls, type RlsExecutionScope } from '@/database/rls.util';
import {
  computeNextBriefingRunAt,
  resolveBriefingPeriodWindow,
  type ResolvedBriefingPeriod,
} from '../analytics/analytics-date.util';
import { SYSTEM_ROLE_PERMISSIONS } from '../auth/role-defaults';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import { BriefingAccuracyValidator } from './briefing-accuracy.validator';
import { BriefingSnapshotService } from './briefing-snapshot.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import {
  CreateBriefingScheduleDto,
  GenerateBriefingDto,
  ListBriefingsQueryDto,
  UpdateBriefingScheduleDto,
} from './dto/briefings.dto';
import { IntelligenceClient } from './intelligence.client';

export interface BriefingQueueJobPayload {
  briefingId: string;
  actorUserId: string;
  scheduleId?: string | null;
  generationMode: 'SCHEDULED' | 'ON_DEMAND';
}

interface ResolvedBriefingTargetScope {
  scopeType: AIBriefingScopeType;
  organizationId: string | null;
  teamId: string | null;
  scopeLabel: string;
  timezone: string;
  timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
}

@Injectable()
export class AIBriefingService {
  private readonly logger = new Logger(AIBriefingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly snapshotService: BriefingSnapshotService,
    private readonly accuracyValidator: BriefingAccuracyValidator,
    private readonly intelligenceClient: IntelligenceClient,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectQueue(TRACEMIND_QUEUES.BRIEFING_GENERATION)
    private readonly briefingQueue?: Queue<BriefingQueueJobPayload>,
    @Optional()
    private readonly usageQuota?: AIUsageQuotaService,
  ) {}

  async generateOnDemand(params: {
    actor: AuthenticatedUser;
    dto: GenerateBriefingDto;
    requestId: string;
  }): Promise<{ briefing: AIBriefingRecord; jobId: string | null; reused: boolean }> {
    const { actor, dto, requestId } = params;
    this.ensureWebActor(actor);

    const targetScope = await this.resolveAuthorizedTargetScope({
      actor,
      requestedScopeType: dto.scopeType as AIBriefingScopeType | undefined,
      requestedOrganizationId: dto.organizationId,
      requestedTeamId: dto.teamId,
    });

    const period = resolveBriefingPeriodWindow({
      briefingType: dto.briefingType,
      startDate: dto.startDate,
      endDate: dto.endDate,
      timezone: targetScope.timezone,
      timezoneScope: targetScope.timezoneScope,
    });

    const scopeQualifier =
      actor.role === SystemRole.TEAM_LEADER && !targetScope.teamId
        ? `tl:${actor.id}`
        : undefined;
    const cacheKey = this.snapshotService.computeCacheKey({
      briefingType: dto.briefingType,
      scopeType: targetScope.scopeType,
      organizationId: targetScope.organizationId,
      teamId: targetScope.teamId,
      periodStartKey: period.startDateKey,
      periodEndKey: period.endDateKey,
      timezone: period.timezone,
      scopeQualifier,
    });

    if (!dto.forceRegenerate) {
      const existingCompleted = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIBriefing.findFirst({
          where: {
            cacheKey,
            generationStatus: AIBriefingStatus.COMPLETED,
            deletedAt: null,
          },
          orderBy: { generatedAt: 'desc' },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
          },
        }),
      );
      if (existingCompleted && (await this.isActorAuthorizedForRecord(actor, existingCompleted))) {
        return {
          briefing: this.toBriefingRecord(existingCompleted),
          jobId: existingCompleted.jobId,
          reused: true,
        };
      }
    }

    await this.enforceOnDemandRateLimit(actor.id);

    const title = this.formatInitialTitle(dto.briefingType, targetScope.scopeLabel, period);
    const created = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefing.create({
        data: {
          briefingType: dto.briefingType as AIBriefingType,
          generationMode: AIBriefingGenerationMode.ON_DEMAND,
          scopeType: targetScope.scopeType,
          organizationId: targetScope.organizationId,
          teamId: targetScope.teamId,
          requestedByUserId: actor.id,
          periodStart: period.startUtc,
          periodEnd: period.endUtc,
          periodStartKey: period.startDateKey,
          periodEndKey: period.endDateKey,
          isPartialPeriod: period.isPartialPeriod,
          timezone: period.timezone,
          cacheKey,
          title,
          generationStatus: AIBriefingStatus.QUEUED,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    const jobId = await this.enqueueJob(
      {
        briefingId: created.id,
        actorUserId: actor.id,
        generationMode: 'ON_DEMAND',
      },
      `briefing-${created.id}-1`,
      this.rlsScope(actor),
    );

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefing.update({
        where: { id: created.id },
        data: { jobId },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    await this.auditService.record({
      organizationId: targetScope.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_REQUESTED',
      resourceType: 'ai_briefing',
      resourceId: updated.id,
      afterState: {
        briefingType: dto.briefingType,
        scopeType: targetScope.scopeType,
        teamId: targetScope.teamId,
        period: `${period.startDateKey}..${period.endDateKey}`,
        requestId,
      },
    });

    return {
      briefing: this.toBriefingRecord(updated),
      jobId,
      reused: false,
    };
  }

  async listBriefings(
    actor: AuthenticatedUser,
    query: ListBriefingsQueryDto,
  ): Promise<PaginatedResult<AIBriefingRecord>> {
    this.ensureWebActor(actor);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    if (query.startDate && query.endDate && query.startDate.slice(0, 10) > query.endDate.slice(0, 10)) {
      throw new BadRequestException('startDate cannot be after endDate.');
    }

    if (
      actor.role !== SystemRole.SUPER_ADMIN &&
      query.organizationId &&
      query.organizationId !== actor.organizationId
    ) {
      throw new ForbiddenException('Cross-organization briefing access is denied.');
    }

    const where: Prisma.AIBriefingWhereInput = {
      deletedAt: null,
      ...(query.briefingType ? { briefingType: query.briefingType as AIBriefingType } : {}),
      ...(query.generationStatus
        ? { generationStatus: query.generationStatus as AIBriefingStatus }
        : {}),
      ...(query.scopeType ? { scopeType: query.scopeType as AIBriefingScopeType } : {}),
      ...(query.startDate ? { periodEndKey: { gte: query.startDate.slice(0, 10) } } : {}),
      ...(query.endDate ? { periodStartKey: { lte: query.endDate.slice(0, 10) } } : {}),
    };

    if (actor.role === SystemRole.SUPER_ADMIN) {
      if (query.organizationId) where.organizationId = query.organizationId;
      if (query.teamId) where.teamId = query.teamId;
    } else if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      const orgId = this.scopeService.requireOrganizationId(actor);
      where.organizationId = orgId;
      where.scopeType = { in: [AIBriefingScopeType.ORGANIZATION, AIBriefingScopeType.TEAM] };
      if (query.teamId) where.teamId = query.teamId;
    } else {
      const orgId = this.scopeService.requireOrganizationId(actor);
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      if (query.teamId && !tlScope.teamIds.includes(query.teamId)) {
        throw new ForbiddenException('You can only view briefings for your assigned teams.');
      }
      where.organizationId = orgId;
      where.scopeType = AIBriefingScopeType.TEAM;
      if (query.teamId) {
        where.teamId = query.teamId;
      } else {
        where.OR = [
          { teamId: { in: tlScope.teamIds } },
          { AND: [{ teamId: null }, { requestedByUserId: actor.id }] },
        ];
      }
    }

    const [items, total] = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      Promise.all([
        db.aIBriefing.findMany({
          where,
          orderBy: [{ generatedAt: 'desc' }, { createdAt: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            briefingType: true,
            generationMode: true,
            scopeType: true,
            organizationId: true,
            teamId: true,
            requestedByUserId: true,
            scheduleId: true,
            periodStart: true,
            periodEnd: true,
            periodStartKey: true,
            periodEndKey: true,
            isPartialPeriod: true,
            timezone: true,
            title: true,
            executiveSummary: true,
            generationStatus: true,
            isSystemFallback: true,
            jobId: true,
            provider: true,
            model: true,
            latencyMs: true,
            errorCode: true,
            errorMessage: true,
            generatedAt: true,
            createdAt: true,
            updatedAt: true,
            organization: { select: { name: true } },
            team: { select: { name: true } },
          },
        }),
        db.aIBriefing.count({ where }),
      ]),
    );

    return {
      items: items.map((item) =>
        this.toBriefingRecord({
          ...item,
          structuredContent: null,
          metricSnapshot: null,
          dataSources: null,
          limitations: null,
          tokenUsage: null,
        }),
      ),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getBriefing(actor: AuthenticatedUser, briefingId: string): Promise<AIBriefingRecord> {
    const record = await this.findAuthorizedBriefing(actor, briefingId);
    return this.toBriefingRecord(record);
  }

  async getBriefingStatus(actor: AuthenticatedUser, briefingId: string) {
    const record = await this.findAuthorizedBriefing(actor, briefingId);
    return {
      id: record.id,
      generationStatus: record.generationStatus,
      isSystemFallback: record.isSystemFallback,
      jobId: record.jobId,
      errorCode: record.errorCode,
      errorMessage: record.errorMessage,
      generatedAt: record.generatedAt ? record.generatedAt.toISOString() : null,
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  async retryBriefing(
    actor: AuthenticatedUser,
    briefingId: string,
    requestId: string,
  ): Promise<{ briefing: AIBriefingRecord; jobId: string | null }> {
    const record = await this.findAuthorizedBriefing(actor, briefingId);
    if (
      record.generationStatus !== AIBriefingStatus.FAILED &&
      record.generationStatus !== AIBriefingStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Cannot retry a briefing currently in ${record.generationStatus} state.`,
      );
    }

    await this.enforceOnDemandRateLimit(actor.id);

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefing.update({
        where: { id: record.id },
        data: {
          generationStatus: AIBriefingStatus.QUEUED,
          errorCode: null,
          errorMessage: null,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    const jobId = await this.enqueueJob(
      {
        briefingId: updated.id,
        actorUserId: actor.id,
        scheduleId: updated.scheduleId,
        generationMode: updated.generationMode,
      },
      `briefing-${updated.id}-retry-${Date.now()}`,
      this.rlsScope(actor),
    );

    const finalRecord = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefing.update({
        where: { id: updated.id },
        data: { jobId },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    await this.auditService.record({
      organizationId: finalRecord.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_RETRIED',
      resourceType: 'ai_briefing',
      resourceId: finalRecord.id,
      afterState: { requestId, jobId },
    });

    return {
      briefing: this.toBriefingRecord(finalRecord),
      jobId,
    };
  }

  async deleteBriefing(actor: AuthenticatedUser, briefingId: string): Promise<{ deleted: true }> {
    const record = await this.findAuthorizedBriefing(actor, briefingId);
    if (
      actor.role === SystemRole.TEAM_LEADER &&
      record.requestedByUserId !== actor.id
    ) {
      throw new ForbiddenException('You can only delete briefings you created.');
    }

    await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefing.update({
        where: { id: record.id },
        data: { deletedAt: new Date() },
      }),
    );

    await this.auditService.record({
      organizationId: record.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_DELETED',
      resourceType: 'ai_briefing',
      resourceId: record.id,
    });

    return { deleted: true };
  }

  async createBriefingDiscussionConversation(
    actor: AuthenticatedUser,
    briefingId: string,
  ): Promise<{ conversationId: string; title: string; reused: boolean }> {
    const briefing = await this.findAuthorizedBriefing(actor, briefingId);
    if (briefing.generationStatus !== AIBriefingStatus.COMPLETED) {
      throw new BadRequestException('Only completed briefings can be opened in Ask TraceMind.');
    }

    const activeFilters = {
      preset: 'custom' as const,
      startDate: briefing.periodStartKey,
      endDate: briefing.periodEndKey,
      ...(briefing.organizationId ? { organizationId: briefing.organizationId } : {}),
      ...(briefing.teamId ? { teamId: briefing.teamId } : {}),
    };

    const existing = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.findFirst({
        where: {
          ownerUserId: actor.id,
          deletedAt: null,
          title: `Discuss: ${briefing.title}`.slice(0, 160),
        },
        orderBy: { updatedAt: 'desc' },
      }),
    );
    if (existing) {
      return { conversationId: existing.id, title: existing.title, reused: true };
    }

    const scopeMetadata =
      actor.role === SystemRole.TEAM_LEADER
        ? { role: actor.role, ledTeamIds: (await this.scopeService.getTeamLeaderScope(actor)).teamIds }
        : { role: actor.role, organizationId: actor.organizationId };

    const summarySnippet = [
      `Reference Briefing: ${briefing.title}`,
      `Briefing ID: ${briefing.id}`,
      `Type: ${briefing.briefingType} | Scope: ${briefing.scopeType}`,
      `Reporting Period: ${briefing.periodStartKey} to ${briefing.periodEndKey} (${briefing.timezone})`,
      briefing.executiveSummary ? `Executive Summary: ${briefing.executiveSummary.slice(0, 500)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1200);

    const conv = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.create({
        data: {
          ownerUserId: actor.id,
          organizationId: actor.organizationId,
          title: `Discuss: ${briefing.title}`.slice(0, 160),
          roleAtCreation: actor.role,
          scopeMetadata: scopeMetadata as Prisma.InputJsonValue,
          activeFilters: activeFilters as Prisma.InputJsonValue,
          summaryText: summarySnippet,
        },
      }),
    );

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_DISCUSS_OPENED',
      resourceType: 'ai_briefing',
      resourceId: briefing.id,
      afterState: { conversationId: conv.id },
    });

    return { conversationId: conv.id, title: conv.title, reused: false };
  }

  // ============================================================================
  // SCHEDULE MANAGEMENT
  // ============================================================================

  async listSchedules(actor: AuthenticatedUser): Promise<AIBriefingScheduleRecord[]> {
    this.ensureWebActor(actor);

    const where: Prisma.AIBriefingScheduleWhereInput = {
      ownerUserId: actor.id,
      deletedAt: null,
      ...(actor.role !== SystemRole.SUPER_ADMIN
        ? { organizationId: this.scopeService.requireOrganizationId(actor) }
        : {}),
    };

    const rows = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefingSchedule.findMany({
        where,
        orderBy: [{ briefingType: 'asc' }, { createdAt: 'desc' }],
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    return rows.map((row) => this.toScheduleRecord(row));
  }

  async createSchedule(
    actor: AuthenticatedUser,
    dto: CreateBriefingScheduleDto,
  ): Promise<AIBriefingScheduleRecord> {
    this.ensureWebActor(actor);

    const targetScope = await this.resolveAuthorizedTargetScope({
      actor,
      requestedScopeType: dto.scopeType as AIBriefingScopeType | undefined,
      requestedOrganizationId: dto.organizationId,
      requestedTeamId: dto.teamId,
    });

    this.validateScheduleCadence(dto.briefingType, dto.scheduledWeekday, dto.scheduledMonthDay);

    const enabled = dto.enabled ?? false;
    const localTime = dto.scheduledLocalTime ?? '07:00';
    const nextRunAt = enabled
      ? computeNextBriefingRunAt({
          briefingType: dto.briefingType,
          timezone: targetScope.timezone,
          scheduledLocalTime: localTime,
          scheduledWeekday: dto.scheduledWeekday ?? 1,
          scheduledMonthDay: dto.scheduledMonthDay ?? 1,
        })
      : null;

    const created = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefingSchedule.create({
        data: {
          ownerUserId: actor.id,
          organizationId: targetScope.organizationId,
          teamId: targetScope.teamId,
          scopeType: targetScope.scopeType,
          briefingType: dto.briefingType as AIBriefingType,
          timezone: targetScope.timezone,
          scheduledLocalTime: localTime,
          scheduledWeekday: dto.briefingType === 'WEEKLY' ? (dto.scheduledWeekday ?? 1) : null,
          scheduledMonthDay: dto.briefingType === 'MONTHLY' ? (dto.scheduledMonthDay ?? 1) : null,
          enabled,
          nextRunAt,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    await this.auditService.record({
      organizationId: targetScope.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_SCHEDULE_CREATED',
      resourceType: 'ai_briefing_schedule',
      resourceId: created.id,
      afterState: {
        briefingType: created.briefingType,
        scopeType: created.scopeType,
        enabled: created.enabled,
        timezone: created.timezone,
      },
    });

    return this.toScheduleRecord(created);
  }

  async updateSchedule(
    actor: AuthenticatedUser,
    scheduleId: string,
    dto: UpdateBriefingScheduleDto,
  ): Promise<AIBriefingScheduleRecord> {
    const existing = await this.findAuthorizedSchedule(actor, scheduleId);
    const localTime = dto.scheduledLocalTime ?? existing.scheduledLocalTime;
    const weekday = dto.scheduledWeekday ?? existing.scheduledWeekday;
    const monthDay = dto.scheduledMonthDay ?? existing.scheduledMonthDay;
    const enabled = dto.enabled ?? existing.enabled;

    this.validateScheduleCadence(
      existing.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
      weekday ?? undefined,
      monthDay ?? undefined,
    );

    const nextRunAt = enabled
      ? computeNextBriefingRunAt({
          briefingType: existing.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          timezone: existing.timezone,
          scheduledLocalTime: localTime,
          scheduledWeekday: weekday,
          scheduledMonthDay: monthDay,
        })
      : null;

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefingSchedule.update({
        where: { id: existing.id },
        data: {
          scheduledLocalTime: localTime,
          scheduledWeekday: weekday,
          scheduledMonthDay: monthDay,
          enabled,
          nextRunAt,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    await this.auditService.record({
      organizationId: existing.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_SCHEDULE_UPDATED',
      resourceType: 'ai_briefing_schedule',
      resourceId: updated.id,
      beforeState: { enabled: existing.enabled, scheduledLocalTime: existing.scheduledLocalTime },
      afterState: { enabled: updated.enabled, scheduledLocalTime: updated.scheduledLocalTime },
    });

    return this.toScheduleRecord(updated);
  }

  async deleteSchedule(actor: AuthenticatedUser, scheduleId: string): Promise<{ deleted: true }> {
    const existing = await this.findAuthorizedSchedule(actor, scheduleId);
    await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefingSchedule.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), enabled: false, nextRunAt: null },
      }),
    );

    await this.auditService.record({
      organizationId: existing.organizationId,
      actorId: actor.id,
      action: 'AI_BRIEFING_SCHEDULE_DELETED',
      resourceType: 'ai_briefing_schedule',
      resourceId: existing.id,
    });

    return { deleted: true };
  }

  // ============================================================================
  // SCHEDULED & BACKGROUND EXECUTION PIPELINE
  // ============================================================================

  async triggerDueSchedules(now = new Date()): Promise<number> {
    const dueSchedules = await withPrismaRls(this.prisma, { role: 'SYSTEM_SCHEDULER' }, (db) =>
      db.aIBriefingSchedule.findMany({
        where: {
          enabled: true,
          deletedAt: null,
          nextRunAt: { lte: now },
        },
        take: 25,
        orderBy: { nextRunAt: 'asc' },
      }),
    );

    let enqueued = 0;

    for (const schedule of dueSchedules) {
      const schedScope: RlsExecutionScope = {
        userId: schedule.ownerUserId,
        organizationId: schedule.organizationId,
        role: 'SYSTEM_SCHEDULER',
      };
      try {
        const nextRunAt = computeNextBriefingRunAt({
          briefingType: schedule.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          timezone: schedule.timezone,
          scheduledLocalTime: schedule.scheduledLocalTime,
          scheduledWeekday: schedule.scheduledWeekday,
          scheduledMonthDay: schedule.scheduledMonthDay,
          afterDate: now,
        });

        // Advance nextRunAt first so restarts/downtime never generate a backlog
        await withPrismaRls(this.prisma, schedScope, (db) =>
          db.aIBriefingSchedule.update({
            where: { id: schedule.id },
            data: { nextRunAt },
          }),
        );

        const actor = await this.loadValidatedScheduleActor(schedule.ownerUserId, schedule);
        if (!actor) {
          await withPrismaRls(this.prisma, schedScope, (db) =>
            db.aIBriefingSchedule.update({
              where: { id: schedule.id },
              data: { enabled: false, nextRunAt: null, lastStatus: AIBriefingStatus.CANCELLED },
            }),
          );
          continue;
        }

        if (schedule.organizationId) {
          const orgLimit = this.configService.get<number>(
            'intelligence.briefingOrgScheduledPerDay',
            25,
          );
          const count = await this.redisService.incrementWithTtl(
            `ai:briefing:sched:org:${schedule.organizationId}`,
            86400,
          );
          if (count > orgLimit) {
            this.logger.warn(
              `Organization ${schedule.organizationId} exceeded daily scheduled briefing limit`,
            );
            continue;
          }
        }

        const period = resolveBriefingPeriodWindow({
          briefingType: schedule.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          timezone: schedule.timezone,
          timezoneScope: schedule.scopeType === 'PLATFORM' ? 'PLATFORM_UTC' : 'ORGANIZATION',
          now,
        });

        const schedulePeriodKey = `${schedule.id}:${period.startDateKey}:${period.endDateKey}`;
        const cacheKey = this.snapshotService.computeCacheKey({
          briefingType: schedule.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          scopeType: schedule.scopeType as 'PLATFORM' | 'ORGANIZATION' | 'TEAM',
          organizationId: schedule.organizationId,
          teamId: schedule.teamId,
          periodStartKey: period.startDateKey,
          periodEndKey: period.endDateKey,
          timezone: period.timezone,
          scopeQualifier:
            schedule.scopeType === 'TEAM' && !schedule.teamId
              ? `tl:${schedule.ownerUserId}`
              : undefined,
        });

        const scopeLabel = await this.resolveScopeLabel(
          schedule.scopeType,
          schedule.organizationId,
          schedule.teamId,
        );

        let briefing: { id: string; organizationId: string | null };
        const briefingScope: RlsExecutionScope = {
          userId: actor.id,
          organizationId: schedule.organizationId,
          role: actor.role,
        };
        try {
          briefing = await withPrismaRls(this.prisma, briefingScope, (db) =>
            db.aIBriefing.create({
              data: {
                briefingType: schedule.briefingType,
                generationMode: AIBriefingGenerationMode.SCHEDULED,
                scopeType: schedule.scopeType,
                organizationId: schedule.organizationId,
                teamId: schedule.teamId,
                requestedByUserId: schedule.ownerUserId,
                scheduleId: schedule.id,
                periodStart: period.startUtc,
                periodEnd: period.endUtc,
                periodStartKey: period.startDateKey,
                periodEndKey: period.endDateKey,
                isPartialPeriod: period.isPartialPeriod,
                timezone: period.timezone,
                cacheKey,
                schedulePeriodKey,
                title: this.formatInitialTitle(
                  schedule.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
                  scopeLabel,
                  period,
                ),
                generationStatus: AIBriefingStatus.QUEUED,
              },
              select: { id: true, organizationId: true },
            }),
          );
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            // Duplicate scheduled briefing for same schedule & reporting period prevented cleanly
            continue;
          }
          throw err;
        }

        const jobId = await this.enqueueJob(
          {
            briefingId: briefing.id,
            actorUserId: schedule.ownerUserId,
            scheduleId: schedule.id,
            generationMode: 'SCHEDULED',
          },
          `sched-${schedule.id}-${period.startDateKey}-${period.endDateKey}`,
          briefingScope,
        );

        await withPrismaRls(this.prisma, briefingScope, (db) =>
          db.aIBriefing.update({
            where: { id: briefing.id },
            data: { jobId },
          }),
        );
        enqueued += 1;
      } catch (err) {
        this.logger.error(
          `Failed processing schedule ${schedule.id}: ${(err as Error).message}`,
        );
      }
    }

    return enqueued;
  }

  async executeBriefingGenerationJob(
    payload: BriefingQueueJobPayload,
    options?: { attemptNumber?: number; maxAttempts?: number },
  ): Promise<AIBriefingRecord> {
    const startedAt = Date.now();
    const workerScope: RlsExecutionScope = {
      userId: payload.actorUserId ?? null,
      role: 'SYSTEM_SCHEDULER',
    };
    const record = await withPrismaRls(this.prisma, workerScope, (db) =>
      db.aIBriefing.findFirst({
        where: { id: payload.briefingId, deletedAt: null },
        include: {
          organization: { select: { name: true, timezone: true, isActive: true, deletedAt: true } },
          team: { select: { name: true, deletedAt: true } },
        },
      }),
    );

    if (!record) {
      throw new NotFoundException(`Briefing ${payload.briefingId} not found`);
    }

    const recordScope: RlsExecutionScope = {
      userId: payload.actorUserId ?? record.requestedByUserId ?? null,
      organizationId: record.organizationId,
      role: 'SYSTEM_SCHEDULER',
    };

    if (record.generationStatus === AIBriefingStatus.COMPLETED && record.generatedAt) {
      return this.toBriefingRecord(record);
    }

    const actor = await this.loadValidatedActorForBriefing(
      payload.actorUserId,
      record,
    );

    if (!actor) {
      const failed = await withPrismaRls(this.prisma, recordScope, (db) =>
        db.aIBriefing.update({
          where: { id: record.id },
          data: {
            generationStatus: AIBriefingStatus.FAILED,
            errorCode: 'ACCESS_REVOKED',
            errorMessage:
              'Execution halted because user permissions, team assignment, or organization access were revoked.',
            latencyMs: Date.now() - startedAt,
          },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
          },
        }),
      );
      await this.syncScheduleStatus(record.scheduleId, AIBriefingStatus.FAILED, recordScope);
      return this.toBriefingRecord(failed);
    }

    await withPrismaRls(this.prisma, recordScope, (db) =>
      db.aIBriefing.update({
        where: { id: record.id },
        data: {
          generationStatus: AIBriefingStatus.GENERATING,
          errorCode: null,
          errorMessage: null,
        },
      }),
    );

    try {
      const scopeLabel = await this.resolveScopeLabel(
        record.scopeType,
        record.organizationId,
        record.teamId,
      );
      const period = resolveBriefingPeriodWindow({
        briefingType: 'CUSTOM',
        startDate: record.periodStartKey,
        endDate: record.periodEndKey,
        timezone: record.timezone,
        timezoneScope: record.scopeType === 'PLATFORM' ? 'PLATFORM_UTC' : 'ORGANIZATION',
      });
      period.isPartialPeriod = record.isPartialPeriod;

      const snapshot = await this.snapshotService.buildSnapshot({
        actor,
        briefingType: record.briefingType,
        scopeType: record.scopeType,
        organizationId: record.organizationId,
        teamId: record.teamId,
        scopeLabel,
        period,
      });

      const aiEnabled = this.configService.get<boolean>('intelligence.enabled', false);
      let finalContent: AIBriefingStructuredContent;
      let isSystemFallback = false;
      let provider = 'system-deterministic';
      let model: string | null = null;
      let tokenUsage: Record<string, unknown> | null = null;
      let errorCode: string | null = null;
      const limitations = [...snapshot.limitations];

      if (!aiEnabled) {
        finalContent = this.snapshotService.buildDeterministicFallback(
          snapshot,
          'AI infrastructure is disabled',
        );
        isSystemFallback = true;
      } else {
        const jobTimeoutMs = this.configService.get<number>('intelligence.briefingJobTimeoutMs', 45000);
        let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
        const aiResult = await Promise.race([
          this.intelligenceClient.generateBriefing({
            correlationId: `briefing-${record.id}`,
            briefingType: record.briefingType,
            scopeType: record.scopeType,
            scopeLabel,
            period: {
              startDate: period.startDateKey,
              endDate: period.endDateKey,
              prevStartDate: period.prevStartDateKey,
              prevEndDate: period.prevEndDateKey,
              timezone: period.timezone,
              isPartialPeriod: period.isPartialPeriod,
            },
            metricSnapshot: snapshot.metricSnapshot,
          }),
          new Promise<Awaited<ReturnType<IntelligenceClient['generateBriefing']>>>((resolve) => {
            timeoutHandle = setTimeout(
              () =>
                resolve({
                  ok: false,
                  latencyMs: jobTimeoutMs,
                  errorCode: 'AI_PROVIDER_TIMEOUT',
                  statusCode: 504,
                  message: `Briefing generation exceeded configured timeout (${jobTimeoutMs}ms).`,
                }),
              jobTimeoutMs,
            );
          }),
        ]).finally(() => {
          if (timeoutHandle) clearTimeout(timeoutHandle);
        });

        const isTransient =
          !aiResult.ok &&
          (aiResult.errorCode === 'AI_SERVICE_UNAVAILABLE' ||
            aiResult.errorCode === 'AI_PROVIDER_TIMEOUT' ||
            aiResult.errorCode === 'AI_RATE_LIMITED');
        const attemptNumber = options?.attemptNumber ?? 1;
        const maxAttempts = options?.maxAttempts ?? 1;

        if (isTransient && attemptNumber < maxAttempts) {
          throw new ServiceUnavailableException(
            aiResult.message ?? 'Transient AI error; retrying briefing generation job.',
          );
        }

        if (!aiResult.ok || !aiResult.data?.narrative) {
          finalContent = this.snapshotService.buildDeterministicFallback(
            snapshot,
            aiResult.message ?? aiResult.errorCode ?? 'AI provider unavailable',
          );
          isSystemFallback = true;
          errorCode = aiResult.errorCode ?? 'AI_SERVICE_UNAVAILABLE';
          limitations.push(
            `System fallback narrative used because Gemini generation returned ${errorCode}.`,
          );
        } else {
          const validation = this.accuracyValidator.validateAndBind(
            snapshot,
            aiResult.data.narrative,
          );
          if (!validation.valid) {
            finalContent = this.snapshotService.buildDeterministicFallback(
              snapshot,
              'accuracy validation fallback',
            );
            isSystemFallback = true;
            provider = 'system-deterministic';
            model = aiResult.data.model;
            errorCode = 'AI_ACCURACY_VALIDATION_FAILED';
            tokenUsage = aiResult.data.usage
              ? (aiResult.data.usage as unknown as Record<string, unknown>)
              : null;
            limitations.push(
              `AI output failed numerical accuracy check (${validation.reasons.join('; ')}); authoritative system summary applied.`,
            );
          } else {
            finalContent = validation.content;
            isSystemFallback = false;
            provider = aiResult.data.provider || 'gemini';
            model = aiResult.data.model;
            tokenUsage = aiResult.data.usage
              ? (aiResult.data.usage as unknown as Record<string, unknown>)
              : null;
          }
        }
      }

      const completed = await withPrismaRls(this.prisma, recordScope, (db) =>
        db.aIBriefing.update({
          where: { id: record.id },
          data: {
            title: snapshot.title,
            executiveSummary: finalContent.executiveSummary,
            structuredContent: finalContent as unknown as Prisma.InputJsonValue,
            metricSnapshot: snapshot.metricSnapshot as Prisma.InputJsonValue,
            dataSources: snapshot.dataSources as unknown as Prisma.InputJsonValue,
            limitations: limitations as unknown as Prisma.InputJsonValue,
            generationStatus: AIBriefingStatus.COMPLETED,
            isSystemFallback,
            provider,
            model,
            tokenUsage: tokenUsage ? (tokenUsage as Prisma.InputJsonValue) : Prisma.JsonNull,
            latencyMs: Date.now() - startedAt,
            errorCode,
            generatedAt: new Date(),
          },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
          },
        }),
      );

      await this.syncScheduleStatus(record.scheduleId, AIBriefingStatus.COMPLETED, recordScope);
      await this.usageQuota?.recordUsage({
        organizationId: record.organizationId,
        userId: record.requestedByUserId,
        requestId: `briefing-${record.id}`,
        feature: 'BRIEFING_GENERATION',
        provider,
        model,
        status: isSystemFallback ? 'FALLBACK' : 'SUCCEEDED',
        inputTokens: (tokenUsage?.promptTokens as number | undefined) ?? null,
        outputTokens: (tokenUsage?.completionTokens as number | undefined) ?? null,
        totalTokens: (tokenUsage?.totalTokens as number | undefined) ?? null,
        latencyMs: Date.now() - startedAt,
        isFallback: isSystemFallback,
        errorCode,
      });

      if (record.generationMode === AIBriefingGenerationMode.SCHEDULED && record.requestedByUserId) {
        await this.notificationsService.createInAppNotification({
          userId: record.requestedByUserId,
          organizationId: record.organizationId,
          title: `Operational Briefing Ready: ${completed.briefingType}`,
          body: `${completed.title} (${completed.periodStartKey} to ${completed.periodEndKey}) has completed.`,
          actionUrl: `/intelligence?tab=briefings&briefingId=${completed.id}`,
          dedupeKey: `briefing-ready:${completed.id}`,
          metadata: {
            briefingId: completed.id,
            briefingType: completed.briefingType,
            periodStartKey: completed.periodStartKey,
            periodEndKey: completed.periodEndKey,
            generationStatus: completed.generationStatus,
          },
        });
      }

      return this.toBriefingRecord(completed);
    } catch (err) {
      if (err instanceof ServiceUnavailableException) {
        throw err;
      }
      await withPrismaRls(this.prisma, recordScope, (db) =>
        db.aIBriefing.update({
          where: { id: record.id },
          data: {
            generationStatus: AIBriefingStatus.FAILED,
            errorCode: 'BRIEFING_GENERATION_FAILED',
            errorMessage: err instanceof Error ? err.message : 'Unexpected briefing generation error.',
            latencyMs: Date.now() - startedAt,
          },
        }),
      );
      await this.syncScheduleStatus(record.scheduleId, AIBriefingStatus.FAILED, recordScope);
      throw err;
    }
  }

  // ============================================================================
  // AUTHORIZATION & HELPERS
  // ============================================================================

  private ensureWebActor(actor: AuthenticatedUser): void {
    if (
      actor.role === SystemRole.SUPER_ADMIN ||
      actor.role === SystemRole.FIELD_AGENT ||
      actor.platform !== 'web'
    ) {
      throw new ForbiddenException('Your role does not have access to Operational Briefings.');
    }
  }

  private async resolveAuthorizedTargetScope(params: {
    actor: AuthenticatedUser;
    requestedScopeType?: AIBriefingScopeType;
    requestedOrganizationId?: string;
    requestedTeamId?: string;
  }): Promise<ResolvedBriefingTargetScope> {
    const { actor, requestedScopeType, requestedOrganizationId, requestedTeamId } = params;

    if (actor.role === SystemRole.SUPER_ADMIN) {
      if (requestedTeamId) {
        const team = await this.prisma.team.findFirst({
          where: {
            id: requestedTeamId,
            deletedAt: null,
            ...(requestedOrganizationId ? { organizationId: requestedOrganizationId } : {}),
          },
          include: { organization: { select: { id: true, name: true, timezone: true, isActive: true } } },
        });
        if (!team || !team.organization.isActive) {
          throw new BadRequestException('Selected team or organization is invalid or suspended.');
        }
        return {
          scopeType: AIBriefingScopeType.TEAM,
          organizationId: team.organizationId,
          teamId: team.id,
          scopeLabel: `${team.organization.name} — ${team.name}`,
          timezone: team.organization.timezone,
          timezoneScope: 'ORGANIZATION',
        };
      }

      if (requestedOrganizationId || requestedScopeType === AIBriefingScopeType.ORGANIZATION) {
        if (!requestedOrganizationId) {
          throw new BadRequestException('organizationId is required for ORGANIZATION scope briefing.');
        }
        const org = await this.prisma.organization.findFirst({
          where: { id: requestedOrganizationId, deletedAt: null },
        });
        if (!org) {
          throw new NotFoundException('Organization not found.');
        }
        return {
          scopeType: AIBriefingScopeType.ORGANIZATION,
          organizationId: org.id,
          teamId: null,
          scopeLabel: org.name,
          timezone: org.timezone,
          timezoneScope: 'ORGANIZATION',
        };
      }

      return {
        scopeType: AIBriefingScopeType.PLATFORM,
        organizationId: null,
        teamId: null,
        scopeLabel: 'Platform-Wide Operations',
        timezone: 'UTC',
        timezoneScope: 'PLATFORM_UTC',
      };
    }

    if (requestedScopeType === AIBriefingScopeType.PLATFORM) {
      throw new ForbiddenException('Platform-wide briefings are restricted to Super Admin.');
    }
    if (requestedOrganizationId && requestedOrganizationId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization briefing access is denied.');
    }

    const organizationId = this.scopeService.requireOrganizationId(actor);
    const org = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null, isActive: true },
    });
    if (!org) {
      throw new ForbiddenException('Your organization is inactive or unavailable.');
    }

    if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      if (requestedTeamId || requestedScopeType === AIBriefingScopeType.TEAM) {
        if (!requestedTeamId) {
          throw new BadRequestException('teamId is required for TEAM scope briefing.');
        }
        const team = await this.prisma.team.findFirst({
          where: { id: requestedTeamId, organizationId, deletedAt: null },
        });
        if (!team) {
          throw new BadRequestException('Selected team does not belong to your organization.');
        }
        return {
          scopeType: AIBriefingScopeType.TEAM,
          organizationId,
          teamId: team.id,
          scopeLabel: team.name,
          timezone: org.timezone,
          timezoneScope: 'ORGANIZATION',
        };
      }

      return {
        scopeType: AIBriefingScopeType.ORGANIZATION,
        organizationId,
        teamId: null,
        scopeLabel: org.name,
        timezone: org.timezone,
        timezoneScope: 'ORGANIZATION',
      };
    }

    // TEAM_LEADER
    if (requestedScopeType === AIBriefingScopeType.ORGANIZATION) {
      throw new ForbiddenException('Team Leaders can only request team-scoped briefings.');
    }
    const tlScope = await this.scopeService.getTeamLeaderScope(actor);
    if (tlScope.teamIds.length === 0) {
      throw new ForbiddenException('You are not assigned to lead any active teams.');
    }

    const chosenTeamId = requestedTeamId ?? (tlScope.teamIds.length === 1 ? tlScope.teamIds[0]! : null);
    if (chosenTeamId) {
      if (!tlScope.teamIds.includes(chosenTeamId)) {
        throw new ForbiddenException('You are not authorized to generate a briefing for that team.');
      }
      const team = await this.prisma.team.findFirst({
        where: { id: chosenTeamId, organizationId, deletedAt: null },
      });
      return {
        scopeType: AIBriefingScopeType.TEAM,
        organizationId,
        teamId: chosenTeamId,
        scopeLabel: team?.name ?? 'Assigned Team',
        timezone: org.timezone,
        timezoneScope: 'ORGANIZATION',
      };
    }

    return {
      scopeType: AIBriefingScopeType.TEAM,
      organizationId,
      teamId: null,
      scopeLabel: `My Assigned Teams (${tlScope.teamIds.length})`,
      timezone: org.timezone,
      timezoneScope: 'ORGANIZATION',
    };
  }

  private async isActorAuthorizedForRecord(
    actor: AuthenticatedUser,
    record: {
      scopeType: AIBriefingScopeType;
      organizationId: string | null;
      teamId: string | null;
      requestedByUserId: string | null;
    },
  ): Promise<boolean> {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      return true;
    }
    if (!actor.organizationId || record.organizationId !== actor.organizationId) {
      return false;
    }
    if (record.scopeType === AIBriefingScopeType.PLATFORM) {
      return false;
    }
    if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      return true;
    }
    if (actor.role === SystemRole.TEAM_LEADER) {
      if (record.scopeType !== AIBriefingScopeType.TEAM) {
        return false;
      }
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      if (record.teamId) {
        return tlScope.teamIds.includes(record.teamId);
      }
      return record.requestedByUserId === actor.id && tlScope.teamIds.length > 0;
    }
    return false;
  }

  private rlsScope(actor: AuthenticatedUser): RlsExecutionScope {
    return {
      userId: actor.id,
      organizationId: actor.organizationId ?? null,
      role: actor.role,
    };
  }

  private async findAuthorizedBriefing(actor: AuthenticatedUser, briefingId: string) {
    this.ensureWebActor(actor);

    const record = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefing.findFirst({
        where: { id: briefingId, deletedAt: null },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );
    if (!record) {
      throw new NotFoundException('Operational briefing not found.');
    }
    const allowed = await this.isActorAuthorizedForRecord(actor, record);
    if (!allowed) {
      throw new ForbiddenException(
        'You are not authorized to view this operational briefing.',
      );
    }
    return record;
  }

  private async findAuthorizedSchedule(actor: AuthenticatedUser, scheduleId: string) {
    this.ensureWebActor(actor);
    const schedule = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIBriefingSchedule.findFirst({
        where: { id: scheduleId, deletedAt: null },
      }),
    );
    if (!schedule || schedule.ownerUserId !== actor.id) {
      throw new NotFoundException('Briefing schedule not found.');
    }
    if (
      actor.role !== SystemRole.SUPER_ADMIN &&
      schedule.organizationId !== (actor.organizationId ?? null)
    ) {
      throw new ForbiddenException('Schedule belongs to another organization.');
    }
    if (actor.role === SystemRole.TEAM_LEADER && schedule.teamId) {
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      if (!tlScope.teamIds.includes(schedule.teamId)) {
        throw new ForbiddenException('You are no longer assigned to the scheduled team.');
      }
    }
    return schedule;
  }

  private async loadValidatedActorForBriefing(
    userId: string | null,
    record: {
      scopeType: AIBriefingScopeType;
      organizationId: string | null;
      teamId: string | null;
    },
  ): Promise<AuthenticatedUser | null> {
    if (!userId) return null;

    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, status: 'ACTIVE' },
      include: {
        organization: true,
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
      },
    });

    if (!user || !user.role.systemRole) return null;
    const role = user.role.systemRole as unknown as SystemRole;
    if (role === SystemRole.FIELD_AGENT || role === SystemRole.SUPER_ADMIN) return null;

    if (!user.organization || !user.organization.isActive || user.organization.deletedAt) {
      return null;
    }
    if (record.scopeType === AIBriefingScopeType.PLATFORM) return null;
    if (record.organizationId !== user.organizationId) return null;
    if (role === SystemRole.TEAM_LEADER && record.scopeType !== AIBriefingScopeType.TEAM) {
      return null;
    }
    if (role === SystemRole.TEAM_LEADER && record.teamId) {
      const team = await this.prisma.team.findFirst({
        where: {
          id: record.teamId,
          organizationId: user.organizationId!,
          leaderId: user.id,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!team) return null;
    }

    const rolePerms = user.role.permissions.map((rp) => rp.permission.code as PermissionCode);
    const permissions =
      rolePerms.length > 0 ? rolePerms : [...(SYSTEM_ROLE_PERMISSIONS[role] ?? [])];

    return {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role,
      platform: 'web',
      permissions,
      organization: user.organization
        ? {
            id: user.organization.id,
            name: user.organization.name,
            slug: user.organization.slug,
            industry: user.organization.industry,
            timezone: user.organization.timezone,
            subscriptionTier: user.organization.subscriptionTier,
            isActive: user.organization.isActive,
          }
        : null,
    };
  }

  private async loadValidatedScheduleActor(
    userId: string,
    schedule: {
      scopeType: AIBriefingScopeType;
      organizationId: string | null;
      teamId: string | null;
    },
  ): Promise<AuthenticatedUser | null> {
    return this.loadValidatedActorForBriefing(userId, schedule);
  }

  private async enforceOnDemandRateLimit(userId: string): Promise<void> {
    const limit = this.configService.get<number>('intelligence.briefingRateLimitPerHour', 15);
    const count = await this.redisService.incrementWithTtl(`ai:briefing:user:${userId}`, 3600);
    if (count > limit) {
      throw new HttpException(
        {
          code: 'AI_BRIEFING_RATE_LIMITED',
          message: 'Hourly operational briefing generation limit reached.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async enqueueJob(
    payload: BriefingQueueJobPayload,
    jobId: string,
    scope?: RlsExecutionScope,
  ): Promise<string | null> {
    const rlsScope = scope ?? { userId: payload.actorUserId ?? null, role: 'SYSTEM_SCHEDULER' };
    if (!this.briefingQueue) {
      if (process.env.NODE_ENV === 'test') {
        return jobId;
      }
      await withPrismaRls(this.prisma, rlsScope, (db) =>
        db.aIBriefing.update({
          where: { id: payload.briefingId },
          data: {
            generationStatus: AIBriefingStatus.FAILED,
            errorCode: 'AI_QUEUE_UNAVAILABLE',
            errorMessage: 'Briefing generation queue is not initialized.',
          },
        }),
      );
      throw new ServiceUnavailableException('Briefing generation queue is unavailable.');
    }

    try {
      const job = await this.briefingQueue.add('generate-briefing', payload, {
        jobId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: { count: 200, age: 86400 },
        removeOnFail: { count: 500 },
      });
      return job.id ?? jobId;
    } catch (err) {
      if (process.env.NODE_ENV === 'test' && process.env.AI_REDIS_TEST_REAL !== 'true') {
        this.logger.warn(
          `BullMQ unavailable in test mode; keeping queued job reference ${jobId}: ${(err as Error).message}`,
        );
        return jobId;
      }
      await withPrismaRls(this.prisma, rlsScope, (db) =>
        db.aIBriefing.update({
          where: { id: payload.briefingId },
          data: {
            generationStatus: AIBriefingStatus.FAILED,
            errorCode: 'AI_QUEUE_UNAVAILABLE',
            errorMessage: 'Briefing generation queue is temporarily unavailable.',
          },
        }),
      );
      throw new ServiceUnavailableException(
        `Briefing generation queue unavailable: ${(err as Error).message}`,
      );
    }
  }

  private validateScheduleCadence(
    type: 'DAILY' | 'WEEKLY' | 'MONTHLY',
    weekday?: number,
    monthDay?: number,
  ): void {
    if (type === 'WEEKLY' && weekday !== undefined && (weekday < 1 || weekday > 7)) {
      throw new BadRequestException('scheduledWeekday must be between 1 (Monday) and 7 (Sunday).');
    }
    if (type === 'MONTHLY' && monthDay !== undefined && (monthDay < 1 || monthDay > 28)) {
      throw new BadRequestException('scheduledMonthDay must be between 1 and 28.');
    }
  }

  private async resolveScopeLabel(
    scopeType: AIBriefingScopeType,
    organizationId: string | null,
    teamId: string | null,
  ): Promise<string> {
    if (scopeType === AIBriefingScopeType.PLATFORM) {
      return 'Platform-Wide Operations';
    }
    const [org, team] = await Promise.all([
      organizationId
        ? this.prisma.organization.findFirst({ where: { id: organizationId }, select: { name: true } })
        : Promise.resolve(null),
      teamId
        ? this.prisma.team.findFirst({ where: { id: teamId }, select: { name: true } })
        : Promise.resolve(null),
    ]);
    if (team) return team.name;
    if (org) return org.name;
    return 'Authorized Operations Scope';
  }

  private formatInitialTitle(
    briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM',
    scopeLabel: string,
    period: ResolvedBriefingPeriod,
  ): string {
    const labelMap = {
      DAILY: 'Daily Operational Briefing',
      WEEKLY: 'Weekly Operational Briefing',
      MONTHLY: 'Monthly Operational Briefing',
      CUSTOM: 'Custom Operational Briefing',
    };
    const datePart =
      period.startDateKey === period.endDateKey
        ? period.startDateKey
        : `${period.startDateKey} to ${period.endDateKey}`;
    return `${labelMap[briefingType]} — ${scopeLabel} (${datePart})`.slice(0, 200);
  }

  private async syncScheduleStatus(
    scheduleId: string | null,
    status: AIBriefingStatus,
    scope?: RlsExecutionScope,
  ): Promise<void> {
    if (!scheduleId) return;
    await withPrismaRls(
      this.prisma,
      scope ?? { role: 'SYSTEM_SCHEDULER' },
      (db) =>
        db.aIBriefingSchedule.updateMany({
          where: { id: scheduleId },
          data: { lastRunAt: new Date(), lastStatus: status },
        }),
    );
  }

  private toBriefingRecord(row: {
    id: string;
    briefingType: AIBriefingType | string;
    generationMode: AIBriefingGenerationMode | string;
    scopeType: AIBriefingScopeType | string;
    organizationId: string | null;
    teamId: string | null;
    requestedByUserId: string | null;
    scheduleId: string | null;
    periodStart: Date;
    periodEnd: Date;
    periodStartKey: string;
    periodEndKey: string;
    isPartialPeriod: boolean;
    timezone: string;
    title: string;
    executiveSummary: string | null;
    structuredContent: Prisma.JsonValue | null;
    metricSnapshot: Prisma.JsonValue | null;
    dataSources: Prisma.JsonValue | null;
    limitations: Prisma.JsonValue | null;
    generationStatus: AIBriefingStatus | string;
    isSystemFallback: boolean;
    jobId: string | null;
    provider: string | null;
    model: string | null;
    tokenUsage: Prisma.JsonValue | null;
    latencyMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    generatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    organization?: { name: string } | null;
    team?: { name: string } | null;
  }): AIBriefingRecord {
    return {
      id: row.id,
      briefingType: row.briefingType as AIBriefingRecord['briefingType'],
      generationMode: row.generationMode as AIBriefingRecord['generationMode'],
      scopeType: row.scopeType as AIBriefingRecord['scopeType'],
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      requestedByUserId: row.requestedByUserId,
      scheduleId: row.scheduleId,
      periodStart: row.periodStart.toISOString(),
      periodEnd: row.periodEnd.toISOString(),
      periodStartKey: row.periodStartKey,
      periodEndKey: row.periodEndKey,
      isPartialPeriod: row.isPartialPeriod,
      timezone: row.timezone,
      title: row.title,
      executiveSummary: row.executiveSummary,
      structuredContent: (row.structuredContent as unknown as AIBriefingStructuredContent) ?? null,
      metricSnapshot: (row.metricSnapshot as unknown as Record<string, unknown>) ?? null,
      dataSources: (row.dataSources as unknown as AIBriefingRecord['dataSources']) ?? null,
      limitations: (row.limitations as unknown as string[]) ?? null,
      generationStatus: row.generationStatus as AIBriefingRecord['generationStatus'],
      isSystemFallback: row.isSystemFallback,
      jobId: row.jobId,
      provider: row.provider,
      model: row.model,
      tokenUsage: (row.tokenUsage as unknown as AIBriefingRecord['tokenUsage']) ?? null,
      latencyMs: row.latencyMs,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toScheduleRecord(row: {
    id: string;
    ownerUserId: string;
    organizationId: string | null;
    teamId: string | null;
    scopeType: AIBriefingScopeType | string;
    briefingType: AIBriefingType | string;
    timezone: string;
    scheduledLocalTime: string;
    scheduledWeekday: number | null;
    scheduledMonthDay: number | null;
    enabled: boolean;
    nextRunAt: Date | null;
    lastRunAt: Date | null;
    lastStatus: AIBriefingStatus | string | null;
    createdAt: Date;
    updatedAt: Date;
    organization?: { name: string } | null;
    team?: { name: string } | null;
  }): AIBriefingScheduleRecord {
    return {
      id: row.id,
      ownerUserId: row.ownerUserId,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      scopeType: row.scopeType as AIBriefingScheduleRecord['scopeType'],
      briefingType: row.briefingType as 'DAILY' | 'WEEKLY' | 'MONTHLY',
      timezone: row.timezone,
      scheduledLocalTime: row.scheduledLocalTime,
      scheduledWeekday: row.scheduledWeekday,
      scheduledMonthDay: row.scheduledMonthDay,
      enabled: row.enabled,
      nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
      lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
      lastStatus: (row.lastStatus as AIBriefingScheduleRecord['lastStatus']) ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
