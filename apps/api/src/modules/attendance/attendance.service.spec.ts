import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AttendanceStatus, AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { AttendanceService } from './attendance.service';

describe('AttendanceService authorization, timezone, and concurrency', () => {
  const orgId = 'org-1';
  const tl1Id = 'tl-1';
  const emp1Id = 'emp-1';
  const emp2Id = 'emp-2';
  const team1Id = 'team-1';
  const team2Id = 'team-2';

  const makeActor = (
    role: SystemRole,
    id = 'actor-1',
    platform: 'web' | 'mobile' = role === SystemRole.FIELD_AGENT ? 'mobile' : 'web',
  ): AuthenticatedUser => ({
    id,
    email: `${role.toLowerCase()}@example.com`,
    firstName: 'Test',
    lastName: 'User',
    role,
    organizationId: role === SystemRole.SUPER_ADMIN ? null : orgId,
    organization: null,
    permissions: [],
    platform,
  });

  const makeDeps = () => {
    const tx = {
      attendance: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      activityEvent: {
        create: jest.fn().mockResolvedValue({ id: 'act-1' }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      organization: {
        findFirst: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
      attendance: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      teamMember: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      team: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const scopeService = {
      requireOrganizationId: jest.fn((actor: AuthenticatedUser) => {
        if (!actor.organizationId) {
          throw new ForbiddenException('Missing organization scope');
        }
        return actor.organizationId;
      }),
      getTeamLeaderScope: jest.fn().mockResolvedValue({
        teamIds: [team1Id],
        employeeIds: [emp1Id],
      }),
    };
    const auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    const service = new AttendanceService(
      prisma as never,
      scopeService as never,
      auditService as never,
    );
    return { service, prisma, tx, scopeService, auditService };
  };

  afterEach(() => {
    jest.useRealTimers();
  });

  it('denies SUPER_ADMIN and ORGANIZATION_ADMIN from self punch operations', async () => {
    const { service } = makeDeps();
    const superAdmin = makeActor(SystemRole.SUPER_ADMIN);
    const orgAdmin = makeActor(SystemRole.ORGANIZATION_ADMIN);

    await expect(service.getMyToday(superAdmin)).rejects.toThrow(ForbiddenException);
    await expect(service.findAll(superAdmin, { page: 1, limit: 20, sortOrder: 'desc' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.findOne(superAdmin, 'att-1')).rejects.toThrow(ForbiddenException);
    await expect(
      service.punchIn(orgAdmin, { latitude: 19.07, longitude: 72.87, accuracy: 10 }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.punchOut(orgAdmin, { latitude: 19.07, longitude: 72.87, accuracy: 10 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects Team Leader punching on mobile and requires browser accuracy', async () => {
    const { service } = makeDeps();
    const tlMobile = makeActor(SystemRole.TEAM_LEADER, tl1Id, 'mobile');
    await expect(
      service.punchIn(tlMobile, { latitude: 19.07, longitude: 72.87, accuracy: 10 }),
    ).rejects.toThrow(ForbiddenException);

    const tlWeb = makeActor(SystemRole.TEAM_LEADER, tl1Id, 'web');
    await expect(
      service.punchIn(tlWeb, { latitude: 19.07, longitude: 72.87 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes organization timezone date and LATE status on Team Leader punch-in', async () => {
    // 2026-12-20 04:30:00Z = 2026-12-20 10:00 IST (> workdayStartHour 9 -> LATE)
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T04:30:00.000Z'));

    const { service, prisma, tx, auditService } = makeDeps();
    const tlWeb = makeActor(SystemRole.TEAM_LEADER, tl1Id, 'web');
    prisma.user.findFirst.mockResolvedValue({ id: tl1Id, status: 'ACTIVE' });
    prisma.organization.findFirst.mockResolvedValue({
      id: orgId,
      timezone: 'Asia/Kolkata',
      workdayStartHour: 9,
      isActive: true,
    });
    tx.attendance.findFirst.mockResolvedValue(null);
    tx.attendance.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'att-tl-1',
      ...data,
    }));

    const result = await service.punchIn(tlWeb, {
      latitude: 19.0728,
      longitude: 72.8826,
      accuracy: 15.2,
    });

    expect(result.status).toBe(AttendanceStatus.LATE);
    expect(result.attendanceDate.toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'attendance.punched_in',
        actorId: tl1Id,
      }),
    );
  });

  it('transitions duration < 240 mins to HALF_DAY and blocks concurrent duplicate punch-out', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T06:00:00.000Z'));

    const { service, prisma, tx, auditService } = makeDeps();
    const tlWeb = makeActor(SystemRole.TEAM_LEADER, tl1Id, 'web');
    prisma.user.findFirst.mockResolvedValue({ id: tl1Id, status: 'ACTIVE' });
    prisma.organization.findFirst.mockResolvedValue({
      id: orgId,
      timezone: 'Asia/Kolkata',
      workdayStartHour: 9,
      isActive: true,
    });
    tx.attendance.findFirst
      .mockResolvedValueOnce({
        id: 'att-tl-1',
        organizationId: orgId,
        userId: tl1Id,
        status: AttendanceStatus.PRESENT,
        punchInAt: new Date('2026-12-20T03:00:00.000Z'), // 180 mins ago -> HALF_DAY
        punchOutAt: null,
        notes: null,
      })
      .mockResolvedValueOnce({
        id: 'att-tl-1',
        status: AttendanceStatus.HALF_DAY,
        totalMinutes: 180,
      });
    tx.attendance.updateMany.mockResolvedValue({ count: 1 });

    const out = await service.punchOut(tlWeb, {
      latitude: 19.073,
      longitude: 72.883,
      accuracy: 11.4,
    });
    expect(out.status).toBe(AttendanceStatus.HALF_DAY);
    expect(out.totalMinutes).toBe(180);

    // Concurrent second punch-out sees count === 0 and throws ConflictException without extra audit log
    tx.attendance.findFirst.mockResolvedValueOnce({
      id: 'att-tl-1',
      organizationId: orgId,
      userId: tl1Id,
      status: AttendanceStatus.PRESENT,
      punchInAt: new Date('2026-12-20T03:00:00.000Z'),
      punchOutAt: null,
      notes: null,
    });
    tx.attendance.updateMany.mockResolvedValue({ count: 0 });
    auditService.record.mockClear();

    await expect(
      service.punchOut(tlWeb, { latitude: 19.073, longitude: 72.883, accuracy: 11.4 }),
    ).rejects.toThrow(ConflictException);
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('rejects startDate later than endDate and enforces TL team & incompleteOnly filters', async () => {
    const { service, prisma } = makeDeps();
    const tlWeb = makeActor(SystemRole.TEAM_LEADER, tl1Id, 'web');

    await expect(
      service.findAll(tlWeb, {
        page: 1,
        limit: 20,
        sortOrder: 'desc',
        startDate: '2026-12-20',
        endDate: '2026-12-10',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.findAll(tlWeb, {
        page: 1,
        limit: 20,
        sortOrder: 'desc',
        teamId: team2Id,
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.findAll(tlWeb, {
        page: 1,
        limit: 20,
        sortOrder: 'desc',
        scope: 'team',
        userId: emp2Id,
      }),
    ).rejects.toThrow(ForbiddenException);

    await service.findAll(tlWeb, {
      page: 1,
      limit: 20,
      sortOrder: 'desc',
      scope: 'team',
      incompleteOnly: true,
    });

    expect(prisma.attendance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          punchInAt: { not: null },
          punchOutAt: null,
          userId: { in: [emp1Id] },
        }),
      }),
    );
  });
});
