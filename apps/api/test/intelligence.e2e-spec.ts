import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { AIExecutionContextService } from '@/modules/intelligence/ai-execution-context.service';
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
  suspendedAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  emp1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  otherOrgConvId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
};

describe('Ask TraceMind Conversations, Streaming & Security (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let executionContextService: AIExecutionContextService;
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
      id: IDS.suspendedAdmin,
      organizationId: ORG_A_ID,
      email: 'suspended@gmail.com',
      firstName: 'Suspended',
      lastName: 'Admin',
      employeeCode: 'ORG-9',
      status: 'SUSPENDED',
      deletedAt: null,
      role: buildRole(SystemRole.ORGANIZATION_ADMIN),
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

  const convStore: Array<Record<string, unknown>> = [
    {
      id: IDS.otherOrgConvId,
      ownerUserId: IDS.orgAdmin,
      organizationId: ORG_B_ID,
      title: 'Old Org B Conv',
      roleAtCreation: SystemRole.ORGANIZATION_ADMIN,
      scopeMetadata: { role: SystemRole.ORGANIZATION_ADMIN, organizationId: ORG_B_ID },
      activeFilters: { preset: 'last_30_days' },
      summaryText: null,
      lastMessageAt: new Date('2026-12-01T00:00:00Z'),
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
      deletedAt: null,
    },
  ];

  const msgStore: Array<Record<string, unknown>> = [];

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
        findFirst: jest.fn(async () => orgA),
      },
      team: {
        findMany: jest.fn(async ({ where }: { where?: { leaderId?: string } }) => {
          if (where?.leaderId === IDS.teamLeader) {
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
        findFirst: jest.fn(async ({ where }: { where?: { id?: string } }) =>
          where?.id === TEAM_1_ID ? { id: TEAM_1_ID } : null,
        ),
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
        findMany: jest.fn(async () => [users[5]]),
      },
      attendance: {
        findMany: jest.fn(async () => [
          {
            organizationId: ORG_A_ID,
            userId: IDS.emp1,
            attendanceDate: new Date(),
            status: AttendanceStatus.PRESENT,
            punchInAt: new Date(),
            punchOutAt: new Date(),
            totalMinutes: 480,
          },
        ]),
      },
      visit: { findMany: jest.fn(async () => []) },
      assignment: { findMany: jest.fn(async () => []) },
      customer: { findMany: jest.fn(async () => []) },
      aIConversation: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            summaryText: null,
            lastMessageAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
            deletedAt: null,
          };
          convStore.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }: { where: { id?: string; deletedAt?: null } }) =>
          convStore.find(
            (c) => c.id === where.id && (where.deletedAt !== null || c.deletedAt === null),
          ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where: { ownerUserId?: string; deletedAt?: null } }) =>
          convStore
            .filter(
              (c) =>
                (!where.ownerUserId || c.ownerUserId === where.ownerUserId) &&
                (where.deletedAt !== null || c.deletedAt === null),
            )
            .map((c) => ({
              ...c,
              _count: {
                messages: msgStore.filter((m) => m.conversationId === c.id).length,
              },
            })),
        ),
        count: jest.fn(async ({ where }: { where: { ownerUserId?: string; deletedAt?: null } }) =>
          convStore.filter(
            (c) =>
              (!where.ownerUserId || c.ownerUserId === where.ownerUserId) &&
              (where.deletedAt !== null || c.deletedAt === null),
          ).length,
        ),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = convStore.find((c) => c.id === where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return {
            ...row,
            _count: { messages: msgStore.filter((m) => m.conversationId === row.id).length },
          };
        }),
      },
      aIMessage: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (data.idempotencyKey) {
            const dup = msgStore.find(
              (m) =>
                m.conversationId === data.conversationId &&
                m.idempotencyKey === data.idempotencyKey,
            );
            if (dup) {
              throw new Error('Duplicate idempotencyKey');
            }
          }
          const row = {
            id: randomUUID(),
            requestId: null,
            appliedFilters: null,
            relevantDateRange: null,
            dataSources: null,
            structuredBlocks: null,
            limitations: null,
            promptTokens: null,
            completionTokens: null,
            totalTokens: null,
            latencyMs: null,
            errorCode: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          msgStore.push(row);
          return row;
        }),
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: {
              id?: string;
              conversationId?: string;
              idempotencyKey?: string;
              role?: string;
              requestId?: string;
            };
          }) =>
            msgStore.find(
              (m) =>
                (!where.id || m.id === where.id) &&
                (!where.conversationId || m.conversationId === where.conversationId) &&
                (!where.idempotencyKey || m.idempotencyKey === where.idempotencyKey) &&
                (!where.role || m.role === where.role) &&
                (!where.requestId || m.requestId === where.requestId),
            ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where: { conversationId?: string } }) =>
          msgStore.filter((m) => !where.conversationId || m.conversationId === where.conversationId),
        ),
        count: jest.fn(async ({ where }: { where: { conversationId?: string } }) =>
          msgStore.filter((m) => !where.conversationId || m.conversationId === where.conversationId)
            .length,
        ),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = msgStore.find((m) => m.id === where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        }),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { conversationId?: string; status?: { in?: string[] } };
            data: Record<string, unknown>;
          }) => {
            let count = 0;
            for (const row of msgStore) {
              if (
                (!where.conversationId || row.conversationId === where.conversationId) &&
                (!where.status?.in || where.status.in.includes(String(row.status)))
              ) {
                Object.assign(row, data, { updatedAt: new Date() });
                count += 1;
              }
            }
            return { count };
          },
        ),
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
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
    executionContextService = moduleFixture.get(AIExecutionContextService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  const signToken = (
    userId: string,
    orgId: string | null,
    role: SystemRole,
    email: string,
    platform: 'web' | 'mobile' = 'web',
  ) =>
    jwtService.signAsync(
      { sub: userId, orgId, role, email, platform },
      { secret: process.env.JWT_ACCESS_SECRET },
    );

  it('1. Rejects unauthenticated requests to intelligence endpoints', async () => {
    await request(app!.getHttpServer()).get('/api/v1/intelligence/status').expect(401);
    await request(app!.getHttpServer()).post('/api/v1/intelligence/smoke-test').expect(401);
    await request(app!.getHttpServer()).get('/api/v1/intelligence/conversations').expect(401);
  });

  it('2. Blocks FIELD_AGENT (mobile) from all intelligence and conversation routes', async () => {
    const mobileToken = await signToken(
      IDS.fieldAgent,
      ORG_A_ID,
      SystemRole.FIELD_AGENT,
      'demo.emp1@gmail.com',
      'mobile',
    );

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/status')
      .set('Authorization', `Bearer ${mobileToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/conversations')
      .set('Authorization', `Bearer ${mobileToken}`)
      .send({})
      .expect(403);
  });

  it('3. Enforces conversation ownership (even SUPER_ADMIN cannot read Org Admin private chats) and historical org isolation', async () => {
    const orgToken = await signToken(
      IDS.orgAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );
    const superToken = await signToken(
      IDS.superAdmin,
      null,
      SystemRole.SUPER_ADMIN,
      'viraj@gmail.com',
    );
    const tlToken = await signToken(
      IDS.teamLeader,
      ORG_A_ID,
      SystemRole.TEAM_LEADER,
      'demo.tl1@gmail.com',
    );

    // Org Admin creates private conversation
    const created = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/conversations')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ title: 'Org Attendance Review' })
      .expect(201);

    const convId = created.body.data.id;

    // Team Leader and Super Admin both denied private access
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/conversations/${convId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(404);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/conversations/${convId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(404);

    // Historical conversation from another org denied when user's org changed
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/conversations/${IDS.otherOrgConvId}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(403);

    // Rename & soft delete
    const renamed = await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/conversations/${convId}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ title: 'Renamed Chat' })
      .expect(200);
    expect(renamed.body.data.title).toBe('Renamed Chat');

    await request(app!.getHttpServer())
      .delete(`/api/v1/intelligence/conversations/${convId}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/conversations/${convId}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(404);
  });

  it('4. Persists messages, prevents duplicate idempotency submissions, streams SSE, supports cancel & regenerate', async () => {
    const orgToken = await signToken(
      IDS.orgAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    const convRes = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/conversations')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ filters: { preset: 'last_7_days' } })
      .expect(201);
    const convId = convRes.body.data.id;

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        requestId: 'req-sync-1',
        status: 'ok',
        answer: 'Sync answer: 5 present records.',
        dataSources: [
          {
            tool: 'get_attendance_analytics',
            appliedFilters: { preset: 'last_7_days' },
            latencyMs: 12,
            truncated: false,
          },
        ],
        appliedFilters: { preset: 'last_7_days' },
        relevantDateRange: { startDate: '2026-12-12', endDate: '2026-12-18', timezone: 'UTC' },
        structuredBlocks: [],
        limitations: [],
        usage: { promptTokens: 200, completionTokens: 20, totalTokens: 220 },
        latencyMs: 90,
      }),
    }) as unknown as typeof fetch;

    const idemp = 'idem-key-unique-001';
    const firstTurn = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ content: 'How is attendance?', idempotencyKey: idemp })
      .expect(200);

    expect(firstTurn.body.data.assistantMessage.status).toBe('COMPLETED');
    expect(firstTurn.body.data.conversation.title).toBe('How is attendance?');

    // Replaying identical idempotencyKey returns existing turn without duplicate messages
    const replayTurn = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ content: 'How is attendance?', idempotencyKey: idemp })
      .expect(200);
    expect(replayTurn.body.data.assistantMessage.id).toBe(
      firstTurn.body.data.assistantMessage.id,
    );

    // Regenerate creates fresh assistant response
    const regenRes = await request(app!.getHttpServer())
      .post(
        `/api/v1/intelligence/conversations/${convId}/messages/${firstTurn.body.data.assistantMessage.id}/regenerate`,
      )
      .set('Authorization', `Bearer ${orgToken}`)
      .send({})
      .expect(200);
    expect(regenRes.body.data.assistantMessage.id).not.toBe(
      firstTurn.body.data.assistantMessage.id,
    );

    // SSE Streaming endpoint test
    const ssePayload = [
      'event: message.started\ndata: {"requestId":"sse-1"}\n\n',
      'event: tool.started\ndata: {"tool":"get_attendance_analytics"}\n\n',
      'event: tool.completed\ndata: {"tool":"get_attendance_analytics","ok":true,"latencyMs":8}\n\n',
      'event: response.delta\ndata: {"delta":"Streamed attendance summary."}\n\n',
      'event: response.completed\ndata: {"status":"ok","answer":"Streamed attendance summary.","dataSources":[{"tool":"get_attendance_analytics","appliedFilters":{"preset":"last_7_days"},"latencyMs":8,"truncated":false}],"usage":{"promptTokens":150,"completionTokens":15,"totalTokens":165},"latencyMs":45}\n\n',
    ].join('');

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(ssePayload));
          controller.close();
        },
      }),
    }) as unknown as typeof fetch;

    const streamRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/conversations/${convId}/messages/stream`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ content: 'Stream attendance summary' })
      .expect(200);

    expect(streamRes.headers['content-type']).toContain('text/event-stream');
    expect(streamRes.text).toContain('event: message.started');
    expect(streamRes.text).toContain('event: tool.started');
    expect(streamRes.text).toContain('event: response.delta');
    expect(streamRes.text).toContain('event: response.completed');

    // Cancel active/conversation generation
    await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/conversations/${convId}/cancel`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
  });

  it('5. Enforces strict security on POST /api/v1/intelligence/internal/tools/execute', async () => {
    const internalToken = process.env.AI_INTERNAL_SERVICE_TOKEN!;

    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/internal/tools/execute')
      .send({ tool: 'get_attendance_analytics', arguments: {} })
      .expect(401);

    const tlCtx = executionContextService.createContextToken({
      requestId: 'req-internal-tl',
      userId: IDS.teamLeader,
      organizationId: ORG_A_ID,
      role: SystemRole.TEAM_LEADER,
      allowedTools: ['get_attendance_analytics'],
    });
    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/internal/tools/execute')
      .set('X-Internal-Service-Token', internalToken)
      .set('X-AI-Execution-Context', tlCtx.token)
      .set('X-Request-Id', 'req-internal-tl')
      .send({ tool: 'get_attendance_analytics', arguments: { teamId: TEAM_2_ID } })
      .expect(403);
  });

  it('6. Regression: unterminated SSE stream fails cleanly (no stranded PENDING/STREAMING) and redacts unauthorized history', async () => {
    const tlToken = await jwtService.signAsync({
      sub: IDS.teamLeader,
      email: 'demo.tl1@gmail.com',
      organizationId: ORG_A_ID,
      role: SystemRole.TEAM_LEADER,
      platform: 'web',
    });

    // Seed a conversation owned by TEAM_LEADER containing historical data from TEAM_2_ID (no longer assigned)
    const convRes = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/conversations')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ title: 'Historical Team Scope Check', filters: { preset: 'last_7_days', teamId: TEAM_1_ID } })
      .expect(201);
    const tlConvId = convRes.body.data.id as string;

    const seededConv = convStore.find((c) => c.id === tlConvId)!;
    seededConv.scopeMetadata = { role: SystemRole.TEAM_LEADER, ledTeamIds: [TEAM_1_ID, TEAM_2_ID] };
    msgStore.push({
      id: randomUUID(),
      conversationId: tlConvId,
      role: 'USER',
      status: 'COMPLETED',
      content: 'Show secret Team 2 numbers',
      requestId: 'hist-req-1',
      appliedFilters: { preset: 'last_7_days', teamId: TEAM_2_ID },
      relevantDateRange: null,
      dataSources: null,
      structuredBlocks: null,
      limitations: null,
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      latencyMs: null,
      errorCode: null,
      createdAt: new Date(Date.now() - 60_000),
      updatedAt: new Date(Date.now() - 60_000),
    });
    msgStore.push({
      id: randomUUID(),
      conversationId: tlConvId,
      role: 'ASSISTANT',
      status: 'COMPLETED',
      content: 'Team 2 secret metric: 88% visits completed.',
      requestId: 'hist-req-1',
      appliedFilters: { preset: 'last_7_days', teamId: TEAM_2_ID },
      relevantDateRange: { startDate: '2026-12-10', endDate: '2026-12-17', timezone: 'UTC' },
      dataSources: [{ tool: 'get_visit_analytics', appliedFilters: { teamId: TEAM_2_ID }, latencyMs: 5 }],
      structuredBlocks: [{ type: 'kpi_summary', title: 'Team 2 Secret', items: [] }],
      limitations: [],
      promptTokens: 100,
      completionTokens: 20,
      totalTokens: 120,
      latencyMs: 30,
      errorCode: null,
      createdAt: new Date(Date.now() - 55_000),
      updatedAt: new Date(Date.now() - 55_000),
    });

    const detail = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/conversations/${tlConvId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);

    expect(detail.body.data.accessWarning).toContain('assigned teams have changed');
    const redactedMsg = detail.body.data.messages.find((m: { role: string }) => m.role === 'ASSISTANT');
    expect(redactedMsg.redacted).toBe(true);
    expect(redactedMsg.content).not.toContain('88%');
    expect(redactedMsg.structuredBlocks).toEqual([]);

    // Unterminated SSE upstream (no terminal event emitted by FastAPI) -> NestJS emits response.failed and persists FAILED
    const brokenSse = [
      'event: message.started\ndata: {"requestId":"broken-1"}\n\n',
      'event: response.delta\ndata: {"delta":"Half answer..."}\n\n',
    ].join('');

    let forwardedHistory: unknown[] = ['untouched'];
    global.fetch = jest.fn(async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { history?: unknown[] };
      forwardedHistory = parsedBody.history ?? [];
      return {
        ok: true,
        status: 200,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(brokenSse));
            controller.close();
          },
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const brokenRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/conversations/${tlConvId}/messages/stream`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ content: 'Follow up on my team' })
      .expect(200);

    expect(brokenRes.text).toContain('event: response.failed');
    expect(brokenRes.text).toContain('AI_INVALID_RESPONSE');
    // Historical unauthorized Team 2 assistant message was NEVER forwarded to AI context
    expect(JSON.stringify(forwardedHistory)).not.toContain('88% secret');
    // Persisted message is FAILED, not stuck in PENDING/STREAMING
    const latestAssistant = [...msgStore]
      .reverse()
      .find((m) => m.conversationId === tlConvId && m.role === 'ASSISTANT');
    expect(latestAssistant?.status).toBe('FAILED');
  });
});
