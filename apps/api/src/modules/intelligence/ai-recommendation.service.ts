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
  Prisma,
  RecommendationCategory,
  RecommendationExplanationStatus,
  RecommendationPriority,
  RecommendationRunStatus,
  RecommendationRunTriggerType,
  RecommendationStatus,
} from '@prisma/client';
import {
  AuthenticatedUser,
  OperationalRecommendationRecord,
  PaginatedResult,
  RecommendationAIExplanation,
  RecommendationGenerationRunRecord,
  RecommendationGenerationSource,
  RecommendationMetricReference,
  RecommendationOverviewStats,
  RecommendationReviewEventRecord,
  RecommendationRuleMetadataSummary,
  SystemRole,
} from '@tracemind/shared-types';
import type { Queue } from 'bullmq';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { RedisService } from '@/common/redis/redis.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls, type RlsExecutionScope } from '@/database/rls.util';
import {
  formatDateKeyInTimezone,
  localBoundaryToUtc,
  sanitizeTimezone,
} from '../analytics/analytics-date.util';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import {
  RECOMMENDATION_RULE_DEFINITIONS,
  type RecommendationRuleDefinition,
} from './recommendation-rule-registry';
import {
  RecommendationCandidate,
  RecommendationEngineService,
} from './recommendation-engine.service';
import {
  EnhanceRecommendationDto,
  ListRecommendationsQueryDto,
  RecommendationOverviewQueryDto,
  TriggerRecommendationGenerationDto,
  UpdateRecommendationStatusDto,
} from './dto/recommendations.dto';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import { IntelligenceClient } from './intelligence.client';

export interface RecommendationJobPayload {
  runId: string;
  organizationId: string;
  triggerType: 'SCHEDULED' | 'MANUAL' | 'POST_ANOMALY';
  requestedByUserId?: string | null;
}

const ALLOWED_REC_TRANSITIONS: Record<RecommendationStatus, readonly RecommendationStatus[]> = {
  OPEN: ['ACKNOWLEDGED', 'IN_PROGRESS', 'IMPLEMENTED', 'DISMISSED', 'EXPIRED'],
  ACKNOWLEDGED: ['IN_PROGRESS', 'IMPLEMENTED', 'DISMISSED', 'OPEN', 'EXPIRED'],
  IN_PROGRESS: ['IMPLEMENTED', 'DISMISSED', 'OPEN', 'EXPIRED'],
  IMPLEMENTED: ['OPEN'],
  DISMISSED: ['OPEN'],
  EXPIRED: ['OPEN'],
};

const DISALLOWED_REC_LANGUAGE =
  /\b(?:terminat(?:e|ion|ing)|fire[d]?|salary|compensation|pay\s*cut|bonus\s*cut|disciplin(?:e|ary)|punish|fraud(?:ulent)?|dishonest(?:y)?|theft|steal(?:ing)?|guarantee[sd]?)\b/i;

const RULE_DEF_MAP = new Map<string, RecommendationRuleDefinition>(
  RECOMMENDATION_RULE_DEFINITIONS.map((def) => [def.ruleCode, def]),
);

function toRuleSummary(def: RecommendationRuleDefinition): RecommendationRuleMetadataSummary {
  return {
    ruleCode: def.ruleCode,
    ruleVersion: def.ruleVersion,
    category: def.category,
    name: def.name,
    description: def.description,
    requiredEvidence: def.requiredEvidence,
    eligibilitySummary: def.eligibilitySummary,
    priorityCriteria: def.priorityCriteria,
    supportedEntities: [...def.supportedEntities],
    suggestedActionType: def.suggestedActionType,
    minimumSampleSize: def.minimumSampleSize,
    defaultTtlDays: def.defaultTtlDays,
    linkedAnomalyRules: [...def.linkedAnomalyRules],
  };
}

@Injectable()
export class AIRecommendationService {
  private readonly logger = new Logger(AIRecommendationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly engine: RecommendationEngineService,
    private readonly intelligenceClient: IntelligenceClient,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectQueue(TRACEMIND_QUEUES.RECOMMENDATION_GENERATION)
    private readonly recommendationQueue?: Queue<RecommendationJobPayload>,
    @Optional()
    private readonly usageQuota?: AIUsageQuotaService,
  ) {}

  // ==========================================================================
  // QUERY & OVERVIEW APIs
  // ==========================================================================

  async listRuleDefinitions(
    actor: AuthenticatedUser,
  ): Promise<RecommendationRuleMetadataSummary[]> {
    this.ensureWebActor(actor);
    return RECOMMENDATION_RULE_DEFINITIONS.map(toRuleSummary);
  }

  async getOverview(
    actor: AuthenticatedUser,
    query: RecommendationOverviewQueryDto,
  ): Promise<RecommendationOverviewStats> {
    this.ensureWebActor(actor);
    const { where, timezone, targetOrgId, teamIdsScope, startDateKey, endDateKey } =
      await this.buildScopedWhere(actor, {
        organizationId: query.organizationId,
        teamId: query.teamId,
        employeeId: query.employeeId,
        ruleCode: query.ruleCode,
        category: query.category as RecommendationCategory | undefined,
        priority: query.priority as RecommendationPriority | undefined,
        status: query.status as RecommendationStatus | undefined,
        source: query.source,
        startDate: query.startDate,
        endDate: query.endDate,
        search: query.search,
      });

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
          return JSON.parse(cached) as RecommendationOverviewStats;
        }
      } catch {
        // Ignore non-critical cache read failures
      }
    }

    const todayKey = formatDateKeyInTimezone(new Date(), timezone);
    const effectiveEndKey = endDateKey ?? todayKey;
    const effectiveStartKey =
      startDateKey ?? this.addDaysToKey(effectiveEndKey, -(days - 1));
    const trendDayKeys = this.buildBoundedTrendKeys(effectiveStartKey, effectiveEndKey, 90);
    const trendStartKey = trendDayKeys[0] ?? effectiveStartKey;

    const rows = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.operationalRecommendation.findMany({
        where,
        select: {
          category: true,
          priority: true,
          status: true,
          sourceAnomalyId: true,
          lastEvaluatedAt: true,
        },
      }),
    );

    const byCat = new Map<RecommendationCategory, number>([
      ['ATTENDANCE', 0],
      ['VISITS', 0],
      ['ASSIGNMENTS', 0],
      ['CUSTOMERS', 0],
      ['WORKFORCE', 0],
    ]);
    const byPri = new Map<RecommendationPriority, number>([
      ['LOW', 0],
      ['MEDIUM', 0],
      ['HIGH', 0],
    ]);
    const byStatusMap = new Map<RecommendationStatus, number>([
      ['OPEN', 0],
      ['ACKNOWLEDGED', 0],
      ['IN_PROGRESS', 0],
      ['IMPLEMENTED', 0],
      ['DISMISSED', 0],
      ['EXPIRED', 0],
    ]);
    const bySourceMap = new Map<RecommendationGenerationSource, number>([
      ['ANOMALY_LINKED', 0],
      ['DIRECT_OPERATIONAL', 0],
    ]);
    const trendMap = new Map<string, { date: string; count: number; highPriority: number }>();
    for (const dk of trendDayKeys) {
      trendMap.set(dk, { date: dk, count: 0, highPriority: 0 });
    }

    let openCount = 0;
    let acknowledgedCount = 0;
    let inProgressCount = 0;
    let implementedCount = 0;
    let dismissedCount = 0;
    let expiredCount = 0;
    let highPriorityOpenCount = 0;
    let highPriorityCount = 0;

    for (const r of rows) {
      byCat.set(r.category, (byCat.get(r.category) ?? 0) + 1);
      byPri.set(r.priority, (byPri.get(r.priority) ?? 0) + 1);
      byStatusMap.set(r.status, (byStatusMap.get(r.status) ?? 0) + 1);
      const src: RecommendationGenerationSource = r.sourceAnomalyId
        ? 'ANOMALY_LINKED'
        : 'DIRECT_OPERATIONAL';
      bySourceMap.set(src, (bySourceMap.get(src) ?? 0) + 1);
      if (r.priority === 'HIGH') highPriorityCount += 1;

      if (r.status === 'OPEN') {
        openCount += 1;
        if (r.priority === 'HIGH') highPriorityOpenCount += 1;
      } else if (r.status === 'ACKNOWLEDGED') {
        acknowledgedCount += 1;
        if (r.priority === 'HIGH') highPriorityOpenCount += 1;
      } else if (r.status === 'IN_PROGRESS') {
        inProgressCount += 1;
        if (r.priority === 'HIGH') highPriorityOpenCount += 1;
      } else if (r.status === 'IMPLEMENTED') {
        implementedCount += 1;
      } else if (r.status === 'DISMISSED') {
        dismissedCount += 1;
      } else if (r.status === 'EXPIRED') {
        expiredCount += 1;
      }

      const dk = formatDateKeyInTimezone(r.lastEvaluatedAt, timezone);
      if (dk >= trendStartKey && dk <= effectiveEndKey) {
        const bucket = trendMap.get(dk);
        if (bucket) {
          bucket.count += 1;
          if (r.priority === 'HIGH') bucket.highPriority += 1;
        }
      }
    }

    const result: RecommendationOverviewStats = {
      totalRecommendations: rows.length,
      openCount,
      acknowledgedCount,
      inProgressCount,
      implementedCount,
      dismissedCount,
      expiredCount,
      highPriorityOpenCount,
      highPriorityCount,
      timezone,
      periodStart: effectiveStartKey,
      periodEnd: effectiveEndKey,
      byCategory: Array.from(byCat.entries()).map(([category, count]) => ({ category, count })),
      byPriority: Array.from(byPri.entries()).map(([priority, count]) => ({ priority, count })),
      byStatus: Array.from(byStatusMap.entries()).map(([status, count]) => ({ status, count })),
      bySource: Array.from(bySourceMap.entries()).map(([source, count]) => ({ source, count })),
      recentTrend: Array.from(trendMap.values()),
    };

    if (cacheKey) {
      try {
        await this.redisService.setFlag(cacheKey, JSON.stringify(result), 30);
      } catch {
        // Ignore non-critical cache write failures
      }
    }

    return result;
  }

  async listRecommendations(
    actor: AuthenticatedUser,
    query: ListRecommendationsQueryDto,
  ): Promise<PaginatedResult<OperationalRecommendationRecord>> {
    this.ensureWebActor(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const { where } = await this.buildScopedWhere(actor, {
      organizationId: query.organizationId,
      teamId: query.teamId,
      employeeId: query.employeeId,
      ruleCode: query.ruleCode,
      category: query.category as RecommendationCategory | undefined,
      priority: query.priority as RecommendationPriority | undefined,
      status: query.status as RecommendationStatus | undefined,
      source: query.source,
      startDate: query.startDate,
      endDate: query.endDate,
      search: query.search,
    });

    const sortDir = query.sortOrder ?? 'desc';
    const orderBy: Prisma.OperationalRecommendationOrderByWithRelationInput[] =
      query.sortBy === 'priority'
        ? [{ priority: sortDir }, { lastEvaluatedAt: 'desc' }, { id: 'desc' }]
        : query.sortBy === 'firstGeneratedAt'
          ? [{ firstGeneratedAt: sortDir }, { createdAt: 'desc' }, { id: 'desc' }]
          : [{ lastEvaluatedAt: sortDir }, { createdAt: 'desc' }, { id: 'desc' }];

    const [items, total] = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      Promise.all([
        db.operationalRecommendation.findMany({
          where,
          skip,
          take: limit,
          orderBy,
          select: {
            id: true,
            organizationId: true,
            teamId: true,
            employeeId: true,
            customerId: true,
            sourceAnomalyId: true,
            ruleCode: true,
            ruleVersion: true,
            category: true,
            priority: true,
            status: true,
            title: true,
            summary: true,
            evidenceVersion: true,
            reportingPeriodStart: true,
            reportingPeriodEnd: true,
            explanationStatus: true,
            firstGeneratedAt: true,
            lastEvaluatedAt: true,
            expiresAt: true,
            reviewedByUserId: true,
            reviewedAt: true,
            implementedAt: true,
            createdAt: true,
            updatedAt: true,
            organization: { select: { name: true } },
            team: { select: { name: true } },
            employee: { select: { firstName: true, lastName: true } },
            customer: { select: { name: true } },
            sourceAnomaly: { select: { title: true, severity: true, status: true, ruleCode: true } },
            reviewedByUser: { select: { firstName: true, lastName: true } },
          },
        }),
        db.operationalRecommendation.count({ where }),
      ]),
    );

    return {
      items: items.map((r) => this.toListRecord(r)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getRecommendation(
    actor: AuthenticatedUser,
    id: string,
  ): Promise<OperationalRecommendationRecord> {
    const row = await this.findAuthorizedRecommendation(actor, id);
    return this.toRecord(row);
  }

  async getRecommendationHistory(
    actor: AuthenticatedUser,
    id: string,
  ): Promise<RecommendationReviewEventRecord[]> {
    const row = await this.findAuthorizedRecommendation(actor, id);
    const events = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.recommendationReviewEvent.findMany({
        where: { recommendationId: row.id },
        orderBy: { createdAt: 'desc' },
        include: { actorUser: { select: { firstName: true, lastName: true } } },
      }),
    );
    return events.map((ev) => ({
      id: ev.id,
      recommendationId: ev.recommendationId,
      actorUserId: ev.actorUserId,
      actorName: ev.actorUser ? `${ev.actorUser.firstName} ${ev.actorUser.lastName}` : 'System',
      previousStatus: ev.previousStatus,
      newStatus: ev.newStatus,
      notes: ev.notes,
      createdAt: ev.createdAt.toISOString(),
    }));
  }

  // ==========================================================================
  // LIFECYCLE WORKFLOW (Advisory confirmation only; never mutates operations)
  // ==========================================================================

  async updateRecommendationStatus(params: {
    actor: AuthenticatedUser;
    recommendationId: string;
    dto: UpdateRecommendationStatusDto;
  }): Promise<OperationalRecommendationRecord> {
    const { actor, recommendationId, dto } = params;
    const existing = await this.findAuthorizedRecommendation(actor, recommendationId);
    const nextStatus = dto.status as RecommendationStatus;
    const notes = dto.notes?.trim() || null;

    if (actor.role === SystemRole.TEAM_LEADER && !existing.teamId) {
      throw new ForbiddenException(
        'Team Leaders can only review recommendations scoped to their assigned teams.',
      );
    }

    if (existing.status === nextStatus) {
      throw new BadRequestException(`Recommendation is already in ${nextStatus} status.`);
    }

    if (dto.expectedStatus && existing.status !== dto.expectedStatus) {
      throw new ConflictException(
        `Recommendation status changed concurrently (${existing.status}). Refresh to inspect the latest state.`,
      );
    }

    const allowedNext = ALLOWED_REC_TRANSITIONS[existing.status] ?? [];
    if (!allowedNext.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid recommendation transition from ${existing.status} to ${nextStatus}.`,
      );
    }

    const requiresNotes =
      nextStatus === 'IMPLEMENTED' ||
      nextStatus === 'DISMISSED' ||
      (nextStatus === 'OPEN' &&
        (existing.status === 'IMPLEMENTED' ||
          existing.status === 'DISMISSED' ||
          existing.status === 'EXPIRED'));
    if (requiresNotes && (!notes || notes.length < 5)) {
      throw new BadRequestException(
        `Meaningful notes (at least 5 characters) are required when setting status to ${nextStatus}.`,
      );
    }

    const now = new Date();
    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), async (tx) => {
      const guard = await tx.operationalRecommendation.updateMany({
        where: { id: existing.id, status: existing.status },
        data: {
          status: nextStatus,
          reviewedByUserId: actor.id,
          reviewedAt: now,
          ...(nextStatus === 'IMPLEMENTED'
            ? { implementedAt: now }
            : nextStatus === 'OPEN'
              ? { implementedAt: null }
              : {}),
        },
      });
      if (guard.count !== 1) {
        throw new ConflictException(
          'Recommendation status was updated by another reviewer. Refresh and retry.',
        );
      }

      const saved = await tx.operationalRecommendation.findFirstOrThrow({
        where: { id: existing.id },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          employee: { select: { firstName: true, lastName: true } },
          customer: { select: { name: true } },
          sourceAnomaly: { select: { title: true, severity: true, status: true, ruleCode: true } },
          reviewedByUser: { select: { firstName: true, lastName: true } },
        },
      });

      await tx.recommendationReviewEvent.create({
        data: {
          recommendationId: existing.id,
          actorUserId: actor.id,
          previousStatus: existing.status,
          newStatus: nextStatus,
          notes,
        },
      });

      return saved;
    });

    await this.auditService.record({
      organizationId: existing.organizationId,
      actorId: actor.id,
      action: 'RECOMMENDATION_STATUS_UPDATED',
      resourceType: 'operational_recommendation',
      resourceId: existing.id,
      beforeState: { status: existing.status },
      afterState: { status: nextStatus, notes },
    });

    await this.bumpOrgRecommendationCacheVersion(existing.organizationId);

    return this.toRecord(updated);
  }

  // ==========================================================================
  // ON-DEMAND AI NARRATIVE ENHANCEMENT & DISCUSS WITH AI
  // ==========================================================================

  async enhanceRecommendation(params: {
    actor: AuthenticatedUser;
    recommendationId: string;
    dto: EnhanceRecommendationDto;
    requestId: string;
  }): Promise<OperationalRecommendationRecord> {
    const { actor, recommendationId, dto, requestId } = params;
    const rec = await this.findAuthorizedRecommendation(actor, recommendationId);

    // Cache AI enhancement per evidenceVersion unless explicitly regenerated
    if (
      !dto.forceRegenerate &&
      rec.explanationStatus === RecommendationExplanationStatus.COMPLETED &&
      rec.aiExplanation
    ) {
      return this.toRecord(rec);
    }

    const limit = this.configService.get<number>(
      'intelligence.recommendationEnhanceRateLimitPerHour',
      30,
    );
    const count = await this.redisService.incrementWithTtl(
      `ai:rec:enhance:${actor.id}`,
      3600,
    );
    if (count > limit) {
      throw new HttpException(
        {
          code: 'RECOMMENDATION_ENHANCE_RATE_LIMITED',
          message: 'Hourly recommendation AI enhancement limit reached.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const scopeLabel =
      (rec.employee ? `${rec.employee.firstName} ${rec.employee.lastName}` : null) ??
      rec.customer?.name ??
      rec.team?.name ??
      rec.organization?.name ??
      'Organization Scope';

    const evidenceObj =
      rec.evidence && typeof rec.evidence === 'object' && !Array.isArray(rec.evidence)
        ? (rec.evidence as Record<string, unknown>)
        : {};
    const metricRefs = Array.isArray(evidenceObj.metricReferences)
      ? (evidenceObj.metricReferences as RecommendationMetricReference[])
      : [];
    const suggestedActions = Array.isArray(rec.suggestedActions)
      ? (rec.suggestedActions as string[])
      : [];
    const limitations = Array.isArray(rec.limitations) ? (rec.limitations as string[]) : [];

    const aiEnabled = this.configService.get<boolean>('intelligence.enabled', false);
    let enhancement: RecommendationAIExplanation;
    let explanationStatus: RecommendationExplanationStatus;

    if (!aiEnabled) {
      enhancement = this.buildFallbackExplanation(rec, metricRefs, suggestedActions, limitations, 'AI disabled');
      explanationStatus = RecommendationExplanationStatus.SYSTEM_FALLBACK;
    } else {
      await this.usageQuota?.enforceTokenQuota(rec.organizationId);
      const res = await this.intelligenceClient.enhanceRecommendation({
        correlationId: requestId,
        ruleCode: rec.ruleCode,
        ruleVersion: rec.ruleVersion,
        category: rec.category,
        priority: rec.priority,
        title: rec.title,
        summary: rec.summary,
        scopeLabel,
        reportingPeriodStart: rec.reportingPeriodStart.toISOString().slice(0, 10),
        reportingPeriodEnd: rec.reportingPeriodEnd.toISOString().slice(0, 10),
        metricReferences: metricRefs as unknown as Array<Record<string, unknown>>,
        suggestedActions,
        limitations,
      });

      if (!res.ok || !res.data?.enhancement) {
        enhancement = this.buildFallbackExplanation(
          rec,
          metricRefs,
          suggestedActions,
          limitations,
          res.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
        );
        explanationStatus = RecommendationExplanationStatus.SYSTEM_FALLBACK;
        await this.usageQuota?.recordUsage({
          organizationId: rec.organizationId,
          userId: actor.id,
          requestId,
          feature: 'RECOMMENDATION_ENHANCEMENT',
          provider: 'system-deterministic',
          status: 'FALLBACK',
          latencyMs: res.latencyMs,
          isFallback: true,
          errorCode: res.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
        });
      } else {
        const enh = res.data.enhancement;
        const combined = [
          enh.explanation,
          enh.whyRelevant,
          ...enh.evidenceReferences,
          ...enh.suggestedReviewSteps,
          ...enh.limitations,
        ].join(' ');

        const invalidNumbers = this.findUnboundNumbers(
          combined,
          metricRefs,
          rec.reportingPeriodStart,
          rec.reportingPeriodEnd,
          `${rec.title} ${rec.summary}`,
        );

        const hasDisallowedLanguage = this.containsDisallowedRecommendationLanguage(combined);
        if (hasDisallowedLanguage || invalidNumbers.length > 0) {
          this.logger.warn(
            `Recommendation AI enhancement rejected by guardrail (${invalidNumbers.length} unbound numbers, disallowedLanguage=${hasDisallowedLanguage})`,
          );
          enhancement = this.buildFallbackExplanation(
            rec,
            metricRefs,
            suggestedActions,
            limitations,
            'Guardrail verified deterministic text',
          );
          explanationStatus = RecommendationExplanationStatus.SYSTEM_FALLBACK;
          await this.usageQuota?.recordUsage({
            organizationId: rec.organizationId,
            userId: actor.id,
            requestId,
            feature: 'RECOMMENDATION_ENHANCEMENT',
            provider: 'system-deterministic',
            model: res.data.model ?? null,
            status: 'FALLBACK',
            inputTokens: res.data.usage?.promptTokens ?? null,
            outputTokens: res.data.usage?.completionTokens ?? null,
            totalTokens: res.data.usage?.totalTokens ?? null,
            latencyMs: res.latencyMs,
            isFallback: true,
            errorCode: 'RECOMMENDATION_GUARDRAIL_FALLBACK',
          });
        } else {
          enhancement = {
            explanation: enh.explanation,
            whyRelevant: enh.whyRelevant,
            evidenceReferences: enh.evidenceReferences.slice(0, 6),
            suggestedReviewSteps: enh.suggestedReviewSteps.slice(0, 5),
            limitations: (enh.limitations.length > 0 ? enh.limitations : limitations).slice(0, 5),
            isSystemFallback: false,
            provider: res.data.provider || 'gemini',
            model: res.data.model ?? null,
            generatedAt: new Date().toISOString(),
          };
          explanationStatus = RecommendationExplanationStatus.COMPLETED;
          await this.usageQuota?.recordUsage({
            organizationId: rec.organizationId,
            userId: actor.id,
            requestId,
            feature: 'RECOMMENDATION_ENHANCEMENT',
            provider: res.data.provider || 'gemini',
            model: res.data.model ?? null,
            status: 'SUCCEEDED',
            inputTokens: res.data.usage?.promptTokens ?? null,
            outputTokens: res.data.usage?.completionTokens ?? null,
            totalTokens: res.data.usage?.totalTokens ?? null,
            latencyMs: res.latencyMs,
          });
        }
      }
    }

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.operationalRecommendation.update({
        where: { id: rec.id },
        data: {
          aiExplanation: enhancement as unknown as Prisma.InputJsonValue,
          explanationStatus,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          employee: { select: { firstName: true, lastName: true } },
          customer: { select: { name: true } },
          sourceAnomaly: { select: { title: true, severity: true, status: true, ruleCode: true } },
          reviewedByUser: { select: { firstName: true, lastName: true } },
        },
      }),
    );

    await this.auditService.record({
      organizationId: rec.organizationId,
      actorId: actor.id,
      action: 'RECOMMENDATION_AI_ENHANCED',
      resourceType: 'operational_recommendation',
      resourceId: rec.id,
      afterState: { explanationStatus, provider: enhancement.provider },
    });

    await this.bumpOrgRecommendationCacheVersion(rec.organizationId);

    return this.toRecord(updated);
  }

  async createDiscussionConversation(
    actor: AuthenticatedUser,
    recommendationId: string,
  ): Promise<{ conversationId: string; title: string; reused: boolean }> {
    const rec = await this.findAuthorizedRecommendation(actor, recommendationId);
    const title = `Review Recommendation: ${rec.title}`.slice(0, 160);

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
      startDate: rec.reportingPeriodStart.toISOString().slice(0, 10),
      endDate: rec.reportingPeriodEnd.toISOString().slice(0, 10),
      organizationId: rec.organizationId,
      ...(rec.teamId ? { teamId: rec.teamId } : {}),
      ...(rec.employeeId ? { employeeId: rec.employeeId } : {}),
    };

    const evObj =
      rec.evidence && typeof rec.evidence === 'object' && !Array.isArray(rec.evidence)
        ? (rec.evidence as Record<string, unknown>)
        : {};
    const metricRefs = Array.isArray(evObj.metricReferences)
      ? (evObj.metricReferences as RecommendationMetricReference[]).slice(0, 3)
      : [];
    const metricLine =
      metricRefs.length > 0
        ? `Metrics: ${metricRefs
            .map(
              (m) =>
                `${m.label}=${m.observedValue} ${m.unit}${
                  m.baselineOrThreshold !== null ? ` (baseline/threshold ${m.baselineOrThreshold})` : ''
                }`,
            )
            .join('; ')}`
        : null;
    const anomalyLine = rec.sourceAnomalyId
      ? `Linked Anomaly: ${rec.sourceAnomaly?.title ?? rec.sourceAnomalyId} (${rec.sourceAnomaly?.severity ?? 'MEDIUM'}, ${rec.sourceAnomaly?.status ?? 'OPEN'})`
      : 'Source: Direct operational pattern (no single linked anomaly)';

    const summarySnippet = [
      `Reference Recommendation (${rec.id}): ${rec.title}`,
      `Rule: ${rec.ruleCode} (v${rec.ruleVersion}) | Category: ${rec.category} | Priority: ${rec.priority} | Status: ${rec.status}`,
      anomalyLine,
      metricLine,
      `Summary: ${rec.summary.slice(0, 420)}`,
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
          summaryText: summarySnippet,
        },
      }),
    );

    return { conversationId: conv.id, title: conv.title, reused: false };
  }

  // ==========================================================================
  // SCHEDULING, MANUAL TRIGGER & BACKGROUND WORKER EXECUTION
  // ==========================================================================

  async triggerManualGeneration(params: {
    actor: AuthenticatedUser;
    dto: TriggerRecommendationGenerationDto;
  }): Promise<{ runs: RecommendationGenerationRunRecord[]; queuedCount: number }> {
    const { actor, dto } = params;
    this.ensureWebActor(actor);

    if (actor.role !== SystemRole.SUPER_ADMIN && actor.role !== SystemRole.ORGANIZATION_ADMIN) {
      throw new ForbiddenException(
        'Only Organization Admins or Super Admins can trigger manual recommendation generation.',
      );
    }

    const limit = this.configService.get<number>(
      'intelligence.recommendationManualRateLimitPerHour',
      12,
    );
    const rate = await this.redisService.incrementWithTtl(
      `ai:rec:manual:${actor.id}`,
      3600,
    );
    if (rate > limit) {
      throw new HttpException(
        {
          code: 'RECOMMENDATION_RUN_RATE_LIMITED',
          message: 'Hourly manual recommendation generation limit reached.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const orgIds = await this.resolveTargetOrgIds(actor, dto.organizationId);
    const runs: RecommendationGenerationRunRecord[] = [];

    for (const orgId of orgIds) {
      const created = await withPrismaRls(this.prisma, this.rlsScope(actor, orgId), (db) =>
        db.recommendationGenerationRun.create({
          data: {
            organizationId: orgId,
            triggerType: RecommendationRunTriggerType.MANUAL,
            status: RecommendationRunStatus.QUEUED,
          },
          include: { organization: { select: { name: true } } },
        }),
      );
      await this.enqueueRunJob(
        {
          runId: created.id,
          organizationId: orgId,
          triggerType: 'MANUAL',
          requestedByUserId: actor.id,
        },
        `rec-run-${created.id}`,
      );
      runs.push(this.toRunRecord(created));
    }

    await this.auditService.record({
      organizationId: orgIds.length === 1 ? orgIds[0]! : null,
      actorId: actor.id,
      action: 'RECOMMENDATION_GENERATION_TRIGGERED',
      resourceType: 'recommendation_generation_run',
      resourceId: runs[0]?.id ?? null,
      afterState: { orgCount: orgIds.length },
    });

    return { runs, queuedCount: runs.length };
  }

  async listGenerationRuns(
    actor: AuthenticatedUser,
    organizationId?: string,
  ): Promise<RecommendationGenerationRunRecord[]> {
    this.ensureWebActor(actor);
    const targetOrgId =
      actor.role === SystemRole.SUPER_ADMIN
        ? organizationId
        : this.scopeService.requireOrganizationId(actor);

    const rows = await withPrismaRls(this.prisma, this.rlsScope(actor, targetOrgId), (db) =>
      db.recommendationGenerationRun.findMany({
        where: targetOrgId ? { organizationId: targetOrgId } : {},
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { organization: { select: { name: true } } },
      }),
    );

    return rows.map((r) => this.toRunRecord(r));
  }

  /**
   * Non-recursive post-anomaly hook: acquires a short per-organization Redis NX cooldown
   * so repeated anomaly updates do not flood recommendation jobs or trigger circular loops.
   */
  async triggerPostAnomalyEvaluation(organizationId: string): Promise<boolean> {
    const acquired = await this.redisService.acquireLock(
      `ai:rec:post-anomaly:${organizationId}`,
      '1',
      300,
    );
    if (!acquired) return false;

    const workerScope: RlsExecutionScope = { organizationId, role: 'SYSTEM_SCHEDULER' };
    const run = await withPrismaRls(this.prisma, workerScope, (db) =>
      db.recommendationGenerationRun.create({
        data: {
          organizationId,
          triggerType: RecommendationRunTriggerType.POST_ANOMALY,
          status: RecommendationRunStatus.QUEUED,
        },
      }),
    );
    await this.enqueueRunJob(
      {
        runId: run.id,
        organizationId,
        triggerType: 'POST_ANOMALY',
      },
      `rec-postanom-${run.id}`,
    );
    return true;
  }

  async triggerScheduledEvaluations(now = new Date()): Promise<number> {
    const intervalMin = this.configService.get<number>(
      'intelligence.recommendationIntervalMinutes',
      120,
    );
    const bucket = Math.floor(now.getTime() / (intervalMin * 60_000));

    const activeOrgs = await this.prisma.organization.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true },
      take: 100,
    });

    let queued = 0;
    for (const org of activeOrgs) {
      const slotKey = `ai:rec:sched:org:${org.id}:${bucket}`;
      const acquired = await this.redisService.acquireLock(slotKey, String(bucket), intervalMin * 60);
      if (!acquired) continue;

      const workerScope: RlsExecutionScope = { organizationId: org.id, role: 'SYSTEM_SCHEDULER' };
      const run = await withPrismaRls(this.prisma, workerScope, (db) =>
        db.recommendationGenerationRun.create({
          data: {
            organizationId: org.id,
            triggerType: RecommendationRunTriggerType.SCHEDULED,
            status: RecommendationRunStatus.QUEUED,
          },
        }),
      );
      await this.enqueueRunJob(
        {
          runId: run.id,
          organizationId: org.id,
          triggerType: 'SCHEDULED',
        },
        `rec-sched-${org.id}-${bucket}`,
      );
      queued += 1;
    }

    return queued;
  }

  async executeGenerationRunJob(
    payload: RecommendationJobPayload,
  ): Promise<RecommendationGenerationRunRecord> {
    const startedAt = new Date();
    const workerScope: RlsExecutionScope = {
      organizationId: payload.organizationId,
      role: 'SYSTEM_SCHEDULER',
    };

    await withPrismaRls(this.prisma, workerScope, (db) =>
      db.recommendationGenerationRun.update({
        where: { id: payload.runId },
        data: { status: RecommendationRunStatus.RUNNING, startedAt },
      }),
    );

    try {
      const evalSummary = await this.engine.evaluateOrganization({
        organizationId: payload.organizationId,
      });

      const persisted: Array<{
        id: string;
        title: string;
        priority: RecommendationPriority;
        teamId: string | null;
        organizationId: string;
        evidenceVersion: number;
        shouldNotify: boolean;
      }> = [];

      for (const candidate of evalSummary.candidates) {
        const upserted = await this.upsertWithDeduplication(candidate);
        persisted.push(upserted);
      }

      const expiredCount = await this.expireStaleRecommendations(
        payload.organizationId,
        evalSummary.activeFingerprintSet,
      );

      await this.notifyManagementForRecommendations(
        persisted.filter((p) => p.shouldNotify),
      );

      const completed = await withPrismaRls(this.prisma, workerScope, (db) =>
        db.recommendationGenerationRun.update({
          where: { id: payload.runId },
          data: {
            status: RecommendationRunStatus.COMPLETED,
            completedAt: new Date(),
            evaluatedCount: evalSummary.evaluatedRuleCount,
            generatedCount: persisted.length,
            skippedCount: evalSummary.skippedCount,
            expiredCount,
          },
          include: { organization: { select: { name: true } } },
        }),
      );

      await this.bumpOrgRecommendationCacheVersion(payload.organizationId);

      return this.toRunRecord(completed);
    } catch (err) {
      await withPrismaRls(this.prisma, workerScope, (db) =>
        db.recommendationGenerationRun.update({
          where: { id: payload.runId },
          data: {
            status: RecommendationRunStatus.FAILED,
            completedAt: new Date(),
            failureMetadata: {
              message: err instanceof Error ? err.message : 'Recommendation generation failed.',
            } as Prisma.InputJsonValue,
          },
        }),
      );
      throw err;
    }
  }

  private async upsertWithDeduplication(candidate: RecommendationCandidate) {
    const workerScope: RlsExecutionScope = {
      organizationId: candidate.organizationId,
      role: 'SYSTEM_SCHEDULER',
    };
    const existing = await withPrismaRls(this.prisma, workerScope, (db) =>
      db.operationalRecommendation.findFirst({
        where: { fingerprint: candidate.fingerprint },
      }),
    );

    const now = new Date();
    if (!existing) {
      try {
        const created = await withPrismaRls(this.prisma, workerScope, (db) =>
          db.operationalRecommendation.create({
            data: {
              organizationId: candidate.organizationId,
              teamId: candidate.teamId,
              employeeId: candidate.employeeId,
              customerId: candidate.customerId,
              sourceAnomalyId: candidate.sourceAnomalyId,
              ruleCode: candidate.ruleCode,
              ruleVersion: candidate.ruleVersion,
              category: candidate.category,
              priority: candidate.priority,
              status: RecommendationStatus.OPEN,
              title: candidate.title,
              summary: candidate.summary,
              suggestedActions: candidate.suggestedActions as Prisma.InputJsonValue,
              evidence: candidate.evidence as Prisma.InputJsonValue,
              evidenceVersion: 1,
              evidenceHash: candidate.evidenceHash,
              limitations: candidate.limitations as Prisma.InputJsonValue,
              reportingPeriodStart: candidate.reportingPeriodStart,
              reportingPeriodEnd: candidate.reportingPeriodEnd,
              fingerprint: candidate.fingerprint,
              firstGeneratedAt: now,
              lastEvaluatedAt: now,
              expiresAt: candidate.expiresAt,
            },
          }),
        );
        return {
          id: created.id,
          title: created.title,
          priority: created.priority,
          teamId: created.teamId,
          organizationId: created.organizationId,
          evidenceVersion: created.evidenceVersion,
          shouldNotify: true,
        };
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
          throw err;
        }
      }
    }

    const row =
      existing ??
      (await withPrismaRls(this.prisma, workerScope, (db) =>
        db.operationalRecommendation.findFirstOrThrow({
          where: { fingerprint: candidate.fingerprint },
        }),
      ));

    const evidenceChanged = row.evidenceHash !== candidate.evidenceHash;
    const isHumanClosed = row.status === 'IMPLEMENTED' || row.status === 'DISMISSED';

    // Preserve finalized human decisions (IMPLEMENTED / DISMISSED) completely intact
    if (isHumanClosed) {
      if (!evidenceChanged) {
        const touched = await withPrismaRls(this.prisma, workerScope, (db) =>
          db.operationalRecommendation.update({
            where: { id: row.id },
            data: { lastEvaluatedAt: now },
          }),
        );
        return {
          id: touched.id,
          title: touched.title,
          priority: touched.priority,
          teamId: touched.teamId,
          organizationId: touched.organizationId,
          evidenceVersion: touched.evidenceVersion,
          shouldNotify: false,
        };
      }

      // Materially changed evidence creates a fresh OPEN follow-up record while leaving
      // the prior DISMISSED/IMPLEMENTED decision and its review history preserved untouched.
      const nextVersion = row.evidenceVersion + 1;
      const supersededKey = `${row.fingerprint.slice(0, 140)}::superseded:${row.id.slice(0, 8)}:v${row.evidenceVersion}`;
      const followUpLimitations = [
        ...candidate.limitations,
        `Generated from materially updated evidence (v${nextVersion}); prior ${row.status} recommendation (${row.id}) remains preserved.`,
      ];

      const followUp = await withPrismaRls(this.prisma, workerScope, async (tx) => {
        await tx.operationalRecommendation.update({
          where: { id: row.id },
          data: { fingerprint: supersededKey, lastEvaluatedAt: now },
        });
        return tx.operationalRecommendation.create({
          data: {
            organizationId: candidate.organizationId,
            teamId: candidate.teamId,
            employeeId: candidate.employeeId,
            customerId: candidate.customerId,
            sourceAnomalyId: candidate.sourceAnomalyId,
            ruleCode: candidate.ruleCode,
            ruleVersion: candidate.ruleVersion,
            category: candidate.category,
            priority: candidate.priority,
            status: RecommendationStatus.OPEN,
            title: candidate.title,
            summary: candidate.summary,
            suggestedActions: candidate.suggestedActions as Prisma.InputJsonValue,
            evidence: candidate.evidence as Prisma.InputJsonValue,
            evidenceVersion: nextVersion,
            evidenceHash: candidate.evidenceHash,
            limitations: followUpLimitations as Prisma.InputJsonValue,
            reportingPeriodStart: candidate.reportingPeriodStart,
            reportingPeriodEnd: candidate.reportingPeriodEnd,
            fingerprint: candidate.fingerprint,
            firstGeneratedAt: now,
            lastEvaluatedAt: now,
            expiresAt: candidate.expiresAt,
          },
        });
      });

      return {
        id: followUp.id,
        title: followUp.title,
        priority: followUp.priority,
        teamId: followUp.teamId,
        organizationId: followUp.organizationId,
        evidenceVersion: followUp.evidenceVersion,
        shouldNotify: true,
      };
    }

    const isExpired = row.status === 'EXPIRED';
    if (!evidenceChanged && !isExpired) {
      const refreshed = await withPrismaRls(this.prisma, workerScope, (db) =>
        db.operationalRecommendation.update({
          where: { id: row.id },
          data: { lastEvaluatedAt: now, expiresAt: candidate.expiresAt },
        }),
      );
      return {
        id: refreshed.id,
        title: refreshed.title,
        priority: refreshed.priority,
        teamId: refreshed.teamId,
        organizationId: refreshed.organizationId,
        evidenceVersion: refreshed.evidenceVersion,
        shouldNotify: false,
      };
    }

    const nextEvidenceVersion = evidenceChanged ? row.evidenceVersion + 1 : row.evidenceVersion;
    const shouldReopenExpired = isExpired;

    const updated = await withPrismaRls(this.prisma, workerScope, async (tx) => {
      const saved = await tx.operationalRecommendation.update({
        where: { id: row.id },
        data: {
          ruleVersion: candidate.ruleVersion,
          priority: candidate.priority,
          sourceAnomalyId: candidate.sourceAnomalyId,
          ...(shouldReopenExpired ? { status: RecommendationStatus.OPEN } : {}),
          title: candidate.title,
          summary: candidate.summary,
          suggestedActions: candidate.suggestedActions as Prisma.InputJsonValue,
          evidence: candidate.evidence as Prisma.InputJsonValue,
          evidenceVersion: nextEvidenceVersion,
          evidenceHash: candidate.evidenceHash,
          limitations: candidate.limitations as Prisma.InputJsonValue,
          reportingPeriodStart: candidate.reportingPeriodStart,
          reportingPeriodEnd: candidate.reportingPeriodEnd,
          lastEvaluatedAt: now,
          expiresAt: candidate.expiresAt,
          ...(evidenceChanged
            ? { explanationStatus: RecommendationExplanationStatus.NOT_REQUESTED }
            : {}),
        },
      });

      if (shouldReopenExpired) {
        await tx.recommendationReviewEvent.create({
          data: {
            recommendationId: row.id,
            actorUserId: null,
            previousStatus: row.status,
            newStatus: RecommendationStatus.OPEN,
            notes: `Renewed operational evidence (v${nextEvidenceVersion}) reopened expired recommendation.`,
          },
        });
      }

      return saved;
    });

    return {
      id: updated.id,
      title: updated.title,
      priority: updated.priority,
      teamId: updated.teamId,
      organizationId: updated.organizationId,
      evidenceVersion: updated.evidenceVersion,
      shouldNotify: shouldReopenExpired,
    };
  }

  private async expireStaleRecommendations(
    organizationId: string,
    activeFingerprints: Set<string>,
  ): Promise<number> {
    const workerScope: RlsExecutionScope = { organizationId, role: 'SYSTEM_SCHEDULER' };
    const now = new Date();
    const candidates = await withPrismaRls(this.prisma, workerScope, (db) =>
      db.operationalRecommendation.findMany({
        where: {
          organizationId,
          status: RecommendationStatus.OPEN,
        },
        select: { id: true, fingerprint: true, status: true, expiresAt: true },
      }),
    );

    let expiredCount = 0;
    for (const row of candidates) {
      const stale = row.expiresAt <= now || !activeFingerprints.has(row.fingerprint);
      if (!stale) continue;
      await withPrismaRls(this.prisma, workerScope, async (tx) => {
        await tx.operationalRecommendation.update({
          where: { id: row.id },
          data: { status: RecommendationStatus.EXPIRED },
        });
        await tx.recommendationReviewEvent.create({
          data: {
            recommendationId: row.id,
            actorUserId: null,
            previousStatus: row.status,
            newStatus: RecommendationStatus.EXPIRED,
            notes:
              row.expiresAt <= now
                ? 'Recommendation expired past validity window without persisting evidence.'
                : 'Underlying anomaly/condition is no longer active; recommendation marked EXPIRED.',
          },
        });
      });
      expiredCount += 1;
    }

    return expiredCount;
  }

  private async notifyManagementForRecommendations(
    items: Array<{
      id: string;
      title: string;
      priority: RecommendationPriority;
      teamId: string | null;
      organizationId: string;
      evidenceVersion: number;
    }>,
  ): Promise<void> {
    if (items.length === 0) return;
    const minPriority = this.configService.get<'LOW' | 'MEDIUM' | 'HIGH'>(
      'intelligence.recommendationNotifyMinPriority',
      'HIGH',
    );
    const rank: Record<RecommendationPriority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };
    const eligible = items.filter((item) => rank[item.priority] >= rank[minPriority]);
    if (eligible.length === 0) return;

    const orgId = eligible[0]!.organizationId;
    const orgAdmins = await this.prisma.user.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
        status: 'ACTIVE',
        role: { systemRole: SystemRole.ORGANIZATION_ADMIN },
      },
      select: { id: true },
    });

    const teamLeaderCache = new Map<string, string | null>();
    for (const rec of eligible.slice(0, 10)) {
      const recipients = new Set(orgAdmins.map((u) => u.id));
      if (rec.teamId) {
        if (!teamLeaderCache.has(rec.teamId)) {
          const team = await this.prisma.team.findFirst({
            where: { id: rec.teamId, deletedAt: null },
            select: { leaderId: true },
          });
          teamLeaderCache.set(rec.teamId, team?.leaderId ?? null);
        }
        const tlId = teamLeaderCache.get(rec.teamId);
        if (tlId) recipients.add(tlId);
      }

      for (const userId of recipients) {
        await this.notificationsService.createInAppNotification({
          userId,
          organizationId: rec.organizationId,
          title: `Smart Recommendation (${rec.priority})`,
          body: `${rec.title}. Open Smart Recommendations to review supporting evidence.`,
          actionUrl: `/intelligence?tab=recommendations&recommendationId=${rec.id}`,
          dedupeKey: `rec-${rec.id}-ev-${rec.evidenceVersion}-u-${userId}`,
          metadata: {
            recommendationId: rec.id,
            priority: rec.priority,
            evidenceVersion: rec.evidenceVersion,
          },
        });
      }
    }
  }

  // ==========================================================================
  // AUTHORIZATION, GUARDRAILS & SERIALIZATION HELPERS
  // ==========================================================================

  private ensureWebActor(actor: AuthenticatedUser): void {
    if (
      actor.role === SystemRole.SUPER_ADMIN ||
      actor.role === SystemRole.FIELD_AGENT ||
      actor.platform !== 'web'
    ) {
      throw new ForbiddenException('Your role does not have access to Smart Recommendations.');
    }
  }

  private rlsScope(actor: AuthenticatedUser, orgOverride?: string): RlsExecutionScope {
    return {
      userId: actor.id,
      organizationId: orgOverride ?? actor.organizationId ?? null,
      role: actor.role,
    };
  }

  private async resolveTargetOrgIds(
    actor: AuthenticatedUser,
    requestedOrgId?: string,
  ): Promise<string[]> {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      if (requestedOrgId) {
        const org = await this.prisma.organization.findFirst({
          where: { id: requestedOrgId, deletedAt: null, isActive: true },
          select: { id: true },
        });
        if (!org) throw new BadRequestException('Target active organization not found.');
        return [org.id];
      }
      const active = await this.prisma.organization.findMany({
        where: { deletedAt: null, isActive: true },
        select: { id: true },
        take: 50,
      });
      return active.map((o) => o.id);
    }
    return [this.scopeService.requireOrganizationId(actor)];
  }

  private async resolveOrganizationTimezone(
    actor: AuthenticatedUser,
    orgId?: string,
  ): Promise<string> {
    if (actor.organization?.timezone) {
      return sanitizeTimezone(actor.organization.timezone);
    }
    if (!orgId) return 'UTC';
    try {
      const org = await this.prisma.organization.findFirst({
        where: { id: orgId, deletedAt: null },
        select: { timezone: true },
      });
      return sanitizeTimezone(org?.timezone);
    } catch {
      return 'UTC';
    }
  }

  private addDaysToKey(dateKey: string, deltaDays: number): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + deltaDays));
    return dt.toISOString().slice(0, 10);
  }

  private buildBoundedTrendKeys(startKey: string, endKey: string, maxDays = 90): string[] {
    const startMs = Date.parse(`${startKey}T00:00:00Z`);
    const endMs = Date.parse(`${endKey}T00:00:00Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
      return [endKey];
    }
    const totalDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
    const boundedStartKey =
      totalDays > maxDays ? this.addDaysToKey(endKey, -(maxDays - 1)) : startKey;
    const boundedCount = Math.min(totalDays, maxDays);
    const keys: string[] = [];
    for (let i = 0; i < boundedCount; i += 1) {
      keys.push(this.addDaysToKey(boundedStartKey, i));
    }
    return keys;
  }

  private validateAndResolveDateRange(
    startDate: string | undefined,
    endDate: string | undefined,
    timezone: string,
  ): {
    startDateKey?: string;
    endDateKey?: string;
    startUtc?: Date;
    endUtc?: Date;
  } {
    const startKey = startDate ? startDate.slice(0, 10) : undefined;
    const endKey = endDate ? endDate.slice(0, 10) : undefined;
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;

    if (startKey && !isoDateRe.test(startKey)) {
      throw new BadRequestException('Invalid startDate format. Expected YYYY-MM-DD.');
    }
    if (endKey && !isoDateRe.test(endKey)) {
      throw new BadRequestException('Invalid endDate format. Expected YYYY-MM-DD.');
    }
    if (startKey && endKey) {
      if (startKey > endKey) {
        throw new BadRequestException('Start date cannot be after end date.');
      }
      const startMs = Date.parse(`${startKey}T00:00:00Z`);
      const endMs = Date.parse(`${endKey}T00:00:00Z`);
      const spanDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
      if (spanDays > 366) {
        throw new BadRequestException('Date range cannot exceed 366 days.');
      }
    }

    return {
      startDateKey: startKey,
      endDateKey: endKey,
      startUtc: startKey ? localBoundaryToUtc(startKey, timezone, false) : undefined,
      endUtc: endKey ? localBoundaryToUtc(endKey, timezone, true) : undefined,
    };
  }

  private async getOrgRecommendationCacheVersion(orgId: string): Promise<string> {
    try {
      const val = await this.redisService.getFlag(`ai:rec:ver:${orgId}`);
      return val ?? '1';
    } catch {
      return '1';
    }
  }

  private async bumpOrgRecommendationCacheVersion(
    orgId: string | null | undefined,
  ): Promise<void> {
    if (!orgId) return;
    try {
      const next = await this.redisService.incrementWithTtl(
        `ai:rec:ver_seq:${orgId}`,
        86400 * 7,
      );
      await this.redisService.setFlag(`ai:rec:ver:${orgId}`, String(next), 86400 * 7);
    } catch {
      // Ignore non-critical cache invalidation failures
    }
  }

  private async buildOverviewCacheKey(params: {
    actor: AuthenticatedUser;
    orgId: string;
    teamIdsScope: string[];
    query: RecommendationOverviewQueryDto;
    timezone: string;
  }): Promise<string | null> {
    try {
      const ver = await this.getOrgRecommendationCacheVersion(params.orgId);
      const roleScope =
        params.actor.role === SystemRole.TEAM_LEADER
          ? `tl:${params.actor.id}:${[...params.teamIdsScope].sort().join(',')}`
          : params.actor.role;
      const filterHash = createHash('sha256')
        .update(
          JSON.stringify({
            teamId: params.query.teamId ?? null,
            employeeId: params.query.employeeId ?? null,
            ruleCode: params.query.ruleCode ?? null,
            category: params.query.category ?? null,
            priority: params.query.priority ?? null,
            status: params.query.status ?? null,
            source: params.query.source ?? null,
            startDate: params.query.startDate ?? null,
            endDate: params.query.endDate ?? null,
            search: params.query.search?.trim() ?? null,
            days: params.query.days ?? 30,
            timezone: params.timezone,
          }),
        )
        .digest('hex')
        .slice(0, 16);
      return `ai:rec:ov:v${ver}:org:${params.orgId}:${roleScope}:${filterHash}`;
    } catch {
      return null;
    }
  }

  private async buildScopedWhere(
    actor: AuthenticatedUser,
    filters: {
      organizationId?: string;
      teamId?: string;
      employeeId?: string;
      ruleCode?: string;
      category?: RecommendationCategory;
      priority?: RecommendationPriority;
      status?: RecommendationStatus;
      source?: RecommendationGenerationSource;
      startDate?: string;
      endDate?: string;
      search?: string;
    },
  ): Promise<{
    where: Prisma.OperationalRecommendationWhereInput;
    timezone: string;
    targetOrgId: string | null;
    teamIdsScope: string[];
    startDateKey?: string;
    endDateKey?: string;
  }> {
    const isSuperAdmin = actor.role === SystemRole.SUPER_ADMIN;
    if (!isSuperAdmin && filters.organizationId && filters.organizationId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization recommendation access is denied.');
    }

    const targetOrgId = isSuperAdmin
      ? filters.organizationId ?? null
      : this.scopeService.requireOrganizationId(actor);
    const timezone = await this.resolveOrganizationTimezone(actor, targetOrgId ?? undefined);
    const resolvedDates = this.validateAndResolveDateRange(
      filters.startDate,
      filters.endDate,
      timezone,
    );

    const where: Prisma.OperationalRecommendationWhereInput = {
      ...(isSuperAdmin
        ? filters.organizationId
          ? { organizationId: filters.organizationId }
          : {}
        : { organizationId: this.scopeService.requireOrganizationId(actor) }),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.ruleCode ? { ruleCode: filters.ruleCode } : {}),
      ...(filters.source === 'ANOMALY_LINKED'
        ? { sourceAnomalyId: { not: null } }
        : filters.source === 'DIRECT_OPERATIONAL'
          ? { sourceAnomalyId: null }
          : {}),
    };

    let teamIdsScope: string[] = [];
    const andClauses: Prisma.OperationalRecommendationWhereInput[] = [];

    if (actor.role === SystemRole.TEAM_LEADER) {
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      teamIdsScope = tlScope.teamIds;
      if (filters.teamId && !tlScope.teamIds.includes(filters.teamId)) {
        throw new ForbiddenException('You can only view recommendations for your assigned teams.');
      }
      if (filters.employeeId && !tlScope.employeeIds.includes(filters.employeeId)) {
        throw new ForbiddenException(
          'You can only view recommendations for employees in your assigned teams.',
        );
      }
      if (tlScope.teamIds.length === 0) {
        where.id = '00000000-0000-0000-0000-000000000000';
      } else if (filters.teamId) {
        andClauses.push({ teamId: filters.teamId });
      } else {
        andClauses.push({
          OR: [
            { teamId: { in: tlScope.teamIds } },
            ...(tlScope.employeeIds.length > 0
              ? [{ employeeId: { in: tlScope.employeeIds } }]
              : []),
          ],
        });
      }
      if (filters.employeeId) {
        andClauses.push({ employeeId: filters.employeeId });
      }
    } else {
      if (filters.teamId) {
        where.teamId = filters.teamId;
      }
      if (filters.employeeId) {
        where.employeeId = filters.employeeId;
      }
    }

    if (resolvedDates.startUtc || resolvedDates.endUtc) {
      where.lastEvaluatedAt = {
        ...(resolvedDates.startUtc ? { gte: resolvedDates.startUtc } : {}),
        ...(resolvedDates.endUtc ? { lte: resolvedDates.endUtc } : {}),
      };
    }

    const search = filters.search?.trim();
    if (search) {
      andClauses.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { summary: { contains: search, mode: 'insensitive' } },
          { ruleCode: { contains: search, mode: 'insensitive' } },
          { team: { is: { name: { contains: search, mode: 'insensitive' } } } },
          { employee: { is: { firstName: { contains: search, mode: 'insensitive' } } } },
          { employee: { is: { lastName: { contains: search, mode: 'insensitive' } } } },
          { customer: { is: { name: { contains: search, mode: 'insensitive' } } } },
        ],
      });
    }

    if (andClauses.length > 0) {
      where.AND = andClauses;
    }

    return {
      where,
      timezone,
      targetOrgId,
      teamIdsScope,
      startDateKey: resolvedDates.startDateKey,
      endDateKey: resolvedDates.endDateKey,
    };
  }

  private async findAuthorizedRecommendation(actor: AuthenticatedUser, id: string) {
    this.ensureWebActor(actor);

    const row = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.operationalRecommendation.findFirst({
        where: { id },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          employee: { select: { firstName: true, lastName: true } },
          customer: { select: { name: true } },
          sourceAnomaly: { select: { title: true, severity: true, status: true, ruleCode: true } },
          reviewedByUser: { select: { firstName: true, lastName: true } },
        },
      }),
    );
    if (!row) {
      throw new NotFoundException('Operational recommendation not found.');
    }

    if (actor.role !== SystemRole.SUPER_ADMIN) {
      if (!actor.organizationId || row.organizationId !== actor.organizationId) {
        throw new ForbiddenException('Cross-organization recommendation access is denied.');
      }
      if (actor.role === SystemRole.TEAM_LEADER) {
        const tlScope = await this.scopeService.getTeamLeaderScope(actor);
        const teamOk = row.teamId !== null && tlScope.teamIds.includes(row.teamId);
        const empOk = row.employeeId !== null && tlScope.employeeIds.includes(row.employeeId);
        if (!teamOk && !empOk) {
          throw new ForbiddenException(
            'You are not authorized to access recommendations outside your currently assigned teams.',
          );
        }
      }
    }

    return row;
  }

  private findUnboundNumbers(
    text: string,
    refs: RecommendationMetricReference[],
    start: Date,
    end: Date,
    deterministicContextText = '',
  ): string[] {
    const allowed = new Set<string>();
    for (const ref of refs) {
      allowed.add(String(ref.observedValue));
      allowed.add(String(Math.round(ref.observedValue)));
      if (ref.baselineOrThreshold !== null) {
        allowed.add(String(ref.baselineOrThreshold));
        allowed.add(String(Math.round(ref.baselineOrThreshold)));
      }
    }
    const daySpan = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400_000));
    allowed.add(String(daySpan));
    const startParts = start.toISOString().slice(0, 10).split('-');
    const endParts = end.toISOString().slice(0, 10).split('-');
    for (const p of [...startParts, ...endParts]) {
      allowed.add(String(Number(p)));
      allowed.add(p);
    }
    for (const ctxNum of deterministicContextText.match(/\b\d+(?:\.\d+)?/g) ?? []) {
      allowed.add(ctxNum);
      allowed.add(String(Math.round(Number(ctxNum))));
    }

    const matches = text.match(/\b\d+(?:\.\d+)?%?/g) ?? [];
    const invalid: string[] = [];
    for (const m of matches) {
      const bare = m.replace('%', '');
      const num = Number(bare);
      if (num <= 10) continue; // Allow step numbers & small narrative indices (1..10)
      if (!allowed.has(bare) && !allowed.has(String(Math.round(num)))) {
        invalid.push(m);
      }
    }
    return invalid;
  }

  private containsDisallowedRecommendationLanguage(text: string): boolean {
    const matches = text.matchAll(new RegExp(DISALLOWED_REC_LANGUAGE.source, 'gi'));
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

  private buildFallbackExplanation(
    rec: {
      title: string;
      summary: string;
      ruleCode: string;
      ruleVersion: number;
      priority: string;
    },
    metricRefs: RecommendationMetricReference[],
    suggestedActions: string[],
    limitations: string[],
    reason: string,
  ): RecommendationAIExplanation {
    return {
      explanation: `System-generated advisory summary (${reason}): ${rec.summary}`,
      whyRelevant: `Triggered deterministically via ${rec.ruleCode} v${rec.ruleVersion} with ${rec.priority} management review priority.`,
      evidenceReferences: metricRefs.map(
        (m) =>
          `${m.label} (${m.scopeLabel}): ${m.observedValue} ${m.unit}` +
          (m.baselineOrThreshold !== null ? ` vs threshold/baseline ${m.baselineOrThreshold}` : '') +
          ` [${m.periodStart} to ${m.periodEnd}]`,
      ),
      suggestedReviewSteps: suggestedActions,
      limitations,
      isSystemFallback: true,
      provider: 'system-deterministic',
      model: null,
      generatedAt: new Date().toISOString(),
    };
  }

  private async enqueueRunJob(
    payload: RecommendationJobPayload,
    jobId: string,
  ): Promise<string | null> {
    const workerScope: RlsExecutionScope = {
      organizationId: payload.organizationId,
      role: 'SYSTEM_SCHEDULER',
    };
    if (!this.recommendationQueue) {
      if (process.env.NODE_ENV === 'test') return jobId;
      await withPrismaRls(this.prisma, workerScope, (db) =>
        db.recommendationGenerationRun.update({
          where: { id: payload.runId },
          data: {
            status: RecommendationRunStatus.FAILED,
            completedAt: new Date(),
            failureMetadata: { message: 'Recommendation queue not initialized.' },
          },
        }),
      );
      throw new ServiceUnavailableException('Recommendation generation queue is unavailable.');
    }

    try {
      const job = await this.recommendationQueue.add('evaluate-recommendations', payload, {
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
        db.recommendationGenerationRun.update({
          where: { id: payload.runId },
          data: {
            status: RecommendationRunStatus.FAILED,
            completedAt: new Date(),
            failureMetadata: { message: (err as Error).message },
          },
        }),
      );
      throw new ServiceUnavailableException(
        `Recommendation queue unavailable: ${(err as Error).message}`,
      );
    }
  }

  private toListRecord(row: {
    id: string;
    organizationId: string;
    organization?: { name: string } | null;
    teamId: string | null;
    team?: { name: string } | null;
    employeeId: string | null;
    employee?: { firstName: string; lastName: string } | null;
    customerId: string | null;
    customer?: { name: string } | null;
    sourceAnomalyId: string | null;
    sourceAnomaly?: {
      title: string;
      severity: 'LOW' | 'MEDIUM' | 'HIGH';
      status?: 'OPEN' | 'ACKNOWLEDGED' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
      ruleCode?: string;
    } | null;
    ruleCode: string;
    ruleVersion: number;
    category: RecommendationCategory;
    priority: RecommendationPriority;
    status: RecommendationStatus;
    title: string;
    summary: string;
    evidenceVersion: number;
    reportingPeriodStart: Date;
    reportingPeriodEnd: Date;
    explanationStatus: RecommendationExplanationStatus;
    firstGeneratedAt: Date;
    lastEvaluatedAt: Date;
    expiresAt: Date;
    reviewedByUserId: string | null;
    reviewedByUser?: { firstName: string; lastName: string } | null;
    reviewedAt: Date | null;
    implementedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): OperationalRecommendationRecord {
    const def = RULE_DEF_MAP.get(row.ruleCode);
    const source: RecommendationGenerationSource = row.sourceAnomalyId
      ? 'ANOMALY_LINKED'
      : 'DIRECT_OPERATIONAL';

    return {
      id: row.id,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      employeeId: row.employeeId,
      employeeName: row.employee ? `${row.employee.firstName} ${row.employee.lastName}` : null,
      customerId: row.customerId,
      customerName: row.customer?.name ?? null,
      sourceAnomalyId: row.sourceAnomalyId,
      sourceAnomalyTitle: row.sourceAnomaly?.title ?? null,
      sourceAnomalySeverity: row.sourceAnomaly?.severity ?? null,
      sourceAnomalyStatus: row.sourceAnomaly?.status ?? null,
      sourceAnomalyRuleCode: row.sourceAnomaly?.ruleCode ?? null,
      source,
      ruleCode: row.ruleCode,
      ruleVersion: row.ruleVersion,
      category: row.category,
      priority: row.priority,
      status: row.status,
      title: row.title,
      summary: row.summary,
      suggestedActionType: def?.suggestedActionType ?? 'OPERATIONAL_REVIEW',
      suggestedActions: [],
      metricReferences: [],
      evidence: {},
      evidenceVersion: row.evidenceVersion,
      limitations: [],
      reportingPeriodStart: row.reportingPeriodStart.toISOString(),
      reportingPeriodEnd: row.reportingPeriodEnd.toISOString(),
      aiExplanation: null,
      explanationStatus: row.explanationStatus,
      fingerprint: '',
      firstGeneratedAt: row.firstGeneratedAt.toISOString(),
      lastEvaluatedAt: row.lastEvaluatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      reviewedByUserId: row.reviewedByUserId,
      reviewedByName: row.reviewedByUser
        ? `${row.reviewedByUser.firstName} ${row.reviewedByUser.lastName}`
        : null,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      implementedAt: row.implementedAt ? row.implementedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRecord(row: {
    id: string;
    organizationId: string;
    organization?: { name: string } | null;
    teamId: string | null;
    team?: { name: string } | null;
    employeeId: string | null;
    employee?: { firstName: string; lastName: string } | null;
    customerId: string | null;
    customer?: { name: string } | null;
    sourceAnomalyId: string | null;
    sourceAnomaly?: {
      title: string;
      severity: 'LOW' | 'MEDIUM' | 'HIGH';
      status?: 'OPEN' | 'ACKNOWLEDGED' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
      ruleCode?: string;
    } | null;
    ruleCode: string;
    ruleVersion: number;
    category: RecommendationCategory;
    priority: RecommendationPriority;
    status: RecommendationStatus;
    title: string;
    summary: string;
    suggestedActions: Prisma.JsonValue;
    evidence: Prisma.JsonValue;
    evidenceVersion: number;
    limitations: Prisma.JsonValue | null;
    reportingPeriodStart: Date;
    reportingPeriodEnd: Date;
    aiExplanation: Prisma.JsonValue | null;
    explanationStatus: RecommendationExplanationStatus;
    fingerprint: string;
    firstGeneratedAt: Date;
    lastEvaluatedAt: Date;
    expiresAt: Date;
    reviewedByUserId: string | null;
    reviewedByUser?: { firstName: string; lastName: string } | null;
    reviewedAt: Date | null;
    implementedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): OperationalRecommendationRecord {
    const evObj =
      row.evidence && typeof row.evidence === 'object' && !Array.isArray(row.evidence)
        ? (row.evidence as Record<string, unknown>)
        : {};
    const metricReferences = Array.isArray(evObj.metricReferences)
      ? (evObj.metricReferences as RecommendationMetricReference[])
      : [];
    const def = RULE_DEF_MAP.get(row.ruleCode);
    const suggestedActionType =
      typeof evObj.suggestedActionType === 'string'
        ? evObj.suggestedActionType
        : def?.suggestedActionType ?? 'OPERATIONAL_REVIEW';
    const source: RecommendationGenerationSource = row.sourceAnomalyId
      ? 'ANOMALY_LINKED'
      : 'DIRECT_OPERATIONAL';

    return {
      id: row.id,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      teamId: row.teamId,
      teamName: row.team?.name ?? null,
      employeeId: row.employeeId,
      employeeName: row.employee ? `${row.employee.firstName} ${row.employee.lastName}` : null,
      customerId: row.customerId,
      customerName: row.customer?.name ?? null,
      sourceAnomalyId: row.sourceAnomalyId,
      sourceAnomalyTitle: row.sourceAnomaly?.title ?? null,
      sourceAnomalySeverity: row.sourceAnomaly?.severity ?? null,
      sourceAnomalyStatus: row.sourceAnomaly?.status ?? null,
      sourceAnomalyRuleCode: row.sourceAnomaly?.ruleCode ?? null,
      source,
      ruleCode: row.ruleCode,
      ruleVersion: row.ruleVersion,
      ruleDefinition: def ? toRuleSummary(def) : undefined,
      category: row.category,
      priority: row.priority,
      status: row.status,
      title: row.title,
      summary: row.summary,
      suggestedActionType,
      suggestedActions: Array.isArray(row.suggestedActions)
        ? (row.suggestedActions as string[])
        : [],
      metricReferences,
      evidence: evObj,
      evidenceVersion: row.evidenceVersion,
      limitations: Array.isArray(row.limitations) ? (row.limitations as string[]) : [],
      reportingPeriodStart: row.reportingPeriodStart.toISOString(),
      reportingPeriodEnd: row.reportingPeriodEnd.toISOString(),
      aiExplanation: (row.aiExplanation as unknown as RecommendationAIExplanation) ?? null,
      explanationStatus: row.explanationStatus,
      fingerprint: row.fingerprint,
      firstGeneratedAt: row.firstGeneratedAt.toISOString(),
      lastEvaluatedAt: row.lastEvaluatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      reviewedByUserId: row.reviewedByUserId,
      reviewedByName: row.reviewedByUser
        ? `${row.reviewedByUser.firstName} ${row.reviewedByUser.lastName}`
        : null,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      implementedAt: row.implementedAt ? row.implementedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRunRecord(row: {
    id: string;
    organizationId: string | null;
    organization?: { name: string } | null;
    triggerType: RecommendationRunTriggerType;
    status: RecommendationRunStatus;
    evaluatedCount: number;
    generatedCount: number;
    skippedCount: number;
    expiredCount: number;
    startedAt: Date | null;
    completedAt: Date | null;
    failureMetadata: Prisma.JsonValue | null;
    createdAt: Date;
  }): RecommendationGenerationRunRecord {
    return {
      id: row.id,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      triggerType: row.triggerType,
      status: row.status,
      evaluatedCount: row.evaluatedCount,
      generatedCount: row.generatedCount,
      skippedCount: row.skippedCount,
      expiredCount: row.expiredCount,
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      failureMetadata: (row.failureMetadata as Record<string, unknown>) ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
