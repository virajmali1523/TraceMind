import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  AssignmentPriority,
  AssignmentStatus,
  AttendanceStatus,
  AuthenticatedUser,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PrismaService } from '@/database/prisma.service';
import {
  buildKpiComparison,
  formatDateKeyInTimezone,
  resolveAnalyticsDateWindow,
  type ResolvedDateWindow,
} from './analytics-date.util';
import {
  type AnalyticsExportSection,
  AnalyticsQueryDto,
} from './dto/analytics-query.dto';

interface ResolvedAnalyticsScope {
  targetOrganizationId?: string;
  scopedTeamIds?: string[];
  scopedEmployeeIds?: string[];
  customerId?: string;
  window: ResolvedDateWindow;
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
  ) {}

  async getOverview(actor: AuthenticatedUser) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Platform owners cannot access organization operational overviews. Use /analytics/platform for platform governance.',
      );
    }

    const organizationId = this.scopeService.requireOrganizationId(actor);
    const orgRow = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { timezone: true },
    });
    const todayWindow = resolveAnalyticsDateWindow({
      preset: 'today',
      timezone: orgRow?.timezone ?? 'UTC',
      timezoneScope: 'ORGANIZATION',
    });
    const todayStart = todayWindow.startUtc;

    if (actor.role === SystemRole.TEAM_LEADER) {
      const teamScope = await this.scopeService.getTeamLeaderScope(actor);
      const [
        todaysVisits,
        verifiedVisits,
        pendingVisits,
        activeAssignments,
        totalCustomers,
      ] = await Promise.all([
        this.prisma.visit.count({
          where: {
            organizationId,
            agentId: { in: teamScope.employeeIds },
            deletedAt: null,
            createdAt: { gte: todayStart },
          },
        }),
        this.prisma.visit.count({
          where: {
            organizationId,
            agentId: { in: teamScope.employeeIds },
            deletedAt: null,
            verificationStatus: 'VERIFIED',
          },
        }),
        this.prisma.visit.count({
          where: {
            organizationId,
            agentId: { in: teamScope.employeeIds },
            deletedAt: null,
            verificationStatus: 'PENDING',
          },
        }),
        this.prisma.assignment.count({
          where: {
            organizationId,
            deletedAt: null,
            status: { in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS'] },
            OR: [
              { teamId: { in: teamScope.teamIds } },
              { assigneeId: { in: teamScope.employeeIds } },
            ],
          },
        }),
        this.prisma.customer.count({
          where: { organizationId, deletedAt: null },
        }),
      ]);

      return {
        scope: 'TEAM',
        assignedTeamsCount: teamScope.teamIds.length,
        totalEmployees: teamScope.employeeIds.length,
        totalCustomers,
        todaysVisits,
        verifiedVisits,
        pendingVisits,
        activeAssignments,
      };
    }

    const [
      totalEmployees,
      totalTeamLeaders,
      totalTeams,
      totalCustomers,
      todaysVisits,
      verifiedVisits,
      pendingVisits,
      activeAssignments,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          organizationId,
          deletedAt: null,
          status: 'ACTIVE',
          role: { systemRole: SystemRole.FIELD_AGENT },
        },
      }),
      this.prisma.user.count({
        where: {
          organizationId,
          deletedAt: null,
          status: 'ACTIVE',
          role: { systemRole: SystemRole.TEAM_LEADER },
        },
      }),
      this.prisma.team.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.customer.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.visit.count({
        where: {
          organizationId,
          deletedAt: null,
          createdAt: { gte: todayStart },
        },
      }),
      this.prisma.visit.count({
        where: {
          organizationId,
          deletedAt: null,
          verificationStatus: 'VERIFIED',
        },
      }),
      this.prisma.visit.count({
        where: {
          organizationId,
          deletedAt: null,
          verificationStatus: 'PENDING',
        },
      }),
      this.prisma.assignment.count({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS'] },
        },
      }),
    ]);

    return {
      scope: 'ORGANIZATION',
      totalTeams,
      totalTeamLeaders,
      totalEmployees,
      totalCustomers,
      todaysVisits,
      verifiedVisits,
      pendingVisits,
      activeAssignments,
    };
  }

  async getFilterOptions(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Platform owners cannot query operational team, employee, or customer analytics filters.',
      );
    }
    if (query.organizationId && query.organizationId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization filter access is denied');
    }

    const targetOrgId = this.scopeService.requireOrganizationId(actor);
    const organizations: Array<{
      id: string;
      name: string;
      slug: string;
      isActive: boolean;
      timezone: string;
    }> = [];

    let leaderTeamIds: string[] | undefined;
    let leaderEmployeeIds: string[] | undefined;
    if (actor.role === SystemRole.TEAM_LEADER) {
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      leaderTeamIds = tlScope.teamIds;
      leaderEmployeeIds = tlScope.employeeIds;
    }

    const teams = await this.prisma.team.findMany({
      where: {
        deletedAt: null,
        ...(targetOrgId ? { organizationId: targetOrgId } : {}),
        ...(leaderTeamIds ? { id: { in: leaderTeamIds } } : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        organizationId: true,
        name: true,
        leader: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (query.teamId && leaderTeamIds && !leaderTeamIds.includes(query.teamId)) {
      throw new ForbiddenException('You can only inspect teams assigned to you');
    }

    let teamEmployeeFilter: string[] | undefined = leaderEmployeeIds;
    if (query.teamId) {
      const teamMembers = await this.prisma.teamMember.findMany({
        where: {
          teamId: query.teamId,
          ...(targetOrgId ? { organizationId: targetOrgId } : {}),
          user: { deletedAt: null, role: { systemRole: SystemRole.FIELD_AGENT } },
        },
        select: { userId: true },
      });
      teamEmployeeFilter = teamMembers.map((m) => m.userId);
    }

    const [employees, customers] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          deletedAt: null,
          role: { systemRole: SystemRole.FIELD_AGENT },
          ...(targetOrgId ? { organizationId: targetOrgId } : {}),
          ...(teamEmployeeFilter ? { id: { in: teamEmployeeFilter } } : {}),
        },
        orderBy: { firstName: 'asc' },
        select: {
          id: true,
          organizationId: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
        },
      }),
      this.prisma.customer.findMany({
        where: {
          deletedAt: null,
          ...(targetOrgId ? { organizationId: targetOrgId } : {}),
        },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          organizationId: true,
          name: true,
          city: true,
        },
      }),
    ]);

    return {
      organizations,
      teams,
      employees,
      customers,
    };
  }

  async getExecutiveOverview(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    const scope = await this.resolveScope(actor, query);
    const { window } = scope;

    const employeeWhere = this.buildEmployeeWhere(scope);
    const visitCurrWhere = this.buildVisitWhere(scope, window.startUtc, window.endUtc);
    const visitPrevWhere = this.buildVisitWhere(scope, window.prevStartUtc, window.prevEndUtc);
    const assignmentCurrWhere = this.buildAssignmentWhere(scope, window.startUtc, window.endUtc);
    const assignmentPrevWhere = this.buildAssignmentWhere(
      scope,
      window.prevStartUtc,
      window.prevEndUtc,
    );

    const [employees, currVisits, prevVisits, currAssignments, prevAssignments, allPendingAssignments, overdueAssignments, activityEvents] =
      await Promise.all([
        this.prisma.user.findMany({
          where: employeeWhere,
          select: { id: true, status: true, organizationId: true },
        }),
        this.prisma.visit.findMany({
          where: visitCurrWhere,
          select: {
            status: true,
            verificationStatus: true,
            createdAt: true,
            checkedOutAt: true,
          },
        }),
        this.prisma.visit.findMany({
          where: visitPrevWhere,
          select: {
            status: true,
            verificationStatus: true,
          },
        }),
        this.prisma.assignment.findMany({
          where: assignmentCurrWhere,
          select: { status: true, createdAt: true, completedAt: true },
        }),
        this.prisma.assignment.findMany({
          where: assignmentPrevWhere,
          select: { status: true },
        }),
        this.prisma.assignment.count({
          where: {
            ...this.buildAssignmentBaseWhere(scope),
            status: { in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS'] },
          },
        }),
        this.prisma.assignment.count({
          where: {
            ...this.buildAssignmentBaseWhere(scope),
            status: { in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS'] },
            dueAt: { lt: new Date() },
          },
        }),
        this.prisma.activityEvent.findMany({
          where: {
            ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
            ...(scope.scopedEmployeeIds ? { actorId: { in: scope.scopedEmployeeIds } } : {}),
            occurredAt: { gte: window.startUtc, lte: window.endUtc },
          },
          select: { occurredAt: true },
        }),
      ]);

    const fieldAgentScopeIds = scope.scopedEmployeeIds ?? employees.map((e) => e.id);
    const [currAttendance, prevAttendance] =
      fieldAgentScopeIds.length > 0
        ? await Promise.all([
            this.prisma.attendance.findMany({
              where: this.buildAttendanceWhere(
                { ...scope, scopedEmployeeIds: fieldAgentScopeIds },
                window.startDateOnly,
                window.endDateOnly,
              ),
              select: { userId: true, attendanceDate: true, status: true },
            }),
            this.prisma.attendance.findMany({
              where: this.buildAttendanceWhere(
                { ...scope, scopedEmployeeIds: fieldAgentScopeIds },
                window.prevStartDateOnly,
                window.prevEndDateOnly,
              ),
              select: { userId: true, attendanceDate: true, status: true },
            }),
          ])
        : [[], []];

    const totalEmployees = employees.length;
    const activeEmployees = employees.filter((e) => e.status === 'ACTIVE').length;

    const calcAttendanceRate = (rows: Array<{ status: string }>) => {
      if (rows.length === 0) return 0;
      const attended = rows.filter(
        (r) =>
          r.status === AttendanceStatus.PRESENT ||
          r.status === AttendanceStatus.LATE ||
          r.status === AttendanceStatus.HALF_DAY,
      ).length;
      return Math.round((attended / rows.length) * 1000) / 10;
    };

    const currAttendanceRate = calcAttendanceRate(currAttendance);
    const prevAttendanceRate =
      prevAttendance.length > 0 ? calcAttendanceRate(prevAttendance) : null;

    const currCompletedVisits = currVisits.filter(
      (v) => v.status === VisitStatus.CHECKED_OUT,
    ).length;
    const prevCompletedVisits = prevVisits.filter(
      (v) => v.status === VisitStatus.CHECKED_OUT,
    ).length;

    const calcVerificationRate = (
      rows: Array<{ status: string; verificationStatus: string }>,
    ): number | null => {
      const eligible = rows.filter(
        (v) => v.status === VisitStatus.CHECKED_IN || v.status === VisitStatus.CHECKED_OUT,
      );
      if (eligible.length === 0) return null;
      const verified = eligible.filter(
        (v) => v.verificationStatus === VisitVerificationStatus.VERIFIED,
      ).length;
      return Math.round((verified / eligible.length) * 1000) / 10;
    };

    const currVerificationEligible = currVisits.filter(
      (v) => v.status === VisitStatus.CHECKED_IN || v.status === VisitStatus.CHECKED_OUT,
    ).length;
    const currVerificationRateValue = calcVerificationRate(currVisits);
    const currVerificationRate = currVerificationRateValue ?? 0;
    const prevVerificationRate =
      prevVisits.length > 0 ? calcVerificationRate(prevVisits) : null;

    const calcAssignmentCompletionRate = (rows: Array<{ status: string }>): number | null => {
      const nonCancelled = rows.filter((a) => a.status !== AssignmentStatus.CANCELLED);
      if (nonCancelled.length === 0) return null;
      const done = nonCancelled.filter((a) => a.status === AssignmentStatus.COMPLETED).length;
      return Math.round((done / nonCancelled.length) * 1000) / 10;
    };

    const currAssignmentEligible = currAssignments.filter(
      (a) => a.status !== AssignmentStatus.CANCELLED,
    ).length;
    const currAssignmentRateValue = calcAssignmentCompletionRate(currAssignments);
    const currAssignmentRate = currAssignmentRateValue ?? 0;
    const prevAssignmentRate =
      prevAssignments.length > 0 ? calcAssignmentCompletionRate(prevAssignments) : null;

    // Daily trend buckets
    const trendMap = new Map(
      window.dayKeys.map((date) => [
        date,
        {
          date,
          present: 0,
          late: 0,
          absent: 0,
          halfDay: 0,
          completedVisits: 0,
          verifiedVisits: 0,
          completedAssignments: 0,
          activityEvents: 0,
        },
      ]),
    );

    for (const row of currAttendance) {
      const key = row.attendanceDate.toISOString().slice(0, 10);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      if (row.status === AttendanceStatus.PRESENT) bucket.present += 1;
      else if (row.status === AttendanceStatus.LATE) bucket.late += 1;
      else if (row.status === AttendanceStatus.ABSENT) bucket.absent += 1;
      else if (row.status === AttendanceStatus.HALF_DAY) bucket.halfDay += 1;
    }

    for (const visit of currVisits) {
      const key = formatDateKeyInTimezone(visit.createdAt, window.timezone);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      if (visit.status === VisitStatus.CHECKED_OUT) bucket.completedVisits += 1;
      if (visit.verificationStatus === VisitVerificationStatus.VERIFIED) {
        bucket.verifiedVisits += 1;
      }
    }

    for (const asn of currAssignments) {
      if (asn.status === AssignmentStatus.COMPLETED && asn.completedAt) {
        const key = formatDateKeyInTimezone(asn.completedAt, window.timezone);
        const bucket = trendMap.get(key);
        if (bucket) bucket.completedAssignments += 1;
      }
    }

    for (const ev of activityEvents) {
      const key = formatDateKeyInTimezone(ev.occurredAt, window.timezone);
      const bucket = trendMap.get(key);
      if (bucket) bucket.activityEvents += 1;
    }

    const verificationDistribution = [
      VisitVerificationStatus.VERIFIED,
      VisitVerificationStatus.PENDING,
      VisitVerificationStatus.FLAGGED,
      VisitVerificationStatus.REJECTED,
    ].map((status) => ({
      status,
      count: currVisits.filter((v) => v.verificationStatus === status).length,
    }));

    const comparisons =
      actor.role === SystemRole.SUPER_ADMIN && !scope.targetOrganizationId
        ? await this.buildOrganizationComparisons(scope)
        : await this.buildTeamComparisons(scope);

    return {
      period: {
        preset: window.preset,
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        prevStartDate: window.prevStartDateKey,
        prevEndDate: window.prevEndDateKey,
        timezone: window.timezone,
        timezoneScope: window.timezoneScope,
        dayCount: window.dayCount,
      },
      attendanceScope: 'FIELD_AGENT' as const,
      denominators: {
        attendanceRecorded: currAttendance.length,
        visitTotal: currVisits.length,
        visitEligibleForVerification: currVerificationEligible,
        assignmentTotal: currAssignments.length,
        assignmentEligible: currAssignmentEligible,
      },
      kpis: {
        totalEmployees: buildKpiComparison(totalEmployees, null),
        activeEmployees: buildKpiComparison(activeEmployees, null),
        attendanceRate: buildKpiComparison(
          currAttendanceRate,
          prevAttendanceRate,
          'percentage_points',
        ),
        completedVisits: buildKpiComparison(currCompletedVisits, prevCompletedVisits),
        visitVerificationRate: buildKpiComparison(
          currVerificationRate,
          prevVerificationRate,
          'percentage_points',
        ),
        assignmentCompletionRate: buildKpiComparison(
          currAssignmentRate,
          prevAssignmentRate,
          'percentage_points',
        ),
        pendingAssignments: buildKpiComparison(allPendingAssignments, null),
        overdueAssignments: buildKpiComparison(overdueAssignments, null),
      },
      trends: Array.from(trendMap.values()),
      verificationDistribution,
      comparisons,
    };
  }

  async getAttendanceAnalytics(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    const scope = await this.resolveScope(actor, query);
    const { window } = scope;

    const [employees, teamComparisons] = await Promise.all([
      this.prisma.user.findMany({
        where: this.buildEmployeeWhere(scope),
        orderBy: { firstName: 'asc' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
          teamMemberships: {
            select: {
              team: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.buildTeamComparisons(scope),
    ]);

    const fieldAgentIds = scope.scopedEmployeeIds ?? employees.map((e) => e.id);
    const records =
      fieldAgentIds.length > 0
        ? await this.prisma.attendance.findMany({
            where: this.buildAttendanceWhere(
              { ...scope, scopedEmployeeIds: fieldAgentIds },
              window.startDateOnly,
              window.endDateOnly,
            ),
            orderBy: { attendanceDate: 'asc' },
            select: {
              userId: true,
              attendanceDate: true,
              status: true,
              punchInAt: true,
              punchOutAt: true,
              totalMinutes: true,
            },
          })
        : [];

    const presentRecords = records.filter((r) => r.status === AttendanceStatus.PRESENT).length;
    const absentRecords = records.filter((r) => r.status === AttendanceStatus.ABSENT).length;
    const lateRecords = records.filter((r) => r.status === AttendanceStatus.LATE).length;
    const halfDayRecords = records.filter((r) => r.status === AttendanceStatus.HALF_DAY).length;
    const incompleteRecords = records.filter(
      (r) => r.punchInAt !== null && r.punchOutAt === null,
    ).length;

    const attendedRecords = presentRecords + lateRecords + halfDayRecords;
    const attendanceRate =
      records.length > 0 ? Math.round((attendedRecords / records.length) * 1000) / 10 : 0;
    const punctualityRate =
      attendedRecords > 0 ? Math.round((presentRecords / attendedRecords) * 1000) / 10 : 0;

    const durationRows = records.filter(
      (r) => r.totalMinutes !== null && r.totalMinutes !== undefined,
    );
    const avgWorkingMinutes =
      durationRows.length > 0
        ? Math.round(
            durationRows.reduce((acc, r) => acc + (r.totalMinutes ?? 0), 0) /
              durationRows.length,
          )
        : 0;

    const dailyMap = new Map(
      window.dayKeys.map((date) => [
        date,
        { date, present: 0, late: 0, absent: 0, halfDay: 0, totalRecorded: 0 },
      ]),
    );

    const byUser = new Map<
      string,
      {
        presentDays: number;
        absentDays: number;
        lateDays: number;
        halfDays: number;
        incompleteRecords: number;
        totalMinutesSum: number;
        durationCount: number;
        recordedDays: number;
      }
    >();

    for (const r of records) {
      const key = r.attendanceDate.toISOString().slice(0, 10);
      const day = dailyMap.get(key);
      if (day) {
        day.totalRecorded += 1;
        if (r.status === AttendanceStatus.PRESENT) day.present += 1;
        else if (r.status === AttendanceStatus.LATE) day.late += 1;
        else if (r.status === AttendanceStatus.ABSENT) day.absent += 1;
        else if (r.status === AttendanceStatus.HALF_DAY) day.halfDay += 1;
      }

      const uStat = byUser.get(r.userId) ?? {
        presentDays: 0,
        absentDays: 0,
        lateDays: 0,
        halfDays: 0,
        incompleteRecords: 0,
        totalMinutesSum: 0,
        durationCount: 0,
        recordedDays: 0,
      };
      uStat.recordedDays += 1;
      if (r.status === AttendanceStatus.PRESENT) uStat.presentDays += 1;
      else if (r.status === AttendanceStatus.LATE) uStat.lateDays += 1;
      else if (r.status === AttendanceStatus.ABSENT) uStat.absentDays += 1;
      else if (r.status === AttendanceStatus.HALF_DAY) uStat.halfDays += 1;
      if (r.punchInAt !== null && r.punchOutAt === null) uStat.incompleteRecords += 1;
      if (r.totalMinutes !== null && r.totalMinutes !== undefined) {
        uStat.totalMinutesSum += r.totalMinutes;
        uStat.durationCount += 1;
      }
      byUser.set(r.userId, uStat);
    }

    const employeeBreakdown = employees.map((emp) => {
      const st = byUser.get(emp.id) ?? {
        presentDays: 0,
        absentDays: 0,
        lateDays: 0,
        halfDays: 0,
        incompleteRecords: 0,
        totalMinutesSum: 0,
        durationCount: 0,
        recordedDays: 0,
      };
      const attended = st.presentDays + st.lateDays + st.halfDays;
      return {
        employeeId: emp.id,
        name: `${emp.firstName} ${emp.lastName}`,
        employeeCode: emp.employeeCode ?? '—',
        teamName: emp.teamMemberships[0]?.team.name ?? 'Unassigned',
        calendarDaysInRange: window.dayCount,
        recordedDays: st.recordedDays,
        missingDays: Math.max(0, window.dayCount - st.recordedDays),
        presentDays: st.presentDays,
        absentDays: st.absentDays,
        lateDays: st.lateDays,
        halfDays: st.halfDays,
        incompleteRecords: st.incompleteRecords,
        avgWorkingMinutes:
          st.durationCount > 0 ? Math.round(st.totalMinutesSum / st.durationCount) : 0,
        attendanceRate:
          st.recordedDays > 0 ? Math.round((attended / st.recordedDays) * 1000) / 10 : 0,
      };
    });

    return {
      period: {
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        timezone: window.timezone,
        dayCount: window.dayCount,
      },
      attendanceScope: 'FIELD_AGENT' as const,
      semanticsNote:
        'Field Agent attendance only (Team Leader self-attendance is excluded to preserve operational denominators). Missing attendance records are tracked separately from explicitly recorded ABSENT entries because holiday calendars and leave schedules are not yet configured.',
      metrics: {
        totalRecorded: records.length,
        presentRecords,
        absentRecords,
        lateRecords,
        halfDayRecords,
        incompleteRecords,
        attendanceRate,
        punctualityRate,
        avgWorkingMinutes,
      },
      dailyTrend: Array.from(dailyMap.values()),
      statusDistribution: [
        { status: AttendanceStatus.PRESENT, count: presentRecords },
        { status: AttendanceStatus.LATE, count: lateRecords },
        { status: AttendanceStatus.HALF_DAY, count: halfDayRecords },
        { status: AttendanceStatus.ABSENT, count: absentRecords },
      ],
      teamComparison: teamComparisons,
      employeeBreakdown,
    };
  }

  async getVisitAnalytics(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    const scope = await this.resolveScope(actor, query);
    const { window } = scope;

    const [visits, teamComparisons] = await Promise.all([
      this.prisma.visit.findMany({
        where: this.buildVisitWhere(scope, window.startUtc, window.endUtc),
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          status: true,
          verificationStatus: true,
          isWithinGeofence: true,
          distanceFromSiteM: true,
          checkInLat: true,
          checkInLng: true,
          checkedInAt: true,
          checkedOutAt: true,
          createdAt: true,
          agentId: true,
          customerId: true,
          agent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeCode: true,
              teamMemberships: { select: { team: { select: { name: true } } } },
            },
          },
          customer: {
            select: {
              id: true,
              name: true,
              city: true,
              latitude: true,
              longitude: true,
            },
          },
        },
      }),
      this.buildTeamComparisons(scope),
    ]);

    const totalVisits = visits.length;
    const scheduledVisits = visits.filter((v) => v.status === VisitStatus.SCHEDULED).length;
    const checkedInVisits = visits.filter((v) => v.status === VisitStatus.CHECKED_IN).length;
    const completedVisits = visits.filter((v) => v.status === VisitStatus.CHECKED_OUT).length;
    const missedVisits = visits.filter((v) => v.status === VisitStatus.MISSED).length;
    const cancelledVisits = visits.filter((v) => v.status === VisitStatus.CANCELLED).length;

    const verifiedVisits = visits.filter(
      (v) => v.verificationStatus === VisitVerificationStatus.VERIFIED,
    ).length;
    const flaggedVisits = visits.filter(
      (v) => v.verificationStatus === VisitVerificationStatus.FLAGGED,
    ).length;
    const rejectedVisits = visits.filter(
      (v) => v.verificationStatus === VisitVerificationStatus.REJECTED,
    ).length;
    const pendingVerification = visits.filter(
      (v) => v.verificationStatus === VisitVerificationStatus.PENDING,
    ).length;

    const geofenceEligible = visits.filter(
      (v) => v.status === VisitStatus.CHECKED_IN || v.status === VisitStatus.CHECKED_OUT,
    );
    const geofenceEvaluated = geofenceEligible.filter(
      (v) => v.distanceFromSiteM !== null && v.distanceFromSiteM !== undefined,
    );
    const withinGeofenceCount = geofenceEvaluated.filter((v) => v.isWithinGeofence).length;
    const geofenceOutsideCount = geofenceEvaluated.length - withinGeofenceCount;
    const geofenceNotEvaluatedCount = geofenceEligible.length - geofenceEvaluated.length;
    const geofenceNoCustomerCoordsCount = geofenceEligible.filter(
      (v) =>
        (v.distanceFromSiteM === null || v.distanceFromSiteM === undefined) &&
        v.checkInLat !== null &&
        v.checkInLng !== null &&
        (v.customer?.latitude === null || v.customer?.latitude === undefined),
    ).length;
    const geofenceNoCheckInCoordsCount = geofenceEligible.filter(
      (v) =>
        (v.distanceFromSiteM === null || v.distanceFromSiteM === undefined) &&
        (v.checkInLat === null || v.checkInLng === null),
    ).length;
    const geofenceComplianceRate =
      geofenceEvaluated.length > 0
        ? Math.round((withinGeofenceCount / geofenceEvaluated.length) * 1000) / 10
        : 0;

    const completedWithTimes = visits.filter(
      (v) => v.status === VisitStatus.CHECKED_OUT && v.checkedInAt && v.checkedOutAt,
    );
    const avgCompletedDurationMinutes =
      completedWithTimes.length > 0
        ? Math.round(
            completedWithTimes.reduce(
              (acc, v) =>
                acc + (v.checkedOutAt!.getTime() - v.checkedInAt!.getTime()) / 60000,
              0,
            ) / completedWithTimes.length,
          )
        : 0;

    const activeOutcomeDenominator = totalVisits - cancelledVisits;
    const visitCompletionRate =
      activeOutcomeDenominator > 0
        ? Math.round((completedVisits / activeOutcomeDenominator) * 1000) / 10
        : 0;
    const visitVerificationRate =
      geofenceEligible.length > 0
        ? Math.round((verifiedVisits / geofenceEligible.length) * 1000) / 10
        : 0;

    const dailyMap = new Map(
      window.dayKeys.map((date) => [
        date,
        { date, total: 0, completed: 0, verified: 0, flagged: 0 },
      ]),
    );

    const empMap = new Map<
      string,
      {
        employeeId: string;
        name: string;
        employeeCode: string;
        teamName: string;
        totalVisits: number;
        completedVisits: number;
        verifiedVisits: number;
        flaggedVisits: number;
        withinGeofence: number;
      }
    >();

    for (const v of visits) {
      const key = formatDateKeyInTimezone(v.createdAt, window.timezone);
      const day = dailyMap.get(key);
      if (day) {
        day.total += 1;
        if (v.status === VisitStatus.CHECKED_OUT) day.completed += 1;
        if (v.verificationStatus === VisitVerificationStatus.VERIFIED) day.verified += 1;
        if (v.verificationStatus === VisitVerificationStatus.FLAGGED) day.flagged += 1;
      }

      const row = empMap.get(v.agentId) ?? {
        employeeId: v.agentId,
        name: `${v.agent.firstName} ${v.agent.lastName}`,
        employeeCode: v.agent.employeeCode ?? '—',
        teamName: v.agent.teamMemberships[0]?.team.name ?? 'Unassigned',
        totalVisits: 0,
        completedVisits: 0,
        verifiedVisits: 0,
        flaggedVisits: 0,
        withinGeofence: 0,
      };
      row.totalVisits += 1;
      if (v.status === VisitStatus.CHECKED_OUT) row.completedVisits += 1;
      if (v.verificationStatus === VisitVerificationStatus.VERIFIED) row.verifiedVisits += 1;
      if (v.verificationStatus === VisitVerificationStatus.FLAGGED) row.flaggedVisits += 1;
      if (v.distanceFromSiteM !== null && v.distanceFromSiteM !== undefined && v.isWithinGeofence) {
        row.withinGeofence += 1;
      }
      empMap.set(v.agentId, row);
    }

    return {
      period: {
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        timezone: window.timezone,
      },
      metrics: {
        totalVisits,
        scheduledVisits,
        checkedInVisits,
        completedVisits,
        missedVisits,
        cancelledVisits,
        verifiedVisits,
        flaggedVisits,
        rejectedVisits,
        pendingVerification,
        withinGeofenceCount,
        geofenceOutsideCount,
        geofenceEvaluatedCount: geofenceEvaluated.length,
        geofenceNotEvaluatedCount,
        geofenceNoCustomerCoordsCount,
        geofenceNoCheckInCoordsCount,
        geofenceComplianceRate,
        avgCompletedDurationMinutes,
        visitCompletionRate,
        visitVerificationRate,
        activeOutcomeDenominator,
        verificationEligibleDenominator: geofenceEligible.length,
      },
      dailyTrend: Array.from(dailyMap.values()),
      statusDistribution: [
        { status: VisitStatus.SCHEDULED, count: scheduledVisits },
        { status: VisitStatus.CHECKED_IN, count: checkedInVisits },
        { status: VisitStatus.CHECKED_OUT, count: completedVisits },
        { status: VisitStatus.MISSED, count: missedVisits },
        { status: VisitStatus.CANCELLED, count: cancelledVisits },
      ],
      verificationDistribution: [
        { status: VisitVerificationStatus.VERIFIED, count: verifiedVisits },
        { status: VisitVerificationStatus.PENDING, count: pendingVerification },
        { status: VisitVerificationStatus.FLAGGED, count: flaggedVisits },
        { status: VisitVerificationStatus.REJECTED, count: rejectedVisits },
      ],
      teamComparison: teamComparisons,
      employeeBreakdown: Array.from(empMap.values()),
    };
  }

  async getAssignmentAnalytics(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    const scope = await this.resolveScope(actor, query);
    const { window } = scope;

    const [assignments, teamComparisons] = await Promise.all([
      this.prisma.assignment.findMany({
        where: this.buildAssignmentWhere(scope, window.startUtc, window.endUtc),
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          status: true,
          priority: true,
          dueAt: true,
          createdAt: true,
          completedAt: true,
          assigneeId: true,
          assignee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeCode: true,
              teamMemberships: { select: { team: { select: { name: true } } } },
            },
          },
          team: { select: { id: true, name: true } },
        },
      }),
      this.buildTeamComparisons(scope),
    ]);

    const now = new Date();
    const totalAssignments = assignments.length;
    const pendingCount = assignments.filter((a) => a.status === AssignmentStatus.PENDING).length;
    const assignedCount = assignments.filter((a) => a.status === AssignmentStatus.ASSIGNED).length;
    const inProgressCount = assignments.filter(
      (a) => a.status === AssignmentStatus.IN_PROGRESS,
    ).length;
    const completedCount = assignments.filter(
      (a) => a.status === AssignmentStatus.COMPLETED,
    ).length;
    const cancelledCount = assignments.filter(
      (a) => a.status === AssignmentStatus.CANCELLED,
    ).length;
    const overdueCount = assignments.filter(
      (a) =>
        a.dueAt !== null &&
        a.dueAt < now &&
        (a.status === AssignmentStatus.PENDING ||
          a.status === AssignmentStatus.ASSIGNED ||
          a.status === AssignmentStatus.IN_PROGRESS),
    ).length;

    const eligible = totalAssignments - cancelledCount;
    const completionRate =
      eligible > 0 ? Math.round((completedCount / eligible) * 1000) / 10 : 0;

    const completedWithTimes = assignments.filter(
      (a) => a.status === AssignmentStatus.COMPLETED && a.completedAt,
    );
    const avgCompletionHours =
      completedWithTimes.length > 0
        ? Math.round(
            (completedWithTimes.reduce(
              (acc, a) => acc + (a.completedAt!.getTime() - a.createdAt.getTime()) / 3600000,
              0,
            ) /
              completedWithTimes.length) *
              10,
          ) / 10
        : 0;

    const dailyMap = new Map(
      window.dayKeys.map((date) => [date, { date, created: 0, completed: 0 }]),
    );

    const empMap = new Map<
      string,
      {
        employeeId: string;
        name: string;
        employeeCode: string;
        teamName: string;
        total: number;
        completed: number;
        inProgress: number;
        overdue: number;
      }
    >();

    for (const a of assignments) {
      const cKey = formatDateKeyInTimezone(a.createdAt, window.timezone);
      const cDay = dailyMap.get(cKey);
      if (cDay) cDay.created += 1;

      if (a.status === AssignmentStatus.COMPLETED && a.completedAt) {
        const doneKey = formatDateKeyInTimezone(a.completedAt, window.timezone);
        const dDay = dailyMap.get(doneKey);
        if (dDay) dDay.completed += 1;
      }

      if (a.assignee) {
        const row = empMap.get(a.assignee.id) ?? {
          employeeId: a.assignee.id,
          name: `${a.assignee.firstName} ${a.assignee.lastName}`,
          employeeCode: a.assignee.employeeCode ?? '—',
          teamName:
            a.team?.name ?? a.assignee.teamMemberships[0]?.team.name ?? 'Unassigned',
          total: 0,
          completed: 0,
          inProgress: 0,
          overdue: 0,
        };
        row.total += 1;
        if (a.status === AssignmentStatus.COMPLETED) row.completed += 1;
        if (a.status === AssignmentStatus.IN_PROGRESS) row.inProgress += 1;
        if (
          a.dueAt &&
          a.dueAt < now &&
          a.status !== AssignmentStatus.COMPLETED &&
          a.status !== AssignmentStatus.CANCELLED
        ) {
          row.overdue += 1;
        }
        empMap.set(a.assignee.id, row);
      }
    }

    return {
      period: {
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        timezone: window.timezone,
      },
      metrics: {
        totalAssignments,
        pendingCount,
        assignedCount,
        inProgressCount,
        completedCount,
        cancelledCount,
        overdueCount,
        completionRate,
        avgCompletionHours,
      },
      dailyTrend: Array.from(dailyMap.values()),
      statusDistribution: [
        { status: AssignmentStatus.PENDING, count: pendingCount },
        { status: AssignmentStatus.ASSIGNED, count: assignedCount },
        { status: AssignmentStatus.IN_PROGRESS, count: inProgressCount },
        { status: AssignmentStatus.COMPLETED, count: completedCount },
        { status: AssignmentStatus.CANCELLED, count: cancelledCount },
      ],
      priorityDistribution: Object.values(AssignmentPriority).map((priority) => ({
        priority,
        count: assignments.filter((a) => a.priority === priority).length,
      })),
      teamComparison: teamComparisons,
      employeeBreakdown: Array.from(empMap.values()),
    };
  }

  async getWorkforcePerformance(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    const scope = await this.resolveScope(actor, query);
    const { window } = scope;

    const [employees, visitRows, assignmentRows, teamComparisons] =
      await Promise.all([
        this.prisma.user.findMany({
          where: this.buildEmployeeWhere(scope),
          orderBy: { firstName: 'asc' },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            status: true,
            teamMemberships: {
              select: {
                team: {
                  select: {
                    id: true,
                    name: true,
                    leader: { select: { id: true, firstName: true, lastName: true } },
                  },
                },
              },
            },
          },
        }),
        this.prisma.visit.findMany({
          where: this.buildVisitWhere(scope, window.startUtc, window.endUtc),
          select: {
            agentId: true,
            status: true,
            verificationStatus: true,
            checkedInAt: true,
            checkedOutAt: true,
          },
        }),
        this.prisma.assignment.findMany({
          where: this.buildAssignmentWhere(scope, window.startUtc, window.endUtc),
          select: { assigneeId: true, status: true },
        }),
        this.buildTeamComparisons(scope),
      ]);

    const workforceAgentIds = scope.scopedEmployeeIds ?? employees.map((e) => e.id);
    const attendanceRows =
      workforceAgentIds.length > 0
        ? await this.prisma.attendance.findMany({
            where: this.buildAttendanceWhere(
              { ...scope, scopedEmployeeIds: workforceAgentIds },
              window.startDateOnly,
              window.endDateOnly,
            ),
            select: { userId: true, status: true, totalMinutes: true },
          })
        : [];

    const employeeScorecards = employees.map((emp) => {
      const empAtt = attendanceRows.filter((a) => a.userId === emp.id);
      const empAttended = empAtt.filter(
        (a) =>
          a.status === AttendanceStatus.PRESENT ||
          a.status === AttendanceStatus.LATE ||
          a.status === AttendanceStatus.HALF_DAY,
      ).length;
      const attendanceRate =
        empAtt.length > 0 ? Math.round((empAttended / empAtt.length) * 1000) / 10 : 0;

      const empVisits = visitRows.filter((v) => v.agentId === emp.id);
      const completedVisits = empVisits.filter(
        (v) => v.status === VisitStatus.CHECKED_OUT,
      ).length;
      const empEligibleVisits = empVisits.filter(
        (v) => v.status === VisitStatus.CHECKED_IN || v.status === VisitStatus.CHECKED_OUT,
      );
      const verifiedVisits = empVisits.filter(
        (v) => v.verificationStatus === VisitVerificationStatus.VERIFIED,
      ).length;
      const visitWithDur = empVisits.filter(
        (v) => v.status === VisitStatus.CHECKED_OUT && v.checkedInAt && v.checkedOutAt,
      );
      const avgVisitMinutes =
        visitWithDur.length > 0
          ? Math.round(
              visitWithDur.reduce(
                (acc, v) =>
                  acc + (v.checkedOutAt!.getTime() - v.checkedInAt!.getTime()) / 60000,
                0,
              ) / visitWithDur.length,
            )
          : 0;

      const empAsn = assignmentRows.filter(
        (a) => a.assigneeId === emp.id && a.status !== AssignmentStatus.CANCELLED,
      );
      const completedAssignments = empAsn.filter(
        (a) => a.status === AssignmentStatus.COMPLETED,
      ).length;

      const team = emp.teamMemberships[0]?.team;
      return {
        employeeId: emp.id,
        name: `${emp.firstName} ${emp.lastName}`,
        employeeCode: emp.employeeCode ?? '—',
        status: emp.status,
        teamName: team?.name ?? 'Unassigned',
        teamLeaderName: team?.leader
          ? `${team.leader.firstName} ${team.leader.lastName}`
          : 'Unassigned',
        attendanceRate,
        totalVisits: empVisits.length,
        completedVisits,
        verifiedVisits,
        verificationRate:
          empEligibleVisits.length > 0
            ? Math.round((verifiedVisits / empEligibleVisits.length) * 1000) / 10
            : 0,
        avgVisitMinutes,
        totalAssignments: empAsn.length,
        completedAssignments,
        assignmentCompletionRate:
          empAsn.length > 0
            ? Math.round((completedAssignments / empAsn.length) * 1000) / 10
            : 0,
      };
    });

    return {
      period: {
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        timezone: window.timezone,
      },
      employeeScorecards,
      teamLeaderPerformance: teamComparisons,
    };
  }

  async getCustomerAnalytics(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    const scope = await this.resolveScope(actor, query);
    const { window } = scope;

    const [customers, visits, assignments] = await Promise.all([
      this.prisma.customer.findMany({
        where: {
          deletedAt: null,
          ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
          ...(scope.customerId ? { id: scope.customerId } : {}),
        },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          companyName: true,
          city: true,
          geofenceRadiusM: true,
        },
      }),
      this.prisma.visit.findMany({
        where: this.buildVisitWhere(scope, window.startUtc, window.endUtc),
        select: {
          customerId: true,
          status: true,
          verificationStatus: true,
          checkedInAt: true,
          createdAt: true,
        },
      }),
      this.prisma.assignment.findMany({
        where: this.buildAssignmentWhere(scope, window.startUtc, window.endUtc),
        select: {
          customerId: true,
          status: true,
        },
      }),
    ]);

    const customerBreakdown = customers.map((cust) => {
      const cVisits = visits.filter((v) => v.customerId === cust.id);
      const cAsn = assignments.filter(
        (a) => a.customerId === cust.id && a.status !== AssignmentStatus.CANCELLED,
      );
      const lastVisit = cVisits.reduce<Date | null>((latest, v) => {
        const dt = v.checkedInAt ?? v.createdAt;
        return !latest || dt > latest ? dt : latest;
      }, null);

      return {
        customerId: cust.id,
        name: cust.name,
        companyName: cust.companyName ?? '—',
        city: cust.city ?? '—',
        geofenceRadiusM: cust.geofenceRadiusM,
        totalVisits: cVisits.length,
        completedVisits: cVisits.filter((v) => v.status === VisitStatus.CHECKED_OUT).length,
        verifiedVisits: cVisits.filter(
          (v) => v.verificationStatus === VisitVerificationStatus.VERIFIED,
        ).length,
        totalAssignments: cAsn.length,
        completedAssignments: cAsn.filter((a) => a.status === AssignmentStatus.COMPLETED).length,
        lastVisitAt: lastVisit ? lastVisit.toISOString() : null,
      };
    });

    const engagedCustomers = customerBreakdown.filter(
      (c) => c.totalVisits > 0 || c.totalAssignments > 0,
    ).length;

    return {
      period: {
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        timezone: window.timezone,
      },
      metrics: {
        totalCustomers: customers.length,
        engagedCustomers,
        totalVisitsInPeriod: visits.length,
        totalAssignmentsInPeriod: assignments.length,
      },
      topCustomers: [...customerBreakdown]
        .sort((a, b) => b.totalVisits - a.totalVisits)
        .slice(0, 10),
      customerBreakdown,
    };
  }

  async getPlatformAnalytics(actor: AuthenticatedUser, query: AnalyticsQueryDto) {
    if (actor.role !== SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform analytics is restricted to Super Admin');
    }

    const window = resolveAnalyticsDateWindow({
      preset: query.preset,
      startDate: query.startDate,
      endDate: query.endDate,
      timezone: 'UTC',
      timezoneScope: 'PLATFORM_UTC',
    });

    const [orgs, users, teams] = await Promise.all([
      this.prisma.organization.findMany({
        where: {
          deletedAt: null,
          ...(query.organizationId ? { id: query.organizationId } : {}),
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          industry: true,
          timezone: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.prisma.user.findMany({
        where: {
          deletedAt: null,
          ...(query.organizationId ? { organizationId: query.organizationId } : {}),
        },
        orderBy: { createdAt: 'asc' },
        select: {
          organizationId: true,
          status: true,
          createdAt: true,
          role: { select: { systemRole: true } },
        },
      }),
      this.prisma.team.findMany({
        where: {
          deletedAt: null,
          ...(query.organizationId ? { organizationId: query.organizationId } : {}),
        },
        select: { organizationId: true },
      }),
    ]);

    const orgGrowthMap = new Map<string, number>();
    for (const o of orgs) {
      if (!o.createdAt) continue;
      const monthKey = new Date(o.createdAt).toISOString().slice(0, 7);
      orgGrowthMap.set(monthKey, (orgGrowthMap.get(monthKey) ?? 0) + 1);
    }

    let orgCumulative = 0;
    const organizationGrowth = Array.from(orgGrowthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, added]) => {
        orgCumulative += added;
        return { month, added, cumulative: orgCumulative };
      });

    const userGrowthMap = new Map<string, number>();
    for (const u of users) {
      if (!u.createdAt) continue;
      const monthKey = new Date(u.createdAt).toISOString().slice(0, 7);
      userGrowthMap.set(monthKey, (userGrowthMap.get(monthKey) ?? 0) + 1);
    }

    let userCumulative = 0;
    const userGrowth = Array.from(userGrowthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, added]) => {
        userCumulative += added;
        return { month, added, cumulative: userCumulative };
      });

    const superAdminsCount = users.filter((u) => u.role.systemRole === SystemRole.SUPER_ADMIN).length;
    const totalOrgAdmins = users.filter((u) => u.role.systemRole === SystemRole.ORGANIZATION_ADMIN).length;
    const totalTeamLeaders = users.filter((u) => u.role.systemRole === SystemRole.TEAM_LEADER).length;
    const totalEmployees = users.filter((u) => u.role.systemRole === SystemRole.FIELD_AGENT).length;

    const organizationSummaries = [...orgs]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((org) => {
        const orgUsers = users.filter((u) => u.organizationId === org.id);
        const orgTeamsCount = teams.filter((t) => t.organizationId === org.id).length;
        return {
          id: org.id,
          name: org.name,
          slug: org.slug ?? '',
          industry: org.industry ?? '',
          timezone: org.timezone ?? 'UTC',
          isActive: org.isActive,
          createdAt: org.createdAt ? new Date(org.createdAt).toISOString() : '',
          orgAdminsCount: orgUsers.filter(
            (u) => u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
          ).length,
          teamLeadersCount: orgUsers.filter((u) => u.role.systemRole === SystemRole.TEAM_LEADER)
            .length,
          employeesCount: orgUsers.filter((u) => u.role.systemRole === SystemRole.FIELD_AGENT)
            .length,
          teamsCount: orgTeamsCount,
        };
      });

    return {
      period: {
        startDate: window.startDateKey,
        endDate: window.endDateKey,
        timezone: window.timezone,
        timezoneScope: window.timezoneScope,
      },
      summary: {
        totalOrganizations: orgs.length,
        activeOrganizations: orgs.filter((o) => o.isActive).length,
        suspendedOrganizations: orgs.filter((o) => !o.isActive).length,
        totalUsers: users.length,
        totalSuperAdmins: superAdminsCount,
        totalOrgAdmins,
        totalTeamLeaders,
        totalEmployees,
        totalTeams: teams.length,
      },
      organizationGrowth,
      userGrowth,
      roleDistribution: [
        { role: 'Organization Admins', count: totalOrgAdmins },
        { role: 'Team Leaders', count: totalTeamLeaders },
        { role: 'Field Employees', count: totalEmployees },
        { role: 'Super Admins', count: superAdminsCount },
      ],
      organizationSummaries,
    };
  }

  async exportReportCsv(
    actor: AuthenticatedUser,
    section: AnalyticsExportSection,
    query: AnalyticsQueryDto,
  ): Promise<{ filename: string; csv: string }> {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot export operational analytics reports');
    }
    let headers: string[] = [];
    let rows: Array<Array<string | number | null>> = [];

    switch (section) {
      case 'attendance': {
        const data = await this.getAttendanceAnalytics(actor, query);
        headers = [
          'Employee',
          'Code',
          'Team',
          'Recorded Days',
          'Missing Days',
          'Present',
          'Late',
          'Half Day',
          'Absent',
          'Avg Minutes',
          'Attendance Rate (%)',
        ];
        rows = data.employeeBreakdown.map((r) => [
          r.name,
          r.employeeCode,
          r.teamName,
          r.recordedDays,
          r.missingDays,
          r.presentDays,
          r.lateDays,
          r.halfDays,
          r.absentDays,
          r.avgWorkingMinutes,
          r.attendanceRate,
        ]);
        break;
      }
      case 'visits': {
        const data = await this.getVisitAnalytics(actor, query);
        headers = [
          'Employee',
          'Code',
          'Team',
          'Total Visits',
          'Completed',
          'Verified',
          'Flagged',
          'Within Geofence',
        ];
        rows = data.employeeBreakdown.map((r) => [
          r.name,
          r.employeeCode,
          r.teamName,
          r.totalVisits,
          r.completedVisits,
          r.verifiedVisits,
          r.flaggedVisits,
          r.withinGeofence,
        ]);
        break;
      }
      case 'assignments': {
        const data = await this.getAssignmentAnalytics(actor, query);
        headers = ['Employee', 'Code', 'Team', 'Total', 'Completed', 'In Progress', 'Overdue'];
        rows = data.employeeBreakdown.map((r) => [
          r.name,
          r.employeeCode,
          r.teamName,
          r.total,
          r.completed,
          r.inProgress,
          r.overdue,
        ]);
        break;
      }
      case 'workforce': {
        const data = await this.getWorkforcePerformance(actor, query);
        headers = [
          'Employee',
          'Code',
          'Team',
          'Team Leader',
          'Attendance Rate (%)',
          'Completed Visits',
          'Verification Rate (%)',
          'Completed Assignments',
          'Assignment Rate (%)',
        ];
        rows = data.employeeScorecards.map((r) => [
          r.name,
          r.employeeCode,
          r.teamName,
          r.teamLeaderName,
          r.attendanceRate,
          r.completedVisits,
          r.verificationRate,
          r.completedAssignments,
          r.assignmentCompletionRate,
        ]);
        break;
      }
      case 'customers': {
        const data = await this.getCustomerAnalytics(actor, query);
        headers = [
          'Customer',
          'Company',
          'City',
          'Geofence (m)',
          'Total Visits',
          'Completed Visits',
          'Verified Visits',
          'Total Assignments',
          'Completed Assignments',
        ];
        rows = data.customerBreakdown.map((r) => [
          r.name,
          r.companyName,
          r.city,
          r.geofenceRadiusM,
          r.totalVisits,
          r.completedVisits,
          r.verifiedVisits,
          r.totalAssignments,
          r.completedAssignments,
        ]);
        break;
      }
      case 'platform': {
        throw new ForbiddenException(
          'Platform owners cannot export tenant operational CSV datasets via /analytics/export',
        );
      }
    }

    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => this.escapeCsvCell(cell)).join(','))
      .join('\n');

    return {
      filename: `tracemind-${section}-analytics-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    };
  }

  private escapeCsvCell(value: string | number | null | undefined): string {
    const raw = value === null || value === undefined ? '' : String(value);
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replaceAll('"', '""')}"`;
  }

  private async resolveScope(
    actor: AuthenticatedUser,
    query: AnalyticsQueryDto,
  ): Promise<ResolvedAnalyticsScope> {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization operational analytics');
    }

    if (query.organizationId && query.organizationId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization analytics access is denied');
    }

    const targetOrganizationId = this.scopeService.requireOrganizationId(actor);

    let scopedTeamIds: string[] | undefined;
    let scopedEmployeeIds: string[] | undefined;

    if (actor.role === SystemRole.TEAM_LEADER) {
      const tlScope = await this.scopeService.getTeamLeaderScope(actor);
      if (query.teamId && !tlScope.teamIds.includes(query.teamId)) {
        throw new ForbiddenException('You can only query analytics for your own team(s)');
      }
      if (query.employeeId && !tlScope.employeeIds.includes(query.employeeId)) {
        throw new ForbiddenException(
          'You can only query analytics for employees in your assigned team',
        );
      }

      if (query.teamId) {
        const members = await this.prisma.teamMember.findMany({
          where: {
            teamId: query.teamId,
            organizationId: targetOrganizationId,
            user: { deletedAt: null, role: { systemRole: SystemRole.FIELD_AGENT } },
          },
          select: { userId: true },
        });
        const memberIds = members.map((m) => m.userId);
        scopedTeamIds = [query.teamId];
        scopedEmployeeIds = query.employeeId
          ? memberIds.filter((id) => id === query.employeeId)
          : memberIds;
      } else {
        scopedTeamIds = tlScope.teamIds;
        scopedEmployeeIds = query.employeeId ? [query.employeeId] : tlScope.employeeIds;
      }
    } else if (query.teamId) {
      const team = await this.prisma.team.findFirst({
        where: {
          id: query.teamId,
          deletedAt: null,
          ...(targetOrganizationId ? { organizationId: targetOrganizationId } : {}),
        },
        select: { id: true },
      });
      if (!team) {
        throw new BadRequestException('Selected team does not exist in target organization');
      }
      const members = await this.prisma.teamMember.findMany({
        where: {
          teamId: query.teamId,
          ...(targetOrganizationId ? { organizationId: targetOrganizationId } : {}),
          user: { deletedAt: null, role: { systemRole: SystemRole.FIELD_AGENT } },
        },
        select: { userId: true },
      });
      const memberIds = members.map((m) => m.userId);
      if (query.employeeId && !memberIds.includes(query.employeeId)) {
        throw new BadRequestException('Selected employee does not belong to the selected team');
      }
      scopedTeamIds = [query.teamId];
      scopedEmployeeIds = query.employeeId ? [query.employeeId] : memberIds;
    } else if (query.employeeId) {
      const emp = await this.prisma.user.findFirst({
        where: {
          id: query.employeeId,
          deletedAt: null,
          ...(targetOrganizationId ? { organizationId: targetOrganizationId } : {}),
        },
        select: { id: true },
      });
      if (!emp) {
        throw new BadRequestException('Selected employee does not exist in target organization');
      }
      scopedEmployeeIds = [query.employeeId];
    }

    if (query.customerId) {
      const cust = await this.prisma.customer.findFirst({
        where: {
          id: query.customerId,
          deletedAt: null,
          ...(targetOrganizationId ? { organizationId: targetOrganizationId } : {}),
        },
        select: { id: true },
      });
      if (!cust) {
        throw new BadRequestException('Selected customer does not exist in target organization');
      }
    }

    let timezone = 'UTC';
    let timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC' = 'PLATFORM_UTC';
    if (targetOrganizationId) {
      const org = await this.prisma.organization.findFirst({
        where: { id: targetOrganizationId, deletedAt: null },
        select: { timezone: true },
      });
      timezone = org?.timezone ?? 'UTC';
      timezoneScope = 'ORGANIZATION';
    }

    const window = resolveAnalyticsDateWindow({
      preset: query.preset,
      startDate: query.startDate,
      endDate: query.endDate,
      timezone,
      timezoneScope,
    });

    return {
      targetOrganizationId,
      scopedTeamIds,
      scopedEmployeeIds,
      customerId: query.customerId,
      window,
    };
  }

  private buildEmployeeWhere(scope: ResolvedAnalyticsScope) {
    return {
      deletedAt: null,
      role: { systemRole: SystemRole.FIELD_AGENT },
      ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
      ...(scope.scopedEmployeeIds !== undefined ? { id: { in: scope.scopedEmployeeIds } } : {}),
    };
  }

  private buildAttendanceWhere(
    scope: ResolvedAnalyticsScope,
    startDateOnly: Date,
    endDateOnly: Date,
  ) {
    return {
      ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
      ...(scope.scopedEmployeeIds !== undefined
        ? { userId: { in: scope.scopedEmployeeIds } }
        : {}),
      attendanceDate: { gte: startDateOnly, lte: endDateOnly },
    };
  }

  private buildVisitWhere(scope: ResolvedAnalyticsScope, startUtc: Date, endUtc: Date) {
    return {
      deletedAt: null,
      ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
      ...(scope.scopedEmployeeIds !== undefined
        ? { agentId: { in: scope.scopedEmployeeIds } }
        : {}),
      ...(scope.customerId ? { customerId: scope.customerId } : {}),
      createdAt: { gte: startUtc, lte: endUtc },
    };
  }

  private buildAssignmentBaseWhere(scope: ResolvedAnalyticsScope) {
    return {
      deletedAt: null,
      ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
      ...(scope.customerId ? { customerId: scope.customerId } : {}),
      ...(scope.scopedEmployeeIds !== undefined
        ? scope.scopedTeamIds !== undefined
          ? {
              OR: [
                { teamId: { in: scope.scopedTeamIds } },
                { assigneeId: { in: scope.scopedEmployeeIds } },
              ],
            }
          : { assigneeId: { in: scope.scopedEmployeeIds } }
        : {}),
    };
  }

  private buildAssignmentWhere(scope: ResolvedAnalyticsScope, startUtc: Date, endUtc: Date) {
    return {
      ...this.buildAssignmentBaseWhere(scope),
      createdAt: { gte: startUtc, lte: endUtc },
    };
  }

  private async buildTeamComparisons(scope: ResolvedAnalyticsScope) {
    const { window } = scope;
    const teams = await this.prisma.team.findMany({
      where: {
        deletedAt: null,
        ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
        ...(scope.scopedTeamIds ? { id: { in: scope.scopedTeamIds } } : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        region: true,
        leader: { select: { id: true, firstName: true, lastName: true } },
        members: {
          where: { user: { deletedAt: null, role: { systemRole: SystemRole.FIELD_AGENT } } },
          select: { userId: true },
        },
      },
    });

    if (teams.length === 0) return [];

    const allMemberIds = Array.from(
      new Set(teams.flatMap((t) => t.members.map((m) => m.userId))),
    );

    const [attendanceRows, visitRows, assignmentRows] = await Promise.all([
      this.prisma.attendance.findMany({
        where: {
          ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
          userId: { in: allMemberIds },
          attendanceDate: { gte: window.startDateOnly, lte: window.endDateOnly },
        },
        select: { userId: true, status: true },
      }),
      this.prisma.visit.findMany({
        where: {
          deletedAt: null,
          ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
          agentId: { in: allMemberIds },
          createdAt: { gte: window.startUtc, lte: window.endUtc },
        },
        select: { agentId: true, status: true, verificationStatus: true },
      }),
      this.prisma.assignment.findMany({
        where: {
          deletedAt: null,
          ...(scope.targetOrganizationId ? { organizationId: scope.targetOrganizationId } : {}),
          OR: [{ teamId: { in: teams.map((t) => t.id) } }, { assigneeId: { in: allMemberIds } }],
          createdAt: { gte: window.startUtc, lte: window.endUtc },
        },
        select: { teamId: true, assigneeId: true, status: true },
      }),
    ]);

    return teams.map((team) => {
      const memberSet = new Set(team.members.map((m) => m.userId));
      const tAtt = attendanceRows.filter((a) => memberSet.has(a.userId));
      const tAttended = tAtt.filter(
        (a) =>
          a.status === AttendanceStatus.PRESENT ||
          a.status === AttendanceStatus.LATE ||
          a.status === AttendanceStatus.HALF_DAY,
      ).length;

      const tVisits = visitRows.filter((v) => memberSet.has(v.agentId));
      const tCompletedVisits = tVisits.filter(
        (v) => v.status === VisitStatus.CHECKED_OUT,
      ).length;
      const tEligibleVisits = tVisits.filter(
        (v) => v.status === VisitStatus.CHECKED_IN || v.status === VisitStatus.CHECKED_OUT,
      );
      const tVerifiedVisits = tVisits.filter(
        (v) => v.verificationStatus === VisitVerificationStatus.VERIFIED,
      ).length;

      const tAsn = assignmentRows.filter(
        (a) =>
          (a.teamId === team.id || (a.assigneeId && memberSet.has(a.assigneeId))) &&
          a.status !== AssignmentStatus.CANCELLED,
      );
      const tCompletedAsn = tAsn.filter((a) => a.status === AssignmentStatus.COMPLETED).length;

      return {
        id: team.id,
        name: team.name,
        region: team.region ?? '—',
        leaderName: team.leader
          ? `${team.leader.firstName} ${team.leader.lastName}`
          : 'Unassigned',
        employeesCount: memberSet.size,
        attendanceRate:
          tAtt.length > 0 ? Math.round((tAttended / tAtt.length) * 1000) / 10 : 0,
        completedVisits: tCompletedVisits,
        visitVerificationRate:
          tEligibleVisits.length > 0
            ? Math.round((tVerifiedVisits / tEligibleVisits.length) * 1000) / 10
            : 0,
        assignmentCompletionRate:
          tAsn.length > 0 ? Math.round((tCompletedAsn / tAsn.length) * 1000) / 10 : 0,
      };
    });
  }

  private async buildOrganizationComparisons(scope: ResolvedAnalyticsScope) {
    const { window } = scope;
    const orgs = await this.prisma.organization.findMany({
      where: {
        deletedAt: null,
        ...(scope.targetOrganizationId ? { id: scope.targetOrganizationId } : {}),
      },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true, isActive: true, industry: true },
    });

    const [users, attendanceRows, visitRows, assignmentRows] = await Promise.all([
      this.prisma.user.findMany({
        where: { deletedAt: null },
        select: { id: true, organizationId: true, role: { select: { systemRole: true } } },
      }),
      this.prisma.attendance.findMany({
        where: { attendanceDate: { gte: window.startDateOnly, lte: window.endDateOnly } },
        select: { userId: true, organizationId: true, status: true },
      }),
      this.prisma.visit.findMany({
        where: { deletedAt: null, createdAt: { gte: window.startUtc, lte: window.endUtc } },
        select: { organizationId: true, status: true, verificationStatus: true },
      }),
      this.prisma.assignment.findMany({
        where: { deletedAt: null, createdAt: { gte: window.startUtc, lte: window.endUtc } },
        select: { organizationId: true, status: true },
      }),
    ]);

    return orgs.map((org) => {
      const orgUsers = users.filter((u) => u.organizationId === org.id);
      const teamLeadersCount = orgUsers.filter(
        (u) => u.role.systemRole === SystemRole.TEAM_LEADER,
      ).length;
      const fieldAgentIdSet = new Set(
        orgUsers
          .filter((u) => u.role.systemRole === SystemRole.FIELD_AGENT)
          .map((u) => u.id),
      );
      const employeesCount = fieldAgentIdSet.size;

      const orgAtt = attendanceRows.filter(
        (a) => a.organizationId === org.id && fieldAgentIdSet.has(a.userId),
      );
      const orgAttended = orgAtt.filter(
        (a) =>
          a.status === AttendanceStatus.PRESENT ||
          a.status === AttendanceStatus.LATE ||
          a.status === AttendanceStatus.HALF_DAY,
      ).length;

      const orgVisits = visitRows.filter((v) => v.organizationId === org.id);
      const completedVisits = orgVisits.filter(
        (v) => v.status === VisitStatus.CHECKED_OUT,
      ).length;
      const verifiedVisits = orgVisits.filter(
        (v) => v.verificationStatus === VisitVerificationStatus.VERIFIED,
      ).length;

      const orgAsn = assignmentRows.filter(
        (a) => a.organizationId === org.id && a.status !== AssignmentStatus.CANCELLED,
      );
      const completedAsn = orgAsn.filter((a) => a.status === AssignmentStatus.COMPLETED).length;

      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        industry: org.industry,
        isActive: org.isActive,
        teamLeadersCount,
        employeesCount,
        attendanceRate:
          orgAtt.length > 0 ? Math.round((orgAttended / orgAtt.length) * 1000) / 10 : 0,
        completedVisits,
        visitVerificationRate:
          orgVisits.length > 0
            ? Math.round((verifiedVisits / orgVisits.length) * 1000) / 10
            : 0,
        assignmentCompletionRate:
          orgAsn.length > 0 ? Math.round((completedAsn / orgAsn.length) * 1000) / 10 : 0,
      };
    });
  }
}
