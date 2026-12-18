import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { SystemRole } from '@tracemind/shared-types';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';

const TEAM_1_ID = '33333333-3333-4333-8333-333333333331';
const TEAM_2_ID = '33333333-3333-4333-8333-333333333332';
const TEAM_3_ID = '33333333-3333-4333-8333-333333333333';

const IDS = {
  superAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  orgAAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  tl1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  tl2: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  emp1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  emp4: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  orgBAdmin: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  orgBEmp7: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
};

describe('Role Hierarchy, Multi-Tenant & Platform Separation (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let passwordHash: string;

  const orgs = [
    {
      id: ORG_A_ID,
      name: 'Org A Realty',
      slug: 'org-a',
      industry: 'Real Estate Sales',
      timezone: 'UTC',
      subscriptionTier: 'ENTERPRISE',
      subscriptionStatus: 'ACTIVE',
      workdayStartHour: 9,
      workdayEndHour: 18,
      defaultGeofenceM: 150,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    },
    {
      id: ORG_B_ID,
      name: 'Org B Inspections',
      slug: 'org-b',
      industry: 'Property Inspection',
      timezone: 'UTC',
      subscriptionTier: 'GROWTH',
      subscriptionStatus: 'ACTIVE',
      workdayStartHour: 9,
      workdayEndHour: 18,
      defaultGeofenceM: 150,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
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

  let users: Array<{
    id: string;
    organizationId: string | null;
    email: string;
    passwordHash: string;
    firstName: string;
    lastName: string;
    employeeCode: string;
    jobTitle: string;
    status: string;
    failedLoginAttempts: number;
    lockedUntil: Date | null;
    deletedAt: Date | null;
    role: ReturnType<typeof buildRole>;
    organization: (typeof orgs)[0] | null;
  }>;

  const teams = [
    {
      id: TEAM_1_ID,
      organizationId: ORG_A_ID,
      leaderId: IDS.tl1,
      name: 'Alpha Team (TL1)',
      region: 'Zone 1',
      deletedAt: null,
    },
    {
      id: TEAM_2_ID,
      organizationId: ORG_A_ID,
      leaderId: IDS.tl2,
      name: 'Bravo Team (TL2)',
      region: 'Zone 2',
      deletedAt: null,
    },
    {
      id: TEAM_3_ID,
      organizationId: ORG_B_ID,
      leaderId: null,
      name: 'Org B Team 3',
      region: 'West',
      deletedAt: null,
    },
  ];

  const teamMembers = [
    { organizationId: ORG_A_ID, teamId: TEAM_1_ID, userId: IDS.tl1 },
    { organizationId: ORG_A_ID, teamId: TEAM_1_ID, userId: IDS.emp1 },
    { organizationId: ORG_A_ID, teamId: TEAM_2_ID, userId: IDS.tl2 },
    { organizationId: ORG_A_ID, teamId: TEAM_2_ID, userId: IDS.emp4 },
    { organizationId: ORG_B_ID, teamId: TEAM_3_ID, userId: IDS.orgBEmp7 },
  ];

  beforeAll(async () => {
    passwordHash = await argon2.hash('pass@123', { type: argon2.argon2id });
    users = [
      {
        id: IDS.superAdmin,
        organizationId: null,
        email: 'viraj@gmail.com',
        passwordHash,
        firstName: 'Viraj',
        lastName: 'Mali',
        employeeCode: 'SA-1',
        jobTitle: 'Platform Owner',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.SUPER_ADMIN),
        organization: null,
      },
      {
        id: IDS.orgAAdmin,
        organizationId: ORG_A_ID,
        email: 'demo.org@gmail.com',
        passwordHash,
        firstName: 'OrgA',
        lastName: 'Admin',
        employeeCode: 'ORG-A-1',
        jobTitle: 'Org Owner',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.ORGANIZATION_ADMIN),
        organization: orgs[0]!,
      },
      {
        id: IDS.tl1,
        organizationId: ORG_A_ID,
        email: 'demo.tl1@gmail.com',
        passwordHash,
        firstName: 'Team',
        lastName: 'Lead1',
        employeeCode: 'TL-1',
        jobTitle: 'Team Lead',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.TEAM_LEADER),
        organization: orgs[0]!,
      },
      {
        id: IDS.tl2,
        organizationId: ORG_A_ID,
        email: 'demo.tl2@gmail.com',
        passwordHash,
        firstName: 'Team',
        lastName: 'Lead2',
        employeeCode: 'TL-2',
        jobTitle: 'Team Lead',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.TEAM_LEADER),
        organization: orgs[0]!,
      },
      {
        id: IDS.emp1,
        organizationId: ORG_A_ID,
        email: 'demo.emp1@gmail.com',
        passwordHash,
        firstName: 'Emp',
        lastName: 'One',
        employeeCode: 'EMP-1',
        jobTitle: 'Field Employee',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.FIELD_AGENT),
        organization: orgs[0]!,
      },
      {
        id: IDS.emp4,
        organizationId: ORG_A_ID,
        email: 'demo.emp4@gmail.com',
        passwordHash,
        firstName: 'Emp',
        lastName: 'Four',
        employeeCode: 'EMP-4',
        jobTitle: 'Field Employee',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.FIELD_AGENT),
        organization: orgs[0]!,
      },
      {
        id: IDS.orgBAdmin,
        organizationId: ORG_B_ID,
        email: 'orgb.admin@gmail.com',
        passwordHash,
        firstName: 'OrgB',
        lastName: 'Admin',
        employeeCode: 'ORG-B-1',
        jobTitle: 'Org Owner',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.ORGANIZATION_ADMIN),
        organization: orgs[1]!,
      },
      {
        id: IDS.orgBEmp7,
        organizationId: ORG_B_ID,
        email: 'orgb.emp7@gmail.com',
        passwordHash,
        firstName: 'Emp',
        lastName: 'Seven',
        employeeCode: 'EMP-7',
        jobTitle: 'Field Employee',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
        role: buildRole(SystemRole.FIELD_AGENT),
        organization: orgs[1]!,
      },
    ];

    const matchesUserWhere = (u: (typeof users)[0], where: Record<string, unknown> = {}) => {
      if (where.id) {
        if (typeof where.id === 'string' && u.id !== where.id) return false;
        if (
          typeof where.id === 'object' &&
          where.id !== null &&
          'in' in where.id &&
          !(where.id as { in: string[] }).in.includes(u.id)
        ) {
          return false;
        }
      }
      if (where.email && u.email !== where.email) return false;
      if (where.organizationId !== undefined && u.organizationId !== where.organizationId) {
        return false;
      }
      if (where.deletedAt === null && u.deletedAt !== null) return false;
      if (where.status && u.status !== where.status) return false;
      if (where.role && typeof where.role === 'object') {
        const sr = (where.role as { systemRole?: SystemRole }).systemRole;
        if (sr && u.role.systemRole !== sr) return false;
      }
      return true;
    };

    const mockPrisma: Record<string, unknown> = {
      $connect: jest.fn(),
      $disconnect: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      $transaction: jest.fn(async (cb: unknown): Promise<unknown> => {
        if (typeof cb === 'function') return cb(mockPrisma);
        return Promise.all(cb as Array<Promise<unknown>>);
      }),
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      refreshToken: {
        create: jest.fn().mockResolvedValue({ id: 'rt-1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      organization: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
          orgs.find((o) => (!where.id || o.id === where.id) && o.deletedAt === null) ?? null,
        ),
        findMany: jest.fn(async () =>
          orgs.map((o) => ({
            ...o,
            _count: {
              users: users.filter((u) => u.organizationId === o.id).length,
              teams: teams.filter((t) => t.organizationId === o.id).length,
              visits: 0,
            },
            users: users.filter((u) => u.organizationId === o.id),
            teams: teams
              .filter((t) => t.organizationId === o.id)
              .map((t) => ({
                ...t,
                leader: users.find((u) => u.id === t.leaderId) ?? null,
                members: teamMembers
                  .filter((tm) => tm.teamId === t.id)
                  .map((tm) => ({ user: users.find((u) => u.id === tm.userId)! }))
                  .filter((m) => m.user.role.systemRole === SystemRole.FIELD_AGENT),
              })),
          })),
        ),
        count: jest.fn(async ({ where }: { where?: { isActive?: boolean } }) =>
          orgs.filter((o) => (where?.isActive !== undefined ? o.isActive === where.isActive : true))
            .length,
        ),
      },
      team: {
        findMany: jest.fn(async ({ where }: { where?: { organizationId?: string; leaderId?: string } }) =>
          teams
            .filter(
              (t) =>
                (!where?.organizationId || t.organizationId === where.organizationId) &&
                (!where?.leaderId || t.leaderId === where.leaderId),
            )
            .map((t) => ({
              ...t,
              leader: users.find((u) => u.id === t.leaderId) ?? null,
              members: teamMembers
                .filter((tm) => tm.teamId === t.id)
                .map((tm) => ({ userId: tm.userId, user: users.find((u) => u.id === tm.userId)! }))
                .filter((m) => m.user.role.systemRole === SystemRole.FIELD_AGENT),
              _count: { members: teamMembers.filter((tm) => tm.teamId === t.id).length },
            })),
        ),
        findFirst: jest.fn(async ({ where }: { where?: { id?: string; organizationId?: string } }) =>
          teams.find(
            (t) =>
              (!where?.id || t.id === where.id) &&
              (!where?.organizationId || t.organizationId === where.organizationId),
          ) ?? null,
        ),
        count: jest.fn(async ({ where }: { where?: { organizationId?: string; leaderId?: string } }) =>
          teams.filter(
            (t) =>
              (!where?.organizationId || t.organizationId === where.organizationId) &&
              (!where?.leaderId || t.leaderId === where.leaderId),
          ).length,
        ),
      },
      user: {
        findUnique: jest.fn(async ({ where }: { where: { email?: string } }) =>
          users.find((u) => u.email === where.email) ?? null,
        ),
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
          users.find((u) => matchesUserWhere(u, where)) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where?: Record<string, unknown> }) =>
          users
            .filter((u) => matchesUserWhere(u, where))
            .map((u) => ({
              ...u,
              teamMemberships: teamMembers
                .filter((tm) => tm.userId === u.id)
                .map((tm) => {
                  const t = teams.find((team) => team.id === tm.teamId)!;
                  return {
                    team: {
                      ...t,
                      leader: users.find((lu) => lu.id === t.leaderId) ?? null,
                    },
                  };
                }),
            })),
        ),
        count: jest.fn(async ({ where }: { where?: Record<string, unknown> }) =>
          users.filter((u) => matchesUserWhere(u, where)).length,
        ),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = users.findIndex((u) => u.id === where.id);
          if (idx >= 0) {
            users[idx] = { ...users[idx]!, ...data };
            return users[idx];
          }
          return null;
        }),
      },
      attendance: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      visit: { count: jest.fn().mockResolvedValue(0) },
      assignment: { count: jest.fn().mockResolvedValue(0) },
      customer: { count: jest.fn().mockResolvedValue(0) },
      role: { findFirst: jest.fn().mockResolvedValue({ id: 'role-1' }) },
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
    orgId: string | null,
    role: SystemRole,
    email: string,
    platform: 'web' | 'mobile' = 'web',
  ) =>
    jwtService.signAsync(
      { sub: userId, orgId, role, email, platform },
      { secret: process.env.JWT_ACCESS_SECRET },
    );

  it('1. Super Admin can access multiple organizations and platform hierarchy', async () => {
    const token = await signToken(IDS.superAdmin, null, SystemRole.SUPER_ADMIN, 'viraj@gmail.com');
    const res = await request(app!.getHttpServer())
      .get('/api/v1/platform/hierarchy')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((o: { id: string }) => o.id)).toEqual(
      expect.arrayContaining([ORG_A_ID, ORG_B_ID]),
    );
  });

  it('2. Organization Admin can access only their own organization and is denied platform routes', async () => {
    const token = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    await request(app!.getHttpServer())
      .get('/api/v1/platform/organizations')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/organizations/hierarchy?organizationId=${ORG_B_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('3. Organization Admin sees employees grouped under their respective Team Leaders', async () => {
    const token = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    const res = await request(app!.getHttpServer())
      .get('/api/v1/organizations/hierarchy')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.data.id).toBe(ORG_A_ID);
    expect(res.body.data.teams).toHaveLength(2);
    const tl1Team = res.body.data.teams.find((t: { id: string }) => t.id === TEAM_1_ID);
    expect(tl1Team.leader.id).toBe(IDS.tl1);
    expect(tl1Team.employees.map((e: { id: string }) => e.id)).toEqual([IDS.emp1]);
  });

  it('4 & 8. Team Leader sees only assigned employees and cross-team access is denied (IDOR blocked)', async () => {
    const token = await signToken(IDS.tl1, ORG_A_ID, SystemRole.TEAM_LEADER, 'demo.tl1@gmail.com');

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(listRes.body.data.items.map((u: { id: string }) => u.id)).toEqual([IDS.emp1]);

    // TL1 accessing EMP4 (belongs to TL2) must be denied with 403
    await request(app!.getHttpServer())
      .get(`/api/v1/users/${IDS.emp4}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('5 & 6. Employee login is denied on web and allowed on mobile; web routes deny Employees', async () => {
    // Web login denied
    await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'demo.emp1@gmail.com', password: 'pass@123', deviceType: 'web' })
      .expect(403);

    // Mobile login allowed and returns refreshToken in JSON
    const mobileLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'demo.emp1@gmail.com', password: 'pass@123', deviceType: 'mobile' })
      .expect(200);

    expect(mobileLogin.body.data.tokens.accessToken).toBeTruthy();
    expect(mobileLogin.body.data.tokens.refreshToken).toBeTruthy();

    // Mobile employee token can access mobile-compatible endpoint
    await request(app!.getHttpServer())
      .get('/api/v1/attendance')
      .set('Authorization', `Bearer ${mobileLogin.body.data.tokens.accessToken}`)
      .expect(200);

    // Mobile employee token cannot access web management endpoints
    await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${mobileLogin.body.data.tokens.accessToken}`)
      .expect(403);

    // Forged/legacy web platform token for employee is denied everywhere
    const forgedWebEmpToken = await signToken(
      IDS.emp1,
      ORG_A_ID,
      SystemRole.FIELD_AGENT,
      'demo.emp1@gmail.com',
      'web',
    );
    await request(app!.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${forgedWebEmpToken}`)
      .expect(403);
  });

  it('7. Cross-organization API access is denied', async () => {
    const orgAToken = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    await request(app!.getHttpServer())
      .get(`/api/v1/users/${IDS.orgBEmp7}`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(404);
  });

  it('9. Unauthorized role creation and privilege escalation are rejected', async () => {
    const orgAToken = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );
    const tl1Token = await signToken(
      IDS.tl1,
      ORG_A_ID,
      SystemRole.TEAM_LEADER,
      'demo.tl1@gmail.com',
    );

    // Org Admin cannot provision SUPER_ADMIN
    await request(app!.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        email: 'hack@org.io',
        firstName: 'Bad',
        lastName: 'Actor',
        role: SystemRole.SUPER_ADMIN,
        password: 'StrongPassword123!',
      })
      .expect(400);

    // Team Leader cannot create users
    await request(app!.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        email: 'newemp@org.io',
        firstName: 'New',
        lastName: 'Emp',
        role: SystemRole.FIELD_AGENT,
        password: 'StrongPassword123!',
      })
      .expect(403);
  });
});
