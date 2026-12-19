import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import {
  AssignmentPriority,
  AssignmentStatus,
  AttendanceStatus,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const TEAM_1_ID = '33333333-3333-4333-8333-333333333331';
const TEAM_2_ID = '33333333-3333-4333-8333-333333333332';

const IDS = {
  superAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  orgAAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  tl1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  tl2: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  emp1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  emp4: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  custA: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
};

describe('Operational Analytics & Reporting Security (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;

  const orgs = [
    {
      id: ORG_A_ID,
      name: 'Org A Realty',
      slug: 'org-a',
      industry: 'Real Estate Sales',
      timezone: 'Asia/Kolkata',
      isActive: true,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      deletedAt: null,
    },
    {
      id: ORG_B_ID,
      name: 'Org B Inspections',
      slug: 'org-b',
      industry: 'Property Inspection',
      timezone: 'UTC',
      isActive: true,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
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
      id: IDS.orgAAdmin,
      organizationId: ORG_A_ID,
      email: 'demo.org@gmail.com',
      firstName: 'OrgA',
      lastName: 'Admin',
      employeeCode: 'ORG-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.ORGANIZATION_ADMIN),
      organization: orgs[0]!,
      teamMemberships: [],
    },
    {
      id: IDS.tl1,
      organizationId: ORG_A_ID,
      email: 'demo.tl1@gmail.com',
      firstName: 'TL',
      lastName: 'One',
      employeeCode: 'TL-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.TEAM_LEADER),
      organization: orgs[0]!,
      teamMemberships: [],
    },
    {
      id: IDS.emp1,
      organizationId: ORG_A_ID,
      email: 'demo.emp1@gmail.com',
      firstName: '=Malicious',
      lastName: 'Emp1',
      employeeCode: 'EMP-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgs[0]!,
      teamMemberships: [
        {
          team: {
            id: TEAM_1_ID,
            name: 'Alpha Team',
            leader: { id: IDS.tl1, firstName: 'TL', lastName: 'One' },
          },
        },
      ],
    },
    {
      id: IDS.emp4,
      organizationId: ORG_A_ID,
      email: 'demo.emp4@gmail.com',
      firstName: 'Emp',
      lastName: 'Four',
      employeeCode: 'EMP-4',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgs[0]!,
      teamMemberships: [
        {
          team: {
            id: TEAM_2_ID,
            name: 'Bravo Team',
            leader: { id: IDS.tl2, firstName: 'TL', lastName: 'Two' },
          },
        },
      ],
    },
  ];

  const teams = [
    {
      id: TEAM_1_ID,
      organizationId: ORG_A_ID,
      leaderId: IDS.tl1,
      name: 'Alpha Team',
      region: 'Zone 1',
      deletedAt: null,
      leader: users[2],
    },
    {
      id: TEAM_2_ID,
      organizationId: ORG_A_ID,
      leaderId: IDS.tl2,
      name: 'Bravo Team',
      region: 'Zone 2',
      deletedAt: null,
      leader: null,
    },
  ];

  const teamMembers = [
    { organizationId: ORG_A_ID, teamId: TEAM_1_ID, userId: IDS.emp1 },
    { organizationId: ORG_A_ID, teamId: TEAM_2_ID, userId: IDS.emp4 },
  ];

  const now = new Date();
  const todayUtcDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const attendanceRows = [
    {
      organizationId: ORG_A_ID,
      userId: IDS.emp1,
      attendanceDate: todayUtcDate,
      status: AttendanceStatus.PRESENT,
      punchInAt: now,
      punchOutAt: now,
      totalMinutes: 480,
    },
    {
      organizationId: ORG_A_ID,
      userId: IDS.emp4,
      attendanceDate: todayUtcDate,
      status: AttendanceStatus.LATE,
      punchInAt: now,
      punchOutAt: null,
      totalMinutes: null,
    },
  ];

  const visitRows = [
    {
      id: 'v-1',
      organizationId: ORG_A_ID,
      customerId: IDS.custA,
      agentId: IDS.emp1,
      status: VisitStatus.CHECKED_OUT,
      verificationStatus: VisitVerificationStatus.VERIFIED,
      isWithinGeofence: true,
      checkedInAt: new Date(now.getTime() - 30 * 60000),
      checkedOutAt: now,
      createdAt: now,
      deletedAt: null,
      agent: users[3],
      customer: { id: IDS.custA, name: 'Skyline', city: 'Mumbai' },
    },
    {
      id: 'v-2',
      organizationId: ORG_A_ID,
      customerId: IDS.custA,
      agentId: IDS.emp4,
      status: VisitStatus.CHECKED_IN,
      verificationStatus: VisitVerificationStatus.PENDING,
      isWithinGeofence: false,
      checkedInAt: now,
      checkedOutAt: null,
      createdAt: now,
      deletedAt: null,
      agent: users[4],
      customer: { id: IDS.custA, name: 'Skyline', city: 'Mumbai' },
    },
  ];

  const assignmentRows = [
    {
      id: 'a-1',
      organizationId: ORG_A_ID,
      customerId: IDS.custA,
      assigneeId: IDS.emp1,
      teamId: TEAM_1_ID,
      status: AssignmentStatus.COMPLETED,
      priority: AssignmentPriority.HIGH,
      dueAt: null,
      createdAt: new Date(now.getTime() - 2 * 3600000),
      completedAt: now,
      deletedAt: null,
      assignee: users[3],
      team: teams[0],
    },
  ];

  const customers = [
    {
      id: IDS.custA,
      organizationId: ORG_A_ID,
      name: 'Skyline',
      companyName: 'Skyline LLP',
      city: 'Mumbai',
      geofenceRadiusM: 150,
      deletedAt: null,
    },
  ];

  const matchesFilter = (val: string | null, filter: unknown): boolean => {
    if (filter === undefined) return true;
    if (typeof filter === 'string') return val === filter;
    if (typeof filter === 'object' && filter !== null && 'in' in filter) {
      return val !== null && (filter as { in: string[] }).in.includes(val);
    }
    return true;
  };

  beforeAll(async () => {
    const mockPrisma: Record<string, unknown> = {
      $connect: jest.fn(),
      $disconnect: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      organization: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
          orgs.find((o) => (!where.id || o.id === where.id) && o.deletedAt === null) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where?: { id?: string } }) =>
          orgs.filter((o) => !where?.id || o.id === where.id),
        ),
        count: jest.fn(async () => orgs.length),
      },
      team: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string; organizationId?: string } }) =>
          teams.find(
            (t) =>
              (!where.id || t.id === where.id) &&
              (!where.organizationId || t.organizationId === where.organizationId),
          ) ?? null,
        ),
        findMany: jest.fn(
          async ({
            where,
          }: {
            where?: { organizationId?: string; leaderId?: string; id?: unknown };
          }) =>
            teams
              .filter(
                (t) =>
                  (!where?.organizationId || t.organizationId === where.organizationId) &&
                  (!where?.leaderId || t.leaderId === where.leaderId) &&
                  matchesFilter(t.id, where?.id),
              )
              .map((t) => ({
                ...t,
                members: teamMembers.filter((tm) => tm.teamId === t.id),
              })),
        ),
        count: jest.fn(async () => teams.length),
      },
      teamMember: {
        findMany: jest.fn(async ({ where }: { where: { teamId: string } }) =>
          teamMembers.filter((tm) => tm.teamId === where.teamId),
        ),
      },
      user: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string; organizationId?: string } }) =>
          users.find(
            (u) =>
              (!where.id || u.id === where.id) &&
              (!where.organizationId || u.organizationId === where.organizationId),
          ) ?? null,
        ),
        findMany: jest.fn(
          async ({
            where,
          }: {
            where?: { organizationId?: string; id?: unknown; role?: { systemRole?: SystemRole } };
          }) =>
            users.filter(
              (u) =>
                (!where?.organizationId || u.organizationId === where.organizationId) &&
                matchesFilter(u.id, where?.id) &&
                (!where?.role?.systemRole || u.role.systemRole === where.role.systemRole),
            ),
        ),
        count: jest.fn(async () => users.length),
      },
      customer: {
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId?: string } }) =>
          customers.find(
            (c) =>
              c.id === where.id &&
              (!where.organizationId || c.organizationId === where.organizationId),
          ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where?: { organizationId?: string; id?: string } }) =>
          customers.filter(
            (c) =>
              (!where?.organizationId || c.organizationId === where.organizationId) &&
              (!where?.id || c.id === where.id),
          ),
        ),
        count: jest.fn(async () => customers.length),
      },
      attendance: {
        findMany: jest.fn(
          async ({ where }: { where?: { organizationId?: string; userId?: unknown } }) =>
            attendanceRows.filter(
              (a) =>
                (!where?.organizationId || a.organizationId === where.organizationId) &&
                matchesFilter(a.userId, where?.userId),
            ),
        ),
      },
      visit: {
        findMany: jest.fn(
          async ({ where }: { where?: { organizationId?: string; agentId?: unknown } }) =>
            visitRows.filter(
              (v) =>
                (!where?.organizationId || v.organizationId === where.organizationId) &&
                matchesFilter(v.agentId, where?.agentId),
            ),
        ),
        count: jest.fn(async () => visitRows.length),
      },
      assignment: {
        findMany: jest.fn(
          async ({ where }: { where?: { organizationId?: string; assigneeId?: unknown } }) =>
            assignmentRows.filter(
              (a) =>
                (!where?.organizationId || a.organizationId === where.organizationId) &&
                matchesFilter(a.assigneeId, where?.assigneeId),
            ),
        ),
        count: jest.fn(async () => assignmentRows.length),
      },
      activityEvent: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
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
    orgId: string | null,
    role: SystemRole,
    email: string,
    platform: 'web' | 'mobile' = 'web',
  ) =>
    jwtService.signAsync(
      { sub: userId, orgId, role, email, platform },
      { secret: process.env.JWT_ACCESS_SECRET },
    );

  it('1. Super Admin accesses platform governance analytics with UTC scope and is blocked from operational drill-down', async () => {
    const token = await signToken(IDS.superAdmin, null, SystemRole.SUPER_ADMIN, 'viraj@gmail.com');

    const platformRes = await request(app!.getHttpServer())
      .get('/api/v1/analytics/platform?preset=last_30_days')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(platformRes.body.data.period.timezoneScope).toBe('PLATFORM_UTC');
    expect(platformRes.body.data.summary.totalOrganizations).toBe(2);
    expect(platformRes.body.data.organizationComparisons).toBeUndefined();

    await request(app!.getHttpServer())
      .get(`/api/v1/analytics/executive-overview?preset=today&organizationId=${ORG_A_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('2. Organization Admin is denied platform analytics and cross-org drill-down', async () => {
    const token = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    await request(app!.getHttpServer())
      .get('/api/v1/analytics/platform')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/analytics/executive-overview?organizationId=${ORG_B_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    const orgExec = await request(app!.getHttpServer())
      .get('/api/v1/analytics/executive-overview?preset=last_7_days')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(orgExec.body.data.period.timezone).toBe('Asia/Kolkata');
    expect(orgExec.body.data.kpis.totalEmployees.current).toBe(2);
  });

  it('3. Team Leader sees strictly own team analytics and is denied cross-team queries', async () => {
    const tl1Token = await signToken(
      IDS.tl1,
      ORG_A_ID,
      SystemRole.TEAM_LEADER,
      'demo.tl1@gmail.com',
    );

    const attRes = await request(app!.getHttpServer())
      .get('/api/v1/analytics/attendance?preset=today')
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(200);

    expect(attRes.body.data.employeeBreakdown).toHaveLength(1);
    expect(attRes.body.data.employeeBreakdown[0].employeeId).toBe(IDS.emp1);

    // Cross-team teamId rejected
    await request(app!.getHttpServer())
      .get(`/api/v1/analytics/attendance?teamId=${TEAM_2_ID}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(403);

    // Cross-team employeeId rejected
    await request(app!.getHttpServer())
      .get(`/api/v1/analytics/visits?employeeId=${IDS.emp4}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(403);
  });

  it('4. Field Employee (mobile) is denied access to web analytics endpoints', async () => {
    const empMobileToken = await signToken(
      IDS.emp1,
      ORG_A_ID,
      SystemRole.FIELD_AGENT,
      'demo.emp1@gmail.com',
      'mobile',
    );

    await request(app!.getHttpServer())
      .get('/api/v1/analytics/executive-overview')
      .set('Authorization', `Bearer ${empMobileToken}`)
      .expect(403);
  });

  it('5. CSV export enforces scope and neutralizes spreadsheet formula injection', async () => {
    const tl1Token = await signToken(
      IDS.tl1,
      ORG_A_ID,
      SystemRole.TEAM_LEADER,
      'demo.tl1@gmail.com',
    );

    const res = await request(app!.getHttpServer())
      .get('/api/v1/analytics/export?section=attendance&preset=today')
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(200);

    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain("'=Malicious Emp1");
  });
});
