import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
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
  AIBriefingType,
  IntelligenceReportFormat,
  IntelligenceReportStatus,
  IntelligenceReportType,
  Prisma,
} from '@prisma/client';
import type {
  AIBriefingDataSourceMeta,
  AuthenticatedUser,
  IntelligenceReportFileRecord,
  IntelligenceReportNarrative,
  IntelligenceReportOverviewStats,
  IntelligenceReportRecord,
  IntelligenceReportScheduleRecord,
  IntelligenceReportSummaryRecord,
  PaginatedResult,
  PermissionCode,
} from '@tracemind/shared-types';
import { SystemRole } from '@tracemind/shared-types';
import type { Queue } from 'bullmq';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { RedisService } from '@/common/redis/redis.service';
import { StorageService } from '@/common/storage/storage.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls, type RlsExecutionScope } from '@/database/rls.util';
import {
  computeNextBriefingRunAt,
  formatDateKeyInTimezone,
  localBoundaryToUtc,
  sanitizeTimezone,
} from '../analytics/analytics-date.util';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import {
  CreateReportScheduleDto,
  GenerateReportDto,
  ListReportsQueryDto,
  ReportOverviewQueryDto,
  UpdateReportScheduleDto,
} from './dto/reports.dto';
import { AIMetricsService } from './ai-metrics.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import { IntelligenceClient } from './intelligence.client';
import { ReportExporterService } from './report-exporter.service';
import { ReportSnapshotService } from './report-snapshot.service';

export interface ReportQueueJobPayload {
  reportId: string;
  actorUserId: string;
  scheduleId?: string | null;
  generationMode: 'ON_DEMAND' | 'SCHEDULED';
  requestedFormats: IntelligenceReportFormat[];
}

const DISALLOWED_REPORT_LANGUAGE =
  /\b(?:terminat(?:e|ion|ing)|salary|compensation|pay\s*cut|bonus\s*cut|disciplin(?:e|ary)|punish|fraud(?:ulent)?)\b/i;

@Injectable()
export class AIReportService {
  private readonly logger = new Logger(AIReportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly snapshotService: ReportSnapshotService,
    private readonly exporterService: ReportExporterService,
    private readonly storageService: StorageService,
    private readonly intelligenceClient: IntelligenceClient,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectQueue(TRACEMIND_QUEUES.REPORT_GENERATION)
    private readonly reportQueue?: Queue<ReportQueueJobPayload>,
    @Optional()
    private readonly usageQuota?: AIUsageQuotaService,
    @Optional()
    private readonly metricsService?: AIMetricsService,
  ) {}

  // ==========================================================================
  // PUBLIC ON-DEMAND & MANAGEMENT APIs
  // ==========================================================================

  async generateOnDemand(params: {
    actor: AuthenticatedUser;
    dto: GenerateReportDto;
    requestId: string;
  }): Promise<{ report: IntelligenceReportRecord; jobId: string | null; reused: boolean }> {
    const { actor, dto, requestId } = params;
    this.ensureWebActor(actor);

    const target = await this.resolveAuthorizedTargetScope({
      actor,
      requestedScopeType: dto.scopeType as AIBriefingScopeType | undefined,
      requestedOrganizationId: dto.organizationId,
      requestedTeamId: dto.teamId,
    });

    await this.validateTargetEntityFilters({
      actor,
      organizationId: target.organizationId,
      teamId: target.teamId,
      employeeId: dto.employeeId,
      customerId: dto.customerId,
    });

    const cadence = (dto.cadence ?? 'CUSTOM') as AIBriefingType;
    const period = this.snapshotService.resolvePeriod({
      cadence,
      startDate: dto.startDate,
      endDate: dto.endDate,
      timezone: target.timezone,
      timezoneScope: target.timezoneScope,
    });

    const requestedFormats: IntelligenceReportFormat[] =
      dto.formats && dto.formats.length > 0
        ? (Array.from(new Set(dto.formats)) as IntelligenceReportFormat[])
        : ['PDF'];

    const cacheKey = this.snapshotService.computeCacheKey({
      reportType: dto.reportType,
      cadence,
      scopeType: target.scopeType,
      organizationId: target.organizationId,
      teamId: target.teamId,
      employeeId: dto.employeeId ?? null,
      customerId: dto.customerId ?? null,
      periodStartKey: period.startDateKey,
      periodEndKey: period.endDateKey,
      timezone: period.timezone,
      sections: dto.sections,
    });

    if (!dto.forceRegenerate) {
      const existingCompleted = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.intelligenceReport.findFirst({
          where: {
            cacheKey,
            generationStatus: IntelligenceReportStatus.COMPLETED,
            deletedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          orderBy: { generatedAt: 'desc' },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
            files: { orderBy: { createdAt: 'asc' } },
          },
        }),
      );
      if (existingCompleted && (await this.isActorAuthorizedForReport(actor, existingCompleted))) {
        // Ensure any newly requested export format is rendered without invoking Gemini again!
        let generatedMissingFormat = false;
        for (const fmt of requestedFormats) {
          const hasFile = existingCompleted.files.some(
            (f) => f.format === fmt && f.generationStatus === IntelligenceReportStatus.COMPLETED,
          );
          if (!hasFile) {
            await this.renderAndPersistFile(existingCompleted, fmt, this.rlsScope(actor));
            generatedMissingFormat = true;
          }
        }
        if (generatedMissingFormat) {
          await this.bumpOrgReportCacheVersion(existingCompleted.organizationId);
        }
        const refreshed = await this.findAuthorizedReport(actor, existingCompleted.id);
        return {
          report: this.toReportRecord(refreshed),
          jobId: refreshed.jobId,
          reused: true,
        };
      }
    }

    const limit = this.configService.get<number>('intelligence.reportManualRateLimitPerHour', 20);
    const rate = await this.redisService.incrementWithTtl(`ai:report:manual:${actor.id}`, 3600);
    if (rate > limit) {
      throw new HttpException(
        { code: 'REPORT_RATE_LIMITED', message: 'Hourly report generation limit reached.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const retentionDays = this.configService.get<number>('intelligence.reportRetentionDays', 30);
    const expiresAt = new Date(Date.now() + retentionDays * 86400_000);
    const title = this.formatInitialTitle(dto.reportType, target.scopeLabel, period.startDateKey, period.endDateKey);

    const created = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.create({
        data: {
          reportType: dto.reportType as IntelligenceReportType,
          generationMode: AIBriefingGenerationMode.ON_DEMAND,
          scopeType: target.scopeType,
          cadence,
          organizationId: target.organizationId,
          teamId: target.teamId,
          requestedByUserId: actor.id,
          title,
          periodStart: period.startUtc,
          periodEnd: period.endUtc,
          periodStartKey: period.startDateKey,
          periodEndKey: period.endDateKey,
          isPartialPeriod: period.isPartialPeriod,
          timezone: period.timezone,
          filters: {
            ...(dto.employeeId ? { employeeId: dto.employeeId } : {}),
            ...(dto.customerId ? { customerId: dto.customerId } : {}),
            ...(dto.sections ? { sections: dto.sections } : {}),
          } as Prisma.InputJsonValue,
          cacheKey,
          generationStatus: IntelligenceReportStatus.QUEUED,
          expiresAt,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          files: true,
        },
      }),
    );

    const jobId = await this.enqueueJob(
      {
        reportId: created.id,
        actorUserId: actor.id,
        generationMode: 'ON_DEMAND',
        requestedFormats,
      },
      `report-${created.id}-1`,
      this.rlsScope(actor),
    );

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.update({
        where: { id: created.id },
        data: { jobId },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          files: true,
        },
      }),
    );

    await this.auditService.record({
      organizationId: target.organizationId,
      actorId: actor.id,
      action: 'INTELLIGENCE_REPORT_REQUESTED',
      resourceType: 'intelligence_report',
      resourceId: updated.id,
      afterState: {
        reportType: dto.reportType,
        formats: requestedFormats,
        period: `${period.startDateKey}..${period.endDateKey}`,
        requestId,
      },
    });
    await this.bumpOrgReportCacheVersion(target.organizationId);

    return {
      report: this.toReportRecord(updated),
      jobId,
      reused: false,
    };
  }

  async getReportsOverview(
    actor: AuthenticatedUser,
    query: ReportOverviewQueryDto,
  ): Promise<IntelligenceReportOverviewStats> {
    this.ensureWebActor(actor);
    const { where, timezone, targetOrgId, teamIdsScope, startDateKey, endDateKey } =
      await this.buildScopedListWhere(actor, query);

    const days = query.days ?? 30;
    const cacheKey = await this.buildOverviewCacheKey({
      actor,
      orgId: targetOrgId ?? 'all',
      teamIdsScope,
      query,
      timezone,
    });
    if (cacheKey) {
      try {
        const cached = await this.redisService.getFlag(cacheKey);
        if (cached) {
          return JSON.parse(cached) as IntelligenceReportOverviewStats;
        }
      } catch {
        // Ignore non-critical Redis cache read error
      }
    }

    const todayKey = formatDateKeyInTimezone(new Date(), timezone);
    const effectiveEndKey = endDateKey ?? todayKey;
    const effectiveStartKey = startDateKey ?? this.addDaysToKey(effectiveEndKey, -(days - 1));
    const trendDayKeys = this.buildBoundedTrendKeys(effectiveStartKey, effectiveEndKey, 90);
    const trendStartKey = trendDayKeys[0] ?? effectiveStartKey;

    const rows = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.findMany({
        where,
        select: {
          reportType: true,
          generationStatus: true,
          scopeType: true,
          generationMode: true,
          createdAt: true,
          generatedAt: true,
        },
      }),
    );

    const byTypeMap = new Map<IntelligenceReportType, number>([
      ['EXECUTIVE_PERFORMANCE', 0],
      ['ATTENDANCE', 0],
      ['VISIT_PERFORMANCE', 0],
      ['ASSIGNMENT_PERFORMANCE', 0],
      ['WORKFORCE_OPERATIONS', 0],
      ['CUSTOMER_ENGAGEMENT', 0],
      ['ANOMALY_REVIEW', 0],
      ['CUSTOM_INTELLIGENCE', 0],
    ]);
    const byStatusMap = new Map<IntelligenceReportStatus, number>([
      ['QUEUED', 0],
      ['GENERATING', 0],
      ['COMPLETED', 0],
      ['FAILED', 0],
      ['CANCELLED', 0],
    ]);
    const byScopeMap = new Map<AIBriefingScopeType, number>([
      ['ORGANIZATION', 0],
      ['TEAM', 0],
      ['PLATFORM', 0],
    ]);
    const byModeMap = new Map<AIBriefingGenerationMode, number>([
      ['ON_DEMAND', 0],
      ['SCHEDULED', 0],
    ]);

    const trendMap = new Map<
      string,
      { date: string; count: number; completedCount: number; failedCount: number }
    >();
    for (const dk of trendDayKeys) {
      trendMap.set(dk, { date: dk, count: 0, completedCount: 0, failedCount: 0 });
    }

    let completedCount = 0;
    let queuedCount = 0;
    let generatingCount = 0;
    let failedCount = 0;
    let cancelledCount = 0;
    let scheduledCount = 0;
    let onDemandCount = 0;

    for (const r of rows) {
      byTypeMap.set(r.reportType, (byTypeMap.get(r.reportType) ?? 0) + 1);
      byStatusMap.set(r.generationStatus, (byStatusMap.get(r.generationStatus) ?? 0) + 1);
      byScopeMap.set(r.scopeType, (byScopeMap.get(r.scopeType) ?? 0) + 1);
      byModeMap.set(r.generationMode, (byModeMap.get(r.generationMode) ?? 0) + 1);

      if (r.generationStatus === 'COMPLETED') completedCount += 1;
      else if (r.generationStatus === 'QUEUED') queuedCount += 1;
      else if (r.generationStatus === 'GENERATING') generatingCount += 1;
      else if (r.generationStatus === 'FAILED') failedCount += 1;
      else if (r.generationStatus === 'CANCELLED') cancelledCount += 1;

      if (r.generationMode === 'SCHEDULED') scheduledCount += 1;
      else onDemandCount += 1;

      const refDate = r.generatedAt ?? r.createdAt;
      const dk = formatDateKeyInTimezone(refDate, timezone);
      if (dk >= trendStartKey && dk <= effectiveEndKey) {
        const bucket = trendMap.get(dk);
        if (bucket) {
          bucket.count += 1;
          if (r.generationStatus === 'COMPLETED') bucket.completedCount += 1;
          if (r.generationStatus === 'FAILED') bucket.failedCount += 1;
        }
      }
    }

    const result: IntelligenceReportOverviewStats = {
      totalReports: rows.length,
      completedCount,
      queuedCount,
      generatingCount,
      processingCount: queuedCount + generatingCount,
      failedCount,
      cancelledCount,
      scheduledCount,
      onDemandCount,
      timezone,
      periodStart: effectiveStartKey,
      periodEnd: effectiveEndKey,
      byType: Array.from(byTypeMap.entries()).map(([reportType, count]) => ({ reportType, count })),
      byStatus: Array.from(byStatusMap.entries()).map(([status, count]) => ({ status, count })),
      byScope: Array.from(byScopeMap.entries())
        .filter(([scope, count]) => scope !== 'PLATFORM' || count > 0)
        .map(([scopeType, count]) => ({ scopeType, count })),
      byGenerationMode: Array.from(byModeMap.entries()).map(([generationMode, count]) => ({
        generationMode,
        count,
      })),
      recentTrend: Array.from(trendMap.values()),
    };

    if (cacheKey) {
      try {
        await this.redisService.setFlag(cacheKey, JSON.stringify(result), 45);
      } catch {
        // Ignore non-critical cache write failure
      }
    }

    return result;
  }

  async listReports(
    actor: AuthenticatedUser,
    query: ListReportsQueryDto,
  ): Promise<PaginatedResult<IntelligenceReportSummaryRecord>> {
    this.ensureWebActor(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const { where } = await this.buildScopedListWhere(actor, query);
    const orderBy = this.buildListOrderBy(query.sortBy, query.sortOrder);

    const [items, total] = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      Promise.all([
        db.intelligenceReport.findMany({
          where,
          orderBy,
          skip,
          take: limit,
          select: {
            id: true,
            reportType: true,
            generationMode: true,
            scopeType: true,
            cadence: true,
            organizationId: true,
            teamId: true,
            requestedByUserId: true,
            title: true,
            periodStartKey: true,
            periodEndKey: true,
            isPartialPeriod: true,
            timezone: true,
            generationStatus: true,
            isSystemFallback: true,
            provider: true,
            model: true,
            errorCode: true,
            errorMessage: true,
            generatedAt: true,
            expiresAt: true,
            createdAt: true,
            organization: { select: { name: true } },
            team: { select: { name: true } },
            files: {
              orderBy: { createdAt: 'asc' },
              select: {
                id: true,
                reportId: true,
                format: true,
                fileName: true,
                mimeType: true,
                fileSizeBytes: true,
                checksum: true,
                generationStatus: true,
                errorMessage: true,
                expiresAt: true,
                createdAt: true,
              },
            },
          },
        }),
        db.intelligenceReport.count({ where }),
      ]),
    );

    return {
      items: items.map((r) => this.toReportSummaryRecord(r)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Compact narrative projection strictly for Ask TraceMind report-summary assistant tool.
   */
  async listReportNarrativeSummaries(
    actor: AuthenticatedUser,
    query: ListReportsQueryDto,
  ): Promise<PaginatedResult<IntelligenceReportRecord>> {
    this.ensureWebActor(actor);
    const page = query.page ?? 1;
    const limit = Math.min(10, query.limit ?? 5);
    const skip = (page - 1) * limit;
    const { where } = await this.buildScopedListWhere(actor, query);

    const [items, total] = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      Promise.all([
        db.intelligenceReport.findMany({
          where,
          orderBy: [{ generatedAt: 'desc' }, { createdAt: 'desc' }],
          skip,
          take: limit,
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
            files: { orderBy: { createdAt: 'asc' } },
          },
        }),
        db.intelligenceReport.count({ where }),
      ]),
    );

    return {
      items: items.map((r) => this.toReportRecord(r)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private async buildScopedListWhere(
    actor: AuthenticatedUser,
    query: {
      reportType?: IntelligenceReportType;
      generationStatus?: IntelligenceReportStatus;
      scopeType?: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';
      generationMode?: 'ON_DEMAND' | 'SCHEDULED';
      organizationId?: string;
      teamId?: string;
      employeeId?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
    },
  ): Promise<{
    where: Prisma.IntelligenceReportWhereInput;
    timezone: string;
    targetOrgId: string | null;
    teamIdsScope: string[];
    startDateKey?: string;
    endDateKey?: string;
  }> {
    const where: Prisma.IntelligenceReportWhereInput = { deletedAt: null };
    const andClauses: Prisma.IntelligenceReportWhereInput[] = [];
    if (query.reportType) where.reportType = query.reportType as IntelligenceReportType;
    if (query.generationStatus) {
      where.generationStatus = query.generationStatus as IntelligenceReportStatus;
    }
    if (query.generationMode) {
      where.generationMode = query.generationMode as AIBriefingGenerationMode;
    }

    let targetOrgId: string | null = null;
    let teamIdsScope: string[] = [];
    let timezone = sanitizeTimezone(actor.organization?.timezone ?? 'UTC');

    if (actor.role === SystemRole.SUPER_ADMIN) {
      if (query.organizationId) {
        where.organizationId = query.organizationId;
        targetOrgId = query.organizationId;
      }
      if (query.teamId) where.teamId = query.teamId;
      if (query.scopeType) where.scopeType = query.scopeType as AIBriefingScopeType;
    } else if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      const orgId = this.scopeService.requireOrganizationId(actor);
      if (query.organizationId && query.organizationId !== orgId) {
        throw new ForbiddenException('Cross-organization report access is denied.');
      }
      targetOrgId = orgId;
      where.organizationId = orgId;
      if (query.scopeType === 'PLATFORM') {
        throw new ForbiddenException('Platform-wide reports are restricted to Super Admin.');
      }
      where.scopeType = query.scopeType
        ? (query.scopeType as AIBriefingScopeType)
        : { in: [AIBriefingScopeType.ORGANIZATION, AIBriefingScopeType.TEAM] };
      if (query.teamId) {
        if (this.prisma.team?.findFirst) {
          const team = await this.prisma.team.findFirst({
            where: { id: query.teamId, organizationId: orgId, deletedAt: null },
            select: { id: true },
          });
          if (!team) {
            throw new ForbiddenException('Team filter is outside your authorized organization.');
          }
        }
        where.teamId = query.teamId;
        teamIdsScope = [query.teamId];
      }
    } else if (actor.role === SystemRole.TEAM_LEADER) {
      const orgId = this.scopeService.requireOrganizationId(actor);
      if (query.organizationId && query.organizationId !== orgId) {
        throw new ForbiddenException('Cross-organization report access is denied.');
      }
      if (query.scopeType === 'PLATFORM' || query.scopeType === 'ORGANIZATION') {
        throw new ForbiddenException('Team Leaders can only view team-scoped reports.');
      }
      targetOrgId = orgId;
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      if (query.teamId && !tlScope.teamIds.includes(query.teamId)) {
        throw new ForbiddenException('You can only view reports for your assigned teams.');
      }
      teamIdsScope = query.teamId ? [query.teamId] : tlScope.teamIds;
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

    if (targetOrgId && !actor.organization?.timezone && this.prisma.organization?.findFirst) {
      const orgRow = await this.prisma.organization.findFirst({
        where: { id: targetOrgId, deletedAt: null },
        select: { timezone: true },
      });
      if (orgRow?.timezone) timezone = sanitizeTimezone(orgRow.timezone);
    }

    if (query.employeeId) {
      await this.validateTargetEntityFilters({
        actor,
        organizationId: targetOrgId,
        teamId: query.teamId ?? null,
        employeeId: query.employeeId,
      });
      andClauses.push({
        filters: { path: ['employeeId'], equals: query.employeeId },
      });
    }

    const { startDateKey, endDateKey, startUtc, endUtc } = this.parseDateRangeBounds(
      query.startDate,
      query.endDate,
      timezone,
    );
    if (startUtc || endUtc) {
      andClauses.push({
        createdAt: {
          ...(startUtc ? { gte: startUtc } : {}),
          ...(endUtc ? { lte: endUtc } : {}),
        },
      });
    }

    const search = query.search?.trim();
    if (search) {
      andClauses.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { team: { name: { contains: search, mode: 'insensitive' } } },
          { organization: { name: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    if (andClauses.length > 0) {
      where.AND = andClauses;
    }

    return { where, timezone, targetOrgId, teamIdsScope, startDateKey, endDateKey };
  }

  async getReport(actor: AuthenticatedUser, id: string): Promise<IntelligenceReportRecord> {
    const row = await this.findAuthorizedReport(actor, id);
    return this.toReportRecord(row);
  }

  async getReportStatus(actor: AuthenticatedUser, id: string) {
    const row = await this.findAuthorizedReport(actor, id);
    return {
      id: row.id,
      generationStatus: row.generationStatus,
      isSystemFallback: row.isSystemFallback,
      jobId: row.jobId,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
      files: row.files.map((f) => this.toFileRecord(f)),
    };
  }

  async retryReport(
    actor: AuthenticatedUser,
    id: string,
    requestId: string,
  ): Promise<{ report: IntelligenceReportRecord; jobId: string | null }> {
    const existing = await this.findAuthorizedReport(actor, id);
    if (
      existing.generationStatus !== IntelligenceReportStatus.FAILED &&
      existing.generationStatus !== IntelligenceReportStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Cannot retry a report currently in ${existing.generationStatus} state.`,
      );
    }

    const transitioned = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.updateMany({
        where: {
          id: existing.id,
          generationStatus: {
            in: [IntelligenceReportStatus.FAILED, IntelligenceReportStatus.CANCELLED],
          },
          deletedAt: null,
        },
        data: {
          generationStatus: IntelligenceReportStatus.QUEUED,
          errorCode: null,
          errorMessage: null,
        },
      }),
    );
    if (transitioned.count === 0) {
      throw new ConflictException('Report status changed concurrently; refresh before retrying.');
    }

    const existingFormats = Array.from(new Set(existing.files.map((f) => f.format)));
    const requestedFormats: IntelligenceReportFormat[] =
      existingFormats.length > 0 ? existingFormats : ['PDF'];

    const jobId = await this.enqueueJob(
      {
        reportId: existing.id,
        actorUserId: actor.id,
        scheduleId: existing.scheduleId,
        generationMode: existing.generationMode,
        requestedFormats,
      },
      `report-${existing.id}-retry-${Date.now()}`,
      this.rlsScope(actor),
    );

    const finalRecord = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.update({
        where: { id: existing.id },
        data: { jobId },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          requestedByUser: { select: { firstName: true, lastName: true } },
          files: true,
        },
      }),
    );

    await this.auditService.record({
      organizationId: finalRecord.organizationId,
      actorId: actor.id,
      action: 'INTELLIGENCE_REPORT_RETRIED',
      resourceType: 'intelligence_report',
      resourceId: finalRecord.id,
      afterState: { requestId, jobId, requestedFormats },
    });
    await this.bumpOrgReportCacheVersion(finalRecord.organizationId);

    return { report: this.toReportRecord(finalRecord), jobId };
  }

  async exportReportFormat(params: {
    actor: AuthenticatedUser;
    reportId: string;
    format: IntelligenceReportFormat;
  }): Promise<IntelligenceReportFileRecord> {
    const { actor, reportId, format } = params;
    const report = await this.findAuthorizedReport(actor, reportId);
    if (report.generationStatus !== IntelligenceReportStatus.COMPLETED || !report.reportSnapshot) {
      throw new BadRequestException(
        'Export files can only be generated after the report snapshot completes.',
      );
    }

    const existingFile = report.files.find(
      (f) => f.format === format && f.generationStatus === IntelligenceReportStatus.COMPLETED,
    );
    if (existingFile) {
      return this.toFileRecord(existingFile);
    }

    const saved = await this.renderAndPersistFile(report, format, this.rlsScope(actor));
    await this.bumpOrgReportCacheVersion(report.organizationId);
    return this.toFileRecord(saved);
  }

  async downloadReportFile(params: {
    actor: AuthenticatedUser;
    reportId: string;
    fileId: string;
  }): Promise<{ fileName: string; mimeType: string; buffer: Buffer }> {
    const { actor, reportId, fileId } = params;
    const report = await this.findAuthorizedReport(actor, reportId);
    const file = report.files.find((f) => f.id === fileId);
    if (!file || file.generationStatus !== IntelligenceReportStatus.COMPLETED) {
      throw new NotFoundException('Requested report file not found or not ready.');
    }
    if (file.expiresAt && file.expiresAt <= new Date()) {
      throw new NotFoundException('Requested report file has expired.');
    }

    const scopePrefix = report.organizationId ?? 'platform';
    const buffer = await this.storageService.readReportObject(
      file.storageKey,
      scopePrefix,
      file.checksum || undefined,
    );

    await this.auditService.record({
      organizationId: report.organizationId,
      actorId: actor.id,
      action: 'INTELLIGENCE_REPORT_DOWNLOADED',
      resourceType: 'intelligence_report_file',
      resourceId: file.id,
      afterState: { reportId: report.id, format: file.format, bytes: file.fileSizeBytes },
    });

    return {
      fileName: file.fileName,
      mimeType: file.mimeType,
      buffer,
    };
  }

  async deleteReport(actor: AuthenticatedUser, reportId: string): Promise<{ deleted: true }> {
    const report = await this.findAuthorizedReport(actor, reportId);
    if (actor.role === SystemRole.TEAM_LEADER && report.requestedByUserId !== actor.id) {
      throw new ForbiddenException('You can only delete reports you created.');
    }

    const softDeleted = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.updateMany({
        where: { id: report.id, deletedAt: null },
        data: { deletedAt: new Date() },
      }),
    );
    if (softDeleted.count === 0) {
      throw new NotFoundException('Intelligence report not found.');
    }

    for (const file of report.files) {
      await this.storageService.deleteReportObject(file.storageKey);
    }

    await this.auditService.record({
      organizationId: report.organizationId,
      actorId: actor.id,
      action: 'INTELLIGENCE_REPORT_DELETED',
      resourceType: 'intelligence_report',
      resourceId: report.id,
    });
    await this.bumpOrgReportCacheVersion(report.organizationId);

    return { deleted: true };
  }

  async createDiscussionConversation(
    actor: AuthenticatedUser,
    reportId: string,
  ): Promise<{ conversationId: string; title: string; reused: boolean }> {
    const report = await this.findAuthorizedReport(actor, reportId);
    if (report.generationStatus !== IntelligenceReportStatus.COMPLETED) {
      throw new BadRequestException('Only completed reports can be discussed in Ask TraceMind.');
    }

    const title = `Discuss Report: ${report.title}`.slice(0, 160);
    const existing = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.findFirst({
        where: { ownerUserId: actor.id, deletedAt: null, title },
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

    const activeFilters = {
      preset: 'custom' as const,
      startDate: report.periodStartKey,
      endDate: report.periodEndKey,
      ...(report.organizationId ? { organizationId: report.organizationId } : {}),
      ...(report.teamId ? { teamId: report.teamId } : {}),
    };

    const narrative = report.narrativeContent as IntelligenceReportNarrative | null;
    const snapshot =
      report.reportSnapshot && typeof report.reportSnapshot === 'object'
        ? (report.reportSnapshot as Record<string, unknown>)
        : {};
    const kpis = (snapshot.kpis ?? {}) as Record<string, { current?: number }>;
    const metricBits = [
      kpis.attendanceRate?.current !== undefined ? `Attendance ${kpis.attendanceRate.current}%` : null,
      kpis.completedVisits?.current !== undefined ? `Visits ${kpis.completedVisits.current}` : null,
      kpis.visitVerificationRate?.current !== undefined
        ? `Verification ${kpis.visitVerificationRate.current}%`
        : null,
      kpis.assignmentCompletionRate?.current !== undefined
        ? `Assignment Completion ${kpis.assignmentCompletionRate.current}%`
        : null,
    ].filter(Boolean);
    const scopeLabel = report.team?.name ?? report.organization?.name ?? 'Authorized Scope';
    const provenanceLabel = report.isSystemFallback
      ? 'System-Generated Narrative'
      : `AI-Assisted (${report.model ?? report.provider ?? 'gemini'})`;
    const limitations = Array.isArray(report.limitations) ? (report.limitations as string[]) : [];

    const summaryText = [
      `Reference Report ID: ${report.id}`,
      `Title: ${report.title}`,
      `Type: ${report.reportType} | Scope: ${scopeLabel} | Provenance: ${provenanceLabel}`,
      `Period: ${report.periodStartKey} to ${report.periodEndKey} (${report.timezone})`,
      metricBits.length > 0 ? `Snapshot KPIs: ${metricBits.join(', ')}` : '',
      narrative?.executiveSummary ? `Executive Summary: ${narrative.executiveSummary.slice(0, 420)}` : '',
      limitations.length > 0 ? `Limitations: ${limitations.slice(0, 2).join('; ').slice(0, 200)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1200);

    const conv = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.create({
        data: {
          ownerUserId: actor.id,
          organizationId: actor.organizationId,
          title,
          roleAtCreation: actor.role,
          scopeMetadata: scopeMetadata as Prisma.InputJsonValue,
          activeFilters: activeFilters as Prisma.InputJsonValue,
          summaryText,
        },
      }),
    );

    return { conversationId: conv.id, title: conv.title, reused: false };
  }

  // ==========================================================================
  // SCHEDULES
  // ==========================================================================

  async listSchedules(actor: AuthenticatedUser): Promise<IntelligenceReportScheduleRecord[]> {
    this.ensureWebActor(actor);
    const where: Prisma.IntelligenceReportScheduleWhereInput = {
      ownerUserId: actor.id,
      deletedAt: null,
      ...(actor.role !== SystemRole.SUPER_ADMIN
        ? { organizationId: this.scopeService.requireOrganizationId(actor) }
        : {}),
    };

    const rows = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReportSchedule.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    return rows.map((r) => this.toScheduleRecord(r));
  }

  async createSchedule(
    actor: AuthenticatedUser,
    dto: CreateReportScheduleDto,
  ): Promise<IntelligenceReportScheduleRecord> {
    this.ensureWebActor(actor);
    const target = await this.resolveAuthorizedTargetScope({
      actor,
      requestedScopeType: dto.scopeType as AIBriefingScopeType | undefined,
      requestedOrganizationId: dto.organizationId,
      requestedTeamId: dto.teamId,
    });

    const enabled = dto.enabled ?? false;
    const localTime = dto.scheduledLocalTime ?? '08:00';
    const formats =
      dto.formats && dto.formats.length > 0 ? Array.from(new Set(dto.formats)) : ['PDF'];
    const nextRunAt = enabled
      ? computeNextBriefingRunAt({
          briefingType: dto.frequency,
          timezone: target.timezone,
          scheduledLocalTime: localTime,
          scheduledWeekday: dto.scheduledWeekday ?? 1,
          scheduledMonthDay: dto.scheduledMonthDay ?? 1,
        })
      : null;

    const created = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReportSchedule.create({
        data: {
          ownerUserId: actor.id,
          organizationId: target.organizationId,
          teamId: target.teamId,
          scopeType: target.scopeType,
          reportType: dto.reportType as IntelligenceReportType,
          frequency: dto.frequency as AIBriefingType,
          formats: formats as Prisma.InputJsonValue,
          timezone: target.timezone,
          scheduledLocalTime: localTime,
          scheduledWeekday: dto.frequency === 'WEEKLY' ? (dto.scheduledWeekday ?? 1) : null,
          scheduledMonthDay: dto.frequency === 'MONTHLY' ? (dto.scheduledMonthDay ?? 1) : null,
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
      organizationId: target.organizationId,
      actorId: actor.id,
      action: 'INTELLIGENCE_REPORT_SCHEDULE_CREATED',
      resourceType: 'intelligence_report_schedule',
      resourceId: created.id,
      afterState: { reportType: created.reportType, enabled: created.enabled },
    });

    return this.toScheduleRecord(created);
  }

  async updateSchedule(
    actor: AuthenticatedUser,
    scheduleId: string,
    dto: UpdateReportScheduleDto,
  ): Promise<IntelligenceReportScheduleRecord> {
    const existing = await this.findAuthorizedSchedule(actor, scheduleId);
    const localTime = dto.scheduledLocalTime ?? existing.scheduledLocalTime;
    const weekday = dto.scheduledWeekday ?? existing.scheduledWeekday;
    const monthDay = dto.scheduledMonthDay ?? existing.scheduledMonthDay;
    const enabled = dto.enabled ?? existing.enabled;
    const formats =
      dto.formats && dto.formats.length > 0 ? Array.from(new Set(dto.formats)) : existing.formats;

    const nextRunAt = enabled
      ? computeNextBriefingRunAt({
          briefingType: existing.frequency as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          timezone: existing.timezone,
          scheduledLocalTime: localTime,
          scheduledWeekday: weekday,
          scheduledMonthDay: monthDay,
        })
      : null;

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReportSchedule.update({
        where: { id: existing.id },
        data: {
          scheduledLocalTime: localTime,
          scheduledWeekday: weekday,
          scheduledMonthDay: monthDay,
          formats: formats as Prisma.InputJsonValue,
          enabled,
          nextRunAt,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
        },
      }),
    );

    return this.toScheduleRecord(updated);
  }

  async deleteSchedule(actor: AuthenticatedUser, scheduleId: string): Promise<{ deleted: true }> {
    const existing = await this.findAuthorizedSchedule(actor, scheduleId);
    await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReportSchedule.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), enabled: false, nextRunAt: null },
      }),
    );
    return { deleted: true };
  }

  // ==========================================================================
  // SCHEDULER TICK, RETENTION CLEANUP & BULLMQ WORKER
  // ==========================================================================

  async triggerDueSchedules(now = new Date()): Promise<number> {
    const due = await withPrismaRls(this.prisma, { role: 'SYSTEM_SCHEDULER' }, (db) =>
      db.intelligenceReportSchedule.findMany({
        where: { enabled: true, deletedAt: null, nextRunAt: { lte: now } },
        take: 25,
        orderBy: { nextRunAt: 'asc' },
      }),
    );

    let enqueued = 0;
    for (const sched of due) {
      const schedScope: RlsExecutionScope = {
        userId: sched.ownerUserId,
        organizationId: sched.organizationId,
        role: 'SYSTEM_SCHEDULER',
      };
      try {
        const nextRunAt = computeNextBriefingRunAt({
          briefingType: sched.frequency as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          timezone: sched.timezone,
          scheduledLocalTime: sched.scheduledLocalTime,
          scheduledWeekday: sched.scheduledWeekday,
          scheduledMonthDay: sched.scheduledMonthDay,
          afterDate: now,
        });

        await withPrismaRls(this.prisma, schedScope, (db) =>
          db.intelligenceReportSchedule.update({
            where: { id: sched.id },
            data: { nextRunAt },
          }),
        );

        const actor = await this.loadValidatedActorForReport(sched.ownerUserId, {
          scopeType: sched.scopeType,
          organizationId: sched.organizationId,
          teamId: sched.teamId,
        });
        if (!actor) {
          await withPrismaRls(this.prisma, schedScope, (db) =>
            db.intelligenceReportSchedule.update({
              where: { id: sched.id },
              data: {
                enabled: false,
                nextRunAt: null,
                lastStatus: IntelligenceReportStatus.CANCELLED,
              },
            }),
          );
          continue;
        }

        if (sched.organizationId) {
          const orgLimit = this.configService.get<number>(
            'intelligence.reportOrgScheduledPerDay',
            20,
          );
          const count = await this.redisService.incrementWithTtl(
            `ai:report:sched:org:${sched.organizationId}`,
            86400,
          );
          if (count > orgLimit) continue;
        }

        const period = this.snapshotService.resolvePeriod({
          cadence: sched.frequency,
          timezone: sched.timezone,
          timezoneScope: sched.scopeType === 'PLATFORM' ? 'PLATFORM_UTC' : 'ORGANIZATION',
        });

        const schedulePeriodKey = `rep:${sched.id}:${period.startDateKey}:${period.endDateKey}`;
        const formats = Array.isArray(sched.formats)
          ? (sched.formats as IntelligenceReportFormat[])
          : (['PDF'] as IntelligenceReportFormat[]);
        const cacheKey = this.snapshotService.computeCacheKey({
          reportType: sched.reportType,
          cadence: sched.frequency,
          scopeType: sched.scopeType,
          organizationId: sched.organizationId,
          teamId: sched.teamId,
          periodStartKey: period.startDateKey,
          periodEndKey: period.endDateKey,
          timezone: period.timezone,
        });
        const retentionDays = this.configService.get<number>('intelligence.reportRetentionDays', 30);

        let report: { id: string };
        try {
          report = await withPrismaRls(this.prisma, schedScope, (db) =>
            db.intelligenceReport.create({
              data: {
                reportType: sched.reportType,
                generationMode: AIBriefingGenerationMode.SCHEDULED,
                scopeType: sched.scopeType,
                cadence: sched.frequency,
                organizationId: sched.organizationId,
                teamId: sched.teamId,
                requestedByUserId: sched.ownerUserId,
                scheduleId: sched.id,
                title: this.formatInitialTitle(
                  sched.reportType,
                  sched.scopeType,
                  period.startDateKey,
                  period.endDateKey,
                ),
                periodStart: period.startUtc,
                periodEnd: period.endUtc,
                periodStartKey: period.startDateKey,
                periodEndKey: period.endDateKey,
                isPartialPeriod: period.isPartialPeriod,
                timezone: period.timezone,
                cacheKey,
                schedulePeriodKey,
                generationStatus: IntelligenceReportStatus.QUEUED,
                expiresAt: new Date(Date.now() + retentionDays * 86400_000),
              },
              select: { id: true },
            }),
          );
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            continue;
          }
          throw err;
        }

        const jobId = await this.enqueueJob(
          {
            reportId: report.id,
            actorUserId: sched.ownerUserId,
            scheduleId: sched.id,
            generationMode: 'SCHEDULED',
            requestedFormats: formats,
          },
          `rep-sched-${sched.id}-${period.startDateKey}-${period.endDateKey}`,
          schedScope,
        );
        await withPrismaRls(this.prisma, schedScope, (db) =>
          db.intelligenceReport.update({
            where: { id: report.id },
            data: { jobId },
          }),
        );
        await this.bumpOrgReportCacheVersion(sched.organizationId);
        enqueued += 1;
      } catch (err) {
        this.logger.warn(`Failed report schedule ${sched.id}: ${(err as Error).message}`);
      }
    }

    return enqueued;
  }

  async cleanupExpiredReports(now = new Date()): Promise<number> {
    const expiredFiles = await withPrismaRls(this.prisma, { role: 'SYSTEM_SCHEDULER' }, (db) =>
      db.intelligenceReportFile.findMany({
        where: { expiresAt: { lte: now } },
        take: 100,
      }),
    );

    let removed = 0;
    for (const f of expiredFiles) {
      await this.storageService.deleteReportObject(f.storageKey);
      await withPrismaRls(this.prisma, { role: 'SYSTEM_SCHEDULER' }, (db) =>
        db.intelligenceReportFile.delete({ where: { id: f.id } }),
      ).catch(() => undefined);
      removed += 1;
    }

    return removed;
  }

  async executeReportGenerationJob(
    payload: ReportQueueJobPayload,
  ): Promise<IntelligenceReportRecord> {
    const startedAt = Date.now();
    const workerScope: RlsExecutionScope = {
      userId: payload.actorUserId ?? null,
      role: 'SYSTEM_SCHEDULER',
    };

    const record = await withPrismaRls(this.prisma, workerScope, (db) =>
      db.intelligenceReport.findFirst({
        where: { id: payload.reportId, deletedAt: null },
        include: {
          organization: { select: { name: true, timezone: true, isActive: true, deletedAt: true } },
          team: { select: { name: true, deletedAt: true } },
          files: true,
        },
      }),
    );
    if (!record) {
      throw new NotFoundException(`Report ${payload.reportId} not found.`);
    }

    const recordScope: RlsExecutionScope = {
      userId: payload.actorUserId ?? record.requestedByUserId ?? null,
      organizationId: record.organizationId,
      role: 'SYSTEM_SCHEDULER',
    };

    const actor = await this.loadValidatedActorForReport(payload.actorUserId, {
      scopeType: record.scopeType,
      organizationId: record.organizationId,
      teamId: record.teamId,
    });

    if (!actor) {
      const failed = await withPrismaRls(this.prisma, recordScope, (db) =>
        db.intelligenceReport.update({
          where: { id: record.id },
          data: {
            generationStatus: IntelligenceReportStatus.FAILED,
            errorCode: 'ACCESS_REVOKED',
            errorMessage:
              'Execution halted because user role, team assignment, or organization access were revoked.',
            latencyMs: Date.now() - startedAt,
          },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
            files: true,
          },
        }),
      );
      await this.syncScheduleStatus(record.scheduleId, IntelligenceReportStatus.FAILED, recordScope);
      return this.toReportRecord(failed);
    }

    await withPrismaRls(this.prisma, recordScope, (db) =>
      db.intelligenceReport.update({
        where: { id: record.id },
        data: {
          generationStatus: IntelligenceReportStatus.GENERATING,
          errorCode: null,
          errorMessage: null,
        },
      }),
    );

    try {
      const scopeLabel =
        record.scopeType === 'PLATFORM'
          ? 'Platform-Wide Operations'
          : record.team?.name ?? record.organization?.name ?? 'Authorized Operations Scope';

      const filtersObj =
        record.filters && typeof record.filters === 'object' && !Array.isArray(record.filters)
          ? (record.filters as { employeeId?: string; customerId?: string; sections?: string[] })
          : {};

      const period = this.snapshotService.resolvePeriod({
        cadence: 'CUSTOM',
        startDate: record.periodStartKey,
        endDate: record.periodEndKey,
        timezone: record.timezone,
        timezoneScope: record.scopeType === 'PLATFORM' ? 'PLATFORM_UTC' : 'ORGANIZATION',
      });
      period.isPartialPeriod = record.isPartialPeriod;

      const built = await this.snapshotService.buildSnapshot({
        actor,
        reportType: record.reportType,
        cadence: record.cadence,
        scopeType: record.scopeType,
        scopeLabel,
        organizationId: record.organizationId,
        teamId: record.teamId,
        employeeId: filtersObj.employeeId,
        customerId: filtersObj.customerId,
        sections: filtersObj.sections,
        period,
      });

      const aiEnabled = this.configService.get<boolean>('intelligence.enabled', false);
      let narrative: IntelligenceReportNarrative;
      let isSystemFallback = false;
      let provider = 'system-deterministic';
      let model: string | null = null;
      let tokenUsage: Record<string, unknown> | null = null;
      let errorCode: string | null = null;

      if (!aiEnabled) {
        narrative = this.snapshotService.buildDeterministicFallbackNarrative(built, 'AI disabled');
        isSystemFallback = true;
      } else {
        const res = await this.intelligenceClient.generateReportNarrative({
          correlationId: `report-${record.id}`,
          reportType: record.reportType,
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
          reportSnapshot: this.snapshotService.buildCompactNarrativePayload(built),
        });

        if (!res.ok || !res.data?.narrative) {
          narrative = this.snapshotService.buildDeterministicFallbackNarrative(
            built,
            res.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
          );
          isSystemFallback = true;
          errorCode = res.errorCode ?? null;
        } else {
          const n = res.data.narrative;
          const combined = [
            n.executiveSummary,
            n.periodComparisonSummary,
            ...n.keyFindings,
            ...n.attentionRequired,
            ...n.managementReviewSuggestions,
          ].join(' ');
          if (this.containsDisallowedReportLanguage(combined)) {
            narrative = this.snapshotService.buildDeterministicFallbackNarrative(
              built,
              'Guardrail sanitized output',
            );
            isSystemFallback = true;
            errorCode = 'REPORT_GUARDRAIL_FALLBACK';
          } else {
            narrative = n;
            provider = res.data.provider || 'gemini';
            model = res.data.model ?? null;
            tokenUsage = res.data.usage
              ? (res.data.usage as unknown as Record<string, unknown>)
              : null;
          }
        }
      }

      const generatedAt = new Date();
      const freshReport = await withPrismaRls(this.prisma, recordScope, (db) =>
        db.intelligenceReport.update({
          where: { id: record.id },
          data: {
            title: built.title,
            reportSnapshot: built.snapshotPayload as Prisma.InputJsonValue,
            narrativeContent: narrative as unknown as Prisma.InputJsonValue,
            dataSources: built.dataSources as unknown as Prisma.InputJsonValue,
            limitations: built.limitations as Prisma.InputJsonValue,
            isSystemFallback,
            provider,
            model,
            tokenUsage: tokenUsage ? (tokenUsage as Prisma.InputJsonValue) : Prisma.JsonNull,
            latencyMs: Date.now() - startedAt,
            errorCode,
            generatedAt,
          },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
            files: true,
          },
        }),
      );

      const formatsToRender =
        payload.requestedFormats && payload.requestedFormats.length > 0
          ? payload.requestedFormats
          : (['PDF'] as IntelligenceReportFormat[]);

      for (const fmt of formatsToRender) {
        await this.renderAndPersistFile(freshReport, fmt, recordScope);
      }

      const completed = await withPrismaRls(this.prisma, recordScope, (db) =>
        db.intelligenceReport.update({
          where: { id: record.id },
          data: {
            generationStatus: IntelligenceReportStatus.COMPLETED,
            latencyMs: Date.now() - startedAt,
          },
          include: {
            organization: { select: { name: true } },
            team: { select: { name: true } },
            files: { orderBy: { createdAt: 'asc' } },
          },
        }),
      );

      await this.syncScheduleStatus(record.scheduleId, IntelligenceReportStatus.COMPLETED, recordScope);
      await this.bumpOrgReportCacheVersion(record.organizationId);
      const totalDurationMs = Date.now() - startedAt;
      this.metricsService?.recordReportGenerationDuration(totalDurationMs);
      await this.usageQuota?.recordUsage({
        organizationId: record.organizationId,
        userId: record.requestedByUserId,
        requestId: `report-${record.id}`,
        feature: 'REPORT_NARRATIVE',
        provider: isSystemFallback ? 'system-deterministic' : (completed.provider ?? 'gemini'),
        model: completed.model ?? null,
        status: isSystemFallback ? 'FALLBACK' : 'SUCCEEDED',
        inputTokens: (tokenUsage?.promptTokens as number | undefined) ?? null,
        outputTokens: (tokenUsage?.completionTokens as number | undefined) ?? null,
        totalTokens: (tokenUsage?.totalTokens as number | undefined) ?? null,
        latencyMs: totalDurationMs,
        isFallback: isSystemFallback,
        errorCode: completed.errorCode ?? null,
      });

      if (record.generationMode === AIBriefingGenerationMode.SCHEDULED && record.requestedByUserId) {
        await this.notificationsService.createInAppNotification({
          userId: record.requestedByUserId,
          organizationId: record.organizationId,
          title: `Operational Report Ready: ${completed.reportType}`,
          body: `${completed.title} is ready to preview or download.`,
          actionUrl: `/intelligence?tab=reports&reportId=${completed.id}`,
          dedupeKey: `report-ready:${completed.id}`,
          metadata: { reportId: completed.id, reportType: completed.reportType },
        });
      }

      return this.toReportRecord(completed);
    } catch (err) {
      await withPrismaRls(this.prisma, recordScope, (db) =>
        db.intelligenceReport.update({
          where: { id: record.id },
          data: {
            generationStatus: IntelligenceReportStatus.FAILED,
            errorCode: 'REPORT_GENERATION_FAILED',
            errorMessage: err instanceof Error ? err.message : 'Report generation failed.',
            latencyMs: Date.now() - startedAt,
          },
        }),
      );
      await this.syncScheduleStatus(record.scheduleId, IntelligenceReportStatus.FAILED, recordScope);
      await this.bumpOrgReportCacheVersion(record.organizationId);
      if (record.generationMode === AIBriefingGenerationMode.SCHEDULED && record.requestedByUserId) {
        await this.notificationsService.createInAppNotification({
          userId: record.requestedByUserId,
          organizationId: record.organizationId,
          title: `Scheduled Report Failed: ${record.reportType}`,
          body: `${record.title} failed to generate. Open AI Reports to retry.`,
          actionUrl: `/intelligence?tab=reports&reportId=${record.id}`,
          dedupeKey: `report-failed:${record.id}`,
          metadata: { reportId: record.id, status: 'FAILED' },
        });
      }
      throw err;
    }
  }

  // ==========================================================================
  // RENDERING, STORAGE, AUTHORIZATION & SERIALIZATION HELPERS
  // ==========================================================================

  private async renderAndPersistFile(
    report: {
      id: string;
      reportType: IntelligenceReportType;
      organizationId: string | null;
      organization?: { name: string } | null;
      team?: { name: string } | null;
      title: string;
      periodStartKey: string;
      periodEndKey: string;
      timezone: string;
      generatedAt: Date | null;
      expiresAt: Date | null;
      isSystemFallback: boolean;
      provider: string | null;
      model: string | null;
      reportSnapshot: Prisma.JsonValue | null;
      narrativeContent: Prisma.JsonValue | null;
      limitations: Prisma.JsonValue | null;
    },
    format: IntelligenceReportFormat,
    rlsScope: RlsExecutionScope,
  ) {
    const scopeLabel = report.team?.name ?? report.organization?.name ?? 'Platform-Wide Operations';
    const snapshotObj =
      report.reportSnapshot &&
      typeof report.reportSnapshot === 'object' &&
      !Array.isArray(report.reportSnapshot)
        ? (report.reportSnapshot as Record<string, unknown>)
        : {};
    const narrativeObj =
      report.narrativeContent &&
      typeof report.narrativeContent === 'object' &&
      !Array.isArray(report.narrativeContent)
        ? (report.narrativeContent as unknown as IntelligenceReportNarrative)
        : {
            executiveSummary: report.title,
            keyFindings: [],
            periodComparisonSummary: '',
            positiveObservations: [],
            attentionRequired: [],
            recommendationHighlights: [],
            dataLimitations: [],
            managementReviewSuggestions: [],
          };
    const limitations = Array.isArray(report.limitations) ? (report.limitations as string[]) : [];

    const artifact = await this.exporterService.renderFormat(format, {
      reportId: report.id,
      reportType: report.reportType,
      title: report.title,
      scopeLabel,
      periodStartKey: report.periodStartKey,
      periodEndKey: report.periodEndKey,
      timezone: report.timezone,
      generatedAt: (report.generatedAt ?? new Date()).toISOString(),
      isSystemFallback: report.isSystemFallback,
      provider: report.provider,
      model: report.model,
      snapshot: snapshotObj,
      narrative: narrativeObj,
      limitations,
    });

    const stored = await this.storageService.putReportObject({
      scopePrefix: report.organizationId ?? 'platform',
      fileName: artifact.fileName,
      mimeType: artifact.mimeType,
      buffer: artifact.buffer,
    });

    return withPrismaRls(this.prisma, rlsScope, (db) =>
      db.intelligenceReportFile.upsert({
        where: { reportId_format: { reportId: report.id, format } },
        create: {
          reportId: report.id,
          format,
          storageKey: stored.fileKey,
          fileName: stored.fileName,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          checksum: stored.checksum,
          generationStatus: IntelligenceReportStatus.COMPLETED,
          expiresAt: report.expiresAt,
        },
        update: {
          storageKey: stored.fileKey,
          fileName: stored.fileName,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          checksum: stored.checksum,
          generationStatus: IntelligenceReportStatus.COMPLETED,
          errorMessage: null,
          expiresAt: report.expiresAt,
        },
      }),
    );
  }

  private ensureWebActor(actor: AuthenticatedUser): void {
    if (
      actor.role === SystemRole.SUPER_ADMIN ||
      actor.role === SystemRole.FIELD_AGENT ||
      actor.platform !== 'web'
    ) {
      throw new ForbiddenException('Your role does not have access to operational AI Reports.');
    }
  }

  private rlsScope(actor: AuthenticatedUser, orgOverride?: string): RlsExecutionScope {
    return {
      userId: actor.id,
      organizationId: orgOverride ?? actor.organizationId ?? null,
      role: actor.role,
    };
  }

  private async resolveAuthorizedTargetScope(params: {
    actor: AuthenticatedUser;
    requestedScopeType?: AIBriefingScopeType;
    requestedOrganizationId?: string;
    requestedTeamId?: string;
  }) {
    const { actor, requestedScopeType, requestedOrganizationId, requestedTeamId } = params;

    if (actor.role === SystemRole.SUPER_ADMIN) {
      if (requestedTeamId) {
        const team = await this.prisma.team.findFirst({
          where: {
            id: requestedTeamId,
            deletedAt: null,
            ...(requestedOrganizationId ? { organizationId: requestedOrganizationId } : {}),
          },
          include: { organization: { select: { name: true, timezone: true, isActive: true } } },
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
          timezoneScope: 'ORGANIZATION' as const,
        };
      }
      if (requestedOrganizationId || requestedScopeType === AIBriefingScopeType.ORGANIZATION) {
        if (!requestedOrganizationId) {
          throw new BadRequestException('organizationId is required for ORGANIZATION scope report.');
        }
        const org = await this.prisma.organization.findFirst({
          where: { id: requestedOrganizationId, deletedAt: null },
        });
        if (!org) throw new NotFoundException('Organization not found.');
        return {
          scopeType: AIBriefingScopeType.ORGANIZATION,
          organizationId: org.id,
          teamId: null,
          scopeLabel: org.name,
          timezone: org.timezone,
          timezoneScope: 'ORGANIZATION' as const,
        };
      }
      return {
        scopeType: AIBriefingScopeType.PLATFORM,
        organizationId: null,
        teamId: null,
        scopeLabel: 'Platform-Wide Operations',
        timezone: 'UTC',
        timezoneScope: 'PLATFORM_UTC' as const,
      };
    }

    if (requestedScopeType === AIBriefingScopeType.PLATFORM) {
      throw new ForbiddenException('Platform-wide reports are restricted to Super Admin.');
    }
    if (requestedOrganizationId && requestedOrganizationId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization report access is denied.');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const org = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null, isActive: true },
    });
    if (!org) throw new ForbiddenException('Your organization is inactive or unavailable.');

    if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      if (requestedTeamId || requestedScopeType === AIBriefingScopeType.TEAM) {
        if (!requestedTeamId) {
          throw new BadRequestException('teamId is required for TEAM scope report.');
        }
        const team = await this.prisma.team.findFirst({
          where: { id: requestedTeamId, organizationId, deletedAt: null },
        });
        if (!team) throw new BadRequestException('Selected team does not belong to your organization.');
        return {
          scopeType: AIBriefingScopeType.TEAM,
          organizationId,
          teamId: team.id,
          scopeLabel: team.name,
          timezone: org.timezone,
          timezoneScope: 'ORGANIZATION' as const,
        };
      }
      return {
        scopeType: AIBriefingScopeType.ORGANIZATION,
        organizationId,
        teamId: null,
        scopeLabel: org.name,
        timezone: org.timezone,
        timezoneScope: 'ORGANIZATION' as const,
      };
    }

    // TEAM_LEADER
    if (requestedScopeType === AIBriefingScopeType.ORGANIZATION) {
      throw new ForbiddenException('Team Leaders can only request team-scoped reports.');
    }
    const tlScope = await this.scopeService.getTeamLeaderScope(actor);
    if (tlScope.teamIds.length === 0) {
      throw new ForbiddenException('You are not assigned to lead any active teams.');
    }
    const chosenTeamId = requestedTeamId ?? (tlScope.teamIds.length === 1 ? tlScope.teamIds[0]! : null);
    if (chosenTeamId && !tlScope.teamIds.includes(chosenTeamId)) {
      throw new ForbiddenException('You are not authorized to generate a report for that team.');
    }
    const team = chosenTeamId
      ? await this.prisma.team.findFirst({ where: { id: chosenTeamId, organizationId, deletedAt: null } })
      : null;

    return {
      scopeType: AIBriefingScopeType.TEAM,
      organizationId,
      teamId: chosenTeamId,
      scopeLabel: team?.name ?? `My Assigned Teams (${tlScope.teamIds.length})`,
      timezone: org.timezone,
      timezoneScope: 'ORGANIZATION' as const,
    };
  }

  private async isActorAuthorizedForReport(
    actor: AuthenticatedUser,
    report: {
      scopeType: AIBriefingScopeType;
      organizationId: string | null;
      teamId: string | null;
      requestedByUserId: string | null;
    },
  ): Promise<boolean> {
    if (actor.role === SystemRole.SUPER_ADMIN) return false;
    if (!actor.organizationId || report.organizationId !== actor.organizationId) return false;
    if (report.scopeType === AIBriefingScopeType.PLATFORM) return false;
    if (actor.role === SystemRole.ORGANIZATION_ADMIN) return true;
    if (actor.role === SystemRole.TEAM_LEADER) {
      if (report.scopeType !== AIBriefingScopeType.TEAM) return false;
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      if (report.teamId) return tlScope.teamIds.includes(report.teamId);
      return report.requestedByUserId === actor.id && tlScope.teamIds.length > 0;
    }
    return false;
  }

  private async findAuthorizedReport(actor: AuthenticatedUser, id: string) {
    this.ensureWebActor(actor);
    const record = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReport.findFirst({
        where: { id, deletedAt: null },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          requestedByUser: { select: { firstName: true, lastName: true } },
          files: { orderBy: { createdAt: 'asc' } },
        },
      }),
    );
    if (!record) {
      throw new NotFoundException('Intelligence report not found.');
    }
    const allowed = await this.isActorAuthorizedForReport(actor, record);
    if (!allowed) {
      throw new ForbiddenException('You are not authorized to access this intelligence report.');
    }
    return record;
  }

  private async validateTargetEntityFilters(params: {
    actor: AuthenticatedUser;
    organizationId: string | null;
    teamId: string | null;
    employeeId?: string;
    customerId?: string;
  }): Promise<void> {
    const { actor, organizationId, teamId, employeeId, customerId } = params;
    if (employeeId) {
      if (!organizationId) {
        throw new ForbiddenException('Employee filter requires an organization scope.');
      }
      const emp = await this.prisma.user.findFirst({
        where: { id: employeeId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!emp) {
        throw new ForbiddenException('Selected employee is outside your authorized organization.');
      }
      if (teamId || actor.role === SystemRole.TEAM_LEADER) {
        const memberships = await this.prisma.teamMember.findMany({
          where: { userId: employeeId, organizationId, team: { deletedAt: null } },
          select: { teamId: true },
        });
        const memberTeamIds = memberships.map((m) => m.teamId);
        if (teamId && !memberTeamIds.includes(teamId)) {
          throw new ForbiddenException('Selected employee does not belong to the chosen team.');
        }
        if (actor.role === SystemRole.TEAM_LEADER) {
          const tlScope = await this.scopeService.getTeamLeaderScope(actor);
          const hasAuthorizedTeam = memberTeamIds.some((tid) => tlScope.teamIds.includes(tid));
          if (!hasAuthorizedTeam) {
            throw new ForbiddenException('Selected employee is outside your authorized team scope.');
          }
        }
      }
    }

    if (customerId) {
      if (!organizationId) {
        throw new ForbiddenException('Customer filter requires an organization scope.');
      }
      const customer = await this.prisma.customer.findFirst({
        where: { id: customerId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!customer) {
        throw new ForbiddenException('Selected customer is outside your authorized organization.');
      }
    }
  }

  private parseDateRangeBounds(
    startDate: string | undefined,
    endDate: string | undefined,
    timezone: string,
  ): {
    startDateKey?: string;
    endDateKey?: string;
    startUtc?: Date;
    endUtc?: Date;
  } {
    if (!startDate && !endDate) return {};
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const cleanStart = startDate?.trim() || undefined;
    const cleanEnd = endDate?.trim() || undefined;
    if (cleanStart && !dateRegex.test(cleanStart)) {
      throw new BadRequestException('startDate must use YYYY-MM-DD format.');
    }
    if (cleanEnd && !dateRegex.test(cleanEnd)) {
      throw new BadRequestException('endDate must use YYYY-MM-DD format.');
    }
    const assertCalendar = (dk: string, label: string) => {
      const parsed = new Date(`${dk}T00:00:00.000Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dk) {
        throw new BadRequestException(`${label} "${dk}" is not a valid calendar date.`);
      }
      return parsed;
    };
    const startDt = cleanStart ? assertCalendar(cleanStart, 'startDate') : null;
    const endDt = cleanEnd ? assertCalendar(cleanEnd, 'endDate') : null;
    if (startDt && endDt) {
      if (startDt > endDt) {
        throw new BadRequestException('startDate cannot be later than endDate.');
      }
      const daySpan = Math.floor((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1;
      if (daySpan > 366) {
        throw new BadRequestException('Date filter range cannot exceed 366 days.');
      }
    }
    return {
      startDateKey: cleanStart,
      endDateKey: cleanEnd,
      startUtc: cleanStart ? localBoundaryToUtc(cleanStart, timezone, false) : undefined,
      endUtc: cleanEnd ? localBoundaryToUtc(cleanEnd, timezone, true) : undefined,
    };
  }

  private addDaysToKey(dateKey: string, deltaDays: number): string {
    const dt = new Date(`${dateKey}T00:00:00.000Z`);
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return dt.toISOString().slice(0, 10);
  }

  private buildBoundedTrendKeys(startKey: string, endKey: string, maxDays: number): string[] {
    const endDt = new Date(`${endKey}T00:00:00.000Z`);
    let curDt = new Date(`${startKey}T00:00:00.000Z`);
    const span = Math.floor((endDt.getTime() - curDt.getTime()) / 86_400_000) + 1;
    if (span > maxDays) {
      curDt = new Date(endDt.getTime());
      curDt.setUTCDate(curDt.getUTCDate() - (maxDays - 1));
    }
    const keys: string[] = [];
    while (curDt <= endDt) {
      keys.push(curDt.toISOString().slice(0, 10));
      curDt.setUTCDate(curDt.getUTCDate() + 1);
    }
    return keys;
  }

  private buildListOrderBy(
    sortBy?: 'generatedAt' | 'createdAt' | 'title' | 'reportType',
    sortOrder?: 'asc' | 'desc',
  ): Prisma.IntelligenceReportOrderByWithRelationInput[] {
    const dir = sortOrder === 'asc' ? 'asc' : 'desc';
    if (sortBy === 'title') return [{ title: dir }, { createdAt: 'desc' }, { id: 'asc' }];
    if (sortBy === 'reportType') return [{ reportType: dir }, { createdAt: 'desc' }, { id: 'asc' }];
    if (sortBy === 'createdAt') return [{ createdAt: dir }, { id: 'asc' }];
    return [{ generatedAt: dir }, { createdAt: dir }, { id: 'asc' }];
  }

  private async getOrgReportCacheVersion(orgId: string): Promise<string> {
    try {
      const val = await this.redisService.getFlag(`ai:rep:ver:${orgId}`);
      return val ?? '1';
    } catch {
      return '1';
    }
  }

  private async bumpOrgReportCacheVersion(orgId: string | null | undefined): Promise<void> {
    if (!orgId) return;
    try {
      await this.redisService.incrementWithTtl(`ai:rep:ver:${orgId}`, 86400);
    } catch {
      // Ignore non-critical cache invalidation failure
    }
  }

  private async buildOverviewCacheKey(params: {
    actor: AuthenticatedUser;
    orgId: string;
    teamIdsScope: string[];
    query: ReportOverviewQueryDto;
    timezone: string;
  }): Promise<string | null> {
    try {
      const ver = await this.getOrgReportCacheVersion(params.orgId);
      const roleScope =
        params.actor.role === SystemRole.TEAM_LEADER
          ? `tl:${params.actor.id}:${[...params.teamIdsScope].sort().join(',')}`
          : params.actor.role;
      const hash = createHash('sha256')
        .update(
          JSON.stringify({
            reportType: params.query.reportType ?? null,
            generationStatus: params.query.generationStatus ?? null,
            scopeType: params.query.scopeType ?? null,
            generationMode: params.query.generationMode ?? null,
            teamId: params.query.teamId ?? null,
            employeeId: params.query.employeeId ?? null,
            startDate: params.query.startDate ?? null,
            endDate: params.query.endDate ?? null,
            search: params.query.search?.trim() ?? null,
            days: params.query.days ?? 30,
            timezone: params.timezone,
          }),
        )
        .digest('hex')
        .slice(0, 20);
      return `ai:rep:ov:${params.orgId}:v${ver}:${roleScope}:${hash}`;
    } catch {
      return null;
    }
  }

  private async findAuthorizedSchedule(actor: AuthenticatedUser, scheduleId: string) {
    this.ensureWebActor(actor);
    const schedule = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.intelligenceReportSchedule.findFirst({
        where: { id: scheduleId, deletedAt: null },
      }),
    );
    if (!schedule || schedule.ownerUserId !== actor.id) {
      throw new NotFoundException('Report schedule not found.');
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

  private async loadValidatedActorForReport(
    userId: string | null,
    target: {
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
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });
    if (!user || !user.role.systemRole) return null;
    const sysRole = user.role.systemRole as SystemRole;
    if (sysRole === SystemRole.FIELD_AGENT || sysRole === SystemRole.SUPER_ADMIN) return null;
    if (!user.organization || !user.organization.isActive) {
      return null;
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      organizationId: user.organizationId,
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
      role: sysRole,
      platform: 'web',
      permissions: user.role.permissions.map((rp) => rp.permission.code as PermissionCode),
    };
    const allowed = await this.isActorAuthorizedForReport(authUser, {
      ...target,
      requestedByUserId: user.id,
    });
    return allowed ? authUser : null;
  }

  private async enqueueJob(
    payload: ReportQueueJobPayload,
    jobId: string,
    scope?: RlsExecutionScope,
  ): Promise<string | null> {
    const workerScope = scope ?? { userId: payload.actorUserId, role: 'SYSTEM_SCHEDULER' };
    if (!this.reportQueue) {
      if (process.env.NODE_ENV === 'test') return jobId;
      await withPrismaRls(this.prisma, workerScope, (db) =>
        db.intelligenceReport.update({
          where: { id: payload.reportId },
          data: {
            generationStatus: IntelligenceReportStatus.FAILED,
            errorCode: 'AI_QUEUE_UNAVAILABLE',
            errorMessage: 'Report generation queue is not initialized.',
          },
        }),
      );
      throw new ServiceUnavailableException('Report generation queue is unavailable.');
    }

    try {
      const job = await this.reportQueue.add('generate-intelligence-report', payload, {
        jobId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: { count: 200, age: 86400 },
        removeOnFail: { count: 500 },
      });
      return job.id ?? jobId;
    } catch (err) {
      if (process.env.NODE_ENV === 'test' && process.env.AI_REDIS_TEST_REAL !== 'true') {
        return jobId;
      }
      await withPrismaRls(this.prisma, workerScope, (db) =>
        db.intelligenceReport.update({
          where: { id: payload.reportId },
          data: {
            generationStatus: IntelligenceReportStatus.FAILED,
            errorCode: 'AI_QUEUE_UNAVAILABLE',
            errorMessage: (err as Error).message,
          },
        }),
      );
      throw new ServiceUnavailableException(`Report queue unavailable: ${(err as Error).message}`);
    }
  }

  private containsDisallowedReportLanguage(text: string): boolean {
    const matches = text.matchAll(new RegExp(DISALLOWED_REPORT_LANGUAGE.source, 'gi'));
    for (const match of matches) {
      const idx = match.index ?? 0;
      const prefix = text.slice(Math.max(0, idx - 36), idx).toLowerCase();
      if (/\b(?:not|never|without|no|avoid|neither|nor)\b/.test(prefix)) {
        continue;
      }
      return true;
    }
    return false;
  }

  private async syncScheduleStatus(
    scheduleId: string | null,
    status: IntelligenceReportStatus,
    scope: RlsExecutionScope,
  ): Promise<void> {
    if (!scheduleId) return;
    await withPrismaRls(this.prisma, scope, (db) =>
      db.intelligenceReportSchedule.updateMany({
        where: { id: scheduleId },
        data: { lastRunAt: new Date(), lastStatus: status },
      }),
    );
  }

  private formatInitialTitle(
    reportType: IntelligenceReportType | string,
    scopeLabel: string,
    startKey: string,
    endKey: string,
  ): string {
    return `${reportType.replace(/_/g, ' ')} — ${scopeLabel} (${startKey} to ${endKey})`.slice(
      0,
      200,
    );
  }

  private toFileRecord(file: {
    id: string;
    reportId: string;
    format: IntelligenceReportFormat;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    checksum: string;
    generationStatus: IntelligenceReportStatus;
    errorMessage: string | null;
    expiresAt: Date | null;
    createdAt: Date;
  }): IntelligenceReportFileRecord {
    return {
      id: file.id,
      reportId: file.reportId,
      format: file.format,
      fileName: file.fileName,
      mimeType: file.mimeType,
      fileSizeBytes: file.fileSizeBytes,
      checksum: file.checksum,
      generationStatus: file.generationStatus,
      errorMessage: file.errorMessage,
      expiresAt: file.expiresAt ? file.expiresAt.toISOString() : null,
      createdAt: file.createdAt.toISOString(),
    };
  }

  private toReportSummaryRecord(row: {
    id: string;
    reportType: IntelligenceReportType;
    generationMode: AIBriefingGenerationMode;
    scopeType: AIBriefingScopeType;
    cadence: AIBriefingType;
    organizationId: string | null;
    organization?: { name: string } | null;
    teamId: string | null;
    team?: { name: string } | null;
    requestedByUserId: string | null;
    title: string;
    periodStartKey: string;
    periodEndKey: string;
    isPartialPeriod: boolean;
    timezone: string;
    generationStatus: IntelligenceReportStatus;
    isSystemFallback: boolean;
    provider: string | null;
    model: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    generatedAt: Date | null;
    expiresAt: Date | null;
    createdAt: Date;
    files?: Array<{
      id: string;
      reportId: string;
      format: IntelligenceReportFormat;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      checksum: string;
      generationStatus: IntelligenceReportStatus;
      errorMessage: string | null;
      expiresAt: Date | null;
      createdAt: Date;
    }>;
  }): IntelligenceReportSummaryRecord {
    const files = (row.files ?? []).map((f) => this.toFileRecord(f));
    const availableFormats = Array.from(
      new Set(
        files
          .filter((f) => f.generationStatus === IntelligenceReportStatus.COMPLETED)
          .map((f) => f.format),
      ),
    );
    return {
      id: row.id,
      reportType: row.reportType,
      generationMode: row.generationMode,
      scopeType: row.scopeType,
      cadence: row.cadence,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      requestedByUserId: row.requestedByUserId,
      title: row.title,
      periodStartKey: row.periodStartKey,
      periodEndKey: row.periodEndKey,
      isPartialPeriod: row.isPartialPeriod,
      timezone: row.timezone,
      generationStatus: row.generationStatus,
      isSystemFallback: row.isSystemFallback,
      provider: row.provider,
      model: row.model,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      availableFormats,
      files,
    };
  }

  private toReportRecord(row: {
    id: string;
    reportType: IntelligenceReportType;
    generationMode: AIBriefingGenerationMode;
    scopeType: AIBriefingScopeType;
    cadence: AIBriefingType;
    organizationId: string | null;
    organization?: { name: string } | null;
    teamId: string | null;
    team?: { name: string } | null;
    requestedByUserId: string | null;
    requestedByUser?: { firstName: string; lastName: string } | null;
    title: string;
    periodStartKey: string;
    periodEndKey: string;
    isPartialPeriod: boolean;
    timezone: string;
    filters: Prisma.JsonValue | null;
    reportSnapshot: Prisma.JsonValue | null;
    narrativeContent: Prisma.JsonValue | null;
    dataSources: Prisma.JsonValue | null;
    limitations: Prisma.JsonValue | null;
    generationStatus: IntelligenceReportStatus;
    isSystemFallback: boolean;
    jobId: string | null;
    provider: string | null;
    model: string | null;
    tokenUsage: Prisma.JsonValue | null;
    latencyMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    generatedAt: Date | null;
    expiresAt: Date | null;
    createdAt: Date;
    files?: Array<{
      id: string;
      reportId: string;
      format: IntelligenceReportFormat;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      checksum: string;
      generationStatus: IntelligenceReportStatus;
      errorMessage: string | null;
      expiresAt: Date | null;
      createdAt: Date;
    }>;
  }): IntelligenceReportRecord {
    return {
      id: row.id,
      reportType: row.reportType,
      generationMode: row.generationMode,
      scopeType: row.scopeType,
      cadence: row.cadence,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      requestedByUserId: row.requestedByUserId,
      requestedByName: row.requestedByUser
        ? [row.requestedByUser.firstName, row.requestedByUser.lastName].filter(Boolean).join(' ') || null
        : null,
      title: row.title,
      periodStartKey: row.periodStartKey,
      periodEndKey: row.periodEndKey,
      isPartialPeriod: row.isPartialPeriod,
      timezone: row.timezone,
      filters: (row.filters as Record<string, unknown>) ?? null,
      reportSnapshot: (row.reportSnapshot as Record<string, unknown>) ?? null,
      narrativeContent: (row.narrativeContent as unknown as IntelligenceReportNarrative) ?? null,
      dataSources: Array.isArray(row.dataSources)
        ? (row.dataSources as unknown as AIBriefingDataSourceMeta[])
        : [],
      limitations: Array.isArray(row.limitations) ? (row.limitations as string[]) : [],
      generationStatus: row.generationStatus,
      isSystemFallback: row.isSystemFallback,
      jobId: row.jobId,
      provider: row.provider,
      model: row.model,
      tokenUsage: (row.tokenUsage as IntelligenceReportRecord['tokenUsage']) ?? null,
      latencyMs: row.latencyMs,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      files: (row.files ?? []).map((f) => this.toFileRecord(f)),
    };
  }

  private toScheduleRecord(row: {
    id: string;
    ownerUserId: string;
    organizationId: string | null;
    organization?: { name: string } | null;
    teamId: string | null;
    team?: { name: string } | null;
    scopeType: AIBriefingScopeType;
    reportType: IntelligenceReportType;
    frequency: AIBriefingType;
    formats: Prisma.JsonValue;
    timezone: string;
    scheduledLocalTime: string;
    scheduledWeekday: number | null;
    scheduledMonthDay: number | null;
    enabled: boolean;
    nextRunAt: Date | null;
    lastRunAt: Date | null;
    lastStatus: IntelligenceReportStatus | null;
    createdAt: Date;
  }): IntelligenceReportScheduleRecord {
    return {
      id: row.id,
      ownerUserId: row.ownerUserId,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      scopeType: row.scopeType,
      reportType: row.reportType,
      frequency: row.frequency as 'DAILY' | 'WEEKLY' | 'MONTHLY',
      formats: Array.isArray(row.formats)
        ? (row.formats as IntelligenceReportFormat[])
        : ['PDF'],
      timezone: row.timezone,
      scheduledLocalTime: row.scheduledLocalTime,
      scheduledWeekday: row.scheduledWeekday,
      scheduledMonthDay: row.scheduledMonthDay,
      enabled: row.enabled,
      nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
      lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
      lastStatus: row.lastStatus,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
