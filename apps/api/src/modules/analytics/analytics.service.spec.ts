import { ForbiddenException } from '@nestjs/common';
import {
  AssignmentStatus,
  AttendanceStatus,
  AuthenticatedUser,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const team1Id = '22222222-2222-4222-8222-222222222221';
  const tl1Id = '33333333-3333-4333-8333-333333333331';
  const emp1Id = '44444444-4444-4444-8444-444444444441';
  const empOtherId = '44444444-4444-4444-8444-444444444449';

  const makeActor = (overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser => ({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    organizationId: orgId,
    role: SystemRole.ORGANIZATION_ADMIN,
    email: 'oa@example.com',
    firstName: 'Org',
    lastName: 'Admin',
    platform: 'web',
    organization: {
      id: orgId,
      name: 'Apex Realty',
      slug: 'apex-realty',
      industry: 'Real Estate',
      timezone: 'America/New_York',
      subscriptionTier: 'ENTERPRISE',
    },
    permissions: ['analytics:read'],
    ...overrides,
  });

  function createService() {
    const prisma = {
      organization: {
        findFirst: jest.fn().mockResolvedValue({ timezone: 'America/New_York' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      team: {
        findFirst: jest.fn().mockResolvedValue({ id: team1Id }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: team1Id,
            name: 'Alpha Team',
            region: 'North',
            leader: { id: tl1Id, firstName: 'Team', lastName: 'One' },
            members: [{ userId: emp1Id }],
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
      teamMember: {
        findMany: jest.fn().mockResolvedValue([{ userId: emp1Id }]),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: emp1Id }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: emp1Id,
            firstName: 'Field',
            lastName: 'Agent1',
            employeeCode: 'EMP-1',
            status: 'ACTIVE',
            organizationId: orgId,
            teamMemberships: [
              {
                team: {
                  id: team1Id,
                  name: 'Alpha Team',
                  leader: { id: tl1Id, firstName: 'Team', lastName: 'One' },
                },
              },
            ],
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
      customer: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      attendance: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      visit: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      assignment: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      activityEvent: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const scopeService = {
      requireOrganizationId: jest.fn((actor: AuthenticatedUser) => {
        if (!actor.organizationId) {
          throw new ForbiddenException('Organization required');
        }
        return actor.organizationId;
      }),
      getTeamLeaderScope: jest.fn().mockResolvedValue({
        teamIds: [team1Id],
        employeeIds: [emp1Id],
      }),
    };

    const service = new AnalyticsService(prisma as never, scopeService as never);
    return { service, prisma };
  }

  it('blocks SUPER_ADMIN from operational analytics endpoints and CSV export', async () => {
    const { service } = createService();
    const superAdmin = makeActor({
      role: SystemRole.SUPER_ADMIN,
      organizationId: null,
      organization: null,
    });

    await expect(service.getOverview(superAdmin)).rejects.toThrow(ForbiddenException);
    await expect(service.getFilterOptions(superAdmin, {})).rejects.toThrow(ForbiddenException);
    await expect(service.getExecutiveOverview(superAdmin, {})).rejects.toThrow(ForbiddenException);
    await expect(service.getAttendanceAnalytics(superAdmin, {})).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.exportReportCsv(superAdmin, 'attendance', {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks TEAM_LEADER cross-team and cross-employee drill-down', async () => {
    const { service } = createService();
    const tl = makeActor({ id: tl1Id, role: SystemRole.TEAM_LEADER });

    await expect(
      service.getAttendanceAnalytics(tl, { teamId: '99999999-9999-4999-8999-999999999999' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getVisitAnalytics(tl, { employeeId: empOtherId }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('does not count check-ins missing customer site coordinates as geofence failures', async () => {
    const { service, prisma } = createService();
    const oa = makeActor();
    const now = new Date();

    prisma.visit.findMany.mockResolvedValue([
      {
        id: 'v-evaluated-within',
        status: VisitStatus.CHECKED_OUT,
        verificationStatus: VisitVerificationStatus.VERIFIED,
        isWithinGeofence: true,
        distanceFromSiteM: 45,
        checkInLat: 19.065,
        checkInLng: 72.868,
        checkedInAt: now,
        checkedOutAt: now,
        createdAt: now,
        agentId: emp1Id,
        customerId: 'c-1',
        agent: {
          id: emp1Id,
          firstName: 'Field',
          lastName: 'Agent1',
          employeeCode: 'EMP-1',
          teamMemberships: [{ team: { name: 'Alpha Team' } }],
        },
        customer: { id: 'c-1', name: 'Geo Site', city: 'Mumbai', latitude: 19.065, longitude: 72.868 },
      },
      {
        id: 'v-missing-site-coords',
        status: VisitStatus.CHECKED_OUT,
        verificationStatus: VisitVerificationStatus.PENDING,
        isWithinGeofence: false,
        distanceFromSiteM: null,
        checkInLat: 19.07,
        checkInLng: 72.87,
        checkedInAt: now,
        checkedOutAt: now,
        createdAt: now,
        agentId: emp1Id,
        customerId: 'c-2',
        agent: {
          id: emp1Id,
          firstName: 'Field',
          lastName: 'Agent1',
          employeeCode: 'EMP-1',
          teamMemberships: [{ team: { name: 'Alpha Team' } }],
        },
        customer: { id: 'c-2', name: 'No Geo Site', city: 'Pune', latitude: null, longitude: null },
      },
    ]);

    const res = await service.getVisitAnalytics(oa, { preset: 'last_30_days' });
    expect(res.metrics.withinGeofenceCount).toBe(1);
    expect(res.metrics.geofenceEvaluatedCount).toBe(1);
    expect(res.metrics.geofenceNotEvaluatedCount).toBe(1);
    expect(res.metrics.geofenceNoCustomerCoordsCount).toBe(1);
    expect(res.metrics.geofenceComplianceRate).toBe(100);
  });

  it('returns null previous comparison rate when prior period had zero verifiable visits', async () => {
    const { service, prisma } = createService();
    const oa = makeActor();
    const now = new Date();

    // Curr has 1 verified visit; prev has only SCHEDULED (non-verifiable) visit
    prisma.visit.findMany
      .mockResolvedValueOnce([
        {
          status: VisitStatus.CHECKED_OUT,
          verificationStatus: VisitVerificationStatus.VERIFIED,
          createdAt: now,
          checkedOutAt: now,
        },
      ])
      .mockResolvedValueOnce([
        {
          status: VisitStatus.SCHEDULED,
          verificationStatus: VisitVerificationStatus.PENDING,
        },
      ])
      .mockResolvedValueOnce([]); // buildTeamComparisons visits

    prisma.assignment.findMany
      .mockResolvedValueOnce([{ status: AssignmentStatus.CANCELLED, createdAt: now, completedAt: null }])
      .mockResolvedValueOnce([{ status: AssignmentStatus.CANCELLED }])
      .mockResolvedValueOnce([]);

    const overview = await service.getExecutiveOverview(oa, { preset: 'last_7_days' });
    expect(overview.attendanceScope).toBe('FIELD_AGENT');
    expect(overview.kpis.visitVerificationRate.current).toBe(100);
    expect(overview.kpis.visitVerificationRate.previous).toBeNull();
    expect(overview.kpis.visitVerificationRate.direction).toBe('na');
    expect(overview.denominators.visitEligibleForVerification).toBe(1);
    expect(overview.denominators.assignmentEligible).toBe(0);
  });

  it('uses CHECKED_IN + CHECKED_OUT denominator consistently across Workforce scorecards', async () => {
    const { service, prisma } = createService();
    const oa = makeActor();
    const now = new Date();

    prisma.attendance.findMany.mockResolvedValue([
      { userId: emp1Id, status: AttendanceStatus.PRESENT, totalMinutes: 480 },
    ]);
    // 1 CHECKED_OUT VERIFIED + 1 SCHEDULED PENDING -> eligible visits = 1 -> verificationRate = 100%, not 50%
    prisma.visit.findMany.mockResolvedValue([
      {
        agentId: emp1Id,
        status: VisitStatus.CHECKED_OUT,
        verificationStatus: VisitVerificationStatus.VERIFIED,
        checkedInAt: now,
        checkedOutAt: now,
      },
      {
        agentId: emp1Id,
        status: VisitStatus.SCHEDULED,
        verificationStatus: VisitVerificationStatus.PENDING,
        checkedInAt: null,
        checkedOutAt: null,
      },
    ]);

    const wf = await service.getWorkforcePerformance(oa, { preset: 'last_7_days' });
    expect(wf.employeeScorecards[0]?.verificationRate).toBe(100);
  });
});
