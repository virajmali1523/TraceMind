import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AnomalyDetectionMethod,
  AnomalyExplanationStatus,
  AnomalySeverity,
  AnomalyStatus,
  AttendanceStatus,
  Prisma,
} from '@prisma/client';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { AIAnomalyService } from '@/modules/intelligence/ai-anomaly.service';
import { AIToolRegistryService } from '@/modules/intelligence/ai-tool-registry.service';
import { SystemRole } from '@tracemind/shared-types';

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
  anomTeam1Id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  anomTeam2Id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
  anomOrgBId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
};

describe('Operational Anomaly Detection Engine (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let anomalyService: AIAnomalyService;
  let toolRegistry: AIToolRegistryService;
  let configService: ConfigService;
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
    workdayStartHour: 9,
    workdayEndHour: 18,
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
      teamMemberships: [{ team: { id: TEAM_1_ID, name: 'Alpha Team', deletedAt: null } }],
    },
  ];

  const anomalyStore: Array<Record<string, unknown>> = [
    {
      id: IDS.anomTeam1Id,
      organizationId: ORG_A_ID,
      teamId: TEAM_1_ID,
      employeeId: IDS.emp1,
      customerId: null,
      ruleCode: 'REPEATED_LATE_ATTENDANCE',
      ruleVersion: 1,
      category: 'ATTENDANCE',
      severity: AnomalySeverity.HIGH,
      status: AnomalyStatus.OPEN,
      detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
      title: 'Repeated late attendance for Emp One',
      summary: 'Emp One recorded 5 late check-ins across 8 attendance entries.',
      observationStart: new Date('2026-12-04T00:00:00Z'),
      observationEnd: new Date('2026-12-18T10:00:00Z'),
      observedMetric: { lateCount: 5, unit: 'count' },
      baselineMetric: { threshold: 3, unit: 'count' },
      evidence: { sampleSize: 8, attendanceIds: ['att-1', 'att-2'] },
      limitations: [],
      fingerprint: `${ORG_A_ID}:REPEATED_LATE_ATTENDANCE:employee:${IDS.emp1}`,
      evidenceHash: 'initial-hash-1',
      occurrenceCount: 1,
      firstDetectedAt: new Date('2026-12-18T08:00:00Z'),
      lastDetectedAt: new Date('2026-12-18T08:00:00Z'),
      reviewedByUserId: null,
      reviewedAt: null,
      resolvedAt: null,
      aiExplanation: null,
      explanationStatus: AnomalyExplanationStatus.NOT_REQUESTED,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.anomTeam2Id,
      organizationId: ORG_A_ID,
      teamId: TEAM_2_ID,
      employeeId: null,
      customerId: null,
      ruleCode: 'HIGH_MISSED_VISIT_RATE',
      ruleVersion: 1,
      category: 'VISIT',
      severity: AnomalySeverity.MEDIUM,
      status: AnomalyStatus.OPEN,
      detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
      title: 'High missed visit rate in Beta Team',
      summary: 'Team 2 missed 35% of scheduled visits.',
      observationStart: new Date('2026-12-11T00:00:00Z'),
      observationEnd: new Date('2026-12-18T10:00:00Z'),
      observedMetric: { missedRatePercent: 35, unit: 'percent' },
      baselineMetric: { maxMissedRatePercent: 20, unit: 'percent' },
      evidence: { sampleSize: 20 },
      limitations: [],
      fingerprint: `${ORG_A_ID}:HIGH_MISSED_VISIT_RATE:team:${TEAM_2_ID}`,
      evidenceHash: 'team2-hash',
      occurrenceCount: 1,
      firstDetectedAt: new Date('2026-12-18T08:00:00Z'),
      lastDetectedAt: new Date('2026-12-18T08:00:00Z'),
      reviewedByUserId: null,
      reviewedAt: null,
      resolvedAt: null,
      aiExplanation: null,
      explanationStatus: AnomalyExplanationStatus.NOT_REQUESTED,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.anomOrgBId,
      organizationId: ORG_B_ID,
      teamId: null,
      employeeId: null,
      customerId: null,
      ruleCode: 'HIGH_OVERDUE_ASSIGNMENT_RATE',
      ruleVersion: 1,
      category: 'ASSIGNMENT',
      severity: AnomalySeverity.HIGH,
      status: AnomalyStatus.OPEN,
      detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
      title: 'Org B Overdue Assignments',
      summary: 'Org B overdue assignment rate exceeded threshold.',
      observationStart: new Date('2026-12-11T00:00:00Z'),
      observationEnd: new Date('2026-12-18T10:00:00Z'),
      observedMetric: { overdueRatePercent: 45, unit: 'percent' },
      baselineMetric: { maxOverdueRatePercent: 25, unit: 'percent' },
      evidence: { sampleSize: 10 },
      limitations: [],
      fingerprint: `${ORG_B_ID}:HIGH_OVERDUE_ASSIGNMENT_RATE:org:${ORG_B_ID}`,
      evidenceHash: 'orgb-hash',
      occurrenceCount: 1,
      firstDetectedAt: new Date('2026-12-18T08:00:00Z'),
      lastDetectedAt: new Date('2026-12-18T08:00:00Z'),
      reviewedByUserId: null,
      reviewedAt: null,
      resolvedAt: null,
      aiExplanation: null,
      explanationStatus: AnomalyExplanationStatus.NOT_REQUESTED,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
  ];

  const reviewEventStore: Array<Record<string, unknown>> = [];
  const ruleStore: Array<Record<string, unknown>> = [];
  const runStore: Array<Record<string, unknown>> = [];
  const notificationStore: Array<Record<string, unknown>> = [];
  const convStore: Array<Record<string, unknown>> = [];

  const hydrateAnomaly = (row: Record<string, unknown>) => ({
    ...row,
    organization:
      row.organizationId === ORG_A_ID ? { name: 'Org A Realty' } : { name: 'Org B Realty' },
    team:
      row.teamId === TEAM_1_ID
        ? { name: 'Alpha Team' }
        : row.teamId === TEAM_2_ID
          ? { name: 'Beta Team' }
          : null,
    employee: row.employeeId === IDS.emp1 ? { firstName: 'Emp', lastName: 'One' } : null,
    customer: null,
    reviewedByUser: row.reviewedByUserId ? { firstName: 'Org', lastName: 'Admin' } : null,
  });

  const filterAnomalies = (where: Record<string, unknown> | undefined) => {
    return anomalyStore.filter((row) => {
      if (!where) return true;
      if (where.organizationId && row.organizationId !== where.organizationId) return false;
      if (where.teamId && typeof where.teamId === 'string' && row.teamId !== where.teamId) return false;
      if (
        where.teamId &&
        typeof where.teamId === 'object' &&
        Array.isArray((where.teamId as { in?: string[] }).in) &&
        !(where.teamId as { in: string[] }).in.includes(String(row.teamId ?? ''))
      ) {
        return false;
      }
      if (where.category && row.category !== where.category) return false;
      if (where.severity && row.severity !== where.severity) return false;
      if (where.status && row.status !== where.status) return false;
      if (Array.isArray(where.OR)) {
        const matched = where.OR.some((clause: Record<string, unknown>) => {
          if (clause.teamId && typeof clause.teamId === 'object') {
            const ids = (clause.teamId as { in?: string[] }).in ?? [];
            return ids.includes(String(row.teamId ?? ''));
          }
          if (clause.employeeId && typeof clause.employeeId === 'object') {
            const ids = (clause.employeeId as { in?: string[] }).in ?? [];
            return ids.includes(String(row.employeeId ?? ''));
          }
          return false;
        });
        if (!matched) return false;
      }
      return true;
    });
  };

  const signToken = (user: (typeof users)[number]) =>
    jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role.systemRole,
      organizationId: user.organizationId,
      platform: 'web',
    });

  beforeAll(async () => {
    const mockPrisma: Record<string, unknown> = {
      organization: {
        findFirst: jest.fn(async ({ where }: { where?: { id?: string } }) =>
          where?.id === ORG_A_ID ? orgA : null,
        ),
        findMany: jest.fn(async () => [orgA]),
      },
      team: {
        findMany: jest.fn(async ({ where }: { where?: { leaderId?: string } }) => {
          if (where?.leaderId) {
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
          if (where?.id === TEAM_1_ID) {
            return { id: TEAM_1_ID, name: 'Alpha Team', leaderId: IDS.teamLeader };
          }
          return null;
        }),
      },
      teamMember: {
        findMany: jest.fn(async ({ where }: { where?: { teamId?: { in?: string[] } } }) => {
          const teamIds = where?.teamId?.in ?? [];
          return teamIds.includes(TEAM_1_ID) ? [{ userId: IDS.emp1 }] : [];
        }),
      },
      user: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id === where.id) ?? null,
        ),
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id === where.id) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where?: { role?: { systemRole?: string } } }) => {
          if (where?.role?.systemRole === SystemRole.ORGANIZATION_ADMIN) {
            return [{ id: IDS.orgAdmin }];
          }
          return [users[4]];
        }),
      },
      attendance: {
        findMany: jest.fn(async () =>
          [1, 2, 3, 4, 5].map((i) => {
            const dt = new Date(Date.now() - i * 86400_000);
            const dateOnly = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
            return {
              id: `att-${i}`,
              organizationId: ORG_A_ID,
              userId: IDS.emp1,
              attendanceDate: dateOnly,
              status: AttendanceStatus.LATE,
              punchInAt: dt,
              punchOutAt: dt,
              totalMinutes: 480,
            };
          }),
        ),
      },
      visit: { findMany: jest.fn(async () => []) },
      assignment: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      customer: { findMany: jest.fn(async () => []) },
      auditLog: { create: jest.fn(async () => ({ id: randomUUID() })) },
      notification: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (data.dedupeKey && notificationStore.some((n) => n.dedupeKey === data.dedupeKey)) {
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
      },
      aIConversation: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          convStore.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }: { where: { title?: string; ownerUserId?: string } }) =>
          convStore.find((c) => c.ownerUserId === where.ownerUserId && c.title === where.title) ?? null,
        ),
      },
      anomalyRuleConfiguration: {
        findMany: jest.fn(async ({ where }: { where: { organizationId: string } }) =>
          ruleStore.filter((r) => r.organizationId === where.organizationId),
        ),
        findFirst: jest.fn(async ({ where }: { where: { organizationId: string; ruleCode: string } }) =>
          ruleStore.find((r) => r.organizationId === where.organizationId && r.ruleCode === where.ruleCode) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
          ruleStore.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = ruleStore.findIndex((r) => r.id === where.id);
          ruleStore[idx] = { ...ruleStore[idx], ...data, updatedAt: new Date() };
          return ruleStore[idx];
        }),
      },
      operationalAnomaly: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          const row = anomalyStore.find((r) => {
            if (where.id && r.id !== where.id) return false;
            if (where.fingerprint && r.fingerprint !== where.fingerprint) return false;
            return true;
          });
          return row ? hydrateAnomaly(row) : null;
        }),
        findFirstOrThrow: jest.fn(async ({ where }: { where: { fingerprint?: string; id?: string } }) => {
          const row = anomalyStore.find((r) => {
            if (where.id && r.id !== where.id) return false;
            if (where.fingerprint && r.fingerprint !== where.fingerprint) return false;
            return true;
          })!;
          return hydrateAnomaly(row);
        }),
        findMany: jest.fn(async ({ where }: { where?: Record<string, unknown> }) =>
          filterAnomalies(where).map(hydrateAnomaly),
        ),
        count: jest.fn(async ({ where }: { where?: Record<string, unknown> }) => filterAnomalies(where).length),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            aiExplanation: null,
            explanationStatus: AnomalyExplanationStatus.NOT_REQUESTED,
            reviewedByUserId: null,
            reviewedAt: null,
            resolvedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          anomalyStore.push(row);
          return hydrateAnomaly(row);
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = anomalyStore.findIndex((r) => r.id === where.id);
          anomalyStore[idx] = { ...anomalyStore[idx], ...data, updatedAt: new Date() };
          return hydrateAnomaly(anomalyStore[idx]!);
        }),
        updateMany: jest.fn(async ({ where, data }: { where: { id?: string; status?: AnomalyStatus }; data: Record<string, unknown> }) => {
          let count = 0;
          for (let i = 0; i < anomalyStore.length; i += 1) {
            const r = anomalyStore[i]!;
            if (where.id && r.id !== where.id) continue;
            if (where.status && r.status !== where.status) continue;
            anomalyStore[i] = { ...r, ...data, updatedAt: new Date() };
            count += 1;
          }
          return { count };
        }),
      },
      anomalyReviewEvent: {
        findMany: jest.fn(async ({ where }: { where: { anomalyId: string } }) =>
          reviewEventStore
            .filter((e) => e.anomalyId === where.anomalyId)
            .map((e) => ({
              ...e,
              actorUser: e.actorUserId ? { firstName: 'Org', lastName: 'Admin' } : null,
            })),
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, createdAt: new Date() };
          reviewEventStore.unshift(row);
          return row;
        }),
      },
      anomalyDetectionRun: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, createdAt: new Date(), organization: { name: 'Org A Realty' } };
          runStore.unshift(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = runStore.findIndex((r) => r.id === where.id);
          runStore[idx] = { ...runStore[idx], ...data, organization: { name: 'Org A Realty' } };
          return runStore[idx];
        }),
        findMany: jest.fn(async () => runStore),
      },
      $transaction: jest.fn(async (arg: unknown) => {
        if (typeof arg === 'function') {
          return (arg as (tx: Record<string, unknown>) => unknown)(mockPrisma);
        }
        return arg;
      }),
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
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    jwtService = moduleFixture.get(JwtService);
    anomalyService = moduleFixture.get(AIAnomalyService);
    toolRegistry = moduleFixture.get(AIToolRegistryService);
    configService = moduleFixture.get(ConfigService);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    await app?.close();
  });

  it('enforces multi-tenant, team, and web-platform authorization boundaries', async () => {
    const fieldToken = signToken(users[3]!);
    const orgToken = signToken(users[1]!);
    const tlToken = signToken(users[2]!);

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies')
      .set('Authorization', `Bearer ${fieldToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/anomalies?organizationId=${ORG_B_ID}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/anomalies/${IDS.anomOrgBId}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(403);

    // Team Leader sees only Team 1 anomalies, denied on Team 2
    const tlList = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies')
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);
    expect(tlList.body.data.items.every((a: { teamId: string }) => a.teamId === TEAM_1_ID)).toBe(
      true,
    );

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/anomalies/${IDS.anomTeam2Id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    // Team Leader cannot mutate rules or trigger manual detection
    await request(app!.getHttpServer())
      .patch('/api/v1/intelligence/anomaly-rules/REPEATED_LATE_ATTENDANCE')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ enabled: false })
      .expect(403);

    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/anomaly-detection/run')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({})
      .expect(403);

    // Revoking Team Leader team access blocks historical Team 1 anomaly retrieval
    tlAssignedTeams = [];
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);
    tlAssignedTeams = [TEAM_1_ID];

    // Super Admin is blocked from tenant anomaly endpoints
    const superToken = signToken(users[0]!);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies/overview')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(403);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(403);

    // Inverted date range is rejected with 400
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies?startDate=2026-12-20&endDate=2026-12-10')
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(400);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies/overview?startDate=2026-12-20&endDate=2026-12-10')
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(400);

    // List projection omits heavy evidence while detail endpoint preserves full evidence & ruleDefinition
    const oaListRes = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies')
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
    expect(oaListRes.body.data.items.length).toBeGreaterThan(0);
    expect(oaListRes.body.data.items[0].evidence).toEqual({});
    expect(oaListRes.body.data.items[0].aiExplanation).toBeNull();

    const oaDetailRes = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
    expect(oaDetailRes.body.data.evidence.sampleSize).toBe(8);
    expect(oaDetailRes.body.data.ruleDefinition?.name).toBe('Repeated Late Attendance');

    // Overview reflects filtered subset (e.g. severity=HIGH)
    const filteredOvRes = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/anomalies/overview?severity=HIGH')
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
    expect(filteredOvRes.body.data.totalAnomalies).toBe(1);
    expect(filteredOvRes.body.data.bySeverity.find((s: { severity: string }) => s.severity === 'MEDIUM')?.count).toBe(0);
  });

  it('validates lifecycle status transitions, review notes, audit history, concurrency, and reopening', async () => {
    const orgToken = signToken(users[1]!);

    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ status: 'RESOLVED' })
      .expect(400);

    // Stale expectedStatus returns 409 Conflict
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({
        status: 'ACKNOWLEDGED',
        expectedStatus: 'UNDER_REVIEW',
        reviewNotes: 'Stale UI state test',
      })
      .expect(409);

    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ status: 'ACKNOWLEDGED', expectedStatus: 'OPEN', reviewNotes: 'Reviewing morning traffic delays' })
      .expect(200);

    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ status: 'RESOLVED', reviewNotes: 'Confirmed schedule adjustment completed' })
      .expect(200);

    // Invalid transition from RESOLVED -> ACKNOWLEDGED
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ status: 'ACKNOWLEDGED', reviewNotes: 'Invalid transition' })
      .expect(400);

    const historyRes = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/history`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
    expect(historyRes.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('deduplicates notifications, increments occurrences on changed evidence, and reopens resolved anomalies', async () => {
    const getRow = () => anomalyStore.find((a) => a.id === IDS.anomTeam1Id)!;
    expect(getRow().status).toBe(AnomalyStatus.RESOLVED);
    const beforeNotes = notificationStore.length;

    const runRow = {
      id: randomUUID(),
      organizationId: ORG_A_ID,
      triggerType: 'MANUAL',
      status: 'QUEUED',
      createdAt: new Date(),
    };
    runStore.push(runRow);

    // Detection run with new/changed evidence vs initial-hash-1 reopens RESOLVED anomaly & notifies once per user
    const completed = await anomalyService.executeDetectionRunJob({
      runId: runRow.id,
      organizationId: ORG_A_ID,
      triggerType: 'MANUAL',
      requestedByUserId: IDS.orgAdmin,
    });
    expect(completed.status).toBe('COMPLETED');
    expect(completed.detectedCount).toBeGreaterThanOrEqual(1);
    expect(getRow().status).toBe(AnomalyStatus.OPEN);
    expect(getRow().occurrenceCount).toBe(2);
    expect(notificationStore.length).toBeGreaterThan(beforeNotes);
    const afterFirstRunNotifs = notificationStore.length;

    // Second immediate run with unchanged evidence preserves occurrenceCount=2 & creates zero duplicate notifications
    const runRow2 = {
      id: randomUUID(),
      organizationId: ORG_A_ID,
      triggerType: 'MANUAL',
      status: 'QUEUED',
      createdAt: new Date(),
    };
    runStore.push(runRow2);
    await anomalyService.executeDetectionRunJob({
      runId: runRow2.id,
      organizationId: ORG_A_ID,
      triggerType: 'MANUAL',
      requestedByUserId: IDS.orgAdmin,
    });
    expect(getRow().occurrenceCount).toBe(2);
    expect(notificationStore.length).toBe(afterFirstRunNotifs);
  });

  it('rejects judgmental AI phrasing with safe fallback and supports Discuss with AI & rule updates', async () => {
    const orgToken = signToken(users[1]!);

    // Update rule configuration
    const ruleRes = await request(app!.getHttpServer())
      .patch('/api/v1/intelligence/anomaly-rules/REPEATED_LATE_ATTENDANCE')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({
        observationWindowDays: 21,
        thresholdConfiguration: { minLateCount: 4, highSeverityCount: 6 },
      })
      .expect(200);
    expect(ruleRes.body.data.version).toBe(2);
    expect(ruleRes.body.data.isCustomized).toBe(true);

    // Test AI guardrail when Gemini-like response contains prohibited judgment word "fraudulent"
    jest.spyOn(configService, 'get').mockImplementation(((key: string, def?: unknown) => {
      if (key === 'intelligence.enabled') return true;
      if (key === 'intelligence.serviceUrl') return 'http://127.0.0.1:8000';
      if (key === 'intelligence.internalServiceToken') return 'test-token-123456';
      return def;
    }) as never);

    global.fetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          requestId: 'req-guard',
          status: 'ok',
          explanation: {
            summary: 'This looks fraudulent and employee should be terminated.',
            whyReviewNeeded: 'Suspicious pattern.',
            evidenceReferences: ['lateCount=5'],
            dataLimitations: [],
            suggestedReviewSteps: ['Terminate account.'],
          },
          latencyMs: 25,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          errorCode: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as typeof fetch;

    const explainRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/explain`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ forceRegenerate: true })
      .expect(200);
    expect(explainRes.body.data.explanationStatus).toBe('SYSTEM_FALLBACK');
    expect(explainRes.body.data.aiExplanation.isSystemFallback).toBe(true);

    jest.restoreAllMocks();

    // Discuss with AI opens scoped conversation with sanitized anomaly evidence & entity filters
    const discussRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/anomalies/${IDS.anomTeam1Id}/discuss`)
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);
    expect(discussRes.body.data.conversationId).toBeDefined();
    const createdConv = convStore.find((c) => c.id === discussRes.body.data.conversationId)!;
    expect(String(createdConv.summaryText)).toContain('Observed:');
    expect(String(createdConv.summaryText)).toContain('Evidence:');
    expect((createdConv.activeFilters as Record<string, unknown>).employeeId).toBe(IDS.emp1);

    // Team Leader cannot discuss anomaly outside their assigned team
    const tlToken = signToken(users[2]!);
    await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/anomalies/${IDS.anomTeam2Id}/discuss`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    // Read-only AI tool execution honors Team Leader scoping
    const tlActor = {
      id: IDS.teamLeader,
      email: 'demo.tl1@gmail.com',
      firstName: 'Team',
      lastName: 'Leader',
      organizationId: ORG_A_ID,
      organization: {
        id: ORG_A_ID,
        name: 'Org A Realty',
        slug: 'org-a',
        industry: 'Real Estate',
        timezone: 'Asia/Kolkata',
        subscriptionTier: 'TRIAL',
        isActive: true,
      },
      role: SystemRole.TEAM_LEADER,
      platform: 'web' as const,
      permissions: [...SYSTEM_ROLE_PERMISSIONS[SystemRole.TEAM_LEADER]],
      teamIds: [TEAM_1_ID],
    };
    const toolRes = await toolRegistry.executeTool({
      actor: tlActor,
      toolName: 'get_operational_anomalies',
      rawArguments: { preset: 'last_7_days' },
      requestId: 'tool-req-1',
    });
    expect(toolRes.truncated).toBe(false);
    const returnedItems = (toolRes.data.items as Array<{ teamId?: string | null }>) ?? [];
    expect(returnedItems.length).toBeGreaterThan(0);
    expect(returnedItems.every((r) => !r.teamId || r.teamId === TEAM_1_ID)).toBe(true);
  });
});
