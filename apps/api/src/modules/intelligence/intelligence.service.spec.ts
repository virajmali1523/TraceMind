import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { RedisService } from '@/common/redis/redis.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { SYSTEM_ROLE_PERMISSIONS } from '../auth/role-defaults';
import { AIExecutionContextService } from './ai-execution-context.service';
import { AIToolRegistryService } from './ai-tool-registry.service';
import { IntelligenceClient } from './intelligence.client';
import { IntelligenceService } from './intelligence.service';

function makeConfigService(values: Record<string, unknown>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T): T =>
      (key in values ? values[key] : defaultValue) as T,
  } as ConfigService;
}

function makeActor(role: SystemRole, organizationId: string | null): AuthenticatedUser {
  return {
    id: `user-${role}`,
    organizationId,
    email: `${role.toLowerCase()}@tracemind.test`,
    firstName: role,
    lastName: 'User',
    role,
    platform: role === SystemRole.FIELD_AGENT ? 'mobile' : 'web',
    permissions: SYSTEM_ROLE_PERMISSIONS[role],
    organization: organizationId
      ? {
          id: organizationId,
          name: 'Org One',
          slug: 'org-one',
          industry: 'Real Estate',
          timezone: 'UTC',
          subscriptionTier: 'TRIAL',
        }
      : null,
  };
}

describe('IntelligenceClient, Redis Execution Context & Tool Registry', () => {
  const originalFetch = global.fetch;

  const baseConfig = {
    'app.nodeEnv': 'test',
    'intelligence.enabled': true,
    'intelligence.serviceUrl': 'http://127.0.0.1:8000',
    'intelligence.internalToken': 'shared-internal-token-min-16-chars',
    'intelligence.executionContextSecret': 'shared-internal-token-min-16-chars',
    'intelligence.requestTimeoutMs': 5000,
    'intelligence.maxToolCalls': 6,
    'intelligence.toolTimeoutMs': 2000,
    'intelligence.maxToolResponseBytes': 16384,
    'intelligence.maxQueryConcurrency': 2,
    'intelligence.queryRateLimitPerMin': 20,
    'intelligence.orgRateLimitPerMin': 100,
  };

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function buildService(configOverrides: Record<string, unknown> = {}) {
    const cfg = makeConfigService({ ...baseConfig, ...configOverrides });
    const redisSvc = new RedisService(cfg);
    const client = new IntelligenceClient(cfg);
    const contextSvc = new AIExecutionContextService(cfg, redisSvc);
    const analyticsMock = {} as unknown as AnalyticsService;
    const registry = new AIToolRegistryService(analyticsMock, cfg);
    return {
      redisSvc,
      client,
      contextSvc,
      registry,
      service: new IntelligenceService(client, contextSvc, registry),
    };
  }

  it('returns disabled status cleanly when AI_ENABLED=false', async () => {
    const { service } = buildService({
      'intelligence.enabled': false,
      'intelligence.serviceUrl': undefined,
      'intelligence.internalToken': undefined,
    });

    const status = await service.getStatus({
      organizationId: 'org-1',
      role: SystemRole.ORGANIZATION_ADMIN,
      requestId: 'req-disabled',
    });

    expect(status.aiEnabled).toBe(false);
    expect(status.configured).toBe(false);
    expect(status.state).toBe('disabled');
    expect(status.diagnostics).toBeUndefined();
    expect(status.capabilities).toContain('daily_operations_summary');
  });

  it('returns unavailable state when AI service is unreachable and restricts diagnostics to SUPER_ADMIN', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('connect ECONNREFUSED'));
    const { service } = buildService();

    const adminStatus = await service.getStatus({
      organizationId: null,
      role: SystemRole.SUPER_ADMIN,
      requestId: 'req-unavail-1',
    });
    const orgStatus = await service.getStatus({
      organizationId: 'org-1',
      role: SystemRole.ORGANIZATION_ADMIN,
      requestId: 'req-unavail-2',
    });

    expect(adminStatus.state).toBe('unavailable');
    expect(adminStatus.diagnostics?.errorCode).toBe('AI_SERVICE_UNAVAILABLE');
    expect(orgStatus.state).toBe('unavailable');
    expect(orgStatus.diagnostics).toBeUndefined();
  });

  it('sends internal auth token and correlation headers, returning ready status on valid response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        service: 'tracemind-ai',
        version: '0.1.0',
        aiEnabled: true,
        status: 'ready',
        provider: 'gemini',
        providerConfigured: true,
        model: 'gemini-3.5-flash-lite',
        capabilities: ['daily_operations_summary', 'authorized_tool_analytics'],
        smokeTestEnabled: true,
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const { service } = buildService();
    const status = await service.getStatus({
      organizationId: null,
      role: SystemRole.SUPER_ADMIN,
      requestId: 'corr-abc-123',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Internal-Service-Token']).toBe('shared-internal-token-min-16-chars');
    expect(headers['X-Request-Id']).toBe('corr-abc-123');
    expect(status.state).toBe('ready');
    expect(status.configured).toBe(true);
    expect(status.diagnostics?.model).toBe('gemini-3.5-flash-lite');
  });

  it('flags invalid response contract from AI service as AI_INVALID_RESPONSE', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ unexpected: 'shape' }),
    });

    const { service } = buildService();
    const status = await service.getStatus({
      organizationId: null,
      role: SystemRole.SUPER_ADMIN,
      requestId: 'corr-bad-schema',
    });

    expect(status.state).toBe('unavailable');
    expect(status.diagnostics?.errorCode).toBe('AI_INVALID_RESPONSE');
  });

  it('handles timeouts during smoke test with GatewayTimeoutException', async () => {
    const timeoutErr = new Error('The operation timed out.');
    timeoutErr.name = 'TimeoutError';
    global.fetch = jest.fn().mockRejectedValue(timeoutErr);

    const { service } = buildService({ 'intelligence.requestTimeoutMs': 2000 });

    await expect(service.runSmokeTest('corr-timeout')).rejects.toBeInstanceOf(
      GatewayTimeoutException,
    );
  });

  it('throws ServiceUnavailableException when running smoke test while disabled', async () => {
    const { service } = buildService({ 'intelligence.enabled': false });

    await expect(service.runSmokeTest('corr-disabled-smoke')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('validates short-lived signed execution context expiration, tampering, and tool replay budget', async () => {
    const { contextSvc } = buildService({ 'intelligence.maxToolCalls': 2 });

    const { token } = contextSvc.createContextToken({
      requestId: 'req-ctx-1',
      userId: 'u1',
      organizationId: 'org-1',
      role: SystemRole.ORGANIZATION_ADMIN,
      allowedTools: ['get_attendance_analytics'],
      ttlSeconds: 60,
    });

    const first = await contextSvc.verifyAndConsumeToolCall({
      token,
      requestId: 'req-ctx-1',
      tool: 'get_attendance_analytics',
    });
    expect(first.sub).toBe('u1');

    // Replay limit reached on 3rd call (maxToolCalls = 2)
    await contextSvc.verifyAndConsumeToolCall({
      token,
      requestId: 'req-ctx-1',
      tool: 'get_attendance_analytics',
    });
    await expect(
      contextSvc.verifyAndConsumeToolCall({
        token,
        requestId: 'req-ctx-1',
        tool: 'get_attendance_analytics',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Tampered signature rejected
    await expect(
      contextSvc.verifyAndConsumeToolCall({
        token: `${token}tampered`,
        requestId: 'req-ctx-1',
        tool: 'get_attendance_analytics',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    // Expired token rejected
    const expired = contextSvc.createContextToken({
      requestId: 'req-exp',
      userId: 'u1',
      organizationId: 'org-1',
      role: SystemRole.ORGANIZATION_ADMIN,
      allowedTools: ['get_attendance_analytics'],
      ttlSeconds: -5,
    });
    await expect(
      contextSvc.verifyAndConsumeToolCall({
        token: expired.token,
        requestId: 'req-exp',
        tool: 'get_attendance_analytics',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('enforces per-user query rate limit and conversation locks', async () => {
    const { contextSvc } = buildService({ 'intelligence.queryRateLimitPerMin': 1 });
    const release = await contextSvc.acquireQueryQuota('u-rate', 'org-1');
    await release();
    await expect(contextSvc.acquireQueryQuota('u-rate', 'org-1')).rejects.toBeInstanceOf(
      HttpException,
    );

    const releaseLock = await contextSvc.acquireConversationLock('conv-1', 'req-1');
    await expect(contextSvc.acquireConversationLock('conv-1', 'req-2')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await releaseLock();
    const releaseLock2 = await contextSvc.acquireConversationLock('conv-1', 'req-2');
    await releaseLock2();
  });

  it('rejects cross-organization filter override before dispatching AI query', async () => {
    const { service } = buildService();
    const orgAdmin = makeActor(SystemRole.ORGANIZATION_ADMIN, '11111111-1111-4111-8111-111111111111');

    await expect(
      service.queryOperations({
        actor: orgAdmin,
        dto: {
          question: 'Show attendance for another org',
          filters: { organizationId: '22222222-2222-4222-8222-222222222222' },
        },
        requestId: 'req-cross-org',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('tool registry enforces RBAC, detailLevel summary optimization, structuredBlocks, and timeout', async () => {
    const cfg = makeConfigService({
      ...baseConfig,
      'intelligence.toolTimeoutMs': 50,
      'intelligence.maxToolResponseBytes': 1200,
    });

    const analyticsMock = {
      getAttendanceAnalytics: jest.fn(async () => ({
        period: { startDate: '2026-12-01', endDate: '2026-12-18', timezone: 'UTC' },
        semanticsNote: 'Missing tracked separately',
        metrics: { attendanceRate: 90, punctualityRate: 95, presentRecords: 9, lateRecords: 1, incompleteRecords: 0 },
        statusDistribution: [],
        teamComparison: [],
        employeeBreakdown: Array.from({ length: 40 }, (_, i) => ({
          employeeId: `emp-${i}`,
          name: `Emp ${i}`,
          employeeCode: `E-${i}`,
          teamName: 'Alpha',
          email: `secret-${i}@corp.com`,
          recordedDays: 10,
          missingDays: 2,
          presentDays: 9,
          absentDays: 0,
          lateDays: 1,
          halfDays: 0,
          incompleteRecords: 0,
          avgWorkingMinutes: 480,
          attendanceRate: 90,
        })),
        dailyTrend: [{ date: '2026-12-01', present: 9 }],
      })),
      getPlatformAnalytics: jest.fn(async () => ({
        period: { startDate: '2026-12-01', endDate: '2026-12-18', timezone: 'UTC' },
        summary: { totalOrganizations: 2 },
        organizationGrowth: [],
        organizationComparisons: [],
      })),
      getCustomerAnalytics: jest.fn(async () => {
        await new Promise((r) => setTimeout(r, 150));
        return {};
      }),
    } as unknown as AnalyticsService;

    const registry = new AIToolRegistryService(analyticsMock, cfg);
    const orgAdmin = makeActor(SystemRole.ORGANIZATION_ADMIN, '11111111-1111-4111-8111-111111111111');
    const fieldAgent = makeActor(SystemRole.FIELD_AGENT, '11111111-1111-4111-8111-111111111111');

    expect(registry.getAllowedToolNamesForUser(fieldAgent)).toEqual([]);
    expect(registry.getAllowedToolNamesForUser(orgAdmin)).not.toContain('get_platform_analytics');

    // Unknown tool rejected
    await expect(
      registry.executeTool({
        actor: orgAdmin,
        toolName: 'run_sql',
        rawArguments: {},
        requestId: 'r1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Org admin cannot invoke platform tool
    await expect(
      registry.executeTool({
        actor: orgAdmin,
        toolName: 'get_platform_analytics',
        rawArguments: {},
        requestId: 'r2',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Summary mode omits heavy employeeBreakdown & dailyTrend arrays + builds KPI blocks
    const summaryRes = await registry.executeTool({
      actor: orgAdmin,
      toolName: 'get_attendance_analytics',
      rawArguments: { preset: 'last_7_days', detailLevel: 'summary' },
      requestId: 'r-sum',
    });
    expect(summaryRes.data.summaryMode).toBe(true);
    expect(summaryRes.data.employeeBreakdown).toBeUndefined();
    expect(Array.isArray(summaryRes.structuredBlocks)).toBe(true);

    // Detailed mode strips email & caps payload under maxBytes
    const detailedRes = await registry.executeTool({
      actor: orgAdmin,
      toolName: 'get_attendance_analytics',
      rawArguments: { preset: 'last_7_days', detailLevel: 'detailed' },
      requestId: 'r3',
    });
    const serialized = JSON.stringify(detailedRes.data);
    expect(serialized).not.toContain('secret-0@corp.com');
    expect(detailedRes.truncated).toBe(true);
    expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThanOrEqual(1200);

    // Timeout enforcement
    await expect(
      registry.executeTool({
        actor: orgAdmin,
        toolName: 'get_customer_analytics',
        rawArguments: {},
        requestId: 'r4',
      }),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);
  });
});
