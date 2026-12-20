import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import {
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
  orgBAdmin: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  orgBEmp7: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
  custA: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  attEmp4: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4',
  attOrgB: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee7',
  attTl2: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee8',
  visitScheduled: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
  visitEmp4: 'ffffffff-ffff-4fff-8fff-fffffffffff4',
  visitOrgB: 'ffffffff-ffff-4fff-8fff-fffffffffff7',
};

describe('Attendance & Visit Management Security (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let tempUploadDir: string;

  const auditLogs: Array<Record<string, unknown>> = [];
  const attendanceRecords: Array<Record<string, unknown>> = [];
  const visits: Array<Record<string, unknown>> = [];
  const visitEvidences: Array<Record<string, unknown>> = [];

  const orgs = [
    {
      id: ORG_A_ID,
      name: 'Org A',
      slug: 'org-a',
      industry: 'Real Estate Sales',
      timezone: 'UTC',
      subscriptionTier: 'ENTERPRISE',
      workdayStartHour: 9,
      defaultGeofenceM: 150,
      isActive: true,
      deletedAt: null,
    },
    {
      id: ORG_B_ID,
      name: 'Org B',
      slug: 'org-b',
      industry: 'Property Inspection',
      timezone: 'UTC',
      subscriptionTier: 'GROWTH',
      workdayStartHour: 9,
      defaultGeofenceM: 150,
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
      id: IDS.superAdmin,
      organizationId: null,
      email: 'viraj@gmail.com',
      firstName: 'Platform',
      lastName: 'Owner',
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
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.TEAM_LEADER),
      organization: orgs[0]!,
      teamMemberships: [],
    },
    {
      id: IDS.tl2,
      organizationId: ORG_A_ID,
      email: 'demo.tl2@gmail.com',
      firstName: 'TL',
      lastName: 'Two',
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
      firstName: 'Emp',
      lastName: 'One',
      employeeCode: 'EMP-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgs[0]!,
      teamMemberships: [{ team: { id: TEAM_1_ID, name: 'Alpha Team' } }],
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
      teamMemberships: [{ team: { id: TEAM_2_ID, name: 'Bravo Team' } }],
    },
    {
      id: IDS.orgBAdmin,
      organizationId: ORG_B_ID,
      email: 'orgb.admin@gmail.com',
      firstName: 'OrgB',
      lastName: 'Admin',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.ORGANIZATION_ADMIN),
      organization: orgs[1]!,
      teamMemberships: [],
    },
    {
      id: IDS.orgBEmp7,
      organizationId: ORG_B_ID,
      email: 'orgb.emp7@gmail.com',
      firstName: 'Emp',
      lastName: 'Seven',
      employeeCode: 'EMP-7',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgs[1]!,
      teamMemberships: [],
    },
  ];

  const teams = [
    { id: TEAM_1_ID, organizationId: ORG_A_ID, leaderId: IDS.tl1, name: 'Alpha Team', deletedAt: null },
    { id: TEAM_2_ID, organizationId: ORG_A_ID, leaderId: IDS.tl2, name: 'Bravo Team', deletedAt: null },
  ];

  const teamMembers = [
    { organizationId: ORG_A_ID, teamId: TEAM_1_ID, userId: IDS.emp1 },
    { organizationId: ORG_A_ID, teamId: TEAM_2_ID, userId: IDS.emp4 },
  ];

  const customers = [
    {
      id: IDS.custA,
      organizationId: ORG_A_ID,
      name: 'Skyline Residences',
      city: 'Mumbai',
      latitude: 19.0653,
      longitude: 72.8681,
      geofenceRadiusM: 150,
      deletedAt: null,
    },
  ];

  beforeAll(async () => {
    tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tracemind-uploads-'));
    process.env.STORAGE_LOCAL_DIR = tempUploadDir;

    const emp4User = users.find((u) => u.id === IDS.emp4)!;
    const emp1User = users.find((u) => u.id === IDS.emp1)!;
    const orgBEmp7User = users.find((u) => u.id === IDS.orgBEmp7)!;
    const tl2User = users.find((u) => u.id === IDS.tl2)!;

    attendanceRecords.push(
      {
        id: IDS.attEmp4,
        organizationId: ORG_A_ID,
        userId: IDS.emp4,
        attendanceDate: new Date('2026-12-18T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        punchInAt: new Date('2026-12-18T09:00:00.000Z'),
        punchOutAt: null,
        user: emp4User,
        organization: orgs[0],
      },
      {
        id: IDS.attOrgB,
        organizationId: ORG_B_ID,
        userId: IDS.orgBEmp7,
        attendanceDate: new Date('2026-12-18T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        punchInAt: new Date('2026-12-18T09:00:00.000Z'),
        punchOutAt: null,
        user: orgBEmp7User,
        organization: orgs[1],
      },
      {
        id: IDS.attTl2,
        organizationId: ORG_A_ID,
        userId: IDS.tl2,
        attendanceDate: new Date('2026-12-18T00:00:00.000Z'),
        status: AttendanceStatus.PRESENT,
        punchInAt: new Date('2026-12-18T09:00:00.000Z'),
        punchOutAt: null,
        user: tl2User,
        organization: orgs[0],
      },
    );

    visits.push(
      {
        id: IDS.visitScheduled,
        organizationId: ORG_A_ID,
        customerId: IDS.custA,
        agentId: IDS.emp1,
        status: VisitStatus.SCHEDULED,
        verificationStatus: VisitVerificationStatus.PENDING,
        isWithinGeofence: false,
        createdAt: new Date(),
        deletedAt: null,
        customer: customers[0],
        agent: emp1User,
        evidences: [],
      },
      {
        id: IDS.visitEmp4,
        organizationId: ORG_A_ID,
        customerId: IDS.custA,
        agentId: IDS.emp4,
        status: VisitStatus.CHECKED_OUT,
        verificationStatus: VisitVerificationStatus.PENDING,
        checkedInAt: new Date('2026-12-18T10:00:00.000Z'),
        checkedOutAt: new Date('2026-12-18T10:45:00.000Z'),
        isWithinGeofence: true,
        createdAt: new Date(),
        deletedAt: null,
        customer: customers[0],
        agent: emp4User,
        evidences: [],
      },
      {
        id: IDS.visitOrgB,
        organizationId: ORG_B_ID,
        customerId: IDS.custA,
        agentId: IDS.orgBEmp7,
        status: VisitStatus.CHECKED_OUT,
        verificationStatus: VisitVerificationStatus.PENDING,
        checkedInAt: new Date('2026-12-18T10:00:00.000Z'),
        checkedOutAt: new Date('2026-12-18T10:45:00.000Z'),
        isWithinGeofence: true,
        createdAt: new Date(),
        deletedAt: null,
        customer: customers[0],
        agent: orgBEmp7User,
        evidences: [],
      },
    );

    const matchesIdFilter = (val: string, filter: unknown): boolean => {
      if (!filter) return true;
      if (typeof filter === 'string') return val === filter;
      if (typeof filter === 'object' && filter !== null && 'in' in filter) {
        return (filter as { in: string[] }).in.includes(val);
      }
      return true;
    };

    const mockPrisma: Record<string, unknown> = {
      $connect: jest.fn(),
      $disconnect: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn(async (cb: unknown): Promise<unknown> => {
        if (typeof cb === 'function') return cb(mockPrisma);
        return Promise.all(cb as Array<Promise<unknown>>);
      }),
      auditLog: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const entry = {
            id: `audit-${auditLogs.length + 1}`,
            createdAt: new Date(),
            actor: users.find((u) => u.id === data.actorId) ?? null,
            ...data,
          };
          auditLogs.push(entry);
          return entry;
        }),
        findMany: jest.fn(async ({ where }: { where: { resourceId?: string; action?: { in?: string[] } } }) =>
          auditLogs.filter(
            (a) =>
              (!where.resourceId || a.resourceId === where.resourceId) &&
              (!where.action?.in || where.action.in.includes(a.action as string)),
          ),
        ),
      },
      activityEvent: { create: jest.fn().mockResolvedValue({ id: 'act-1' }) },
      notification: { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) },
      organization: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          orgs.find((o) => o.id === where.id) ?? null,
        ),
      },
      user: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
          users.find((u) => u.id === where.id) ?? null,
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
      },
      teamMember: {
        findMany: jest.fn(async ({ where }: { where: { teamId: string } }) =>
          teamMembers.filter((tm) => tm.teamId === where.teamId),
        ),
      },
      customer: {
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
          customers.find((c) => c.id === where.id && c.organizationId === where.organizationId) ??
          null,
        ),
      },
      attendance: {
        findMany: jest.fn(
          async ({
            where,
          }: {
              where: {
                organizationId?: string;
                userId?: unknown;
                punchInAt?: unknown;
                punchOutAt?: unknown;
                user?: { role?: { systemRole?: SystemRole | { in: SystemRole[] } } };
              };
            }) =>
              attendanceRecords.filter((r) => {
                if (where.organizationId && r.organizationId !== where.organizationId) return false;
                if (!matchesIdFilter(r.userId as string, where.userId)) return false;
                if (where.punchInAt && r.punchInAt == null) return false;
                if (where.punchOutAt === null && r.punchOutAt != null) return false;
                const rf = where.user?.role?.systemRole;
                if (rf) {
                  const uRole = (r.user as { role?: { systemRole?: SystemRole } })?.role?.systemRole;
                  if (typeof rf === 'string' && uRole !== rf) return false;
                  if (typeof rf === 'object' && 'in' in rf && (!uRole || !rf.in.includes(uRole))) {
                    return false;
                  }
                }
                return true;
              }),
          ),
          count: jest.fn(
            async ({
              where,
            }: {
              where: {
                organizationId?: string;
                userId?: unknown;
                punchInAt?: unknown;
                punchOutAt?: unknown;
                user?: { role?: { systemRole?: SystemRole | { in: SystemRole[] } } };
              };
            }) =>
              attendanceRecords.filter((r) => {
                if (where.organizationId && r.organizationId !== where.organizationId) return false;
                if (!matchesIdFilter(r.userId as string, where.userId)) return false;
                if (where.punchInAt && r.punchInAt == null) return false;
                if (where.punchOutAt === null && r.punchOutAt != null) return false;
                const rf = where.user?.role?.systemRole;
                if (rf) {
                  const uRole = (r.user as { role?: { systemRole?: SystemRole } })?.role?.systemRole;
                  if (typeof rf === 'string' && uRole !== rf) return false;
                  if (typeof rf === 'object' && 'in' in rf && (!uRole || !rf.in.includes(uRole))) {
                    return false;
                  }
                }
                return true;
              }).length,
          ),
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
          attendanceRecords.find(
            (r) =>
              (!where.id || r.id === where.id) &&
              (!where.organizationId || r.organizationId === where.organizationId) &&
              (!where.userId || r.userId === where.userId) &&
              (!where.attendanceDate ||
                (r.attendanceDate as Date).getTime() ===
                  (where.attendanceDate as Date).getTime()),
          ) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = {
            id: `eeeeeeee-eeee-4eee-8eee-eeeeeeee000${attendanceRecords.length + 1}`,
            user: users.find((u) => u.id === data.userId),
            organization: orgs.find((o) => o.id === data.organizationId),
            ...data,
          };
          attendanceRecords.push(rec);
          return rec;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = attendanceRecords.findIndex((r) => r.id === where.id);
          attendanceRecords[idx] = { ...attendanceRecords[idx]!, ...data };
          return attendanceRecords[idx];
        }),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string; punchOutAt?: null };
            data: Record<string, unknown>;
          }) => {
            const idx = attendanceRecords.findIndex(
              (r) =>
                r.id === where.id &&
                (where.punchOutAt === undefined || r.punchOutAt == null),
            );
            if (idx === -1) return { count: 0 };
            attendanceRecords[idx] = { ...attendanceRecords[idx]!, ...data };
            return { count: 1 };
          },
        ),
      },
      visit: {
        findMany: jest.fn(
          async ({
            where,
          }: {
            where: {
              organizationId?: string;
              agentId?: unknown;
              status?: VisitStatus;
              verificationStatus?: VisitVerificationStatus;
            };
          }) =>
            visits.filter(
              (v) =>
                (!where.organizationId || v.organizationId === where.organizationId) &&
                matchesIdFilter(v.agentId as string, where.agentId) &&
                (!where.status || v.status === where.status) &&
                (!where.verificationStatus || v.verificationStatus === where.verificationStatus),
            ),
        ),
        count: jest.fn(
          async ({
            where,
          }: {
            where: {
              organizationId?: string;
              agentId?: unknown;
              status?: VisitStatus;
              verificationStatus?: VisitVerificationStatus;
            };
          }) =>
            visits.filter(
              (v) =>
                (!where.organizationId || v.organizationId === where.organizationId) &&
                matchesIdFilter(v.agentId as string, where.agentId) &&
                (!where.status || v.status === where.status) &&
                (!where.verificationStatus || v.verificationStatus === where.verificationStatus),
            ).length,
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId?: string } }) =>
          visits.find(
            (v) =>
              v.id === where.id &&
              (!where.organizationId || v.organizationId === where.organizationId),
          ) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = {
            id: `ffffffff-ffff-4fff-8fff-ffffffff000${visits.length + 1}`,
            createdAt: new Date(),
            deletedAt: null,
            customer: customers.find((c) => c.id === data.customerId),
            agent: users.find((u) => u.id === data.agentId),
            evidences: [],
            ...data,
          };
          visits.push(rec);
          return rec;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = visits.findIndex((v) => v.id === where.id);
          visits[idx] = { ...visits[idx]!, ...data };
          return visits[idx];
        }),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: {
              id: string;
              organizationId?: string;
              verificationStatus?: VisitVerificationStatus;
            };
            data: Record<string, unknown>;
          }) => {
            const idx = visits.findIndex(
              (v) =>
                v.id === where.id &&
                (!where.organizationId || v.organizationId === where.organizationId) &&
                (!where.verificationStatus || v.verificationStatus === where.verificationStatus),
            );
            if (idx === -1) return { count: 0 };
            visits[idx] = {
              ...visits[idx]!,
              ...data,
              verifiedBy: data.verifiedById
                ? users.find((u) => u.id === data.verifiedById) ?? null
                : visits[idx]!.verifiedBy,
            };
            return { count: 1 };
          },
        ),
      },
      visitEvidence: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = {
            id: `99999999-9999-4999-8999-99999999000${visitEvidences.length + 1}`,
            createdAt: new Date(),
            ...data,
          };
          visitEvidences.push(rec);
          const vIdx = visits.findIndex((v) => v.id === data.visitId);
          if (vIdx >= 0) {
            (visits[vIdx]!.evidences as Array<Record<string, unknown>>).push(rec);
          }
          return rec;
        }),
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { id: string; visitId: string; organizationId: string };
          }) =>
            visitEvidences.find(
              (ev) =>
                ev.id === where.id &&
                ev.visitId === where.visitId &&
                ev.organizationId === where.organizationId,
            ) ?? null,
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
  });

  afterAll(async () => {
    if (app) await app.close();
    if (tempUploadDir) {
      await fs.rm(tempUploadDir, { recursive: true, force: true });
    }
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

  it('1. Mobile FIELD_AGENT punch-in/out lifecycle with server-authoritative clock', async () => {
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    jest.setSystemTime(new Date('2026-12-18T08:30:00.000Z'));

    try {
      const emp1Token = await signToken(
        IDS.emp1,
        ORG_A_ID,
        SystemRole.FIELD_AGENT,
        'demo.emp1@gmail.com',
        'mobile',
      );
      const emp1WebToken = await signToken(
        IDS.emp1,
        ORG_A_ID,
        SystemRole.FIELD_AGENT,
        'demo.emp1@gmail.com',
        'web',
      );
      const orgAToken = await signToken(
        IDS.orgAAdmin,
        ORG_A_ID,
        SystemRole.ORGANIZATION_ADMIN,
        'demo.org@gmail.com',
        'web',
      );

      // Organization Admin cannot perform personal punch-in
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ latitude: 19.0653, longitude: 72.8681, accuracy: 12 })
        .expect(403);

      // Field Agent on web platform is rejected
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${emp1WebToken}`)
        .send({ latitude: 19.0653, longitude: 72.8681 })
        .expect(403);

      // Punch-out before punch-in fails
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-out')
        .set('Authorization', `Bearer ${emp1Token}`)
        .send({ latitude: 19.0653, longitude: 72.8681 })
        .expect(400);

      // Valid mobile punch-in (spoofed recordedAt is ignored; server time 08:30Z applies)
      const punchInRes = await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${emp1Token}`)
        .send({
          latitude: 19.0653,
          longitude: 72.8681,
          recordedAt: '2026-12-18T11:30:00.000Z',
        })
        .expect(201);

      expect(punchInRes.body.data.status).toBe(AttendanceStatus.PRESENT);
      expect(new Date(punchInRes.body.data.punchInAt).toISOString()).toBe('2026-12-18T08:30:00.000Z');

      // Concurrent / duplicate punch-in on same date rejected
      const [dupA, dupB] = await Promise.all([
        request(app!.getHttpServer())
          .post('/api/v1/attendance/punch-in')
          .set('Authorization', `Bearer ${emp1Token}`)
          .send({ latitude: 19.0653, longitude: 72.8681 }),
        request(app!.getHttpServer())
          .post('/api/v1/attendance/punch-in')
          .set('Authorization', `Bearer ${emp1Token}`)
          .send({ latitude: 19.0653, longitude: 72.8681 }),
      ]);
      expect([dupA.status, dupB.status]).toEqual([409, 409]);

      // Advance server time 8.5 hours and issue fresh session token -> valid mobile punch-out
      jest.setSystemTime(new Date('2026-12-18T17:00:00.000Z'));
      const emp1OutToken = await signToken(
        IDS.emp1,
        ORG_A_ID,
        SystemRole.FIELD_AGENT,
        'demo.emp1@gmail.com',
        'mobile',
      );
      const punchOutRes = await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-out')
        .set('Authorization', `Bearer ${emp1OutToken}`)
        .send({
          latitude: 19.0655,
          longitude: 72.8683,
          recordedAt: '2026-12-18T07:00:00.000Z',
        })
        .expect(201);

      expect(punchOutRes.body.data.totalMinutes).toBe(510);
      expect(auditLogs.some((a) => a.action === 'attendance.punched_in')).toBe(true);
      expect(auditLogs.some((a) => a.action === 'attendance.punched_out')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('1B. Team Leader web self-attendance with browser geolocation accuracy, validation & RBAC isolation', async () => {
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    jest.setSystemTime(new Date('2026-12-19T08:45:00.000Z'));

    try {
      const tl1WebToken = await signToken(
        IDS.tl1,
        ORG_A_ID,
        SystemRole.TEAM_LEADER,
        'demo.tl1@gmail.com',
        'web',
      );
      const tl1MobileToken = await signToken(
        IDS.tl1,
        ORG_A_ID,
        SystemRole.TEAM_LEADER,
        'demo.tl1@gmail.com',
        'mobile',
      );
      const saToken = await signToken(
        IDS.superAdmin,
        '',
        SystemRole.SUPER_ADMIN,
        'viraj@gmail.com',
        'web',
      );

      // SUPER_ADMIN is denied on all attendance endpoints
      await request(app!.getHttpServer())
        .get('/api/v1/attendance')
        .set('Authorization', `Bearer ${saToken}`)
        .expect(403);
      await request(app!.getHttpServer())
        .get('/api/v1/attendance/me/today')
        .set('Authorization', `Bearer ${saToken}`)
        .expect(403);
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${saToken}`)
        .send({ latitude: 19.07, longitude: 72.87, accuracy: 15 })
        .expect(403);

      // Team Leader on mobile platform cannot punch in
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${tl1MobileToken}`)
        .send({ latitude: 19.07, longitude: 72.87, accuracy: 15 })
        .expect(403);

      // Missing accuracy or invalid coordinates rejected for Team Leader web punch-in
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .send({ latitude: 19.07, longitude: 72.87 })
        .expect(400);
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .send({ latitude: 95.0, longitude: 72.87, accuracy: 12 })
        .expect(400);

      // Arbitrary userId in payload is rejected by forbidNonWhitelisted pipe
      await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .send({ latitude: 19.07, longitude: 72.87, accuracy: 14, userId: IDS.emp1 })
        .expect(400);

      // Valid Team Leader web punch-in
      const tlPunchIn = await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-in')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .send({
          latitude: 19.0728,
          longitude: 72.8826,
          accuracy: 16.5,
          locationTimestamp: '2026-12-19T08:44:50.000Z',
          notes: 'Web browser check-in',
        })
        .expect(201);
      expect(tlPunchIn.body.data.userId).toBe(IDS.tl1);
      expect(tlPunchIn.body.data.punchInAccuracyM).toBe(16.5);

      // Me/today returns TL's open shift
      const todayRes = await request(app!.getHttpServer())
        .get('/api/v1/attendance/me/today')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .expect(200);
      expect(todayRes.body.data.record.userId).toBe(IDS.tl1);

      // Scope separation: scope=self returns TL1 only; scope=team returns led Field Agents only
      const selfList = await request(app!.getHttpServer())
        .get('/api/v1/attendance?scope=self')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .expect(200);
      expect(selfList.body.data.items.length).toBeGreaterThan(0);
      expect(selfList.body.data.items.every((r: { userId: string }) => r.userId === IDS.tl1)).toBe(true);

      // TL1 cannot access unrelated TL2 attendance record
      await request(app!.getHttpServer())
        .get(`/api/v1/attendance/${IDS.attTl2}`)
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .expect(403);
      await request(app!.getHttpServer())
        .get('/api/v1/attendance?role=TEAM_LEADER')
        .set('Authorization', `Bearer ${tl1WebToken}`)
        .expect(403);

      // Valid TL web punch-out after 6 hours
      jest.setSystemTime(new Date('2026-12-19T14:45:00.000Z'));
      const tl1OutWebToken = await signToken(
        IDS.tl1,
        ORG_A_ID,
        SystemRole.TEAM_LEADER,
        'demo.tl1@gmail.com',
        'web',
      );
      const tlPunchOut = await request(app!.getHttpServer())
        .post('/api/v1/attendance/punch-out')
        .set('Authorization', `Bearer ${tl1OutWebToken}`)
        .send({ latitude: 19.0731, longitude: 72.8829, accuracy: 11.2 })
        .expect(201);
      expect(tlPunchOut.body.data.totalMinutes).toBe(360);
      expect(tlPunchOut.body.data.punchOutAccuracyM).toBe(11.2);

      // Organization Admin can inspect Team Leaders via role filter within own org
      const orgAAfterToken = await signToken(
        IDS.orgAAdmin,
        ORG_A_ID,
        SystemRole.ORGANIZATION_ADMIN,
        'demo.org@gmail.com',
        'web',
      );
      const oaTlList = await request(app!.getHttpServer())
        .get('/api/v1/attendance?role=TEAM_LEADER')
        .set('Authorization', `Bearer ${orgAAfterToken}`)
        .expect(200);
      expect(oaTlList.body.data.items.some((r: { userId: string }) => r.userId === IDS.tl1)).toBe(true);
      expect(
        oaTlList.body.data.items.every(
          (r: { user: { role: { systemRole: SystemRole } } }) =>
            r.user.role.systemRole === SystemRole.TEAM_LEADER,
        ),
      ).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('2. Organization and Team-level attendance isolation', async () => {
    const tl1Token = await signToken(IDS.tl1, ORG_A_ID, SystemRole.TEAM_LEADER, 'demo.tl1@gmail.com');
    const orgAToken = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );

    // TL1 sees only EMP1, never EMP4 or OrgB
    const tlList = await request(app!.getHttpServer())
      .get('/api/v1/attendance')
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(200);
    expect(tlList.body.data.items.every((r: { userId: string }) => r.userId === IDS.emp1)).toBe(true);

    // TL1 querying TL2's employee attendance detail is denied
    await request(app!.getHttpServer())
      .get(`/api/v1/attendance/${IDS.attEmp4}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(403);

    // Cross-organization attendance denied
    await request(app!.getHttpServer())
      .get(`/api/v1/attendance/${IDS.attOrgB}`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(404);
  });

  it('3. Visit check-in/out, geofence calculation, evidence upload/download, review & audit logs', async () => {
    const emp1Token = await signToken(
      IDS.emp1,
      ORG_A_ID,
      SystemRole.FIELD_AGENT,
      'demo.emp1@gmail.com',
      'mobile',
    );
    const tl1Token = await signToken(IDS.tl1, ORG_A_ID, SystemRole.TEAM_LEADER, 'demo.tl1@gmail.com');
    const orgBToken = await signToken(
      IDS.orgBAdmin,
      ORG_B_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'orgb.admin@gmail.com',
    );

    // Cannot check out a SCHEDULED visit
    await request(app!.getHttpServer())
      .post(`/api/v1/visits/${IDS.visitScheduled}/check-out`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ latitude: 19.0653, longitude: 72.8681 })
      .expect(400);

    // Cannot review a SCHEDULED visit
    await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${IDS.visitScheduled}/review`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({ verificationStatus: VisitVerificationStatus.VERIFIED })
      .expect(400);

    // Mobile check-in within geofence
    const checkInRes = await request(app!.getHttpServer())
      .post('/api/v1/visits/check-in')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        customerId: IDS.custA,
        latitude: 19.0654,
        longitude: 72.8682,
        summary: 'Arrived at main gate',
      })
      .expect(201);

    const visitId = checkInRes.body.data.id as string;
    expect(checkInRes.body.data.isWithinGeofence).toBe(true);
    expect(checkInRes.body.data.distanceFromSiteM).toBeLessThan(150);

    // Upload valid PNG evidence
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const uploadRes = await request(app!.getHttpServer())
      .post(`/api/v1/visits/${visitId}/evidences`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        fileName: 'site-proof.png',
        mimeType: 'image/png',
        contentBase64: tinyPngBase64,
        caption: 'Site entrance proof',
      })
      .expect(201);

    const evidenceId = uploadRes.body.data.id as string;

    // Cross-visit evidence substitution returns 404
    await request(app!.getHttpServer())
      .get(`/api/v1/visits/${IDS.visitEmp4}/evidences/${evidenceId}/file`)
      .set('Authorization', `Bearer ${orgBToken}`)
      .expect(404);

    const orgAToken = await signToken(
      IDS.orgAAdmin,
      ORG_A_ID,
      SystemRole.ORGANIZATION_ADMIN,
      'demo.org@gmail.com',
    );
    await request(app!.getHttpServer())
      .get(`/api/v1/visits/${IDS.visitEmp4}/evidences/${evidenceId}/file`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(404);

    // TL1 can stream evidence file securely with no-store cache headers
    const fileRes = await request(app!.getHttpServer())
      .get(`/api/v1/visits/${visitId}/evidences/${evidenceId}/file`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(200);
    expect(fileRes.headers['content-type']).toContain('image/png');
    expect(fileRes.headers['cache-control']).toContain('no-store');

    // Cross-org Admin cannot access evidence file
    await request(app!.getHttpServer())
      .get(`/api/v1/visits/${visitId}/evidences/${evidenceId}/file`)
      .set('Authorization', `Bearer ${orgBToken}`)
      .expect(404);

    // Mobile check-out
    const checkOutRes = await request(app!.getHttpServer())
      .post(`/api/v1/visits/${visitId}/check-out`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ latitude: 19.0655, longitude: 72.8683, summary: 'Walkthrough complete' })
      .expect(201);
    expect(checkOutRes.body.data.status).toBe(VisitStatus.CHECKED_OUT);

    // Flagging without reviewNotes rejected
    await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${visitId}/review`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({ verificationStatus: VisitVerificationStatus.FLAGGED })
      .expect(400);

    // Employee cannot review own visit
    await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${visitId}/review`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({ verificationStatus: VisitVerificationStatus.VERIFIED })
      .expect(403);

    // TL1 cannot review TL2's employee visit
    await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${IDS.visitEmp4}/review`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({ verificationStatus: VisitVerificationStatus.VERIFIED })
      .expect(403);

    // TL1 verifies own team's visit with expectedVerificationStatus and audit log is created
    const reviewRes = await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${visitId}/review`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .send({
        verificationStatus: VisitVerificationStatus.VERIFIED,
        reviewNotes: 'Geofence and photo evidence confirmed.',
        expectedVerificationStatus: VisitVerificationStatus.PENDING,
      })
      .expect(200);

    expect(reviewRes.body.data.verificationStatus).toBe(VisitVerificationStatus.VERIFIED);
    expect(auditLogs.some((a) => a.action === 'visit.verified' && a.resourceId === visitId)).toBe(
      true,
    );

    // Stale expectedVerificationStatus returns 409 Conflict
    await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${visitId}/review`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        verificationStatus: VisitVerificationStatus.FLAGGED,
        reviewNotes: 'Stale conflict test.',
        expectedVerificationStatus: VisitVerificationStatus.PENDING,
      })
      .expect(409);

    // Identical status and notes re-submission returns 409 Conflict
    await request(app!.getHttpServer())
      .patch(`/api/v1/visits/${visitId}/review`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        verificationStatus: VisitVerificationStatus.VERIFIED,
        reviewNotes: 'Geofence and photo evidence confirmed.',
      })
      .expect(409);

    // Detail response includes audit-derived reviewHistory
    const detailRes = await request(app!.getHttpServer())
      .get(`/api/v1/visits/${visitId}`)
      .set('Authorization', `Bearer ${tl1Token}`)
      .expect(200);
    expect(Array.isArray(detailRes.body.data.reviewHistory)).toBe(true);
    expect(detailRes.body.data.reviewHistory.length).toBeGreaterThan(0);

    // Invalid date range startDate > endDate rejected with 400
    await request(app!.getHttpServer())
      .get('/api/v1/visits?startDate=2026-12-20&endDate=2026-12-10')
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(400);
  });
});
