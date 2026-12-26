'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GitBranch,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { DashboardSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { ApiClientError } from '@/lib/api-client';
import { formatCount, formatPercentage } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  analyticsService,
  type WorkforceAnalyticsResponse,
} from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { operationsService } from '@/services/operations.service';
import { DashboardHeader } from './dashboard-header';
import {
  DEFAULT_DASHBOARD_DATE_STATE,
  getPresetLabel,
  isCustomDateRangeValid,
  toAnalyticsFilters,
  type DashboardDateState,
} from './dashboard-types';
import { MyAttendanceCard } from './my-attendance-card';
import {
  DashboardTrendChart,
  OperationalStatusCard,
  QuickActionsCard,
  RecentActivityCard,
  StoredIntelligenceCard,
} from './dashboard-widgets';

export function TeamLeaderDashboard() {
  const { user } = useAuth();
  const [dateState, setDateState] = React.useState<DashboardDateState>(DEFAULT_DASHBOARD_DATE_STATE);
  const filters = React.useMemo(() => toAnalyticsFilters(dateState), [dateState]);
  const validRange = isCustomDateRangeValid(dateState);
  const rangeKey = `${dateState.preset}:${dateState.startDate}:${dateState.endDate}`;

  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'team-live-overview', user?.id, user?.role, user?.organizationId],
    queryFn: () => operationsService.getOverviewMetrics(),
    enabled: Boolean(user),
  });

  const executiveQuery = useQuery({
    queryKey: [
      'dashboard',
      'executive-overview',
      user?.id,
      user?.role,
      user?.organizationId,
      rangeKey,
    ],
    queryFn: () => analyticsService.getExecutiveOverview(filters),
    enabled: Boolean(user) && validRange,
  });

  const todayAttendanceQuery = useQuery({
    queryKey: ['dashboard', 'team-today-attendance', user?.id, user?.role, user?.organizationId],
    queryFn: () =>
      analyticsService.getAttendanceAnalytics({
        preset: 'today',
        startDate: '',
        endDate: '',
        organizationId: '',
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
    enabled: Boolean(user),
  });

  const visitsQuery = useQuery({
    queryKey: ['dashboard', 'visits', user?.id, user?.role, user?.organizationId, rangeKey],
    queryFn: () => analyticsService.getVisitAnalytics(filters),
    enabled: Boolean(user) && validRange,
  });

  const assignmentsQuery = useQuery({
    queryKey: ['dashboard', 'assignments', user?.id, user?.role, user?.organizationId, rangeKey],
    queryFn: () => analyticsService.getAssignmentAnalytics(filters),
    enabled: Boolean(user) && validRange,
  });

  const workforceQuery = useQuery({
    queryKey: ['dashboard', 'workforce', user?.id, user?.role, user?.organizationId, rangeKey],
    queryFn: () => analyticsService.getWorkforcePerformance(filters),
    enabled: Boolean(user) && validRange,
  });

  const activityQuery = useQuery({
    queryKey: ['dashboard', 'activity', user?.id, user?.role, user?.organizationId],
    queryFn: () => analyticsService.getRecentActivity(8),
    enabled: Boolean(user),
  });

  const anomaliesQuery = useQuery({
    queryKey: ['dashboard', 'anomalies-overview', user?.id, user?.role, user?.organizationId],
    queryFn: () => intelligenceService.getAnomaliesOverview({ days: 30 }),
    enabled: Boolean(user),
  });

  const recommendationsQuery = useQuery({
    queryKey: ['dashboard', 'recommendations-overview', user?.id, user?.role, user?.organizationId],
    queryFn: () => intelligenceService.getRecommendationsOverview(),
    enabled: Boolean(user),
  });

  const briefingsQuery = useQuery({
    queryKey: ['dashboard', 'briefings-latest', user?.id, user?.role, user?.organizationId],
    queryFn: () => intelligenceService.listBriefings({ limit: 1, generationStatus: 'COMPLETED' }),
    enabled: Boolean(user),
  });

  const initialLoading =
    (overviewQuery.isLoading && !overviewQuery.data) ||
    (executiveQuery.isLoading && !executiveQuery.data);

  if (initialLoading) {
    return <DashboardSkeleton role={user?.role} />;
  }

  if (overviewQuery.isError && executiveQuery.isError) {
    const message =
      executiveQuery.error instanceof ApiClientError
        ? executiveQuery.error.message
        : 'Unable to load team operational metrics.';
    return (
      <ErrorState
        description={message}
        onRetry={() => {
          void overviewQuery.refetch();
          void executiveQuery.refetch();
        }}
      />
    );
  }

  const live = overviewQuery.data;
  const executive = executiveQuery.data;
  const todayAtt = todayAttendanceQuery.data;
  const visits = visitsQuery.data;
  const assignments = assignmentsQuery.data;
  const workforce = workforceQuery.data;

  const presetLabel = getPresetLabel(dateState.preset);
  const periodSummary = executive
    ? `${executive.period.startDate} to ${executive.period.endDate}`
    : undefined;

  const teamMembersCount = live?.totalEmployees ?? executive?.kpis.totalEmployees.current ?? 0;
  const presentTodayCount = todayAtt
    ? todayAtt.metrics.presentRecords +
      todayAtt.metrics.lateRecords +
      todayAtt.metrics.halfDayRecords
    : null;
  const unrecordedToday =
    todayAtt && teamMembersCount >= todayAtt.metrics.totalRecorded
      ? teamMembersCount - todayAtt.metrics.totalRecorded
      : null;

  const isRefreshing =
    overviewQuery.isFetching ||
    executiveQuery.isFetching ||
    todayAttendanceQuery.isFetching ||
    visitsQuery.isFetching ||
    assignmentsQuery.isFetching;

  const employeeColumns: DataTableColumn<WorkforceAnalyticsResponse['employeeScorecards'][number]>[] =
    [
      {
        key: 'employee',
        header: 'Team Member',
        render: (row) => (
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{row.name}</p>
            <p className="truncate font-mono text-xs text-muted">{row.employeeCode || '—'}</p>
          </div>
        ),
      },
      {
        key: 'attendanceRate',
        header: 'Attendance %',
        align: 'right',
        render: (row) => formatPercentage(row.attendanceRate),
      },
      {
        key: 'assignments',
        header: 'Tasks (Done)',
        align: 'right',
        render: (row) =>
          `${formatCount(row.completedAssignments)} / ${formatCount(row.totalAssignments)}`,
      },
      {
        key: 'completedVisits',
        header: 'Visits (Verif.)',
        align: 'right',
        render: (row) =>
          `${formatCount(row.completedVisits)} (${formatPercentage(row.verificationRate)})`,
      },
    ];

  return (
    <div className="space-y-6">
      <DashboardHeader
        title="Team Overview"
        subtitle={`Assigned field team operations within ${user?.organization?.name ?? 'your organization'}`}
        scopeBadge="Team Scope"
        timezoneLabel={executive?.period.timezone ?? user?.organization?.timezone ?? 'UTC'}
        periodSummary={periodSummary}
        dateState={dateState}
        onDateStateChange={setDateState}
        primaryAction={{ label: 'Inspect Team Visits', href: '/visits' }}
        isFetching={isRefreshing}
        onRefresh={() => {
          void overviewQuery.refetch();
          void executiveQuery.refetch();
          void todayAttendanceQuery.refetch();
          void visitsQuery.refetch();
          void assignmentsQuery.refetch();
          void workforceQuery.refetch();
          void activityQuery.refetch();
        }}
      />

      {todayAttendanceQuery.isError || visitsQuery.isError || assignmentsQuery.isError ? (
        <InlineErrorBanner
          message="Some team operational panels failed to update. Authorized overview metrics remain available."
          onRetry={() => {
            void todayAttendanceQuery.refetch();
            void visitsQuery.refetch();
            void assignmentsQuery.refetch();
          }}
        />
      ) : null}

      <section aria-label="My personal attendance">
        <MyAttendanceCard />
      </section>

      <section aria-label="Team key performance indicators">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiStatCard
            label="Assigned Team Members"
            value={live ? live.totalEmployees : (executive?.kpis.totalEmployees.current ?? null)}
            icon={Users}
            periodLabel="Current team"
            hint={
              live
                ? `Across ${formatCount(live.assignedTeamsCount ?? 0)} led team(s)`
                : 'Assigned roster'
            }
            definition="Field employees actively assigned to your team(s)."
          />
          <KpiStatCard
            label="Employees Present Today"
            value={presentTodayCount}
            icon={CalendarCheck}
            periodLabel="Today"
            hint={
              todayAtt
                ? `${formatCount(todayAtt.metrics.lateRecords)} late · ${formatCount(todayAtt.metrics.absentRecords)} explicit absent`
                : 'Daily attendance'
            }
            definition="Team employees with Present, Late, or Half-Day attendance recorded today."
            isLoading={todayAttendanceQuery.isLoading && !todayAtt}
            isUnavailable={todayAttendanceQuery.isError}
          />
          <KpiStatCard
            label="Team Today's Visits"
            value={live ? live.todaysVisits : null}
            icon={MapPin}
            periodLabel="Today"
            hint={
              live
                ? `${formatCount(live.pendingVisits)} pending review overall`
                : 'Daily check-ins'
            }
            definition="Customer visits initiated by your assigned team members today."
            isUnavailable={overviewQuery.isError}
          />
          <KpiStatCard
            label="Pending Assignments"
            comparison={executive?.kpis.pendingAssignments}
            icon={Clock}
            periodLabel="Current backlog"
            hint={
              executive
                ? `${formatCount(executive.kpis.overdueAssignments.current)} overdue right now`
                : 'Active queue'
            }
            definition="Open Pending, Assigned, and In-Progress tasks assigned to your team."
          />
          <KpiStatCard
            label="Completed Visits"
            comparison={executive?.kpis.completedVisits}
            icon={ClipboardCheck}
            periodLabel={presetLabel}
            definition="Completed (checked-out) customer visits by your team in the selected reporting window."
          />
          <KpiStatCard
            label="Team Attendance Rate"
            comparison={executive?.kpis.attendanceRate}
            suffix="%"
            icon={CheckCircle2}
            periodLabel={presetLabel}
            definition="Recorded Present, Late, and Half-Day entries out of total team attendance entries in window."
          />
        </div>
      </section>

      <section aria-label="Daily attendance, team visits, and team assignments" className="grid gap-6 lg:grid-cols-3">
        <OperationalStatusCard
          title="Daily Attendance (Today)"
          description="Live status snapshot for your assigned team"
          icon={CalendarCheck}
          action={{ label: 'Team Attendance', href: '/attendance' }}
          isLoading={todayAttendanceQuery.isLoading && !todayAtt}
          isError={todayAttendanceQuery.isError}
          onRetry={() => void todayAttendanceQuery.refetch()}
          rows={[
            {
              label: 'Present Today',
              value: todayAtt ? todayAtt.metrics.presentRecords : null,
              badgeTone: 'success',
            },
            {
              label: 'Late Arrivals',
              value: todayAtt ? todayAtt.metrics.lateRecords : null,
              badgeTone: 'warning',
            },
            {
              label: 'Explicit Absent',
              value: todayAtt ? todayAtt.metrics.absentRecords : null,
              badgeTone: 'danger',
            },
            {
              label: 'Missing Punch-out',
              value: todayAtt ? todayAtt.metrics.incompleteRecords : null,
              badgeTone: 'warning',
            },
            {
              label: 'No Record Yet Today',
              value: unrecordedToday,
              badgeTone: 'neutral',
              hint: 'Not classified as absent',
            },
          ]}
        />

        <OperationalStatusCard
          title="Team Visit Overview"
          description={`${presetLabel} visit lifecycle and verification`}
          icon={MapPin}
          action={{ label: 'Review Visits', href: '/visits' }}
          isLoading={visitsQuery.isLoading && !visits}
          isError={visitsQuery.isError}
          onRetry={() => void visitsQuery.refetch()}
          rows={[
            {
              label: 'Scheduled',
              value: visits ? visits.metrics.scheduledVisits : null,
              badgeTone: 'neutral',
            },
            {
              label: 'Completed',
              value: visits ? visits.metrics.completedVisits : null,
              badgeTone: 'success',
            },
            {
              label: 'Pending Verification',
              value: visits ? visits.metrics.pendingVerification : null,
              badgeTone: 'warning',
            },
            {
              label: 'Flagged Visits',
              value: visits ? visits.metrics.flaggedVisits : null,
              badgeTone: 'danger',
            },
            {
              label: 'Missed Visits',
              value: visits ? visits.metrics.missedVisits : null,
              badgeTone: 'neutral',
            },
          ]}
        />

        <OperationalStatusCard
          title="Team Assignment Overview"
          description={`${presetLabel} assignment execution`}
          icon={Briefcase}
          action={{ label: 'Manage Tasks', href: '/assignments' }}
          isLoading={assignmentsQuery.isLoading && !assignments}
          isError={assignmentsQuery.isError}
          onRetry={() => void assignmentsQuery.refetch()}
          rows={[
            {
              label: 'Pending',
              value: assignments ? assignments.metrics.pendingCount : null,
              badgeTone: 'neutral',
            },
            {
              label: 'In Progress',
              value: assignments ? assignments.metrics.inProgressCount : null,
              badgeTone: 'info',
            },
            {
              label: 'Completed',
              value: assignments ? assignments.metrics.completedCount : null,
              badgeTone: 'success',
            },
            {
              label: 'Overdue (Active)',
              value: assignments ? assignments.metrics.overdueCount : null,
              badgeTone: 'danger',
            },
          ]}
          footerNote="Scoped strictly to assignments owned by your team or assigned team members."
        />
      </section>

      <section aria-label="Team trend and employee summary" className="grid gap-6 lg:grid-cols-2">
        <DashboardTrendChart
          title="Team Attendance & Visit Trend"
          description={
            periodSummary
              ? `Daily team activity (${periodSummary})`
              : 'Team execution over selected period'
          }
          trends={executive?.trends}
          isLoading={executiveQuery.isLoading && !executive}
          isError={executiveQuery.isError}
          onRetry={() => void executiveQuery.refetch()}
        />

        <Card className="flex flex-col">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Team Employee Summary</CardTitle>
              <CardDescription>
                Operational execution by assigned team member ({presetLabel})
              </CardDescription>
            </div>
            <Link
              href="/workforce"
              className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>My Employees</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent className="flex-1">
            {workforceQuery.isError ? (
              <InlineErrorBanner
                message="Unable to load employee summary table."
                onRetry={() => void workforceQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={employeeColumns}
                data={(workforce?.employeeScorecards ?? []).slice(0, 8)}
                rowKey={(row) => row.employeeId}
                isLoading={workforceQuery.isLoading && !workforce}
                isFetching={workforceQuery.isFetching && Boolean(workforce)}
                emptyTitle="No employees assigned"
                emptyDescription="Employees assigned to your team will appear here with execution rates."
              />
            )}
          </CardContent>
        </Card>
      </section>

      <section
        aria-label="Team intelligence, activity, and actions"
        className="grid gap-6 lg:grid-cols-3"
      >
        <StoredIntelligenceCard
          title="Team Intelligence"
          description="Stored briefings, anomalies, and recommendations within your team scope"
          anomalies={anomaliesQuery.data}
          recommendations={recommendationsQuery.data}
          briefings={briefingsQuery.data?.items}
          isLoading={
            (anomaliesQuery.isLoading && !anomaliesQuery.data) ||
            (briefingsQuery.isLoading && !briefingsQuery.data)
          }
          isError={anomaliesQuery.isError && briefingsQuery.isError}
          onRetry={() => {
            void anomaliesQuery.refetch();
            void recommendationsQuery.refetch();
            void briefingsQuery.refetch();
          }}
        />

        <RecentActivityCard
          title="Recent Team Activity"
          description="Latest field events from your assigned team members"
          events={activityQuery.data?.items}
          isLoading={activityQuery.isLoading && !activityQuery.data}
          isError={activityQuery.isError}
          onRetry={() => void activityQuery.refetch()}
        />

        <QuickActionsCard
          actions={[
            {
              label: 'My Employees',
              description: 'Inspect assigned team agents and active roster',
              href: '/workforce',
              icon: Users,
            },
            {
              label: 'Team Attendance',
              description: 'Review daily punch-ins and working hours',
              href: '/attendance',
              icon: CalendarCheck,
            },
            {
              label: 'Team Visits',
              description: 'Verify or flag field check-ins and evidence',
              href: '/visits',
              icon: MapPin,
            },
            {
              label: 'Team Assignments',
              description: 'Assign tasks and track completion status',
              href: '/assignments',
              icon: Briefcase,
            },
            {
              label: 'Team Hierarchy & Analytics',
              description: 'Open team analytics and intelligence workspace',
              href: '/intelligence',
              icon: Sparkles,
            },
            {
              label: 'Team Structure',
              description: 'View team reporting hierarchy',
              href: '/hierarchy',
              icon: GitBranch,
            },
          ]}
        />
      </section>
    </div>
  );
}
