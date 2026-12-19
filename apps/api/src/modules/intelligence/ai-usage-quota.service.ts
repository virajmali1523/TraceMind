import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { AIUsageFeature, AIUsageStatus } from '@prisma/client';
import type {
  AIAdminOverviewResponse,
  AIQueueHealthSnapshot,
  AIUsageFeatureType,
  AIUsageStatusType,
  AuthenticatedUser,
} from '@tracemind/shared-types';
import { SystemRole } from '@tracemind/shared-types';
import type { Queue } from 'bullmq';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { RedisService } from '@/common/redis/redis.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls, type RlsExecutionScope } from '@/database/rls.util';
import { AIMetricsService } from './ai-metrics.service';
import { IntelligenceClient } from './intelligence.client';

@Injectable()
export class AIUsageQuotaService {
  private readonly logger = new Logger(AIUsageQuotaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly metricsService: AIMetricsService,
    private readonly intelligenceClient: IntelligenceClient,
    @Optional() @InjectQueue(TRACEMIND_QUEUES.BRIEFING_GENERATION) private readonly briefingQueue?: Queue,
    @Optional() @InjectQueue(TRACEMIND_QUEUES.ANOMALY_DETECTION) private readonly anomalyQueue?: Queue,
    @Optional()
    @InjectQueue(TRACEMIND_QUEUES.RECOMMENDATION_GENERATION)
    private readonly recQueue?: Queue,
    @Optional() @InjectQueue(TRACEMIND_QUEUES.REPORT_GENERATION) private readonly reportQueue?: Queue,
  ) {}

  async enforceTokenQuota(organizationId: string | null): Promise<void> {
    if (!organizationId) return;

    const dailyLimit = this.configService.get<number>('intelligence.dailyOrgTokenLimit', 250000);
    const monthlyLimit = this.configService.get<number>('intelligence.monthlyOrgTokenLimit', 3000000);
    const { dayKey, monthKey } = this.currentPeriodKeys();

    if (dailyLimit > 0) {
      const dailyUsed = await this.redisService.getCounterValue(
        `ai:tokens:daily:${organizationId}:${dayKey}`,
      );
      if (dailyUsed >= dailyLimit) {
        throw new HttpException(
          {
            code: 'AI_DAILY_TOKEN_QUOTA_EXCEEDED',
            message: `Daily AI token quota (${dailyLimit.toLocaleString()}) reached for your organization.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    if (monthlyLimit > 0) {
      const monthlyUsed = await this.redisService.getCounterValue(
        `ai:tokens:monthly:${organizationId}:${monthKey}`,
      );
      if (monthlyUsed >= monthlyLimit) {
        throw new HttpException(
          {
            code: 'AI_MONTHLY_TOKEN_QUOTA_EXCEEDED',
            message: `Monthly AI token quota (${monthlyLimit.toLocaleString()}) reached for your organization.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  async recordUsage(params: {
    organizationId: string | null;
    userId: string | null;
    requestId: string;
    feature: AIUsageFeatureType;
    provider: string;
    model?: string | null;
    status: AIUsageStatusType;
    inputTokens?: number | null;
    outputTokens?: number | null;
    totalTokens?: number | null;
    latencyMs?: number;
    retryCount?: number;
    cacheReused?: boolean;
    isFallback?: boolean;
    errorCode?: string | null;
  }): Promise<void> {
    const inputTokens =
      typeof params.inputTokens === 'number' && Number.isFinite(params.inputTokens)
        ? Math.max(0, Math.round(params.inputTokens))
        : null;
    const outputTokens =
      typeof params.outputTokens === 'number' && Number.isFinite(params.outputTokens)
        ? Math.max(0, Math.round(params.outputTokens))
        : null;
    const totalTokens =
      typeof params.totalTokens === 'number' && Number.isFinite(params.totalTokens)
        ? Math.max(0, Math.round(params.totalTokens))
        : inputTokens !== null && outputTokens !== null
          ? inputTokens + outputTokens
          : null;

    this.metricsService.recordAiEvent({
      feature: params.feature,
      status: params.status,
      inputTokens,
      outputTokens,
      totalTokens,
      latencyMs: params.latencyMs,
    });

    if (params.organizationId && totalTokens && totalTokens > 0) {
      const { dayKey, monthKey } = this.currentPeriodKeys();
      try {
        await Promise.all([
          this.redisService.incrementByWithTtl(
            `ai:tokens:daily:${params.organizationId}:${dayKey}`,
            totalTokens,
            48 * 3600,
          ),
          this.redisService.incrementByWithTtl(
            `ai:tokens:monthly:${params.organizationId}:${monthKey}`,
            totalTokens,
            35 * 86400,
          ),
        ]);
      } catch (err) {
        this.logger.warn(`Redis token counter update skipped: ${(err as Error).message}`);
      }
    }

    const inputRate = this.configService.get<number>('intelligence.inputCostUsdPer1m', 0);
    const outputRate = this.configService.get<number>('intelligence.outputCostUsdPer1m', 0);
    const estimatedCostUsd =
      (inputRate > 0 || outputRate > 0) && (inputTokens !== null || outputTokens !== null)
        ? Number(
            (
              ((inputTokens ?? 0) / 1_000_000) * inputRate +
              ((outputTokens ?? 0) / 1_000_000) * outputRate
            ).toFixed(6),
          )
        : null;

    const rlsScope: RlsExecutionScope = {
      userId: params.userId ?? '',
      organizationId: params.organizationId,
      role: 'SYSTEM_WORKER',
    };

    try {
      await withPrismaRls(this.prisma, rlsScope, (db) =>
        db.aIUsageRecord.create({
          data: {
            organizationId: params.organizationId,
            userId: params.userId,
            requestId: params.requestId.slice(0, 128),
            feature: params.feature as AIUsageFeature,
            provider: params.provider.slice(0, 40),
            model: params.model ? params.model.slice(0, 100) : null,
            status: params.status as AIUsageStatus,
            inputTokens,
            outputTokens,
            totalTokens,
            estimatedCostUsd,
            latencyMs: Math.max(0, Math.round(params.latencyMs ?? 0)),
            retryCount: Math.max(0, Math.round(params.retryCount ?? 0)),
            cacheReused: Boolean(params.cacheReused),
            isFallback: Boolean(params.isFallback),
            errorCode: params.errorCode ? params.errorCode.slice(0, 64) : null,
          },
        }),
      );
    } catch (err) {
      this.logger.warn(`AI usage record persistence failed: ${(err as Error).message}`);
    }
  }

  async getAdminOverview(params: {
    actor: AuthenticatedUser;
    organizationId?: string;
    days?: number;
  }): Promise<AIAdminOverviewResponse> {
    const { actor } = params;
    if (actor.role === SystemRole.FIELD_AGENT || actor.platform !== 'web') {
      throw new ForbiddenException('Field agents cannot access AI administration.');
    }
    if (actor.role === SystemRole.TEAM_LEADER) {
      throw new ForbiddenException(
        'Team Leaders cannot access platform or organization AI technical administration.',
      );
    }

    const isSuperAdmin = actor.role === SystemRole.SUPER_ADMIN;
    const targetOrgId = isSuperAdmin
      ? params.organizationId || null
      : this.scopeService.requireOrganizationId(actor);

    if (!isSuperAdmin && params.organizationId && params.organizationId !== targetOrgId) {
      throw new ForbiddenException('Cross-organization AI administration access is denied.');
    }

    const safeDays = Math.min(90, Math.max(1, params.days ?? 30));
    const end = new Date();
    const start = new Date(end.getTime() - safeDays * 86400_000);

    const rlsScope: RlsExecutionScope = {
      userId: actor.id,
      organizationId: targetOrgId,
      role: actor.role,
    };

    const [rows, statusCheck, queues] = await Promise.all([
      withPrismaRls(this.prisma, rlsScope, (db) =>
        db.aIUsageRecord.findMany({
          where: {
            createdAt: { gte: start, lte: end },
            ...(targetOrgId ? { organizationId: targetOrgId } : {}),
          },
          include: {
            organization: { select: { name: true } },
            user: { select: { firstName: true, lastName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 5000,
        }),
      ),
      this.getSafeServiceStatus(actor),
      isSuperAdmin ? this.getQueueHealthSnapshots() : Promise.resolve([] as AIQueueHealthSnapshot[]),
    ]);

    let succeededRequests = 0;
    let failedRequests = 0;
    let fallbackRequests = 0;
    let cacheReusedRequests = 0;
    let rateLimitedRequests = 0;
    let inputTokensSum = 0;
    let outputTokensSum = 0;
    let totalTokensSum = 0;
    let hasReportedTokens = false;
    let latencySum = 0;
    let latencyCount = 0;
    let costSum = 0;
    let hasCost = false;

    const featureMap = new Map<
      AIUsageFeatureType,
      {
        requests: number;
        failed: number;
        fallback: number;
        cacheReused: number;
        totalTokens: number;
        hasTokens: boolean;
        latencySum: number;
        latencyCount: number;
      }
    >();
    const orgMap = new Map<
      string,
      { name: string; requests: number; failed: number; fallback: number; totalTokens: number; hasTokens: boolean }
    >();
    const userMap = new Map<
      string,
      { name: string; requests: number; totalTokens: number; hasTokens: boolean }
    >();

    for (const r of rows) {
      if (r.status === 'SUCCEEDED') succeededRequests += 1;
      if (r.status === 'FAILED' || r.status === 'CIRCUIT_OPEN') failedRequests += 1;
      if (r.isFallback || r.status === 'FALLBACK') fallbackRequests += 1;
      if (r.cacheReused || r.status === 'CACHE_REUSED') cacheReusedRequests += 1;
      if (r.status === 'RATE_LIMITED') rateLimitedRequests += 1;
      if (r.inputTokens !== null) {
        hasReportedTokens = true;
        inputTokensSum += r.inputTokens;
      }
      if (r.outputTokens !== null) {
        hasReportedTokens = true;
        outputTokensSum += r.outputTokens;
      }
      if (r.totalTokens !== null) {
        hasReportedTokens = true;
        totalTokensSum += r.totalTokens;
      }
      if (r.estimatedCostUsd !== null) {
        hasCost = true;
        costSum += r.estimatedCostUsd;
      }
      if (r.latencyMs > 0) {
        latencySum += r.latencyMs;
        latencyCount += 1;
      }

      const fKey = r.feature as AIUsageFeatureType;
      const fb = featureMap.get(fKey) ?? {
        requests: 0,
        failed: 0,
        fallback: 0,
        cacheReused: 0,
        totalTokens: 0,
        hasTokens: false,
        latencySum: 0,
        latencyCount: 0,
      };
      fb.requests += 1;
      if (r.status === 'FAILED' || r.status === 'CIRCUIT_OPEN') fb.failed += 1;
      if (r.isFallback || r.status === 'FALLBACK') fb.fallback += 1;
      if (r.cacheReused || r.status === 'CACHE_REUSED') fb.cacheReused += 1;
      if (r.totalTokens !== null) {
        fb.hasTokens = true;
        fb.totalTokens += r.totalTokens;
      }
      if (r.latencyMs > 0) {
        fb.latencySum += r.latencyMs;
        fb.latencyCount += 1;
      }
      featureMap.set(fKey, fb);

      if (isSuperAdmin && r.organizationId) {
        const ob = orgMap.get(r.organizationId) ?? {
          name: r.organization?.name ?? r.organizationId,
          requests: 0,
          failed: 0,
          fallback: 0,
          totalTokens: 0,
          hasTokens: false,
        };
        ob.requests += 1;
        if (r.status === 'FAILED' || r.status === 'CIRCUIT_OPEN') ob.failed += 1;
        if (r.isFallback || r.status === 'FALLBACK') ob.fallback += 1;
        if (r.totalTokens !== null) {
          ob.hasTokens = true;
          ob.totalTokens += r.totalTokens;
        }
        orgMap.set(r.organizationId, ob);
      }

      if (r.userId) {
        const ub = userMap.get(r.userId) ?? {
          name: r.user ? `${r.user.firstName} ${r.user.lastName}` : r.userId,
          requests: 0,
          totalTokens: 0,
          hasTokens: false,
        };
        ub.requests += 1;
        if (r.totalTokens !== null) {
          ub.hasTokens = true;
          ub.totalTokens += r.totalTokens;
        }
        userMap.set(r.userId, ub);
      }
    }

    const { dayKey, monthKey } = this.currentPeriodKeys();
    const dailyOrgTokensUsed = targetOrgId
      ? await this.redisService.getCounterValue(`ai:tokens:daily:${targetOrgId}:${dayKey}`).catch(() => 0)
      : 0;
    const monthlyOrgTokensUsed = targetOrgId
      ? await this.redisService.getCounterValue(`ai:tokens:monthly:${targetOrgId}:${monthKey}`).catch(() => 0)
      : 0;

    const inputRate = this.configService.get<number>('intelligence.inputCostUsdPer1m', 0);
    const outputRate = this.configService.get<number>('intelligence.outputCostUsdPer1m', 0);
    const costEstimateConfigured = inputRate > 0 || outputRate > 0;

    const limitations: string[] = [];
    if (!hasReportedTokens) {
      limitations.push(
        'No provider-reported token counts exist in this window; system fallbacks and disabled responses do not consume Gemini tokens.',
      );
    }
    if (!costEstimateConfigured) {
      limitations.push(
        'Estimated monetary cost is omitted because AI_INPUT_COST_USD_PER_1M / AI_OUTPUT_COST_USD_PER_1M pricing rates are unset.',
      );
    } else {
      limitations.push('Any displayed USD figure is an estimate based strictly on configured per-1M token rates.');
    }

    return {
      scope: isSuperAdmin && !targetOrgId ? 'PLATFORM' : 'ORGANIZATION',
      organizationId: targetOrgId,
      dateRange: {
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
      },
      serviceAvailability: statusCheck,
      totals: {
        totalRequests: rows.length,
        succeededRequests,
        failedRequests,
        fallbackRequests,
        cacheReusedRequests,
        rateLimitedRequests,
        inputTokens: hasReportedTokens ? inputTokensSum : null,
        outputTokens: hasReportedTokens ? outputTokensSum : null,
        totalTokens: hasReportedTokens ? totalTokensSum : null,
        avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : null,
        estimatedCostUsd: hasCost ? Number(costSum.toFixed(6)) : null,
        costEstimateConfigured,
      },
      limits: {
        queryRateLimitPerMin: this.configService.get<number>('intelligence.queryRateLimitPerMin', 20),
        orgRateLimitPerMin: this.configService.get<number>('intelligence.orgRateLimitPerMin', 100),
        maxQueryConcurrency: this.configService.get<number>('intelligence.maxQueryConcurrency', 2),
        maxToolCalls: this.configService.get<number>('intelligence.maxToolCalls', 6),
        maxInputChars: 4000,
        maxOutputTokens: this.configService.get<number>('intelligence.briefingMaxOutputTokens', 1800),
        dailyOrgTokenLimit: this.configService.get<number>('intelligence.dailyOrgTokenLimit', 250000),
        monthlyOrgTokenLimit: this.configService.get<number>('intelligence.monthlyOrgTokenLimit', 3000000),
        dailyOrgTokensUsed,
        monthlyOrgTokensUsed,
      },
      byFeature: Array.from(featureMap.entries()).map(([feature, b]) => ({
        feature,
        requests: b.requests,
        failed: b.failed,
        fallback: b.fallback,
        cacheReused: b.cacheReused,
        totalTokens: b.hasTokens ? b.totalTokens : null,
        avgLatencyMs: b.latencyCount > 0 ? Math.round(b.latencySum / b.latencyCount) : null,
      })),
      byOrganization: Array.from(orgMap.entries()).map(([organizationId, b]) => ({
        organizationId,
        organizationName: b.name,
        requests: b.requests,
        failed: b.failed,
        fallback: b.fallback,
        totalTokens: b.hasTokens ? b.totalTokens : null,
      })),
      byUser: Array.from(userMap.entries())
        .sort((a, b) => b[1].requests - a[1].requests)
        .slice(0, 15)
        .map(([userId, b]) => ({
          userId,
          name: b.name,
          requests: b.requests,
          totalTokens: b.hasTokens ? b.totalTokens : null,
        })),
      queues,
      limitations,
    };
  }

  async getQueueHealthSnapshots(): Promise<AIQueueHealthSnapshot[]> {
    const entries: Array<[string, Queue | undefined]> = [
      [TRACEMIND_QUEUES.BRIEFING_GENERATION, this.briefingQueue],
      [TRACEMIND_QUEUES.ANOMALY_DETECTION, this.anomalyQueue],
      [TRACEMIND_QUEUES.RECOMMENDATION_GENERATION, this.recQueue],
      [TRACEMIND_QUEUES.REPORT_GENERATION, this.reportQueue],
    ];
    const results: AIQueueHealthSnapshot[] = [];
    for (const [queueName, queue] of entries) {
      if (!queue) continue;
      try {
        const counts = await queue.getJobCounts('waiting', 'active', 'failed', 'delayed');
        results.push({
          queueName,
          waiting: counts.waiting ?? 0,
          active: counts.active ?? 0,
          failed: counts.failed ?? 0,
          delayed: counts.delayed ?? 0,
        });
      } catch {
        results.push({ queueName, waiting: -1, active: -1, failed: -1, delayed: -1 });
      }
    }
    return results;
  }

  private async getSafeServiceStatus(actor: AuthenticatedUser) {
    const cfg = this.intelligenceClient.getConfiguration();
    if (!cfg.enabled) {
      return {
        aiEnabled: false,
        provider: 'gemini',
        providerConfigured: false,
        model: null,
        serviceState: 'disabled' as const,
      };
    }
    if (!cfg.serviceUrl || !cfg.hasValidUrl || !cfg.hasInternalToken) {
      return {
        aiEnabled: true,
        provider: 'gemini',
        providerConfigured: false,
        model: null,
        serviceState: 'configuration_required' as const,
      };
    }
    const res = await this.intelligenceClient.fetchStatus(`admin-status-${actor.id}`);
    if (!res.ok || !res.data) {
      return {
        aiEnabled: true,
        provider: 'gemini',
        providerConfigured: false,
        model: null,
        serviceState: 'unavailable' as const,
      };
    }
    return {
      aiEnabled: true,
      provider: res.data.provider || 'gemini',
      providerConfigured: Boolean(res.data.providerConfigured),
      model: res.data.model ?? null,
      serviceState: res.data.providerConfigured ? ('ready' as const) : ('configuration_required' as const),
    };
  }

  private currentPeriodKeys(): { dayKey: string; monthKey: string } {
    const iso = new Date().toISOString();
    return {
      dayKey: iso.slice(0, 10),
      monthKey: iso.slice(0, 7),
    };
  }
}
