'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GitBranch,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';
import { DashboardSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { ApiClientError } from '@/lib/api-client';
import { formatCount, formatDecimal } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { analyticsService } from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { DashboardHeader } from './dashboard-header';
import {
  DEFAULT_DASHBOARD_DATE_STATE,
  getPresetLabel,
  isCustomDateRangeValid,
  toAnalyticsFilters,
  type DashboardDateState,
} from './dashboard-types';
import {
  DashboardComparisonChart,
  DashboardTrendChart,
  OperationalStatusCard,
  QuickActionsCard,
  RecentActivityCard,
  StoredIntelligenceCard,
} from './dashboard-widgets';

export function OrganizationAdminDashboard() {
  const { user } = useAuth();
  const [dateState, setDateState] = React.useState<DashboardDateState>(DEFAULT_DASHBOARD_DATE_STATE);
  const filters = React.useMemo(() => toAnalyticsFilters(dateState), [dateState]);
  const validRange = isCustomDateRangeValid(dateState);
  const rangeKey = `${dateState.preset}:${dateState.startDate}:${dateState.endDate}`;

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

  const attendanceQuery = useQuery({
    queryKey: ['dashboard', 'attendance', user?.id, user?.role, user?.organizationId, rangeKey],
    queryFn: () => analyticsService.getAttendanceAnalytics(filters),
    enabled: Boolean(user) && validRange,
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

  if (executiveQuery.isLoading && !executiveQuery.data) {
    return <DashboardSkeleton role={user?.role} />;
  }

  if (executiveQuery.isError) {
    const message =
      executiveQuery.error instanceof ApiClientError
        ? executiveQuery.error.message
        : 'Unable to load organization operational metrics.';
    return (
      <ErrorState
        description={message}
        onRetry={() => {
          void executiveQuery.refetch();
          void attendanceQuery.refetch();
          void visitsQuery.refetch();
          void assignmentsQuery.refetch();
        }}
      />
    );
  }

  const executive = executiveQuery.data;
  const attendance = attendanceQuery.data;
  const visits = visitsQuery.data;
  const assignments = assignmentsQuery.data;
  const anomalies = anomaliesQuery.data;
  const recommendations = recommendationsQuery.data;

  const presetLabel = getPresetLabel(dateState.preset);
  const periodSummary = executive
    ? `${executive.period.startDate} to ${executive.period.endDate}`
    : undefined;
  const isRefreshing =
    executiveQuery.isFetching ||
    attendanceQuery.isFetching ||
    visitsQuery.isFetching ||
    assignmentsQuery.isFetching;

  const orgName = user?.organization?.name ?? 'Your Organization';
  const orgIndustry = user?.organization?.industry ?? 'Field Operations';

  return (
    <div className="space-y-6">
      <DashboardHeader
        title="Operational Overview"
        subtitle={`${orgName} · ${orgIndustry} — field attendance, visit verification, and team execution`}
        scopeBadge="Organization Scope"
        timezoneLabel={executive?.period.timezone ?? user?.organization?.timezone ?? 'UTC'}
        periodSummary={periodSummary}
        dateState={dateState}
        onDateStateChange={setDateState}
        primaryAction={{ label: 'Review Visits', href: '/visits' }}
        isFetching={isRefreshing}
        onRefresh={() => {
          void executiveQuery.refetch();
          void attendanceQuery.refetch();
          void visitsQuery.refetch();
          void assignmentsQuery.refetch();
          void activityQuery.refetch();
        }}
      />

      {attendanceQuery.isError || visitsQuery.isError || assignmentsQuery.isError ? (
        <InlineErrorBanner
          message="One or more operational breakdown panels failed to update. Core metrics remain visible."
          onRetry={() => {
            void attendanceQuery.refetch();
            void visitsQuery.refetch();
            void assignmentsQuery.refetch();
          }}
        />
      ) : null}

      <section aria-label="Organization key performance indicators">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiStatCard
            label="Active Field Employees"
            comparison={executive?.kpis.activeEmployees}
            icon={Users}
            periodLabel="Current roster"
            hint={
              executive
                ? `of ${formatCount(executive.kpis.totalEmployees.current)} total agents`
                : 'Active workforce'
            }
            definition="Active mobile field employees currently authorized within your organization."
          />
          <KpiStatCard
            label="Attendance Rate"
            comparison={executive?.kpis.attendanceRate}
            suffix="%"
            icon={CalendarCheck}
            periodLabel={presetLabel}
            definition="Recorded Present, Late, and Half-Day entries out of total recorded attendance entries in window."
          />
          <KpiStatCard
            label="Completed Visits"
            comparison={executive?.kpis.completedVisits}
            icon={MapPin}
            periodLabel={presetLabel}
            definition="Customer visits reaching CHECKED_OUT completion within the selected reporting window."
          />
          <KpiStatCard
            label="Visit Verification Rate"
            comparison={executive?.kpis.visitVerificationRate}
            suffix="%"
            icon={CheckCircle2}
            periodLabel={presetLabel}
            definition="Geofence-checked visits verified out of all checked-in and checked-out visits in window."
          />
          <KpiStatCard
            label="Assignment Completion"
            comparison={executive?.kpis.assignmentCompletionRate}
            suffix="%"
            icon={Briefcase}
            periodLabel={presetLabel}
            definition="Completed assignments out of non-cancelled assignments created in the selected reporting window."
          />
          <KpiStatCard
            label="Overdue Assignments"
            comparison={executive?.kpis.overdueAssignments}
            icon={AlertTriangle}
            periodLabel="Current status"
            invertTrend
            hint={
              executive
                ? `${formatCount(executive.kpis.pendingAssignments.current)} active open tasks`
                : 'Current backlog'
            }
            definition="Active Pending, Assigned, or In-Progress tasks whose due date has passed (cancelled assignments excluded)."
          />
        </div>
      </section>

      <section aria-label="Organization trends and team comparison" className="grid gap-6 lg:grid-cols-2">
        <DashboardTrendChart
          title="Attendance & Visit Execution Trend"
          description={
            periodSummary
              ? `Daily recorded attendance vs completed visits (${periodSummary})`
              : 'Daily operational performance trend'
          }
          trends={executive?.trends}
          isLoading={executiveQuery.isLoading && !executive}
          isError={executiveQuery.isError}
          onRetry={() => void executiveQuery.refetch()}
        />

        <DashboardComparisonChart
          title="Team Performance Comparison"
          description={`Normalized team rates (${presetLabel})`}
          items={executive?.comparisons}
          emptyTitle="No teams configured"
          emptyDescription="Create teams and assign leaders in Workforce & Teams to compare execution rates."
          isLoading={executiveQuery.isLoading && !executive}
          isError={executiveQuery.isError}
          onRetry={() => void executiveQuery.refetch()}
          footerLink={{ label: 'View team hierarchy', href: '/hierarchy' }}
        />
      </section>

      <section
        aria-label="Attendance, visits, and assignment breakdowns"
        className="grid gap-6 md:grid-cols-2 xl:grid-cols-4"
      >
        <OperationalStatusCard
          title="Attention Required"
          description="Operational queues needing manager review"
          icon={Clock}
          rows={[
            {
              label: 'Pending Visit Reviews',
              value: visits ? visits.metrics.pendingVerification : null,
              href: '/visits',
              badgeTone: visits && visits.metrics.pendingVerification > 0 ? 'warning' : 'neutral',
            },
            {
              label: 'Overdue Assignments',
              value: executive ? executive.kpis.overdueAssignments.current : null,
              href: '/assignments',
              badgeTone:
                executive && executive.kpis.overdueAssignments.current > 0 ? 'danger' : 'neutral',
            },
            {
              label: 'Missing Punch-outs',
              value: attendance ? attendance.metrics.incompleteRecords : null,
              href: '/attendance',
              badgeTone:
                attendance && attendance.metrics.incompleteRecords > 0 ? 'warning' : 'neutral',
            },
            {
              label: 'Open Anomalies (30d)',
              value: anomalies ? anomalies.openCount : null,
              href: '/intelligence#anomalies',
              badgeTone: anomalies && anomalies.highSeverityOpenCount > 0 ? 'danger' : 'neutral',
            },
            {
              label: 'Open Recommendations',
              value: recommendations ? recommendations.openCount : null,
              href: '/intelligence#recommendations',
              badgeTone: 'info',
            },
          ]}
        />

        <OperationalStatusCard
          title="Attendance Overview"
          description={`${presetLabel} · ${attendance ? formatDecimal(attendance.metrics.attendanceRate, 1) : '—'}% rate`}
          icon={CalendarCheck}
          action={{ label: 'Open Attendance', href: '/attendance' }}
          isLoading={attendanceQuery.isLoading && !attendance}
          isError={attendanceQuery.isError}
          onRetry={() => void attendanceQuery.refetch()}
          rows={[
            {
              label: 'Present Records',
              value: attendance ? attendance.metrics.presentRecords : null,
              badgeTone: 'success',
            },
            {
              label: 'Late Arrivals',
              value: attendance ? attendance.metrics.lateRecords : null,
              badgeTone: 'warning',
            },
            {
              label: 'Half-Day',
              value: attendance ? attendance.metrics.halfDayRecords : null,
              badgeTone: 'info',
            },
            {
              label: 'Explicit Absent',
              value: attendance ? attendance.metrics.absentRecords : null,
              badgeTone: 'danger',
            },
            {
              label: 'Missing Punch-out',
              value: attendance ? attendance.metrics.incompleteRecords : null,
              badgeTone: 'neutral',
            },
          ]}
          footerNote="Missing unrecorded days are distinct from explicit ABSENT entries."
        />

        <OperationalStatusCard
          title="Visit Performance"
          description={`${presetLabel} · ${visits ? formatDecimal(visits.metrics.geofenceComplianceRate, 1) : '—'}% geofenced`}
          icon={ClipboardCheck}
          action={{ label: 'Open Visits', href: '/visits' }}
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
              label: 'Completed (Checked Out)',
              value: visits ? visits.metrics.completedVisits : null,
              badgeTone: 'info',
            },
            {
              label: 'Verified',
              value: visits ? visits.metrics.verifiedVisits : null,
              badgeTone: 'success',
            },
            {
              label: 'Pending Verification',
              value: visits ? visits.metrics.pendingVerification : null,
              badgeTone: 'warning',
            },
            {
              label: 'Flagged / Rejected / Missed',
              value: visits
                ? visits.metrics.flaggedVisits +
                  visits.metrics.rejectedVisits +
                  visits.metrics.missedVisits
                : null,
              badgeTone: 'danger',
            },
          ]}
        />

        <OperationalStatusCard
          title="Assignment Lifecycle"
          description={`${presetLabel} · Avg ${assignments ? formatDecimal(assignments.metrics.avgCompletionHours, 1) : '—'}h cycle`}
          icon={Briefcase}
          action={{ label: 'Open Assignments', href: '/assignments' }}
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
              label: 'Assigned',
              value: assignments ? assignments.metrics.assignedCount : null,
              badgeTone: 'info',
            },
            {
              label: 'In Progress',
              value: assignments ? assignments.metrics.inProgressCount : null,
              badgeTone: 'warning',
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
          footerNote="Cancelled assignments are excluded from overdue and completion denominators."
        />
      </section>

      <section
        aria-label="Intelligence summary, recent activity, and quick links"
        className="grid gap-6 lg:grid-cols-3"
      >
        <StoredIntelligenceCard
          title="Organization Intelligence"
          description="Stored briefings, detected anomalies, and recommendations for your org"
          anomalies={anomalies}
          recommendations={recommendations}
          briefings={briefingsQuery.data?.items}
          isLoading={
            (anomaliesQuery.isLoading && !anomalies) ||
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
          title="Recent Organization Activity"
          description="Latest attendance, visit, and task events across your organization"
          events={activityQuery.data?.items}
          isLoading={activityQuery.isLoading && !activityQuery.data}
          isError={activityQuery.isError}
          onRetry={() => void activityQuery.refetch()}
        />

        <QuickActionsCard
          actions={[
            {
              label: 'Workforce & Teams',
              description: 'Manage Team Leaders, Field Employees, and assignments',
              href: '/workforce',
              icon: Users,
            },
            {
              label: 'Organization Hierarchy',
              description: 'Inspect and adjust team reporting trees',
              href: '/hierarchy',
              icon: GitBranch,
            },
            {
              label: 'Attendance Logs',
              description: 'Inspect daily punch-ins, durations, and missing punch-outs',
              href: '/attendance',
              icon: CalendarCheck,
            },
            {
              label: 'Customers & Sites',
              description: 'Manage geofenced customer locations',
              href: '/customers',
              icon: Building2,
            },
            {
              label: 'Operational Analytics',
              description: 'Deep dive across attendance, visits, workforce, and customers',
              href: '/analytics',
              icon: Sparkles,
            },
          ]}
        />
      </section>
    </div>
  );
}
