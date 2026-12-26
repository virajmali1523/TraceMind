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
  AnomalyCategory,
  AnomalyExplanationStatus,
  AnomalyRunStatus,
  AnomalyRunTriggerType,
  AnomalySeverity,
  AnomalyStatus,
  Prisma,
} from '@prisma/client';
import {
  AnomalyAIExplanation,
  AnomalyDetectionRunRecord,
  AnomalyOverviewStats,
  AnomalyReviewEventRecord,
  AnomalyRuleConfigurationView,
  AuthenticatedUser,
  OperationalAnomalyRecord,
  PaginatedResult,
  SystemRole,
} from '@tracemind/shared-types';
import type { Queue } from 'bullmq';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { RedisService } from '@/common/redis/redis.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls } from '@/database/rls.util';
import {
  formatDateKeyInTimezone,
  localBoundaryToUtc,
  sanitizeTimezone,
} from '../analytics/analytics-date.util';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import {
  AnomalyDetectionEngineService,
  type DetectedAnomalyCandidate,
} from './anomaly-detection-engine.service';
import {
  ANOMALY_RULE_DEFINITIONS,
  validateRuleUpdateInput,
} from './anomaly-rule-registry';
import {
  AnomalyOverviewQueryDto,
  ExplainAnomalyDto,
  ListAnomaliesQueryDto,
  ListAnomalyRulesQueryDto,
  TriggerAnomalyDetectionDto,
  UpdateAnomalyRuleDto,
  UpdateAnomalyStatusDto,
} from './dto/anomalies.dto';
import { IntelligenceClient } from './intelligence.client';
import { AIRecommendationService } from './ai-recommendation.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';

export interface AnomalyDetectionJobPayload {
  runId: string;
  organizationId: string;
  triggerType: 'SCHEDULED' | 'MANUAL';
  requestedByUserId?: string | null;
}

const ALLOWED_ANOMALY_TRANSITIONS: Record<AnomalyStatus, readonly AnomalyStatus[]> = {
  OPEN: ['ACKNOWLEDGED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'],
  ACKNOWLEDGED: ['UNDER_REVIEW', 'RESOLVED', 'DISMISSED', 'OPEN'],
  UNDER_REVIEW: ['RESOLVED', 'DISMISSED', 'OPEN'],
  RESOLVED: ['OPEN'],
  DISMISSED: ['OPEN'],
};

const DISALLOWED_JUDGMENT_TERMS =
  /\b(?:fraud(?:ulent)?|dishonest(?:y)?|theft|steal(?:ing)?|terminate|termination|fire[d]?|suspend(?:ed)?|disciplin(?:e|ary)|misconduct|punish)\b/i;

@Injectable()
export class AIAnomalyService {
  private readonly logger = new Logger(AIAnomalyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly engine: AnomalyDetectionEngineService,
    private readonly intelligenceClient: IntelligenceClient,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectQueue(TRACEMIND_QUEUES.ANOMALY_DETECTION)
    private readonly anomalyQueue?: Queue<AnomalyDetectionJobPayload>,
    @Optional()
    private readonly recommendationService?: AIRecommendationService,
    @Optional()
    private readonly usageQuota?: AIUsageQuotaService,
  ) {}

  // ==========================================================================
  // QUERY & OVERVIEW APIs
  // ==========================================================================

  async getOverview(
    actor: AuthenticatedUser,
    query: AnomalyOverviewQueryDto,
  ): Promise<AnomalyOverviewStats> {
    this.ensureWebActor(actor);
    const { where, timezone, targetOrgId, teamIdsScope, startDateKey, endDateKey } =
      await this.buildScopedWhere(actor, {
        organizationId: query.organizationId,
        teamId: query.teamId,
        employeeId: query.employeeId,
        ruleCode: query.ruleCode,
        category: query.category as AnomalyCategory | undefined,
        severity: query.severity as AnomalySeverity | undefined,
        status: query.status as AnomalyStatus | undefined,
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
          return JSON.parse(cached) as AnomalyOverviewStats;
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

    const rows = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      db.operationalAnomaly.findMany({
        where,
        select: {
          category: true,
          severity: true,
          status: true,
          lastDetectedAt: true,
        },
      }),
    );

    const byCatMap = new Map<AnomalyCategory, number>([
      ['ATTENDANCE', 0],
      ['VISITS', 0],
      ['ASSIGNMENTS', 0],
      ['WORKFORCE', 0],
      ['CUSTOMERS', 0],
    ]);
    const bySevMap = new Map<AnomalySeverity, number>([
      ['LOW', 0],
      ['MEDIUM', 0],
      ['HIGH', 0],
    ]);
    const byStatusMap = new Map<AnomalyStatus, number>([
      ['OPEN', 0],
      ['ACKNOWLEDGED', 0],
      ['UNDER_REVIEW', 0],
      ['RESOLVED', 0],
      ['DISMISSED', 0],
    ]);

    let openCount = 0;
    let acknowledgedCount = 0;
    let underReviewCount = 0;
    let resolvedCount = 0;
    let dismissedCount = 0;
    let highSeverityOpenCount = 0;
    let highSeverityCount = 0;

    const trendMap = new Map<string, { date: string; count: number; highSeverity: number }>();
    for (const dateKey of trendDayKeys) {
      trendMap.set(dateKey, { date: dateKey, count: 0, highSeverity: 0 });
    }

    for (const r of rows) {
      byCatMap.set(r.category, (byCatMap.get(r.category) ?? 0) + 1);
      bySevMap.set(r.severity, (bySevMap.get(r.severity) ?? 0) + 1);
      byStatusMap.set(r.status, (byStatusMap.get(r.status) ?? 0) + 1);
      if (r.severity === 'HIGH') highSeverityCount += 1;

      if (r.status === 'OPEN') {
        openCount += 1;
        if (r.severity === 'HIGH') highSeverityOpenCount += 1;
      } else if (r.status === 'ACKNOWLEDGED') {
        acknowledgedCount += 1;
        if (r.severity === 'HIGH') highSeverityOpenCount += 1;
      } else if (r.status === 'UNDER_REVIEW') {
        underReviewCount += 1;
        if (r.severity === 'HIGH') highSeverityOpenCount += 1;
      } else if (r.status === 'RESOLVED') {
        resolvedCount += 1;
      } else if (r.status === 'DISMISSED') {
        dismissedCount += 1;
      }

      const dk = formatDateKeyInTimezone(r.lastDetectedAt, timezone);
      if (dk >= trendStartKey && dk <= effectiveEndKey) {
        const bucket = trendMap.get(dk);
        if (bucket) {
          bucket.count += 1;
          if (r.severity === 'HIGH') bucket.highSeverity += 1;
        }
      }
    }

    const result: AnomalyOverviewStats = {
      totalAnomalies: rows.length,
      openCount,
      acknowledgedCount,
      underReviewCount,
      resolvedCount,
      dismissedCount,
      highSeverityOpenCount,
      highSeverityCount,
      timezone,
      periodStart: effectiveStartKey,
      periodEnd: effectiveEndKey,
      byCategory: Array.from(byCatMap.entries()).map(([category, count]) => ({ category, count })),
      bySeverity: Array.from(bySevMap.entries()).map(([severity, count]) => ({ severity, count })),
      byStatus: Array.from(byStatusMap.entries()).map(([status, count]) => ({ status, count })),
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

  async listAnomalies(
    actor: AuthenticatedUser,
    query: ListAnomaliesQueryDto,
  ): Promise<PaginatedResult<OperationalAnomalyRecord>> {
    this.ensureWebActor(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const { where } = await this.buildScopedWhere(actor, {
      organizationId: query.organizationId,
      teamId: query.teamId,
      employeeId: query.employeeId,
      ruleCode: query.ruleCode,
      category: query.category as AnomalyCategory | undefined,
      severity: query.severity as AnomalySeverity | undefined,
      status: query.status as AnomalyStatus | undefined,
      startDate: query.startDate,
      endDate: query.endDate,
      search: query.search,
    });

    const sortDir = query.sortOrder ?? 'desc';
    const orderBy: Prisma.OperationalAnomalyOrderByWithRelationInput[] =
      query.sortBy === 'occurrenceCount'
        ? [{ occurrenceCount: sortDir }, { lastDetectedAt: 'desc' }, { id: 'desc' }]
        : query.sortBy === 'severity'
          ? [{ severity: sortDir }, { lastDetectedAt: 'desc' }, { id: 'desc' }]
          : [{ lastDetectedAt: sortDir }, { createdAt: 'desc' }, { id: 'desc' }];

    const [items, total] = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      Promise.all([
        db.operationalAnomaly.findMany({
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
            ruleCode: true,
            ruleVersion: true,
            category: true,
            severity: true,
            status: true,
            detectionMethod: true,
            title: true,
            summary: true,
            observationStart: true,
            observationEnd: true,
            observedMetric: true,
            occurrenceCount: true,
            firstDetectedAt: true,
            lastDetectedAt: true,
            explanationStatus: true,
            reviewedByUserId: true,
            reviewedAt: true,
            resolvedAt: true,
            createdAt: true,
            updatedAt: true,
            organization: { select: { name: true } },
            team: { select: { name: true } },
            employee: { select: { firstName: true, lastName: true } },
            customer: { select: { name: true } },
            reviewedByUser: { select: { firstName: true, lastName: true } },
          },
        }),
        db.operationalAnomaly.count({ where }),
      ]),
    );

    return {
      items: items.map((row) => this.toAnomalyListRecord(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getAnomaly(actor: AuthenticatedUser, id: string): Promise<OperationalAnomalyRecord> {
    const row = await this.findAuthorizedAnomaly(actor, id);
    return this.toAnomalyRecord(row);
  }

  async getAnomalyHistory(
    actor: AuthenticatedUser,
    id: string,
  ): Promise<AnomalyReviewEventRecord[]> {
    const row = await this.findAuthorizedAnomaly(actor, id);
    const events = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      db.anomalyReviewEvent.findMany({
        where: { anomalyId: row.id },
        orderBy: { createdAt: 'desc' },
        include: { actorUser: { select: { firstName: true, lastName: true } } },
      }),
    );
    return events.map((ev) => ({
      id: ev.id,
      anomalyId: ev.anomalyId,
      actorUserId: ev.actorUserId,
      actorName: ev.actorUser ? `${ev.actorUser.firstName} ${ev.actorUser.lastName}` : 'System',
      previousStatus: ev.previousStatus,
      newStatus: ev.newStatus,
      reviewNotes: ev.reviewNotes,
      createdAt: ev.createdAt.toISOString(),
    }));
  }

  // ==========================================================================
  // LIFECYCLE & REVIEW WORKFLOW
  // ==========================================================================

  async updateAnomalyStatus(params: {
    actor: AuthenticatedUser;
    anomalyId: string;
    dto: UpdateAnomalyStatusDto;
  }): Promise<OperationalAnomalyRecord> {
    const { actor, anomalyId, dto } = params;
    const existing = await this.findAuthorizedAnomaly(actor, anomalyId);
    const nextStatus = dto.status as AnomalyStatus;
    const notes = dto.reviewNotes?.trim() || null;

    if (actor.role === SystemRole.TEAM_LEADER && !existing.teamId) {
      throw new ForbiddenException(
        'Team Leaders can only review anomalies assigned to their team.',
      );
    }

    if (dto.expectedStatus && dto.expectedStatus !== existing.status) {
      throw new ConflictException(
        `Anomaly status changed concurrently (expected ${dto.expectedStatus}, current ${existing.status}). Refresh and retry.`,
      );
    }

    if (existing.status === nextStatus) {
      throw new BadRequestException(`Anomaly is already in ${nextStatus} status.`);
    }

    const allowedNext = ALLOWED_ANOMALY_TRANSITIONS[existing.status] ?? [];
    if (!allowedNext.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid anomaly status transition from ${existing.status} to ${nextStatus}.`,
      );
    }

    const requiresNotes =
      nextStatus === 'RESOLVED' ||
      nextStatus === 'DISMISSED' ||
      (nextStatus === 'OPEN' && (existing.status === 'RESOLVED' || existing.status === 'DISMISSED'));
    if (requiresNotes && (!notes || notes.length < 5)) {
      throw new BadRequestException(
        `Meaningful review notes (at least 5 characters) are required to set status to ${nextStatus}.`,
      );
    }

    const now = new Date();
    const updated = await withPrismaRls(this.prisma, this.actorScope(actor), async (tx) => {
      const updateData = {
        status: nextStatus,
        reviewedByUserId: actor.id,
        reviewedAt: now,
        ...(nextStatus === 'RESOLVED' || nextStatus === 'DISMISSED'
          ? { resolvedAt: now }
          : { resolvedAt: null }),
      };

      if (typeof tx.operationalAnomaly.updateMany === 'function') {
        const res = await tx.operationalAnomaly.updateMany({
          where: { id: existing.id, status: existing.status },
          data: updateData,
        });
        if (res.count === 0) {
          throw new ConflictException(
            'Anomaly status was modified concurrently by another reviewer. Refresh and try again.',
          );
        }
      } else {
        await tx.operationalAnomaly.update({
          where: { id: existing.id },
          data: updateData,
        });
      }

      const saved = await tx.operationalAnomaly.findFirstOrThrow({
        where: { id: existing.id },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          employee: { select: { firstName: true, lastName: true } },
          customer: { select: { name: true } },
          reviewedByUser: { select: { firstName: true, lastName: true } },
        },
      });

      await tx.anomalyReviewEvent.create({
        data: {
          anomalyId: existing.id,
          actorUserId: actor.id,
          previousStatus: existing.status,
          newStatus: nextStatus,
          reviewNotes: notes,
        },
      });

      return saved;
    });

    await this.auditService.record({
      organizationId: existing.organizationId,
      actorId: actor.id,
      action: 'ANOMALY_STATUS_UPDATED',
      resourceType: 'operational_anomaly',
      resourceId: existing.id,
      beforeState: { status: existing.status },
      afterState: { status: nextStatus, reviewNotes: notes },
    });

    await this.bumpOrgAnomalyCacheVersion(existing.organizationId);

    return this.toAnomalyRecord(updated);
  }

  // ==========================================================================
  // ON-DEMAND AI EXPLANATION & DISCUSS WITH AI
  // ==========================================================================

  async explainAnomaly(params: {
    actor: AuthenticatedUser;
    anomalyId: string;
    dto: ExplainAnomalyDto;
    requestId: string;
  }): Promise<OperationalAnomalyRecord> {
    const { actor, anomalyId, dto, requestId } = params;
    const anomaly = await this.findAuthorizedAnomaly(actor, anomalyId);

    if (
      !dto.forceRegenerate &&
      anomaly.explanationStatus === AnomalyExplanationStatus.COMPLETED &&
      anomaly.aiExplanation
    ) {
      return this.toAnomalyRecord(anomaly);
    }

    const limit = this.configService.get<number>('intelligence.anomalyExplainRateLimitPerHour', 30);
    const rate = await this.redisService.incrementWithTtl(`ai:anomaly:explain:${actor.id}`, 3600);
    if (rate > limit) {
      throw new HttpException(
        { code: 'AI_EXPLAIN_RATE_LIMITED', message: 'Hourly anomaly explanation limit reached.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const scopeLabel =
      anomaly.team?.name ??
      (anomaly.employee ? `${anomaly.employee.firstName} ${anomaly.employee.lastName}` : null) ??
      anomaly.customer?.name ??
      anomaly.organization?.name ??
      'Organization Scope';

    const aiEnabled = this.configService.get<boolean>('intelligence.enabled', false);
    let explanation: AnomalyAIExplanation;
    let explanationStatus: AnomalyExplanationStatus;

    if (!aiEnabled) {
      explanation = this.buildFallbackExplanation(anomaly, 'AI infrastructure disabled');
      explanationStatus = AnomalyExplanationStatus.SYSTEM_FALLBACK;
    } else {
      await this.usageQuota?.enforceTokenQuota(anomaly.organizationId);
      const sanitizedEvidence = this.sanitizeEvidenceForAI(
        anomaly.evidence as Record<string, unknown>,
      );
      const res = await this.intelligenceClient.explainAnomaly({
        correlationId: requestId,
        ruleCode: anomaly.ruleCode,
        category: anomaly.category,
        severity: anomaly.severity,
        detectionMethod: anomaly.detectionMethod,
        title: anomaly.title,
        summary: anomaly.summary,
        scopeLabel,
        observationStart: anomaly.observationStart.toISOString().slice(0, 10),
        observationEnd: anomaly.observationEnd.toISOString().slice(0, 10),
        observedMetric: anomaly.observedMetric as Record<string, unknown>,
        baselineMetric: (anomaly.baselineMetric as Record<string, unknown>) ?? null,
        evidence: sanitizedEvidence,
        limitations: Array.isArray(anomaly.limitations) ? (anomaly.limitations as string[]) : [],
      });

      if (!res.ok || !res.data?.explanation) {
        explanation = this.buildFallbackExplanation(
          anomaly,
          res.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
        );
        explanationStatus = AnomalyExplanationStatus.SYSTEM_FALLBACK;
        await this.usageQuota?.recordUsage({
          organizationId: anomaly.organizationId,
          userId: actor.id,
          requestId,
          feature: 'ANOMALY_EXPLANATION',
          provider: 'system-deterministic',
          status: 'FALLBACK',
          latencyMs: res.latencyMs,
          isFallback: true,
          errorCode: res.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
        });
      } else {
        const exp = res.data.explanation;
        const combinedText = [
          exp.summary,
          exp.whyReviewNeeded,
          ...exp.evidenceReferences,
          ...exp.suggestedReviewSteps,
        ].join(' ');

        if (DISALLOWED_JUDGMENT_TERMS.test(combinedText)) {
          explanation = this.buildFallbackExplanation(
            anomaly,
            'Guardrail rejected judgmental phrasing',
          );
          explanationStatus = AnomalyExplanationStatus.SYSTEM_FALLBACK;
          await this.usageQuota?.recordUsage({
            organizationId: anomaly.organizationId,
            userId: actor.id,
            requestId,
            feature: 'ANOMALY_EXPLANATION',
            provider: 'system-deterministic',
            model: res.data.model ?? null,
            status: 'FALLBACK',
            inputTokens: res.data.usage?.promptTokens ?? null,
            outputTokens: res.data.usage?.completionTokens ?? null,
            totalTokens: res.data.usage?.totalTokens ?? null,
            latencyMs: res.latencyMs,
            isFallback: true,
            errorCode: 'ANOMALY_GUARDRAIL_FALLBACK',
          });
        } else {
          explanation = {
            summary: exp.summary,
            whyReviewNeeded: exp.whyReviewNeeded,
            evidenceReferences: exp.evidenceReferences.slice(0, 6),
            dataLimitations: exp.dataLimitations.slice(0, 5),
            suggestedReviewSteps: exp.suggestedReviewSteps.slice(0, 5),
            isSystemFallback: false,
            provider: res.data.provider || 'gemini',
            model: res.data.model ?? null,
            generatedAt: new Date().toISOString(),
          };
          explanationStatus = AnomalyExplanationStatus.COMPLETED;
          await this.usageQuota?.recordUsage({
            organizationId: anomaly.organizationId,
            userId: actor.id,
            requestId,
            feature: 'ANOMALY_EXPLANATION',
            provider: res.data.provider || 'gemini',
            model: res.data.model ?? null,
            status: 'SUCCEEDED',
            inputTokens: res.data.usage?.promptTokens ?? null,
            outputTokens: res.data.usage?.completionTokens ?? null,
            totalTokens: res.data.usage?.totalTokens ?? null,
            latencyMs: res.data.latencyMs,
          });
        }
      }
    }

    const updated = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      db.operationalAnomaly.update({
        where: { id: anomaly.id },
        data: {
          aiExplanation: explanation as unknown as Prisma.InputJsonValue,
          explanationStatus,
        },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          employee: { select: { firstName: true, lastName: true } },
          customer: { select: { name: true } },
          reviewedByUser: { select: { firstName: true, lastName: true } },
        },
      }),
    );

    await this.auditService.record({
      organizationId: anomaly.organizationId,
      actorId: actor.id,
      action: 'ANOMALY_EXPLAINED',
      resourceType: 'operational_anomaly',
      resourceId: anomaly.id,
      afterState: { explanationStatus, provider: explanation.provider },
    });

    await this.bumpOrgAnomalyCacheVersion(anomaly.organizationId);

    return this.toAnomalyRecord(updated);
  }

  async createDiscussionConversation(
    actor: AuthenticatedUser,
    anomalyId: string,
  ): Promise<{ conversationId: string; title: string; reused: boolean }> {
    const anomaly = await this.findAuthorizedAnomaly(actor, anomalyId);

    const shortTag = anomaly.id.slice(0, 8);
    const convTitle = `Review Anomaly [${shortTag}]: ${anomaly.title}`.slice(0, 160);
    const existing = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      db.aIConversation.findFirst({
        where: { ownerUserId: actor.id, deletedAt: null, title: convTitle },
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
      startDate: anomaly.observationStart.toISOString().slice(0, 10),
      endDate: anomaly.observationEnd.toISOString().slice(0, 10),
      organizationId: anomaly.organizationId,
      ...(anomaly.teamId ? { teamId: anomaly.teamId } : {}),
      ...(anomaly.employeeId ? { employeeId: anomaly.employeeId } : {}),
    };

    const entityLabel =
      anomaly.employee
        ? `Employee: ${anomaly.employee.firstName} ${anomaly.employee.lastName}`
        : anomaly.team
          ? `Team: ${anomaly.team.name}`
          : anomaly.customer
            ? `Customer: ${anomaly.customer.name}`
            : `Organization: ${anomaly.organization?.name ?? anomaly.organizationId}`;

    const sanitizedEvidence = this.sanitizeEvidenceForAI(
      (anomaly.evidence as Record<string, unknown>) ?? {},
    );
    const observedStr = JSON.stringify(anomaly.observedMetric ?? {}).slice(0, 220);
    const baselineStr = anomaly.baselineMetric
      ? JSON.stringify(anomaly.baselineMetric).slice(0, 200)
      : 'Threshold rule';
    const evidenceStr = JSON.stringify(sanitizedEvidence).slice(0, 260);

    const summarySnippet = [
      `Reference Anomaly (${anomaly.id}): ${anomaly.title}`,
      `Rule: ${anomaly.ruleCode} (v${anomaly.ruleVersion}) | Category: ${anomaly.category} | Severity: ${anomaly.severity} | Status: ${anomaly.status}`,
      `Scope: ${entityLabel} | Window: ${activeFilters.startDate} to ${activeFilters.endDate} | Occurrences: ${anomaly.occurrenceCount}`,
      `Summary: ${anomaly.summary.slice(0, 280)}`,
      `Observed: ${observedStr} | Baseline/Threshold: ${baselineStr}`,
      `Evidence: ${evidenceStr}`,
    ]
      .join('\n')
      .slice(0, 1200);

    const conv = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      db.aIConversation.create({
        data: {
          ownerUserId: actor.id,
          organizationId: actor.organizationId,
          title: convTitle,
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
  // RULE CONFIGURATION APIs
  // ==========================================================================

  async listRuleConfigurations(
    actor: AuthenticatedUser,
    query: ListAnomalyRulesQueryDto,
  ): Promise<AnomalyRuleConfigurationView[]> {
    this.ensureWebActor(actor);
    const targetOrgId = this.resolveTargetOrgIdForRead(actor, query.organizationId);

    const overrides = targetOrgId
      ? await withPrismaRls(this.prisma, this.actorScope(actor, targetOrgId), (db) =>
          db.anomalyRuleConfiguration.findMany({
            where: { organizationId: targetOrgId },
          }),
        )
      : [];
    const overrideMap = new Map(overrides.map((o) => [o.ruleCode, o]));

    return ANOMALY_RULE_DEFINITIONS.map((def) => {
      const ov = overrideMap.get(def.ruleCode);
      const thresholds =
        ov?.thresholdConfiguration &&
        typeof ov.thresholdConfiguration === 'object' &&
        !Array.isArray(ov.thresholdConfiguration)
          ? { ...def.defaultThresholds, ...(ov.thresholdConfiguration as Record<string, number>) }
          : { ...def.defaultThresholds };

      return {
        ruleCode: def.ruleCode,
        category: def.category,
        name: def.name,
        description: def.description,
        supportedEntities: def.supportedEntities,
        detectionMethod: def.detectionMethod,
        enabled: ov ? ov.enabled : def.defaultEnabled,
        observationWindowDays: ov ? ov.observationWindowDays : def.defaultObservationWindowDays,
        minimumSampleSize: ov ? ov.minimumSampleSize : def.defaultMinimumSampleSize,
        thresholdConfiguration: thresholds,
        defaultThresholds: def.defaultThresholds,
        defaultObservationWindowDays: def.defaultObservationWindowDays,
        defaultMinimumSampleSize: def.defaultMinimumSampleSize,
        severityCriteria: def.severityCriteria,
        version: ov ? ov.version : 1,
        isCustomized: Boolean(ov),
        updatedAt: ov ? ov.updatedAt.toISOString() : null,
      };
    });
  }

  async updateRuleConfiguration(params: {
    actor: AuthenticatedUser;
    ruleCode: string;
    dto: UpdateAnomalyRuleDto;
  }): Promise<AnomalyRuleConfigurationView> {
    const { actor, ruleCode, dto } = params;
    this.ensureWebActor(actor);

    if (actor.role !== SystemRole.SUPER_ADMIN && actor.role !== SystemRole.ORGANIZATION_ADMIN) {
      throw new ForbiddenException('Only Organization Admins or Super Admins can modify anomaly rules.');
    }

    const targetOrgId =
      actor.role === SystemRole.SUPER_ADMIN
        ? dto.organizationId ?? this.requireNonEmptyOrg(dto.organizationId)
        : this.scopeService.requireOrganizationId(actor);

    const validated = validateRuleUpdateInput({
      ruleCode,
      observationWindowDays: dto.resetToDefaults ? undefined : dto.observationWindowDays,
      minimumSampleSize: dto.resetToDefaults ? undefined : dto.minimumSampleSize,
      thresholdConfiguration: dto.resetToDefaults ? undefined : dto.thresholdConfiguration,
    });

    const { existing, saved, nextThresholds } = await withPrismaRls(
      this.prisma,
      this.actorScope(actor, targetOrgId),
      async (db) => {
        const prev = await db.anomalyRuleConfiguration.findFirst({
          where: { organizationId: targetOrgId, ruleCode },
        });

        const nextEnabled = dto.resetToDefaults
          ? validated.def.defaultEnabled
          : (dto.enabled ?? prev?.enabled ?? validated.def.defaultEnabled);
        const nextWindow = dto.resetToDefaults
          ? validated.def.defaultObservationWindowDays
          : (validated.observationWindowDays ??
            prev?.observationWindowDays ??
            validated.def.defaultObservationWindowDays);
        const nextMinSample = dto.resetToDefaults
          ? validated.def.defaultMinimumSampleSize
          : (validated.minimumSampleSize ??
            prev?.minimumSampleSize ??
            validated.def.defaultMinimumSampleSize);
        const computedThresholds = dto.resetToDefaults
          ? validated.def.defaultThresholds
          : (validated.thresholdConfiguration ??
            (prev?.thresholdConfiguration as Record<string, number> | undefined) ??
            validated.def.defaultThresholds);
        const nextVersion = prev ? prev.version + 1 : 2;

        const row = prev
          ? await db.anomalyRuleConfiguration.update({
              where: { id: prev.id },
              data: {
                enabled: nextEnabled,
                observationWindowDays: nextWindow,
                minimumSampleSize: nextMinSample,
                thresholdConfiguration: computedThresholds as Prisma.InputJsonValue,
                version: nextVersion,
                updatedByUserId: actor.id,
              },
            })
          : await db.anomalyRuleConfiguration.create({
              data: {
                organizationId: targetOrgId,
                ruleCode,
                category: validated.def.category as AnomalyCategory,
                enabled: nextEnabled,
                observationWindowDays: nextWindow,
                minimumSampleSize: nextMinSample,
                thresholdConfiguration: computedThresholds as Prisma.InputJsonValue,
                version: nextVersion,
                updatedByUserId: actor.id,
              },
            });

        return { existing: prev, saved: row, nextThresholds: computedThresholds };
      },
    );

    await this.auditService.record({
      organizationId: targetOrgId,
      actorId: actor.id,
      action: 'ANOMALY_RULE_UPDATED',
      resourceType: 'anomaly_rule_configuration',
      resourceId: saved.id,
      beforeState: existing
        ? { version: existing.version, enabled: existing.enabled }
        : { version: 1, enabled: validated.def.defaultEnabled },
      afterState: { version: saved.version, enabled: saved.enabled, ruleCode },
    });

    await this.bumpOrgAnomalyCacheVersion(targetOrgId);

    return {
      ruleCode: validated.def.ruleCode,
      category: validated.def.category,
      name: validated.def.name,
      description: validated.def.description,
      supportedEntities: validated.def.supportedEntities,
      detectionMethod: validated.def.detectionMethod,
      enabled: saved.enabled,
      observationWindowDays: saved.observationWindowDays,
      minimumSampleSize: saved.minimumSampleSize,
      thresholdConfiguration: nextThresholds,
      defaultThresholds: validated.def.defaultThresholds,
      defaultObservationWindowDays: validated.def.defaultObservationWindowDays,
      defaultMinimumSampleSize: validated.def.defaultMinimumSampleSize,
      severityCriteria: validated.def.severityCriteria,
      version: saved.version,
      isCustomized: true,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  // ==========================================================================
  // DETECTION RUNS & BACKGROUND WORKER EXECUTION
  // ==========================================================================

  async triggerDetectionRun(params: {
    actor: AuthenticatedUser;
    dto: TriggerAnomalyDetectionDto;
  }): Promise<{ runs: AnomalyDetectionRunRecord[]; queuedCount: number }> {
    const { actor, dto } = params;
    this.ensureWebActor(actor);

    if (actor.role !== SystemRole.SUPER_ADMIN && actor.role !== SystemRole.ORGANIZATION_ADMIN) {
      throw new ForbiddenException(
        'Only Organization Admins or Super Admins can trigger manual anomaly detection runs.',
      );
    }

    const rateLimit = this.configService.get<number>('intelligence.anomalyManualRateLimitPerHour', 12);
    const rate = await this.redisService.incrementWithTtl(`ai:anomaly:manual:${actor.id}`, 3600);
    if (rate > rateLimit) {
      throw new HttpException(
        { code: 'ANOMALY_RUN_RATE_LIMITED', message: 'Hourly manual anomaly detection limit reached.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let orgIds: string[] = [];
    if (actor.role === SystemRole.SUPER_ADMIN) {
      if (dto.organizationId) {
        const org = await this.prisma.organization.findFirst({
          where: { id: dto.organizationId, deletedAt: null, isActive: true },
          select: { id: true },
        });
        if (!org) throw new NotFoundException('Target active organization not found.');
        orgIds = [org.id];
      } else {
        const activeOrgs = await this.prisma.organization.findMany({
          where: { deletedAt: null, isActive: true },
          select: { id: true },
          take: 50,
        });
        orgIds = activeOrgs.map((o) => o.id);
      }
    } else {
      orgIds = [this.scopeService.requireOrganizationId(actor)];
    }

    const runs: AnomalyDetectionRunRecord[] = [];
    for (const orgId of orgIds) {
      const createdRun = await withPrismaRls(this.prisma, this.actorScope(actor, orgId), (db) =>
        db.anomalyDetectionRun.create({
          data: {
            organizationId: orgId,
            triggerType: AnomalyRunTriggerType.MANUAL,
            status: AnomalyRunStatus.QUEUED,
          },
          include: { organization: { select: { name: true } } },
        }),
      );
      await this.enqueueRunJob(
        {
          runId: createdRun.id,
          organizationId: orgId,
          triggerType: 'MANUAL',
          requestedByUserId: actor.id,
        },
        `anomaly-run-${createdRun.id}`,
      );
      runs.push(this.toRunRecord(createdRun));
    }

    await this.auditService.record({
      organizationId: orgIds.length === 1 ? orgIds[0]! : null,
      actorId: actor.id,
      action: 'ANOMALY_DETECTION_TRIGGERED',
      resourceType: 'anomaly_detection_run',
      resourceId: runs[0]?.id ?? null,
      afterState: { orgCount: orgIds.length },
    });

    return { runs, queuedCount: runs.length };
  }

  async listDetectionRuns(
    actor: AuthenticatedUser,
    organizationId?: string,
  ): Promise<AnomalyDetectionRunRecord[]> {
    this.ensureWebActor(actor);
    const targetOrgId =
      actor.role === SystemRole.SUPER_ADMIN
        ? organizationId
        : this.scopeService.requireOrganizationId(actor);

    const rows = await withPrismaRls(this.prisma, this.actorScope(actor, targetOrgId), (db) =>
      db.anomalyDetectionRun.findMany({
        where: {
          ...(targetOrgId ? { organizationId: targetOrgId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { organization: { select: { name: true } } },
      }),
    );
    return rows.map((r) => this.toRunRecord(r));
  }

  async triggerScheduledEvaluations(now = new Date()): Promise<number> {
    const intervalMin = this.configService.get<number>(
      'intelligence.anomalyEvaluationIntervalMinutes',
      60,
    );
    const bucket = Math.floor(now.getTime() / (intervalMin * 60_000));

    const activeOrgs = await this.prisma.organization.findMany({
      where: { deletedAt: null, isActive: true },
      select: { id: true },
      take: 100,
    });

    let queued = 0;
    for (const org of activeOrgs) {
      const slotKey = `ai:anomaly:sched:org:${org.id}:${bucket}`;
      const acquired = await this.redisService.acquireLock(slotKey, String(bucket), intervalMin * 60);
      if (!acquired) continue;

      const run = await withPrismaRls(
        this.prisma,
        { organizationId: org.id, role: 'SYSTEM_WORKER' },
        (db) =>
          db.anomalyDetectionRun.create({
            data: {
              organizationId: org.id,
              triggerType: AnomalyRunTriggerType.SCHEDULED,
              status: AnomalyRunStatus.QUEUED,
            },
          }),
      );
      await this.enqueueRunJob(
        {
          runId: run.id,
          organizationId: org.id,
          triggerType: 'SCHEDULED',
        },
        `anomaly-sched-${org.id}-${bucket}`,
      );
      queued += 1;
    }
    return queued;
  }

  async executeDetectionRunJob(payload: AnomalyDetectionJobPayload): Promise<AnomalyDetectionRunRecord> {
    const startedAt = new Date();
    const workerScope = { organizationId: payload.organizationId, role: 'SYSTEM_WORKER' };
    await withPrismaRls(this.prisma, workerScope, (db) =>
      db.anomalyDetectionRun.update({
        where: { id: payload.runId },
        data: { status: AnomalyRunStatus.RUNNING, startedAt },
      }),
    );

    try {
      const evalSummary = await this.engine.evaluateOrganization({
        organizationId: payload.organizationId,
      });

      const persisted: Array<{
        id: string;
        title: string;
        severity: AnomalySeverity;
        teamId: string | null;
        organizationId: string;
        occurrenceCount: number;
        shouldNotify: boolean;
      }> = [];

      for (const candidate of evalSummary.candidates) {
        const upserted = await this.upsertAnomalyWithDeduplication(candidate);
        persisted.push(upserted);
      }

      await this.notifyManagementForAnomalies(
        persisted.filter((p) => p.shouldNotify),
      );

      if (this.recommendationService && process.env.NODE_ENV !== 'test') {
        void this.recommendationService
          .triggerPostAnomalyEvaluation(payload.organizationId)
          .catch((err) =>
            this.logger.warn(`Post-anomaly recommendation hook skipped: ${(err as Error).message}`),
          );
      }

      const completed = await withPrismaRls(this.prisma, workerScope, (db) =>
        db.anomalyDetectionRun.update({
          where: { id: payload.runId },
          data: {
            status: AnomalyRunStatus.COMPLETED,
            completedAt: new Date(),
            evaluatedRuleCount: evalSummary.evaluatedRuleCount,
            detectedCount: evalSummary.candidates.length,
            skippedCount: evalSummary.skippedCount,
            insufficientDataCount: evalSummary.insufficientDataCount,
          },
          include: { organization: { select: { name: true } } },
        }),
      );

      await this.bumpOrgAnomalyCacheVersion(payload.organizationId);

      return this.toRunRecord(completed);
    } catch (err) {
      await withPrismaRls(this.prisma, workerScope, (db) =>
        db.anomalyDetectionRun.update({
          where: { id: payload.runId },
          data: {
            status: AnomalyRunStatus.FAILED,
            completedAt: new Date(),
            failureMetadata: {
              message: err instanceof Error ? err.message : 'Anomaly detection failed.',
            } as Prisma.InputJsonValue,
          },
        }),
      );
      throw err;
    }
  }

  private async upsertAnomalyWithDeduplication(candidate: DetectedAnomalyCandidate) {
    const workerScope = { organizationId: candidate.organizationId, role: 'SYSTEM_WORKER' };
    const existing = await withPrismaRls(this.prisma, workerScope, (db) =>
      db.operationalAnomaly.findFirst({
        where: { fingerprint: candidate.fingerprint },
      }),
    );

    const now = new Date();

    if (!existing) {
      try {
        const created = await withPrismaRls(this.prisma, workerScope, (db) =>
          db.operationalAnomaly.create({
            data: {
              organizationId: candidate.organizationId,
              teamId: candidate.teamId,
              employeeId: candidate.employeeId,
              customerId: candidate.customerId,
              ruleCode: candidate.ruleCode,
              ruleVersion: candidate.ruleVersion,
              category: candidate.category,
              severity: candidate.severity,
              status: AnomalyStatus.OPEN,
              detectionMethod: candidate.detectionMethod,
              title: candidate.title,
              summary: candidate.summary,
              observationStart: candidate.observationStart,
              observationEnd: candidate.observationEnd,
              observedMetric: candidate.observedMetric as Prisma.InputJsonValue,
              baselineMetric: candidate.baselineMetric
                ? (candidate.baselineMetric as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              evidence: candidate.evidence as Prisma.InputJsonValue,
              limitations: candidate.limitations as Prisma.InputJsonValue,
              fingerprint: candidate.fingerprint,
              evidenceHash: candidate.evidenceHash,
              occurrenceCount: 1,
              firstDetectedAt: now,
              lastDetectedAt: now,
            },
          }),
        );
        return {
          id: created.id,
          title: created.title,
          severity: created.severity,
          teamId: created.teamId,
          organizationId: created.organizationId,
          occurrenceCount: created.occurrenceCount,
          shouldNotify: true,
        };
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
          throw err;
        }
        // Lost race to parallel worker; fall through to update path
      }
    }

    const row =
      existing ??
      (await withPrismaRls(this.prisma, workerScope, (db) =>
        db.operationalAnomaly.findFirstOrThrow({
          where: { fingerprint: candidate.fingerprint },
        }),
      ));

    const evidenceChanged = row.evidenceHash !== candidate.evidenceHash;
    const isResolvedOrDismissed = row.status === 'RESOLVED' || row.status === 'DISMISSED';

    // Do not inflate occurrences or spam notifications if same evidence re-evaluated while open
    if (!evidenceChanged && !isResolvedOrDismissed) {
      const updated = await withPrismaRls(this.prisma, workerScope, (db) =>
        db.operationalAnomaly.update({
          where: { id: row.id },
          data: { lastDetectedAt: now },
        }),
      );
      return {
        id: updated.id,
        title: updated.title,
        severity: updated.severity,
        teamId: updated.teamId,
        organizationId: updated.organizationId,
        occurrenceCount: updated.occurrenceCount,
        shouldNotify: false,
      };
    }

    const nextOccurrence = evidenceChanged ? row.occurrenceCount + 1 : row.occurrenceCount;
    const shouldReopen = isResolvedOrDismissed && evidenceChanged;

    const updated = await withPrismaRls(this.prisma, workerScope, async (tx) => {
      const saved = await tx.operationalAnomaly.update({
        where: { id: row.id },
        data: {
          ruleVersion: candidate.ruleVersion,
          severity: candidate.severity,
          ...(shouldReopen ? { status: AnomalyStatus.OPEN, resolvedAt: null } : {}),
          title: candidate.title,
          summary: candidate.summary,
          observationStart: candidate.observationStart,
          observationEnd: candidate.observationEnd,
          observedMetric: candidate.observedMetric as Prisma.InputJsonValue,
          baselineMetric: candidate.baselineMetric
            ? (candidate.baselineMetric as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          evidence: candidate.evidence as Prisma.InputJsonValue,
          limitations: candidate.limitations as Prisma.InputJsonValue,
          evidenceHash: candidate.evidenceHash,
          occurrenceCount: nextOccurrence,
          lastDetectedAt: now,
          ...(evidenceChanged ? { explanationStatus: AnomalyExplanationStatus.NOT_REQUESTED } : {}),
        },
      });

      if (shouldReopen) {
        await tx.anomalyReviewEvent.create({
          data: {
            anomalyId: row.id,
            actorUserId: null,
            previousStatus: row.status,
            newStatus: AnomalyStatus.OPEN,
            reviewNotes: `System detected recurring evidence (occurrence #${nextOccurrence}). Prior review history preserved.`,
          },
        });
      }

      return saved;
    });

    return {
      id: updated.id,
      title: updated.title,
      severity: updated.severity,
      teamId: updated.teamId,
      organizationId: updated.organizationId,
      occurrenceCount: updated.occurrenceCount,
      shouldNotify: shouldReopen,
    };
  }

  private async notifyManagementForAnomalies(
    anomalies: Array<{
      id: string;
      title: string;
      severity: AnomalySeverity;
      teamId: string | null;
      organizationId: string;
      occurrenceCount: number;
    }>,
  ) {
    if (anomalies.length === 0) return;
    const minSev = this.configService.get<'LOW' | 'MEDIUM' | 'HIGH'>(
      'intelligence.anomalyNotifyMinSeverity',
      'MEDIUM',
    );
    const sevRank: Record<AnomalySeverity, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };
    const eligible = anomalies.filter((a) => sevRank[a.severity] >= sevRank[minSev]);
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
    for (const anomaly of eligible.slice(0, 15)) {
      const recipients = new Set(orgAdmins.map((u) => u.id));
      if (anomaly.teamId) {
        if (!teamLeaderCache.has(anomaly.teamId)) {
          const team = await this.prisma.team.findFirst({
            where: { id: anomaly.teamId, deletedAt: null },
            select: { leaderId: true },
          });
          teamLeaderCache.set(anomaly.teamId, team?.leaderId ?? null);
        }
        const tlId = teamLeaderCache.get(anomaly.teamId);
        if (tlId) recipients.add(tlId);
      }

      for (const userId of recipients) {
        await this.notificationsService.createInAppNotification({
          userId,
          organizationId: anomaly.organizationId,
          title: `Operational Anomaly (${anomaly.severity})`,
          body: `${anomaly.title} detected. Open Anomaly Detection to review supporting evidence.`,
          actionUrl: `/intelligence?tab=anomalies&anomalyId=${anomaly.id}`,
          dedupeKey: `anomaly-${anomaly.id}-occ-${anomaly.occurrenceCount}-u-${userId}`,
          metadata: {
            anomalyId: anomaly.id,
            severity: anomaly.severity,
            occurrenceCount: anomaly.occurrenceCount,
          },
        });
      }
    }
  }

  // ==========================================================================
  // AUTHORIZATION, SANITIZATION & HELPERS
  // ==========================================================================

  private actorScope(actor: AuthenticatedUser, organizationOverride?: string) {
    return {
      userId: actor.id,
      organizationId: organizationOverride ?? actor.organizationId ?? null,
      role: actor.role,
    };
  }

  private ensureWebActor(actor: AuthenticatedUser): void {
    if (
      actor.role === SystemRole.SUPER_ADMIN ||
      actor.role === SystemRole.FIELD_AGENT ||
      actor.platform !== 'web'
    ) {
      throw new ForbiddenException('Your role does not have access to Anomaly Detection.');
    }
  }

  private resolveTargetOrgIdForRead(
    actor: AuthenticatedUser,
    requestedOrgId?: string,
  ): string | undefined {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      return requestedOrgId;
    }
    if (requestedOrgId && requestedOrgId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization anomaly access is denied.');
    }
    return this.scopeService.requireOrganizationId(actor);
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

  private async getOrgAnomalyCacheVersion(orgId: string): Promise<string> {
    try {
      const val = await this.redisService.getFlag(`ai:anomaly:ver:${orgId}`);
      return val ?? '1';
    } catch {
      return '1';
    }
  }

  private async bumpOrgAnomalyCacheVersion(orgId: string | null | undefined): Promise<void> {
    if (!orgId) return;
    try {
      const next = await this.redisService.incrementWithTtl(`ai:anomaly:ver_seq:${orgId}`, 86400 * 7);
      await this.redisService.setFlag(`ai:anomaly:ver:${orgId}`, String(next), 86400 * 7);
    } catch {
      // Ignore non-critical cache invalidation failures
    }
  }

  private async buildOverviewCacheKey(params: {
    actor: AuthenticatedUser;
    orgId: string;
    teamIdsScope: string[];
    query: AnomalyOverviewQueryDto;
    timezone: string;
  }): Promise<string | null> {
    try {
      const ver = await this.getOrgAnomalyCacheVersion(params.orgId);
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
            severity: params.query.severity ?? null,
            status: params.query.status ?? null,
            startDate: params.query.startDate ?? null,
            endDate: params.query.endDate ?? null,
            search: params.query.search?.trim() ?? null,
            days: params.query.days ?? 30,
            timezone: params.timezone,
          }),
        )
        .digest('hex')
        .slice(0, 16);
      return `ai:anomaly:ov:v${ver}:org:${params.orgId}:${roleScope}:${filterHash}`;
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
      category?: AnomalyCategory;
      severity?: AnomalySeverity;
      status?: AnomalyStatus;
      startDate?: string;
      endDate?: string;
      search?: string;
    },
  ): Promise<{
    where: Prisma.OperationalAnomalyWhereInput;
    timezone: string;
    targetOrgId?: string;
    teamIdsScope: string[];
    startDateKey?: string;
    endDateKey?: string;
  }> {
    const targetOrgId = this.resolveTargetOrgIdForRead(actor, filters.organizationId);
    const timezone = await this.resolveOrganizationTimezone(actor, targetOrgId);
    const dateRange = this.validateAndResolveDateRange(
      filters.startDate,
      filters.endDate,
      timezone,
    );

    let scopedTeamConstraint: Prisma.OperationalAnomalyWhereInput = {};
    let teamIdsScope: string[] = [];
    if (actor.role === SystemRole.TEAM_LEADER) {
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      teamIdsScope = tlScope.teamIds;
      if (filters.teamId && !tlScope.teamIds.includes(filters.teamId)) {
        throw new ForbiddenException('Cross-team anomaly access is denied.');
      }
      if (filters.employeeId && !tlScope.employeeIds.includes(filters.employeeId)) {
        throw new ForbiddenException('Requested employee is outside your assigned teams.');
      }
      scopedTeamConstraint = filters.teamId
        ? { teamId: filters.teamId }
        : { teamId: { in: tlScope.teamIds } };
    } else if (filters.teamId) {
      teamIdsScope = [filters.teamId];
      scopedTeamConstraint = { teamId: filters.teamId };
    }

    const search = filters.search?.trim();
    const ruleCode = filters.ruleCode?.trim();

    const where: Prisma.OperationalAnomalyWhereInput = {
      ...(targetOrgId ? { organizationId: targetOrgId } : {}),
      ...scopedTeamConstraint,
      ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
      ...(ruleCode ? { ruleCode } : {}),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.severity ? { severity: filters.severity } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(dateRange.startUtc ? { observationEnd: { gte: dateRange.startUtc } } : {}),
      ...(dateRange.endUtc ? { observationStart: { lte: dateRange.endUtc } } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { summary: { contains: search, mode: 'insensitive' } },
              { ruleCode: { contains: search, mode: 'insensitive' } },
              { team: { name: { contains: search, mode: 'insensitive' } } },
              { employee: { firstName: { contains: search, mode: 'insensitive' } } },
              { employee: { lastName: { contains: search, mode: 'insensitive' } } },
              { customer: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    return {
      where,
      timezone,
      targetOrgId,
      teamIdsScope,
      startDateKey: dateRange.startDateKey,
      endDateKey: dateRange.endDateKey,
    };
  }

  private async findAuthorizedAnomaly(actor: AuthenticatedUser, anomalyId: string) {
    this.ensureWebActor(actor);

    const row = await withPrismaRls(this.prisma, this.actorScope(actor), (db) =>
      db.operationalAnomaly.findFirst({
        where: { id: anomalyId },
        include: {
          organization: { select: { name: true } },
          team: { select: { name: true } },
          employee: { select: { firstName: true, lastName: true } },
          customer: { select: { name: true } },
          reviewedByUser: { select: { firstName: true, lastName: true } },
        },
      }),
    );
    if (!row) {
      throw new NotFoundException('Operational anomaly not found.');
    }

    if (actor.role !== SystemRole.SUPER_ADMIN) {
      if (!actor.organizationId || row.organizationId !== actor.organizationId) {
        throw new ForbiddenException('Cross-organization anomaly access is denied.');
      }
      if (actor.role === SystemRole.TEAM_LEADER) {
        const tlScope = await this.scopeService.getTeamLeaderScope(actor);
        const teamAllowed = row.teamId !== null && tlScope.teamIds.includes(row.teamId);
        const employeeAllowed = row.employeeId !== null && tlScope.employeeIds.includes(row.employeeId);
        if (!teamAllowed && !employeeAllowed) {
          throw new ForbiddenException(
            'You are not authorized to access anomalies outside your currently assigned teams.',
          );
        }
      }
    }

    return row;
  }

  private buildFallbackExplanation(
    anomaly: {
      summary: string;
      ruleCode: string;
      detectionMethod: string;
      limitations: Prisma.JsonValue | null;
      evidence: Prisma.JsonValue;
    },
    reason: string,
  ): AnomalyAIExplanation {
    const evObj =
      anomaly.evidence && typeof anomaly.evidence === 'object' && !Array.isArray(anomaly.evidence)
        ? (anomaly.evidence as Record<string, unknown>)
        : {};
    const sampleSize = evObj.sampleSize !== undefined ? `Sample size evaluated: ${evObj.sampleSize}` : null;

    return {
      summary: `System-generated explanation (${reason}): ${anomaly.summary}`,
      whyReviewNeeded: `Triggered deterministically via ${anomaly.ruleCode} (${anomaly.detectionMethod}).`,
      evidenceReferences: [
        ...(sampleSize ? [sampleSize] : []),
        `Rule Code: ${anomaly.ruleCode}`,
      ],
      dataLimitations: Array.isArray(anomaly.limitations)
        ? (anomaly.limitations as string[])
        : [],
      suggestedReviewSteps: [
        'Inspect supporting operational records for the flagged observation window.',
        'Consult with the team lead or employee before recording a review decision.',
        'Mark as RESOLVED once addressed or DISMISSED with notes if explained by operational exceptions.',
      ],
      isSystemFallback: true,
      provider: 'system-deterministic',
      model: null,
      generatedAt: new Date().toISOString(),
    };
  }

  private sanitizeEvidenceForAI(evidence: Record<string, unknown>): Record<string, unknown> {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(evidence ?? {})) {
      if (['email', 'phone', 'ipAddress', 'password', 'token'].includes(k)) continue;
      clean[k] = Array.isArray(v) ? v.slice(0, 8) : v;
    }
    return clean;
  }

  private requireNonEmptyOrg(orgId?: string): string {
    if (!orgId) {
      throw new BadRequestException('organizationId is required when Super Admin updates org rule config.');
    }
    return orgId;
  }

  private async enqueueRunJob(
    payload: AnomalyDetectionJobPayload,
    jobId: string,
  ): Promise<string | null> {
    const workerScope = { organizationId: payload.organizationId, role: 'SYSTEM_WORKER' };
    if (!this.anomalyQueue) {
      if (process.env.NODE_ENV === 'test') return jobId;
      await withPrismaRls(this.prisma, workerScope, (db) =>
        db.anomalyDetectionRun.update({
          where: { id: payload.runId },
          data: {
            status: AnomalyRunStatus.FAILED,
            completedAt: new Date(),
            failureMetadata: { message: 'Anomaly queue not initialized.' },
          },
        }),
      );
      throw new ServiceUnavailableException('Anomaly detection queue is unavailable.');
    }

    try {
      const job = await this.anomalyQueue.add('evaluate-organization-anomalies', payload, {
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
        db.anomalyDetectionRun.update({
          where: { id: payload.runId },
          data: {
            status: AnomalyRunStatus.FAILED,
            completedAt: new Date(),
            failureMetadata: { message: (err as Error).message },
          },
        }),
      );
      throw new ServiceUnavailableException(
        `Anomaly detection queue unavailable: ${(err as Error).message}`,
      );
    }
  }

  private toAnomalyListRecord(row: {
    id: string;
    organizationId: string;
    teamId: string | null;
    employeeId: string | null;
    customerId: string | null;
    ruleCode: string;
    ruleVersion: number;
    category: AnomalyCategory;
    severity: AnomalySeverity;
    status: AnomalyStatus;
    detectionMethod: string;
    title: string;
    summary: string;
    observationStart: Date;
    observationEnd: Date;
    observedMetric: Prisma.JsonValue;
    occurrenceCount: number;
    firstDetectedAt: Date;
    lastDetectedAt: Date;
    explanationStatus: AnomalyExplanationStatus;
    reviewedByUserId: string | null;
    reviewedAt: Date | null;
    resolvedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    organization?: { name: string } | null;
    team?: { name: string } | null;
    employee?: { firstName: string; lastName: string } | null;
    customer?: { name: string } | null;
    reviewedByUser?: { firstName: string; lastName: string } | null;
  }): OperationalAnomalyRecord {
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
      ruleCode: row.ruleCode,
      ruleVersion: row.ruleVersion,
      ruleDefinition: null,
      category: row.category,
      severity: row.severity,
      status: row.status,
      detectionMethod: row.detectionMethod as OperationalAnomalyRecord['detectionMethod'],
      title: row.title,
      summary: row.summary,
      observationStart: row.observationStart.toISOString(),
      observationEnd: row.observationEnd.toISOString(),
      observedMetric: (row.observedMetric as Record<string, unknown>) ?? {},
      baselineMetric: null,
      evidence: {},
      limitations: [],
      fingerprint: '',
      occurrenceCount: row.occurrenceCount,
      firstDetectedAt: row.firstDetectedAt.toISOString(),
      lastDetectedAt: row.lastDetectedAt.toISOString(),
      aiExplanation: null,
      explanationStatus: row.explanationStatus,
      reviewedByUserId: row.reviewedByUserId,
      reviewedByName: row.reviewedByUser
        ? `${row.reviewedByUser.firstName} ${row.reviewedByUser.lastName}`
        : null,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toAnomalyRecord(row: {
    id: string;
    organizationId: string;
    teamId: string | null;
    employeeId: string | null;
    customerId: string | null;
    ruleCode: string;
    ruleVersion: number;
    category: AnomalyCategory;
    severity: AnomalySeverity;
    status: AnomalyStatus;
    detectionMethod: string;
    title: string;
    summary: string;
    observationStart: Date;
    observationEnd: Date;
    observedMetric: Prisma.JsonValue;
    baselineMetric: Prisma.JsonValue | null;
    evidence: Prisma.JsonValue;
    limitations: Prisma.JsonValue | null;
    fingerprint: string;
    occurrenceCount: number;
    firstDetectedAt: Date;
    lastDetectedAt: Date;
    aiExplanation: Prisma.JsonValue | null;
    explanationStatus: AnomalyExplanationStatus;
    reviewedByUserId: string | null;
    reviewedAt: Date | null;
    resolvedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    organization?: { name: string } | null;
    team?: { name: string } | null;
    employee?: { firstName: string; lastName: string } | null;
    customer?: { name: string } | null;
    reviewedByUser?: { firstName: string; lastName: string } | null;
  }): OperationalAnomalyRecord {
    const ruleDef = ANOMALY_RULE_DEFINITIONS.find((d) => d.ruleCode === row.ruleCode);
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
      ruleCode: row.ruleCode,
      ruleVersion: row.ruleVersion,
      ruleDefinition: ruleDef
        ? {
            name: ruleDef.name,
            description: ruleDef.description,
            severityCriteria: ruleDef.severityCriteria,
            requiredData: ruleDef.requiredData,
            supportedEntities: ruleDef.supportedEntities,
          }
        : null,
      category: row.category,
      severity: row.severity,
      status: row.status,
      detectionMethod: row.detectionMethod as OperationalAnomalyRecord['detectionMethod'],
      title: row.title,
      summary: row.summary,
      observationStart: row.observationStart.toISOString(),
      observationEnd: row.observationEnd.toISOString(),
      observedMetric: (row.observedMetric as Record<string, unknown>) ?? {},
      baselineMetric: (row.baselineMetric as Record<string, unknown>) ?? null,
      evidence: (row.evidence as Record<string, unknown>) ?? {},
      limitations: Array.isArray(row.limitations) ? (row.limitations as string[]) : [],
      fingerprint: row.fingerprint,
      occurrenceCount: row.occurrenceCount,
      firstDetectedAt: row.firstDetectedAt.toISOString(),
      lastDetectedAt: row.lastDetectedAt.toISOString(),
      aiExplanation: (row.aiExplanation as unknown as AnomalyAIExplanation) ?? null,
      explanationStatus: row.explanationStatus,
      reviewedByUserId: row.reviewedByUserId,
      reviewedByName: row.reviewedByUser
        ? `${row.reviewedByUser.firstName} ${row.reviewedByUser.lastName}`
        : null,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRunRecord(row: {
    id: string;
    organizationId: string | null;
    triggerType: AnomalyRunTriggerType;
    status: AnomalyRunStatus;
    startedAt: Date | null;
    completedAt: Date | null;
    evaluatedRuleCount: number;
    detectedCount: number;
    skippedCount: number;
    insufficientDataCount: number;
    failureMetadata: Prisma.JsonValue | null;
    createdAt: Date;
    organization?: { name: string } | null;
  }): AnomalyDetectionRunRecord {
    return {
      id: row.id,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      triggerType: row.triggerType,
      status: row.status,
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      evaluatedRuleCount: row.evaluatedRuleCount,
      detectedCount: row.detectedCount,
      skippedCount: row.skippedCount,
      insufficientDataCount: row.insufficientDataCount,
      failureMetadata: (row.failureMetadata as Record<string, unknown>) ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
