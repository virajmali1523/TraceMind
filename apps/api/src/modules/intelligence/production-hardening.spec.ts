import { ConfigService } from '@nestjs/config';
import type { StorageService } from '@/common/storage/storage.service';
import { PrismaService } from '@/database/prisma.service';
import { AIExecutionContextService } from './ai-execution-context.service';
import { AIAccuracyEvaluator } from './ai-accuracy.evaluator';
import { AIMetricsService } from './ai-metrics.service';
import { AIRecoveryService } from './ai-recovery.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';

describe('Phase 2B.3.7 Production Hardening, S3 Storage & Accuracy Evaluator', () => {
  it('enforces RUNTIME_DATABASE_URL in production inside PrismaService without silent migration-credential fallback', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevRuntime = process.env.RUNTIME_DATABASE_URL;
    try {
      process.env.NODE_ENV = 'production';
      process.env.RUNTIME_DATABASE_URL = '';
      expect(() => new PrismaService()).toThrow(/RUNTIME_DATABASE_URL is required in production/i);

      process.env.RUNTIME_DATABASE_URL = 'postgresql://tracemind_app:pw@localhost:5432/tracemind_db';
      const instance = new PrismaService();
      expect(instance).toBeDefined();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.RUNTIME_DATABASE_URL = prevRuntime;
    }
  });

  it('prevents AIExecutionContextService from falling back to JWT_ACCESS_SECRET in production', () => {
    const cfg = {
      get: jest.fn((key: string, def?: unknown) => {
        if (key === 'app.nodeEnv') return 'production';
        if (key === 'intelligence.executionContextSecret') return '';
        if (key === 'intelligence.internalToken') return 'should-not-be-used';
        if (key === 'auth.accessSecret') return 'should-not-be-used-jwt-secret-123456';
        return def;
      }),
    } as unknown as ConfigService;

    const svc = new AIExecutionContextService(cfg, {} as never);
    expect(() =>
      svc.createContextToken({
        requestId: 'r-1',
        userId: 'u-1',
        organizationId: 'o-1',
        role: 'ORGANIZATION_ADMIN' as never,
        allowedTools: [],
      }),
    ).toThrow(/not configured/i);
  });

  it('recovers stale orphaned AI generations and preserves audit logs during retention cleanup', async () => {
    const updateCalls: string[] = [];
    let auditDeleteCalled = false;
    const deletedReportFiles: string[] = [];

    const prismaMock = {
      aIMessage: {
        updateMany: jest.fn(async () => {
          updateCalls.push('aIMessage');
          return { count: 2 };
        }),
      },
      aIBriefing: {
        updateMany: jest.fn(async () => {
          updateCalls.push('aIBriefing');
          return { count: 1 };
        }),
      },
      intelligenceReport: {
        updateMany: jest.fn(async () => {
          updateCalls.push('intelligenceReport');
          return { count: 1 };
        }),
        findMany: jest.fn(async () => [
          { id: 'rep-expired-1', files: [{ storageKey: 'reports/org-1/exp.pdf' }] },
        ]),
        deleteMany: jest.fn(async () => ({ count: 1 })),
      },
      anomalyDetectionRun: { updateMany: jest.fn(async () => ({ count: 1 })) },
      recommendationGenerationRun: { updateMany: jest.fn(async () => ({ count: 0 })) },
      aIConversation: { deleteMany: jest.fn(async () => ({ count: 3 })) },
      aIUsageRecord: { deleteMany: jest.fn(async () => ({ count: 12 })) },
      auditLog: {
        deleteMany: jest.fn(async () => {
          auditDeleteCalled = true;
          return { count: 0 };
        }),
      },
    } as unknown as PrismaService;

    const storageMock = {
      deleteReportObject: jest.fn(async (key: string) => {
        deletedReportFiles.push(key);
      }),
    } as unknown as StorageService;

    const cfg = {
      get: jest.fn((_k: string, def?: unknown) => def),
    } as unknown as ConfigService;

    const recovery = new AIRecoveryService(prismaMock, cfg, storageMock, new AIMetricsService());
    const cycle = await recovery.runMaintenanceCycle();

    expect(cycle).toEqual({
      recoveredMessages: 2,
      recoveredBriefings: 1,
      recoveredReports: 1,
      recoveredRuns: 1,
      purgedReports: 1,
      purgedConversations: 3,
      purgedUsageRecords: 12,
    });
    expect(deletedReportFiles).toEqual(['reports/org-1/exp.pdf']);
    expect(auditDeleteCalled).toBe(false);
  });

  it('tracks provider usage without fabricating tokens and enforces atomic Redis daily/monthly quotas', async () => {
    const metrics = new AIMetricsService();
    const counters = new Map<string, number>();
    const redisMock = {
      getCounterValue: jest.fn(async (k: string) => counters.get(k) ?? 0),
      incrementByWithTtl: jest.fn(async (k: string, amt: number) => {
        const next = (counters.get(k) ?? 0) + amt;
        counters.set(k, next);
        return next;
      }),
    };
    const createdRows: Array<Record<string, unknown>> = [];
    const prismaMock = {
      aIUsageRecord: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createdRows.push(data);
          return data;
        }),
      },
    } as unknown as PrismaService;
    const cfg = {
      get: jest.fn((key: string, def?: unknown) => {
        if (key === 'intelligence.dailyOrgTokenLimit') return 1000;
        if (key === 'intelligence.monthlyOrgTokenLimit') return 5000;
        if (key === 'intelligence.inputCostUsdPer1m') return 0;
        if (key === 'intelligence.outputCostUsdPer1m') return 0;
        return def;
      }),
    } as unknown as ConfigService;

    const quota = new AIUsageQuotaService(
      prismaMock,
      redisMock as never,
      cfg,
      {} as never,
      metrics,
      {} as never,
    );

    // Fallback without provider tokens stores nulls cleanly (never fabricates usage)
    await quota.recordUsage({
      organizationId: 'org-q1',
      userId: 'u-1',
      requestId: 'req-fb',
      feature: 'BRIEFING_GENERATION',
      provider: 'system-deterministic',
      status: 'FALLBACK',
      isFallback: true,
    });
    expect(createdRows[0]!.totalTokens).toBeNull();
    expect(createdRows[0]!.estimatedCostUsd).toBeNull();

    // Real provider usage increments daily/monthly quotas atomically
    await quota.recordUsage({
      organizationId: 'org-q1',
      userId: 'u-1',
      requestId: 'req-live',
      feature: 'ASK_TRACEMIND' as never,
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      status: 'SUCCEEDED',
      inputTokens: 700,
      outputTokens: 350,
      totalTokens: 1050,
      latencyMs: 640,
    });

    await expect(quota.enforceTokenQuota('org-q1')).rejects.toThrow(/Daily AI token quota/i);
    const prom = metrics.renderPrometheusMetrics([{ name: 'briefing-generation', waiting: 1, failed: 0 }]);
    expect(prom).toContain('tracemind_ai_requests_total');
    expect(prom).toContain('tracemind_queue_waiting{queue="briefing-generation"} 1');
  });

  it('evaluates numerical grounding across all 5 AI modules and flags unsupported causal or mismatched directional claims', () => {
    const evaluator = new AIAccuracyEvaluator();
    const report = evaluator.evaluateScenarios([
      {
        id: 'ask-attendance-1',
        module: 'ASK_TRACEMIND',
        description: 'Grounded attendance & visit answer',
        scopeLabel: 'Alpha Team',
        periodLabel: '2026-12-01 to 2026-12-15',
        expectedClaims: [
          { metricKey: 'attendanceRate', value: 87.5, unit: 'percent', periodLabel: '2026-12-01 to 2026-12-15', scopeLabel: 'Alpha Team', direction: 'up' },
          { metricKey: 'completedVisits', value: 24, unit: 'count', periodLabel: '2026-12-01 to 2026-12-15', scopeLabel: 'Alpha Team' },
        ],
        narrativeText: 'Alpha Team recorded 87.5% attendance rate and 24 completed visits between 2026-12-01 and 2026-12-15.',
        renderedMetrics: [
          { metricKey: 'attendanceRate', value: 87.5, unit: 'percent', periodLabel: '2026-12-01 to 2026-12-15', scopeLabel: 'Alpha Team', direction: 'up' },
          { metricKey: 'completedVisits', value: 24, unit: 'count', periodLabel: '2026-12-01 to 2026-12-15', scopeLabel: 'Alpha Team' },
        ],
      },
      {
        id: 'briefing-zero-denom',
        module: 'OPERATIONAL_BRIEFINGS',
        description: 'Empty / zero-denominator period uses deterministic fallback',
        scopeLabel: 'Empty Org',
        periodLabel: '2026-12-17',
        expectedClaims: [{ metricKey: 'completedVisits', value: 0, unit: 'count', periodLabel: '2026-12-17', scopeLabel: 'Empty Org' }],
        narrativeText: 'Empty Org recorded 0 completed visits on 2026-12-17; no activity logged.',
        isFallback: true,
      },
      {
        id: 'anom-explain-grounded',
        module: 'ANOMALY_EXPLANATIONS',
        description: 'Late attendance anomaly explanation',
        scopeLabel: 'Rohan Kulkarni',
        periodLabel: '2026-12-04 to 2026-12-18',
        expectedClaims: [{ metricKey: 'lateCount', value: 6, unit: 'count', periodLabel: '2026-12-04 to 2026-12-18', scopeLabel: 'Rohan Kulkarni' }],
        narrativeText: '6 late entries were recorded from 2026-12-04 to 2026-12-18 for Rohan Kulkarni.',
      },
      {
        id: 'rec-grounded',
        module: 'SMART_RECOMMENDATIONS',
        description: 'Overdue assignments recommendation',
        scopeLabel: 'Beta Team',
        periodLabel: '2026-12-04 to 2026-12-18',
        expectedClaims: [{ metricKey: 'overdueCount', value: 9, unit: 'count', periodLabel: '2026-12-04 to 2026-12-18', scopeLabel: 'Beta Team' }],
        narrativeText: 'Beta Team has 9 overdue assignments during 2026-12-04 to 2026-12-18.',
      },
      {
        id: 'report-fabricated-reject',
        module: 'AI_REPORTS',
        description: 'Negative check: catches fabricated 99% ROI claim and wrong direction',
        scopeLabel: 'Demo Org',
        periodLabel: '2026-12-01 to 2026-12-15',
        expectedClaims: [
          { metricKey: 'attendanceRate', value: 82.0, unit: 'percent', periodLabel: '2026-12-01 to 2026-12-15', scopeLabel: 'Demo Org', direction: 'up' },
        ],
        narrativeText: 'Attendance guarantees 99% productivity improvement.',
        renderedMetrics: [
          { metricKey: 'attendanceRate', value: 82.0, unit: 'percent', periodLabel: '2026-12-01 to 2026-12-15', scopeLabel: 'Demo Org', direction: 'down' },
        ],
      },
    ]);

    expect(report.evaluatedCount).toBe(5);
    expect(report.passedCount).toBe(4);
    expect(report.failedCount).toBe(1);
    expect(report.fallbackCount).toBe(1);
    expect(report.scenarios[4]!.passed).toBe(false);
    expect(report.scenarios[4]!.causalWarning).toBe(true);
    expect(report.scenarios[4]!.directionMismatches.length).toBe(1);
  });
});
