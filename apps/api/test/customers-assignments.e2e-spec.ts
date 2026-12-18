import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { AssignmentStatus, SystemRole } from '@tracemind/shared-types';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const TEAM_1_ID = '33333333-3333-4333-8333-333333333331';
const TEAM_2_ID = '33333333-3333-4333-8333-333333333332';

const IDS = {
  orgAAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  tl1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  tl2: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  emp1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  emp4: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  custA: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  custB: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  asnTeam2: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
};

describe('Customers & Assignments Module Isolation (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;

  const orgs = [
    {
      id: ORG_A_ID,
      name: 'Org A',
      slug: 'org-a',
      industry: 'Real Estate Sales',
      timezone: 'UTC',
      subscriptionTier: 'ENTERPRISE',
      isActive: true,
      deletedAt: null,
    },
    {
      id: ORG_B_ID,
      name: 'Org B',
      slug: 'org-b',
      industry: 'Inspections',
      timezone: 'UTC',
      subscriptionTier: 'GROWTH',
      isActive: true,
      deletedAt: null,
    },
  ];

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
      id: IDS.orgAAdmin,
      organizationId: ORG_A_ID,
      email: 'demo.org@gmail.com',
      firstName: 'OrgA',
      lastName: 'Admin',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.ORGANIZATION_ADMIN),
      organization: orgs[0]!,
    },
    {
      id: IDS.tl1,
      organizationId: ORG_A_ID,
      email: 'demo.tl1@gmail.com',
      firstName: 'TL',
      lastName: 'One',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.TEAM_LEADER),
      organization: orgs[0]!,
    },
    {
      id: IDS.emp1,
      organizationId: ORG_A_ID,
      email: 'demo.emp1@gmail.com',
      firstName: 'Emp',
      lastName: 'One',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgs[0]!,
      teamMemberships: [{ teamId: TEAM_1_ID }],
    },
    {
      id: IDS.emp4,
      organizationId: ORG_A_ID,
      email: 'demo.emp4@gmail.com',
      firstName: 'Emp',
      lastName: 'Four',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgs[0]!,
      teamMemberships: [{ teamId: TEAM_2_ID }],
    },
  ];

  const teams = [
    {
      id: TEAM_1_ID,
      organizationId: ORG_A_ID,
      leaderId: IDS.tl1,
      name: 'Alpha Team',
      deletedAt: null,
    },
    {
      id: TEAM_2_ID,
      organizationId: ORG_A_ID,
      leaderId: IDS.tl2,
      name: 'Bravo Team',
      deletedAt: null,
    },
  ];

  const teamMembers = [
    { organizationId: ORG_A_ID, teamId: TEAM_1_ID, userId: IDS.emp1 },
    { organizationId: ORG_A_ID, teamId: TEAM_2_ID, userId: IDS.emp4 },
  ];

  const customers: Array<Record<string, unknown>> = [
    {
      id: IDS.custA,
      organizationId: ORG_A_ID,
      name: 'Skyline Tower A',
      city: 'Mumbai',
      latitude: 19.06,
      longitude: 72.86,
      geofenceRadiusM: 150,
      deletedAt: null,
      visits: [],
      assignments: [],
    },
    {
      id: IDS.custB,
      organizationId: ORG_B_ID,
      name: 'Org B Confidential Site',
      city: 'Pune',
      geofenceRadiusM: 150,
      deletedAt: null,
      visits: [],
      assignments: [],
    },
  ];

  const assignments: Array<Record<string, unknown>> = [
    {
      id: IDS.asnTeam2,
      organizationId: ORG_A_ID,
      customerId: IDS.custA,
      assigneeId: IDS.emp4,
      teamId: TEAM_2_ID,
      title: 'Team 2 Confidential Task',
      status: AssignmentStatus.ASSIGNED,
      priority: 'HIGH',
      deletedAt: null,
      customer: customers[0],
      assignee: users[3],
      team: teams[1],
    },
  ];

  beforeAll(async () => {
    const mockPrisma: Record<string, unknown> = {
      $connect: jest.fn(),
      $disconnect: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn(async (cb: unknown): Promise<unknown> => {
        if (typeof cb === 'function') return cb(mockPrisma);
        return Promise.all(cb as Array<Promise<unknown>>);
      }),
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      activityEvent: { create: jest.fn().mockResolvedValue({ id: 'act-1' }) },
      notification: { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) },
      user: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string; organizationId?: string } }) =>
          users.find(
            (u) =>
              (!where.id || u.id === where.id) &&
              (!where.organizationId || u.organizationId === where.organizationId),
          ) ?? null,
        ),
      },
      team: {
        findMany: jest.fn(async ({ where }: { where: { organizationId?: string; leaderId?: string } }) =>
          teams
            .filter(
              (t) =>
                (!where.organizationId || t.organizationId === where.organizationId) &&
                (!where.leaderId || t.leaderId === where.leaderId),
            )
            .map((t) => ({
              ...t,
              members: teamMembers.filter((tm) => tm.teamId === t.id),
            })),
        ),
        findFirst: jest.fn(async ({ where }: { where: { id?: string; organizationId?: string } }) =>
          teams.find(
            (t) =>
              (!where.id || t.id === where.id) &&
              (!where.organizationId || t.organizationId === where.organizationId),
          ) ?? null,
        ),
      },
      customer: {
        findMany: jest.fn(async ({ where }: { where: { organizationId: string } }) =>
          customers.filter((c) => c.organizationId === where.organizationId && c.deletedAt === null),
        ),
        count: jest.fn(async ({ where }: { where: { organizationId: string } }) =>
          customers.filter((c) => c.organizationId === where.organizationId && c.deletedAt === null)
            .length,
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
          customers.find(
            (c) =>
              c.id === where.id &&
              c.organizationId === where.organizationId &&
              c.deletedAt === null,
          ) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = {
            id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9',
            createdAt: new Date(),
            deletedAt: null,
            ...data,
          };
          customers.push(rec);
          return rec;
        }),
      },
      assignment: {
        findMany: jest.fn(async ({ where }: { where: { organizationId: string; assigneeId?: string } }) =>
          assignments.filter(
            (a) =>
              a.organizationId === where.organizationId &&
              (!where.assigneeId || a.assigneeId === where.assigneeId),
          ),
        ),
        count: jest.fn(async ({ where }: { where: { organizationId: string; assigneeId?: string } }) =>
          assignments.filter(
            (a) =>
              a.organizationId === where.organizationId &&
              (!where.assigneeId || a.assigneeId === where.assigneeId),
          ).length,
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
          assignments.find(
            (a) => a.id === where.id && a.organizationId === where.organizationId,
          ) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = {
            id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9',
            createdAt: new Date(),
            deletedAt: null,
            customer: customers[0],
            assignee: users[2],
            team: teams[0],
            ...data,
          };
          assignments.push(rec);
          return rec;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = assignments.findIndex((a) => a.id === where.id);
          assignments[idx] = { ...assignments[idx]!, ...data };
          return assignments[idx];
        }),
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
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  const signToken = (
    userId: string,
    orgId: string,
    role: SystemRole,
    email: string,
    platform: 'web' | 'mobile' = 'web',
  ) =>
    jwtService.signAsync(
      { sub: userId, orgId, role, email, platform },
      { secret: process.env.JWT_ACCESS_SECRET },
    );

  it('Org Admin creates geolocated customer and cannot access cross-org customer', async () => {
    const token = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    const created = await request(app!.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Emerald Plaza',
        city: 'Mumbai',
        latitude: 19.076,
        longitude: 72.8777,
        geofenceRadiusM: 200,
      })
      .expect(201);

    expect(created.body.data.name).toBe('Emerald Plaza');

    await request(app!.getHttpServer())
      .get(`/api/v1/customers/${IDS.custB}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('Team Leader creates assignment for own team employee and is denied cross-team access', async () => {
    const tl1Token = await signToken(
      IDS.tl1,
      ORG_A_ID,
      SystemRole.TEAM_LEADER,
      'demo.tl1@gmail.com',
    );

    // Allowed for own employee EMP1
    const created = await request(app!.getHttpServer())
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        title: 'Inspect Skyline Tower A',
        customerId: IDS.custA,
        assigneeId: IDS.emp1,
        priority: 'HIGH',
      })
      .expect(201);

    expect(created.body.data.status).toBe('ASSIGNED');

    // Denied assigning to TL2's employee EMP4
    await request(app!.getHttpServer())
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        title: 'Cross-team task',
        customerId: IDS.custA,
        assigneeId: IDS.emp4,
      })
      .expect(403);

    // Denied reading TL2's assignment
    await request(app!.getHttpServer())
      .get(`/api/v1/assignments/${IDS.asnTeam2}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(403);
  });

  it('Mobile Field Employee can advance own assignment status but cannot cancel or access other employees tasks', async () => {
    const empMobileToken = await signToken(
      IDS.emp1,
      ORG_A_ID,
      SystemRole.FIELD_AGENT,
      'demo.emp1@gmail.com',
      'mobile',
    );

    const list = await request(app!.getHttpServer())
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${empMobileToken}`)
      .expect(200);

    expect(list.body.data.items.every((a: { assigneeId: string }) => a.assigneeId === IDS.emp1)).toBe(
      true,
    );

    await request(app!.getHttpServer())
      .patch('/api/v1/assignments/dddddddd-dddd-4ddd-8ddd-ddddddddddd9/status')
      .set('Authorization', `Bearer ${empMobileToken}`)
      .send({ status: 'IN_PROGRESS' })
      .expect(200);

    await request(app!.getHttpServer())
      .patch('/api/v1/assignments/dddddddd-dddd-4ddd-8ddd-ddddddddddd9/status')
      .set('Authorization', `Bearer ${empMobileToken}`)
      .send({ status: 'CANCELLED' })
      .expect(403);
  });
});
