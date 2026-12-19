import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { RedisService } from '@/common/redis/redis.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { OperationsGateway } from '@/modules/gps/operations.gateway';
import { AIExecutionContextService } from '@/modules/intelligence/ai-execution-context.service';
import { AIToolRegistryService } from '@/modules/intelligence/ai-tool-registry.service';
import { SystemRole } from '@tracemind/shared-types';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const TEAM_1_ID = '33333333-3333-4333-8333-333333333331';

const IDS = {
  superAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  orgAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  teamLeader: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  fieldAgent: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  customerA: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  visitA: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  evidenceA: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  saConv: 'f1111111-1111-4111-8111-111111111111',
  saBriefing: 'f2222222-2222-4222-8222-222222222222',
  saReport: 'f3333333-3333-4333-8333-333333333333',
  reportFile: 'f4444444-4444-4444-8444-444444444444',
};

describe('Platform Governance & Operational Access Separation (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let configService: ConfigService;
  let executionContextService: AIExecutionContextService;
  let toolRegistry: AIToolRegistryService;
  let operationsGateway: OperationsGateway;

  const orgA = {
    id: ORG_A_ID,
    name: 'Apex Realty',
    slug: 'apex-realty',
    industry: 'Real Estate Sales',
    timezone: 'Asia/Kolkata',
    subscriptionTier: 'ENTERPRISE',
    subscriptionStatus: 'ACTIVE',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 150,
    isActive: true,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    updatedAt: new Date('2026-10-01T00:00:00.000Z'),
    deletedAt: null,
  };

  const buildRole = (systemRole: SystemRole) => ({
    id: `role-${systemRole}`,
    name: systemRole,
    systemRole,
    permissions: SYSTEM_ROLE_PERMISSIONS[systemRole].map((code) => ({
      permission: { code },
    })),
  });

  const users = [
    {
      id: IDS.superAdmin,
      organizationId: null,
      email: 'viraj@gmail.com',
      firstName: 'Viraj',
      lastName: 'Mali',
      employeeCode: 'SA-001',
      status: 'ACTIVE',
      passwordHash: '$argon2id$stub',
      deletedAt: null,
      role: buildRole(SystemRole.SUPER_ADMIN),
      organization: null,
      teamMemberships: [],
    },
    {
      id: IDS.orgAdmin,
      organizationId: ORG_A_ID,
      email: 'demo.org@gmail.com',
      firstName: 'Org',
      lastName: 'Admin',
      employeeCode: 'OA-001',
      status: 'ACTIVE',
      passwordHash: '$argon2id$stub',
      deletedAt: null,
      role: buildRole(SystemRole.ORGANIZATION_ADMIN),
      organization: orgA,
      teamMemberships: [],
    },
    {
      id: IDS.teamLeader,
      organizationId: ORG_A_ID,
      email: 'demo.tl1@gmail.com',
      firstName: 'Team',
      lastName: 'Leader',
      employeeCode: 'TL-001',
      status: 'ACTIVE',
      passwordHash: '$argon2id$stub',
      deletedAt: null,
      role: buildRole(SystemRole.TEAM_LEADER),
      organization: orgA,
      teamMemberships: [],
    },
    {
      id: IDS.fieldAgent,
      organizationId: ORG_A_ID,
      email: 'demo.emp1@gmail.com',
      firstName: 'Field',
      lastName: 'Agent',
      employeeCode: 'EMP-001',
      status: 'ACTIVE',
      passwordHash: '$argon2id$stub',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgA,
      teamMemberships: [{ teamId: TEAM_1_ID }],
    },
  ];

  const teams = [
    {
      id: TEAM_1_ID,
      organizationId: ORG_A_ID,
      name: 'West Zone Sales',
      region: 'West',
      leaderId: IDS.teamLeader,
      isActive: true,
      deletedAt: null,
      leader: users[2],
      members: [
        {
          id: 'tm-1',
          teamId: TEAM_1_ID,
          userId: IDS.fieldAgent,
          user: users[3],
        },
      ],
    },
  ];

  const auditLogs = [
    {
      id: 'audit-platform-1',
      organizationId: ORG_A_ID,
      actorId: IDS.superAdmin,
      action: 'platform.organization_created',
      resourceType: 'Organization',
      resourceId: ORG_A_ID,
      beforeState: { secret: 'should-be-omitted' },
      afterState: { isActive: true },
      ipAddress: '127.0.0.1',
      userAgent: 'jest',
      createdAt: new Date('2026-12-18T10:00:00.000Z'),
      organization: { id: ORG_A_ID, name: orgA.name },
      actor: {
        id: IDS.superAdmin,
        firstName: 'Viraj',
        lastName: 'Mali',
        email: 'viraj@gmail.com',
      },
    },
    {
      id: 'audit-op-1',
      organizationId: ORG_A_ID,
      userId: IDS.orgAdmin,
      action: 'visit.verified',
      entityType: 'Visit',
      entityId: IDS.visitA,
      beforeState: null,
      afterState: { verificationStatus: 'VERIFIED' },
      ipAddress: '127.0.0.1',
      userAgent: 'jest',
      createdAt: new Date('2026-12-18T11:00:00.000Z'),
      organization: { id: ORG_A_ID, name: orgA.name },
      user: {
        id: IDS.orgAdmin,
        firstName: 'Org',
        lastName: 'Admin',
        email: 'demo.org@gmail.com',
      },
    },
  ];

  const notifications = [
    {
      id: 'notif-platform-1',
      organizationId: null,
      userId: IDS.superAdmin,
      type: 'SYSTEM',
      title: 'Platform notice',
      message: 'Maintenance window scheduled',
      actionUrl: '/settings',
      isRead: false,
      createdAt: new Date('2026-12-18T10:00:00.000Z'),
    },
    {
      id: 'notif-op-1',
      organizationId: ORG_A_ID,
      userId: IDS.superAdmin,
      type: 'ANOMALY_ALERT',
      title: 'Private org anomaly',
      message: 'Should never be visible to Super Admin',
      actionUrl: '/intelligence',
      isRead: false,
      createdAt: new Date('2026-12-18T10:05:00.000Z'),
    },
  ];

  const mockRedis = {
    getJson: jest.fn().mockResolvedValue(null),
    setJson: jest.fn().mockResolvedValue(undefined),
    acquireLock: jest.fn().mockResolvedValue(true),
    releaseLock: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    incr: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(1),
  };

  beforeAll(async () => {
    const mockPrisma: Record<string, unknown> = {
      $transaction: jest.fn(async (fn: (tx: Record<string, unknown>) => Promise<unknown>) =>
        fn(mockPrisma),
      ),
      $executeRaw: jest.fn().mockResolvedValue(1),
      user: {
        findFirst: jest.fn(async ({ where }: { where?: { id?: string; organizationId?: string } }) => {
          const matched = users.find(
            (u) =>
              (!where?.id || u.id === where.id) &&
              (where?.organizationId === undefined || u.organizationId === where.organizationId),
          );
          return matched ?? null;
        }),
        findMany: jest.fn(async ({ where, select }: { where?: Record<string, unknown>; select?: Record<string, unknown> }) =>
          users
            .filter((u) => {
              if (where?.organizationId && u.organizationId !== where.organizationId) return false;
              return true;
            })
            .map((u) => {
              if (select && !select.passwordHash) {
                const safeUser = { ...u } as Record<string, unknown>;
                delete safeUser.passwordHash;
                return safeUser;
              }
              return u;
            }),
        ),
        count: jest.fn(async ({ where }: { where?: Record<string, unknown> }) =>
          users.filter((u) => {
            if (where?.organizationId && u.organizationId !== where.organizationId) return false;
            return true;
          }).length,
        ),
      },
      organization: {
        findMany: jest.fn(async () => [
          {
            ...orgA,
            _count: { users: 3, teams: 1, customers: 4 },
            users: users.filter((u) => u.organizationId === ORG_A_ID),
            teams,
          },
        ]),
        count: jest.fn(async () => 1),
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          where.id === ORG_A_ID ? orgA : null,
        ),
        findFirst: jest.fn(async ({ where }: { where?: { id?: string } }) =>
          !where?.id || where.id === ORG_A_ID ? orgA : null,
        ),
      },
      team: {
        findMany: jest.fn(async () => teams),
        count: jest.fn(async () => teams.length),
      },
      teamMember: {
        findMany: jest.fn(async ({ where }: { where?: { team?: { leaderId?: string } } }) => {
          if (where?.team?.leaderId === IDS.teamLeader) {
            return [{ userId: IDS.fieldAgent, teamId: TEAM_1_ID }];
          }
          return [];
        }),
      },
      customer: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      attendance: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      visit: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      assignment: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      auditLog: {
        findMany: jest.fn(async ({ where, select }: { where?: { action?: { in?: string[] } }; select?: Record<string, unknown> }) => {
          const allowedActions = where?.action?.in;
          const rows = Array.isArray(allowedActions)
            ? auditLogs.filter((item) => allowedActions.includes(item.action))
            : auditLogs;
          if (select) {
            return rows.map((row) => {
              const projected: Record<string, unknown> = {};
              for (const key of Object.keys(select)) {
                if (select[key]) projected[key] = (row as Record<string, unknown>)[key];
              }
              return projected;
            });
          }
          return rows;
        }),
        count: jest.fn(async ({ where }: { where?: { action?: { in?: string[] } } }) => {
          const allowedActions = where?.action?.in;
          if (Array.isArray(allowedActions)) {
            return auditLogs.filter((item) => allowedActions.includes(item.action)).length;
          }
          return auditLogs.length;
        }),
        create: jest.fn(async () => ({ id: 'audit-new' })),
      },
      notification: {
        findMany: jest.fn(
          async ({
            where,
          }: {
            where?: {
              organizationId?: string | null;
              NOT?: Array<{ actionUrl?: { startsWith: string } }>;
            };
          }) =>
            notifications.filter((item) => {
              if (where && 'organizationId' in where && where.organizationId === null && item.organizationId !== null) {
                return false;
              }
              const excludedPrefixes = (where?.NOT ?? [])
                .map((entry) => entry.actionUrl?.startsWith)
                .filter((p): p is string => Boolean(p));
              if (excludedPrefixes.some((prefix) => item.actionUrl.startsWith(prefix))) {
                return false;
              }
              return true;
            }),
        ),
        count: jest.fn(
          async ({
            where,
          }: {
            where?: {
              organizationId?: string | null;
              isRead?: boolean;
              NOT?: Array<{ actionUrl?: { startsWith: string } }>;
            };
          }) =>
            notifications.filter((item) => {
              if (where && 'organizationId' in where && where.organizationId === null && item.organizationId !== null) {
                return false;
              }
              if (where?.isRead !== undefined && item.isRead !== where.isRead) {
                return false;
              }
              const excludedPrefixes = (where?.NOT ?? [])
                .map((entry) => entry.actionUrl?.startsWith)
                .filter((p): p is string => Boolean(p));
              if (excludedPrefixes.some((prefix) => item.actionUrl.startsWith(prefix))) {
                return false;
              }
              return true;
            }).length,
        ),
      },
      aIUsageRecord: {
        findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({
          _count: { _all: 0 },
          _sum: { totalTokens: 0, promptTokens: 0, completionTokens: 0 },
          _avg: { latencyMs: 0 },
        }),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      aIConversation: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      aIBriefing: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      aIAnomaly: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      aIRecommendation: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      intelligenceReport: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    jwtService = moduleFixture.get(JwtService);
    configService = moduleFixture.get(ConfigService);
    executionContextService = moduleFixture.get(AIExecutionContextService);
    toolRegistry = moduleFixture.get(AIToolRegistryService);
    operationsGateway = moduleFixture.get(OperationsGateway);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  const signToken = (
    userId: string,
    orgId: string | null,
    role: SystemRole,
    email: string,
    platform: 'web' | 'mobile' = 'web',
  ) =>
    jwtService.signAsync({
      sub: userId,
      orgId,
      role,
      email,
      platform,
    });

  it('denies SUPER_ADMIN with 403 across every operational & AI intelligence route even with forged orgId claims', async () => {
    const saToken = await signToken(IDS.superAdmin, null, SystemRole.SUPER_ADMIN, 'viraj@gmail.com');
    const forgedSaToken = await signToken(
      IDS.superAdmin,
      ORG_A_ID,
      SystemRole.SUPER_ADMIN,
      'viraj@gmail.com',
    );

    const blockedGets = [
      `/api/v1/customers?organizationId=${ORG_A_ID}`,
      `/api/v1/customers/${IDS.customerA}`,
      `/api/v1/assignments?organizationId=${ORG_A_ID}`,
      `/api/v1/attendance?organizationId=${ORG_A_ID}`,
      `/api/v1/visits?organizationId=${ORG_A_ID}`,
      `/api/v1/visits/${IDS.visitA}/evidences/${IDS.evidenceA}/file`,
      `/api/v1/gps/routes?organizationId=${ORG_A_ID}`,
      '/api/v1/activity',
      '/api/v1/analytics/overview',
      '/api/v1/analytics/filters',
      `/api/v1/analytics/executive-overview?organizationId=${ORG_A_ID}`,
      '/api/v1/analytics/attendance',
      '/api/v1/analytics/visits',
      '/api/v1/analytics/assignments',
      '/api/v1/analytics/workforce',
      '/api/v1/analytics/customers',
      '/api/v1/analytics/export?section=attendance',
      '/api/v1/intelligence/conversations',
      `/api/v1/intelligence/conversations/${IDS.saConv}`,
      '/api/v1/intelligence/briefings',
      `/api/v1/intelligence/briefings/${IDS.saBriefing}`,
      '/api/v1/intelligence/anomalies/overview',
      '/api/v1/intelligence/anomalies',
      '/api/v1/intelligence/recommendations/overview',
      '/api/v1/intelligence/recommendations',
      '/api/v1/intelligence/reports',
      `/api/v1/intelligence/reports/${IDS.saReport}`,
      `/api/v1/intelligence/reports/${IDS.saReport}/files/${IDS.reportFile}/download`,
      `/api/v1/organizations/hierarchy?organizationId=${ORG_A_ID}`,
      '/api/v1/users',
      '/api/v1/teams',
    ];

    for (const path of blockedGets) {
      await request(app!.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${saToken}`)
        .expect(403);
    }

    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/query')
      .set('Authorization', `Bearer ${saToken}`)
      .send({ question: 'Show organization attendance' })
      .expect(403);

    for (const forgedPath of [
      `/api/v1/customers?organizationId=${ORG_A_ID}`,
      `/api/v1/analytics/executive-overview?organizationId=${ORG_A_ID}`,
      '/api/v1/intelligence/conversations',
    ]) {
      await request(app!.getHttpServer())
        .get(forgedPath)
        .set('Authorization', `Bearer ${forgedSaToken}`)
        .expect(403);
    }
  });

  it('allows SUPER_ADMIN only governance routes without leaking operational data', async () => {
    const saToken = await signToken(IDS.superAdmin, null, SystemRole.SUPER_ADMIN, 'viraj@gmail.com');

    const orgsRes = await request(app!.getHttpServer())
      .get('/api/v1/platform/organizations')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(orgsRes.body.data.items[0]._count.visits).toBeUndefined();

    const usersRes = await request(app!.getHttpServer())
      .get('/api/v1/platform/users')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(usersRes.body.data.items[0].passwordHash).toBeUndefined();

    await request(app!.getHttpServer())
      .get('/api/v1/platform/hierarchy')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);

    const pAnalyticsRes = await request(app!.getHttpServer())
      .get('/api/v1/platform/analytics')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(pAnalyticsRes.body.data.totalVisits).toBeUndefined();

    const analyticsPlatformRes = await request(app!.getHttpServer())
      .get('/api/v1/analytics/platform?preset=last_30_days')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    const analyticsJson = JSON.stringify(analyticsPlatformRes.body.data);
    expect(analyticsPlatformRes.body.data.organizationSummaries).toHaveLength(1);
    expect(analyticsJson).not.toContain('attendanceRate');
    expect(analyticsJson).not.toContain('completedVisits');

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/admin/overview?days=30')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/status')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);

    const auditRes = await request(app!.getHttpServer())
      .get('/api/v1/audit?limit=20')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(auditRes.body.data.items).toHaveLength(1);
    expect(auditRes.body.data.items[0].action).toBe('platform.organization_created');
    expect(auditRes.body.data.items[0].beforeState).toBeUndefined();
    expect(auditRes.body.data.items[0].afterState).toBeUndefined();

    const notifRes = await request(app!.getHttpServer())
      .get('/api/v1/notifications?limit=20')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(notifRes.body.data.items).toHaveLength(1);
    expect(notifRes.body.data.items[0].id).toBe('notif-platform-1');
  });

  it('denies SUPER_ADMIN from AI tools registry, internal tool execution, and /operations WebSocket rooms', async () => {
    expect(
      toolRegistry.getAllowedToolNamesForUser({
        id: IDS.superAdmin,
        organizationId: null,
        email: 'viraj@gmail.com',
        firstName: 'Viraj',
        lastName: 'Mali',
        role: SystemRole.SUPER_ADMIN,
        platform: 'web',
        permissions: SYSTEM_ROLE_PERMISSIONS[SystemRole.SUPER_ADMIN],
        organization: null,
      }),
    ).toEqual([]);

    const { token: execToken } = executionContextService.createContextToken({
      requestId: 'req-sa-blocked',
      userId: IDS.superAdmin,
      organizationId: null,
      role: SystemRole.SUPER_ADMIN,
      allowedTools: [],
    });
    const internalToken = configService.get<string>('intelligence.internalToken', '');

    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/internal/tools/execute')
      .set('x-internal-service-token', internalToken)
      .set('x-ai-execution-context', execToken)
      .set('x-request-id', 'req-sa-blocked')
      .send({ tool: 'get_attendance_analytics', arguments: {} })
      .expect(403);

    const saToken = await signToken(IDS.superAdmin, null, SystemRole.SUPER_ADMIN, 'viraj@gmail.com');
    const saSocket = {
      id: 'sock-sa-1',
      data: {},
      handshake: { auth: { token: saToken }, headers: {} },
      join: jest.fn(),
      emit: jest.fn(),
      disconnect: jest.fn(),
    } as unknown as Parameters<OperationsGateway['handleConnection']>[0];

    await operationsGateway.handleConnection(saSocket);
    expect(saSocket.disconnect).toHaveBeenCalledWith(true);
    expect(saSocket.join).not.toHaveBeenCalled();

    const oaToken = await signToken(IDS.orgAdmin, ORG_A_ID, SystemRole.ORGANIZATION_ADMIN, 'demo.org@gmail.com');
    const oaSocket = {
      id: 'sock-oa-1',
      data: {},
      handshake: { auth: { token: oaToken }, headers: {} },
      join: jest.fn(),
      emit: jest.fn(),
      disconnect: jest.fn(),
    } as unknown as Parameters<OperationsGateway['handleConnection']>[0];

    await operationsGateway.handleConnection(oaSocket);
    expect(oaSocket.join).toHaveBeenCalledWith(`org:${ORG_A_ID}`);
    expect(oaSocket.disconnect).not.toHaveBeenCalled();
  });

  it('preserves ORGANIZATION_ADMIN and TEAM_LEADER operational routes while blocking non-platform roles from platform endpoints', async () => {
    const oaToken = await signToken(IDS.orgAdmin, ORG_A_ID, SystemRole.ORGANIZATION_ADMIN, 'demo.org@gmail.com');
    const tlToken = await signToken(IDS.teamLeader, ORG_A_ID, SystemRole.TEAM_LEADER, 'demo.tl1@gmail.com');

    await request(app!.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${oaToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get('/api/v1/analytics/workforce?preset=last_30_days')
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);

    for (const deniedPlatformPath of [
      '/api/v1/platform/organizations',
      '/api/v1/analytics/platform',
      '/api/v1/intelligence/admin/overview',
    ]) {
      await request(app!.getHttpServer())
        .get(deniedPlatformPath)
        .set('Authorization', `Bearer ${tlToken}`)
        .expect(403);
    }
  });
});
