import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { AIBriefingService } from '@/modules/intelligence/ai-briefing.service';
import { AttendanceStatus, SystemRole } from '@tracemind/shared-types';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const TEAM_1_ID = '33333333-3333-4333-8333-333333333331';
const TEAM_2_ID = '33333333-3333-4333-8333-333333333332';

const IDS = {
  superAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  orgAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  teamLeader: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  fieldAgent: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  emp1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  otherOrgBriefingId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  orgWideBriefingId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
};

describe('Automated Operational Briefings & Schedules (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let briefingService: AIBriefingService;
  const originalFetch = global.fetch;

  const buildRole = (systemRole: SystemRole) => ({
    id: `role-${systemRole}`,
    name: systemRole,
    systemRole,
    permissions: SYSTEM_ROLE_PERMISSIONS[systemRole].map((code) => ({
      permission: { code },
    })),
  });

  const orgA = {
    id: ORG_A_ID,
    name: 'Org A Realty',
    slug: 'org-a',
    industry: 'Real Estate',
    timezone: 'Asia/Kolkata',
    subscriptionTier: 'TRIAL',
    isActive: true,
    deletedAt: null,
  };

  let tlAssignedTeams = [TEAM_1_ID];
  const users = [
    {
      id: IDS.superAdmin,
      organizationId: null,
      email: 'viraj@gmail.com',
      firstName: 'Viraj',
      lastName: 'Mali',
      employeeCode: 'SA-1',
      status: 'ACTIVE',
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
      employeeCode: 'ORG-1',
      status: 'ACTIVE',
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
      employeeCode: 'TL-1',
      status: 'ACTIVE',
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
      employeeCode: 'EMP-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgA,
      teamMemberships: [],
    },
    {
      id: IDS.emp1,
      organizationId: ORG_A_ID,
      email: 'emp1@gmail.com',
      firstName: 'Emp',
      lastName: 'One',
      employeeCode: 'E-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgA,
      teamMemberships: [{ team: { id: TEAM_1_ID, name: 'Alpha Team' } }],
    },
  ];

  const briefingStore: Array<Record<string, unknown>> = [
    {
      id: IDS.otherOrgBriefingId,
      briefingType: 'DAILY',
      generationMode: 'ON_DEMAND',
      scopeType: 'ORGANIZATION',
      organizationId: ORG_B_ID,
      teamId: null,
      requestedByUserId: IDS.superAdmin,
      scheduleId: null,
      periodStart: new Date('2026-12-17T00:00:00Z'),
      periodEnd: new Date('2026-12-17T23:59:59Z'),
      periodStartKey: '2026-12-17',
      periodEndKey: '2026-12-17',
      isPartialPeriod: false,
      timezone: 'UTC',
      cacheKey: 'other-org-cache',
      schedulePeriodKey: null,
      title: 'Org B Briefing',
      executiveSummary: 'Org B summary',
      structuredContent: null,
      metricSnapshot: null,
      dataSources: [],
      limitations: [],
      generationStatus: 'COMPLETED',
      isSystemFallback: false,
      jobId: 'job-b',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      tokenUsage: null,
      latencyMs: 100,
      errorCode: null,
      errorMessage: null,
      generatedAt: new Date('2026-12-18T00:00:00Z'),
      deletedAt: null,
      createdAt: new Date('2026-12-18T00:00:00Z'),
      updatedAt: new Date('2026-12-18T00:00:00Z'),
    },
    {
      id: IDS.orgWideBriefingId,
      briefingType: 'DAILY',
      generationMode: 'ON_DEMAND',
      scopeType: 'ORGANIZATION',
      organizationId: ORG_A_ID,
      teamId: null,
      requestedByUserId: IDS.orgAdmin,
      scheduleId: null,
      periodStart: new Date('2026-12-17T00:00:00Z'),
      periodEnd: new Date('2026-12-17T23:59:59Z'),
      periodStartKey: '2026-12-17',
      periodEndKey: '2026-12-17',
      isPartialPeriod: false,
      timezone: 'Asia/Kolkata',
      cacheKey: 'org-a-wide-cache',
      schedulePeriodKey: null,
      title: 'Org A Wide Briefing',
      executiveSummary: 'Org A wide summary',
      structuredContent: null,
      metricSnapshot: null,
      dataSources: [],
      limitations: [],
      generationStatus: 'COMPLETED',
      isSystemFallback: false,
      jobId: 'job-a',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      tokenUsage: null,
      latencyMs: 100,
      errorCode: null,
      errorMessage: null,
      generatedAt: new Date('2026-12-18T00:00:00Z'),
      deletedAt: null,
      createdAt: new Date('2026-12-18T00:00:00Z'),
      updatedAt: new Date('2026-12-18T00:00:00Z'),
    },
  ];
  const scheduleStore: Array<Record<string, unknown>> = [];
  const notificationStore: Array<Record<string, unknown>> = [];
  const convStore: Array<Record<string, unknown>> = [];

  beforeAll(async () => {
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://tracemind:tracemind_dev_password@localhost:5432/tracemind_db?schema=public';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-access-secret-minimum-32-chars-long';
    process.env.JWT_REFRESH_SECRET =
      process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret-minimum-32-chars-long';
    process.env.AI_ENABLED = 'true';
    process.env.AI_SERVICE_URL = 'http://127.0.0.1:8000';
    process.env.AI_INTERNAL_SERVICE_TOKEN = 'test-internal-service-token-123456';
    process.env.AI_EXECUTION_CONTEXT_SECRET = 'test-internal-service-token-123456';

    const mockPrisma: Record<string, unknown> = {
      $connect: jest.fn(),
      $disconnect: jest.fn(),
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma)),
      organization: {
        findFirst: jest.fn(async ({ where }: { where?: { id?: string } }) =>
          where?.id === ORG_B_ID ? null : orgA,
        ),
        findMany: jest.fn(async () => [orgA]),
      },
      team: {
        findMany: jest.fn(async ({ where }: { where?: { leaderId?: string } }) => {
          if (where?.leaderId === IDS.teamLeader) {
            return tlAssignedTeams.includes(TEAM_1_ID)
              ? [
                  {
                    id: TEAM_1_ID,
                    organizationId: ORG_A_ID,
                    name: 'Alpha Team',
                    leaderId: IDS.teamLeader,
                    members: [{ userId: IDS.emp1 }],
                    leader: null,
                  },
                ]
              : [];
          }
          return [
            {
              id: TEAM_1_ID,
              organizationId: ORG_A_ID,
              name: 'Alpha Team',
              leaderId: IDS.teamLeader,
              members: [{ userId: IDS.emp1 }],
              leader: null,
            },
          ];
        }),
        findFirst: jest.fn(async ({ where }: { where?: { id?: string; leaderId?: string } }) => {
          if (where?.leaderId && !tlAssignedTeams.includes(where.id ?? '')) {
            return null;
          }
          return where?.id === TEAM_1_ID ? { id: TEAM_1_ID, name: 'Alpha Team' } : null;
        }),
      },
      teamMember: {
        findMany: jest.fn(async () => [{ userId: IDS.emp1 }]),
      },
      user: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id === where.id) ?? null,
        ),
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id === where.id) ?? null,
        ),
        findMany: jest.fn(async () => [users[4]]),
      },
      attendance: {
        findMany: jest.fn(async () => [
          {
            organizationId: ORG_A_ID,
            userId: IDS.emp1,
            attendanceDate: new Date('2026-12-17T00:00:00Z'),
            status: AttendanceStatus.PRESENT,
            punchInAt: new Date('2026-12-17T04:00:00Z'),
            punchOutAt: new Date('2026-12-17T12:00:00Z'),
            totalMinutes: 480,
          },
        ]),
      },
      visit: { findMany: jest.fn(async () => []) },
      assignment: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      activityEvent: { findMany: jest.fn(async () => []) },
      customer: { findMany: jest.fn(async () => []) },
      auditLog: { create: jest.fn(async () => ({ id: randomUUID() })) },
      notification: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (
            data.dedupeKey &&
            notificationStore.some((n) => n.dedupeKey === data.dedupeKey)
          ) {
            throw new Prisma.PrismaClientKnownRequestError('Duplicate dedupeKey', {
              code: 'P2002',
              clientVersion: '6.19.3',
            });
          }
          const row = {
            id: randomUUID(),
            ...data,
            isRead: false,
            readAt: null,
            createdAt: new Date(),
          };
          notificationStore.push(row);
          return row;
        }),
        findMany: jest.fn(async ({ where }: { where: { userId?: string } }) =>
          notificationStore.filter((n) => n.userId === where.userId),
        ),
        count: jest.fn(async ({ where }: { where: { userId?: string; isRead?: boolean } }) =>
          notificationStore.filter(
            (n) =>
              n.userId === where.userId &&
              (where.isRead === undefined || n.isRead === where.isRead),
          ).length,
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string; userId: string } }) =>
          notificationStore.find((n) => n.id === where.id && n.userId === where.userId) ?? null,
        ),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = notificationStore.findIndex((n) => n.id === where.id);
          notificationStore[idx] = { ...notificationStore[idx], ...data };
          return notificationStore[idx];
        }),
      },
      aIBriefingSchedule: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            lastRunAt: null,
            lastStatus: null,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          scheduleStore.push(row);
          return { ...row, organization: orgA, team: data.teamId ? { name: 'Alpha Team' } : null };
        }),
        findMany: jest.fn(async ({ where }: { where: { ownerUserId?: string; enabled?: boolean } }) =>
          scheduleStore
            .filter(
              (s) =>
                s.deletedAt === null &&
                (!where.ownerUserId || s.ownerUserId === where.ownerUserId) &&
                (where.enabled === undefined || s.enabled === where.enabled),
            )
            .map((s) => ({ ...s, organization: orgA, team: s.teamId ? { name: 'Alpha Team' } : null })),
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          scheduleStore.find((s) => s.id === where.id && s.deletedAt === null) ?? null,
        ),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = scheduleStore.findIndex((s) => s.id === where.id);
          scheduleStore[idx] = { ...scheduleStore[idx], ...data, updatedAt: new Date() };
          return { ...scheduleStore[idx], organization: orgA, team: null };
        }),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      aIBriefing: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (
            data.schedulePeriodKey &&
            briefingStore.some((b) => b.schedulePeriodKey === data.schedulePeriodKey)
          ) {
            throw new Prisma.PrismaClientKnownRequestError('Duplicate schedulePeriodKey', {
              code: 'P2002',
              clientVersion: '6.19.3',
            });
          }
          const row = {
            id: randomUUID(),
            ...data,
            executiveSummary: null,
            structuredContent: null,
            metricSnapshot: null,
            dataSources: null,
            limitations: null,
            isSystemFallback: false,
            jobId: null,
            provider: null,
            model: null,
            tokenUsage: null,
            latencyMs: null,
            errorCode: null,
            errorMessage: null,
            generatedAt: null,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          briefingStore.push(row);
          return { ...row, organization: data.organizationId ? orgA : null, team: null };
        }),
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { id?: string; cacheKey?: string; generationStatus?: string; deletedAt?: null };
          }) => {
            const match = briefingStore.find(
              (b) =>
                b.deletedAt === null &&
                (!where.id || b.id === where.id) &&
                (!where.cacheKey || b.cacheKey === where.cacheKey) &&
                (!where.generationStatus || b.generationStatus === where.generationStatus),
            );
            return match ? { ...match, organization: match.organizationId ? orgA : null, team: null } : null;
          },
        ),
        findMany: jest.fn(
          async ({
            where,
          }: {
            where: { organizationId?: string; scopeType?: { in?: string[] } | string; teamId?: string };
          }) => {
            return briefingStore
              .filter((b) => {
                if (b.deletedAt !== null) return false;
                if (where.organizationId && b.organizationId !== where.organizationId) return false;
                if (typeof where.scopeType === 'string' && b.scopeType !== where.scopeType) return false;
                if (
                  where.scopeType &&
                  typeof where.scopeType === 'object' &&
                  Array.isArray(where.scopeType.in) &&
                  !where.scopeType.in.includes(String(b.scopeType))
                ) {
                  return false;
                }
                if (where.teamId && b.teamId !== where.teamId) return false;
                return true;
              })
              .map((b) => ({ ...b, organization: b.organizationId ? orgA : null, team: null }));
          },
        ),
        count: jest.fn(async () => briefingStore.filter((b) => b.deletedAt === null).length),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = briefingStore.findIndex((b) => b.id === where.id);
          briefingStore[idx] = { ...briefingStore[idx], ...data, updatedAt: new Date() };
          return {
            ...briefingStore[idx],
            organization: briefingStore[idx]?.organizationId ? orgA : null,
            team: null,
          };
        }),
      },
      aIConversation: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, deletedAt: null, createdAt: new Date(), updatedAt: new Date() };
          convStore.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }: { where: { title?: string; ownerUserId?: string } }) =>
          convStore.find((c) => c.ownerUserId === where.ownerUserId && c.title === where.title) ?? null,
        ),
      },
      operationalAnomaly: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      operationalRecommendation: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    jwtService = moduleFixture.get(JwtService);
    briefingService = moduleFixture.get(AIBriefingService);
  });

  afterEach(() => {
    tlAssignedTeams = [TEAM_1_ID];
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('1. Enforces strict RBAC & tenant isolation on briefing endpoints', async () => {
    const fieldToken = await jwtService.signAsync({
      sub: IDS.fieldAgent,
      email: 'demo.emp1@gmail.com',
      organizationId: ORG_A_ID,
      role: SystemRole.FIELD_AGENT,
      platform: 'mobile',
    });
    const orgToken = await jwtService.signAsync({
      sub: IDS.orgAdmin,
      email: 'demo.org@gmail.com',
      organizationId: ORG_A_ID,
      role: SystemRole.ORGANIZATION_ADMIN,
      platform: 'web',
    });
    const tlToken = await jwtService.signAsync({
      sub: IDS.teamLeader,
      email: 'demo.tl1@gmail.com',
      organizationId: ORG_A_ID,
      role: SystemRole.TEAM_LEADER,
      platform: 'web',
    });

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/briefings')
      .set('Authorization', `Bearer ${fieldToken}`)
      .expect(403);

    // Org Admin blocked from Org B briefing
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/briefings/${IDS.otherOrgBriefingId}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(403);

    // Org Admin blocked from generating PLATFORM scope
    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/briefings/generate')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ briefingType: 'DAILY', scopeType: 'PLATFORM' })
      .expect(403);

    // Team Leader blocked from Organization-wide briefing and from Team 2
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/briefings/${IDS.orgWideBriefingId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/briefings/generate')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ briefingType: 'DAILY', scopeType: 'TEAM', teamId: TEAM_2_ID })
      .expect(403);
  });

  it('2. Generates briefings asynchronously, applies accuracy fallback, reuses cached equivalents, and supports Discuss with AI', async () => {
    const orgToken = await jwtService.signAsync({
      sub: IDS.orgAdmin,
      email: 'demo.org@gmail.com',
      organizationId: ORG_A_ID,
      role: SystemRole.ORGANIZATION_ADMIN,
      platform: 'web',
    });

    const genRes = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/briefings/generate')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ briefingType: 'DAILY', scopeType: 'ORGANIZATION' })
      .expect(202);

    const briefingId = genRes.body.data.briefing.id as string;
    expect(genRes.body.data.reused).toBe(false);
    expect(genRes.body.data.briefing.generationStatus).toBe('QUEUED');

    // Mock hallucinated Gemini response -> Accuracy Validator rejects and applies System Fallback
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        requestId: `briefing-${briefingId}`,
        status: 'ok',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        latencyMs: 50,
        usage: { promptTokens: 300, completionTokens: 80, totalTokens: 380 },
        narrative: {
          executiveSummary: 'Hallucinated 9999 completed visits and 98.7% score!',
          positiveObservations: [],
          attentionRequired: [],
          suggestedFollowUps: [],
        },
      }),
    }) as unknown as typeof fetch;

    const executed = await briefingService.executeBriefingGenerationJob({
      briefingId,
      actorUserId: IDS.orgAdmin,
      generationMode: 'ON_DEMAND',
    });
    expect(executed.generationStatus).toBe('COMPLETED');
    expect(executed.isSystemFallback).toBe(true);
    expect(executed.executiveSummary).toContain('System-generated summary');

    // Equivalent request reuses completed briefing without re-queueing or spending Gemini tokens
    const reusedRes = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/briefings/generate')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ briefingType: 'DAILY', scopeType: 'ORGANIZATION' })
      .expect(202);
    expect(reusedRes.body.data.reused).toBe(true);
    expect(reusedRes.body.data.briefing.id).toBe(briefingId);

    // Discuss with AI opens scoped conversation without calling Gemini
    const discussRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/briefings/${briefingId}/discuss`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
    expect(discussRes.body.data.conversationId).toBeTruthy();
  });

  it('3. Configures schedules (disabled by default), executes without duplicates, sends deduplicated notifications, and revokes removed TL access', async () => {
    const tlToken = await jwtService.signAsync({
      sub: IDS.teamLeader,
      email: 'demo.tl1@gmail.com',
      organizationId: ORG_A_ID,
      role: SystemRole.TEAM_LEADER,
      platform: 'web',
    });

    const createSched = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/briefing-schedules')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ briefingType: 'DAILY', scopeType: 'TEAM', teamId: TEAM_1_ID, scheduledLocalTime: '06:30' })
      .expect(201);

    const scheduleId = createSched.body.data.id as string;
    expect(createSched.body.data.enabled).toBe(false);

    // Enable schedule & force due timestamp in past (downtime simulation -> only 1 run, zero backlog)
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/briefing-schedules/${scheduleId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ enabled: true })
      .expect(200);
    const sRow = scheduleStore.find((s) => s.id === scheduleId)!;
    sRow.nextRunAt = new Date(Date.now() - 3 * 86400_000);

    const countEnqueued = await briefingService.triggerDueSchedules(new Date());
    expect(countEnqueued).toBe(1);
    const updatedSRow = scheduleStore.find((s) => s.id === scheduleId)!;
    expect((updatedSRow.nextRunAt as Date).getTime()).toBeGreaterThan(Date.now());

    // Simulate legitimate Gemini response on final scheduled run
    const scheduledBriefing = [...briefingStore].reverse().find((b) => b.scheduleId === scheduleId)!;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        requestId: `briefing-${scheduledBriefing.id}`,
        status: 'ok',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        latencyMs: 65,
        usage: { promptTokens: 250, completionTokens: 60, totalTokens: 310 },
        narrative: {
          executiveSummary: '1 of 1 field employees active in scope with 100% attendance recorded.',
          positiveObservations: ['100% attendance recorded for active staff.'],
          attentionRequired: ['0 customer visits were logged during this day.'],
          suggestedFollowUps: ['Confirm upcoming field visit assignments.'],
        },
      }),
    }) as unknown as typeof fetch;

    const completed = await briefingService.executeBriefingGenerationJob({
      briefingId: String(scheduledBriefing.id),
      actorUserId: IDS.teamLeader,
      scheduleId,
      generationMode: 'SCHEDULED',
    });
    expect(completed.generationStatus).toBe('COMPLETED');
    expect(completed.isSystemFallback).toBe(false);

    // Scheduled completion created 1 deduplicated in-app notification
    const notifs = await request(app!.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);
    expect(notifs.body.data.unreadCount).toBe(1);
    expect(notifs.body.data.items[0].actionUrl).toContain(completed.id);

    // Remove Team Leader from Team 1 -> historical access to Team 1 briefing is revoked (403)
    tlAssignedTeams = [];
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/briefings/${completed.id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);
  });
});
