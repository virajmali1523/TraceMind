'use client';

import {
  Activity,
  AlertTriangle,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, InlineErrorBanner } from '@/components/ui/states';
import {
  type ActivityEventRecord,
  type ExecutiveOverviewResponse,
} from '@/services/analytics.service';
import {
  countActiveNonEmptyDates,
  formatChartDateShort,
  isSingleDayRange,
} from './analytics-helpers';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

const VERIFICATION_COLORS: Record<string, string> = {
  VERIFIED: CHART_COLORS.success,
  PENDING: CHART_COLORS.info,
  FLAGGED: CHART_COLORS.warning,
  REJECTED: CHART_COLORS.danger,
};

export function OverviewTab({
  data,
  activityEvents,
  activityError,
  onRetryActivity,
  isSuperAdmin,
}: {
  data: ExecutiveOverviewResponse;
  activityEvents: ActivityEventRecord[];
  activityError?: boolean;
  onRetryActivity?: () => void;
  isSuperAdmin: boolean;
}) {
  const periodLabel = `${data.period.startDate} → ${data.period.endDate}`;
  const hasTrends = data.trends.some(
    (t) =>
      t.present + t.late + t.absent + t.completedVisits + t.completedAssignments + t.activityEvents >
      0,
  );
  const singlePointTrend =
    isSingleDayRange(data.period.startDate, data.period.endDate) ||
    countActiveNonEmptyDates(data.trends, ['present', 'completedVisits']) <= 1;

  const attRecCount = data.denominators?.attendanceRecorded;
  const visitEligibleCount = data.denominators?.visitEligibleForVerification;
  const asnEligibleCount = data.denominators?.assignmentEligible;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Total Field Agents"
          comparison={data.kpis.totalEmployees}
          icon={Users}
          periodLabel={periodLabel}
          hint="Non-deleted Field Agent accounts"
          definition="Active and inactive Field Agent accounts inside your authorized tenant or team scope."
        />
        <KpiStatCard
          label="Active Field Agents"
          comparison={data.kpis.activeEmployees}
          icon={CheckCircle2}
          periodLabel={periodLabel}
          hint="Active accounts in scope"
          definition="Field Agents with ACTIVE account status eligible for field operations."
        />
        <KpiStatCard
          label="Attendance Rate"
          comparison={data.kpis.attendanceRate}
          isUnavailable={attRecCount === 0}
          suffix="%"
          icon={CalendarCheck}
          periodLabel={periodLabel}
          hint={
            attRecCount !== undefined
              ? attRecCount === 0
                ? '0 Field Agent records in period'
                : `Field Agents · ${attRecCount} recorded`
              : 'Field Agent attendance records'
          }
          definition="(Present + Late + Half-Day) divided by recorded Field Agent attendance entries. Team Leader personal attendance and unrecorded days are excluded."
        />
        <KpiStatCard
          label="Completed Visits"
          comparison={data.kpis.completedVisits}
          icon={ClipboardCheck}
          periodLabel={periodLabel}
          hint="Checked-out customer visits"
          definition="Visits reaching CHECKED_OUT status within the selected date window."
        />
        <KpiStatCard
          label="Verification Rate"
          comparison={data.kpis.visitVerificationRate}
          isUnavailable={visitEligibleCount === 0}
          suffix="%"
          icon={CheckCircle2}
          periodLabel={periodLabel}
          hint={
            visitEligibleCount !== undefined
              ? visitEligibleCount === 0
                ? '0 verifiable visits in period'
                : `Across ${visitEligibleCount} check-in/out visits`
              : 'Verified / eligible visits'
          }
          definition="VERIFIED visits divided by eligible CHECKED_IN + CHECKED_OUT visits (excludes SCHEDULED, MISSED, and CANCELLED)."
        />
        <KpiStatCard
          label="Task Completion"
          comparison={data.kpis.assignmentCompletionRate}
          isUnavailable={asnEligibleCount === 0}
          suffix="%"
          icon={Briefcase}
          periodLabel={periodLabel}
          hint={
            asnEligibleCount !== undefined
              ? asnEligibleCount === 0
                ? '0 non-cancelled tasks created'
                : `Across ${asnEligibleCount} non-cancelled tasks`
              : 'Completed / non-cancelled'
          }
          definition="COMPLETED assignments divided by non-cancelled assignments created within the selected window."
        />
        <KpiStatCard
          label="Open Assignments"
          comparison={data.kpis.pendingAssignments}
          icon={Clock}
          periodLabel="Current backlog"
          hint="Pending, assigned, in progress"
          neutralTrend
          definition="Current live non-terminal backlog (PENDING, ASSIGNED, or IN_PROGRESS) regardless of creation date."
        />
        <KpiStatCard
          label="Overdue Assignments"
          comparison={data.kpis.overdueAssignments}
          icon={AlertTriangle}
          periodLabel="Current backlog"
          hint="Open tasks past dueAt"
          invertTrend
          definition="Current open assignments (not COMPLETED or CANCELLED) whose due timestamp has elapsed."
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Attendance & Visit Execution Trend</CardTitle>
            <CardDescription>
              Daily Field Agent Present records vs Checked-Out Visits ({data.period.startDate} →{' '}
              {data.period.endDate})
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!hasTrends ? (
              <EmptyState
                title="No operational trend records in range"
                description="Records from Field Agent attendance punch-ins and customer visits appear here."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Line and area trend comparing daily present attendance records against completed customer visits"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trends}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="date"
                      tick={CHART_AXIS_TICK}
                      tickFormatter={formatChartDateShort}
                      minTickGap={20}
                    />
                    <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="present"
                      name="Present (Field Agents)"
                      stroke={CHART_COLORS.success}
                      fill={CHART_COLORS.success}
                      fillOpacity={0.14}
                      dot={singlePointTrend ? { r: 4 } : false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="completedVisits"
                      name="Completed Visits"
                      stroke={CHART_COLORS.primary}
                      fill={CHART_COLORS.primary}
                      fillOpacity={0.14}
                      dot={singlePointTrend ? { r: 4 } : false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Assignment Completions & Activity Events</CardTitle>
            <CardDescription>
              Daily completed assignments (by completedAt) and recorded operational events
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!hasTrends ? (
              <EmptyState
                title="No assignment or activity events in range"
                description="Completed assignments and system activity events appear here."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Bar chart showing daily completed assignments and operational activity events"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.trends}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="date"
                      tick={CHART_AXIS_TICK}
                      tickFormatter={formatChartDateShort}
                      minTickGap={20}
                    />
                    <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="completedAssignments"
                      name="Completed Assignments"
                      fill={CHART_COLORS.primary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="activityEvents"
                      name="Activity Events"
                      fill={CHART_COLORS.secondary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              {isSuperAdmin ? 'Organization Performance Comparison' : 'Team Performance Comparison'}
            </CardTitle>
            <CardDescription>
              Attendance rate, visit verification, and assignment completion (%) across teams
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.comparisons.length === 0 ? (
              <EmptyState
                title="No comparison entities available"
                description="Teams within your authorized scope appear here once configured."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Grouped percentage bar comparison of attendance, visit verification, and assignment completion rates by team"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.comparisons}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="name" tick={CHART_AXIS_TICK} />
                    <YAxis domain={[0, 100]} tick={CHART_AXIS_TICK} unit="%" />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="attendanceRate"
                      name="Attendance %"
                      fill={CHART_COLORS.success}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="visitVerificationRate"
                      name="Visit Verified %"
                      fill={CHART_COLORS.primary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="assignmentCompletionRate"
                      name="Assignment Done %"
                      fill={CHART_COLORS.secondary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Visit Verification Distribution</CardTitle>
            <CardDescription>
              Outcome split across verified, pending, flagged, and rejected visits
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.verificationDistribution.every((d) => d.count === 0) ? (
              <EmptyState
                title="No visits in selected period"
                description="Visit verification counts render once customer visits are recorded."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Donut chart showing visit verification distribution across verified, pending, flagged, and rejected states"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.verificationDistribution}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={3}
                      isAnimationActive={false}
                    >
                      {data.verificationDistribution.map((entry) => (
                        <Cell
                          key={entry.status}
                          fill={VERIFICATION_COLORS[entry.status] ?? CHART_COLORS.neutral}
                        />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card id="activity">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            Recent Operational Activity
          </CardTitle>
          <CardDescription>
            Latest database-recorded events within your authorized scope
          </CardDescription>
        </CardHeader>
        <CardContent>
          {activityError ? (
            <InlineErrorBanner
              message="Unable to load recent operational activity feed."
              onRetry={onRetryActivity}
            />
          ) : activityEvents.length === 0 ? (
            <p className="text-sm text-muted">No operational activity events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {activityEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
                      {ev.eventType}
                    </Badge>
                    <span className="text-foreground">{ev.summary}</span>
                  </div>
                  <span className="shrink-0 tabular-nums text-xs text-muted">
                    {new Date(ev.occurredAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
