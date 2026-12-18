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
import { EmptyState } from '@/components/ui/states';
import {
  type ActivityEventRecord,
  type ExecutiveOverviewResponse,
} from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

const VERIFICATION_COLORS: Record<string, string> = {
  VERIFIED: CHART_COLORS.success,
  PENDING: CHART_COLORS.warning,
  FLAGGED: CHART_COLORS.primary,
  REJECTED: CHART_COLORS.danger,
};

export function OverviewTab({
  data,
  activityEvents,
  isSuperAdmin,
}: {
  data: ExecutiveOverviewResponse;
  activityEvents: ActivityEventRecord[];
  isSuperAdmin: boolean;
}) {
  const hasTrends = data.trends.some(
    (t) =>
      t.present + t.late + t.absent + t.completedVisits + t.completedAssignments + t.activityEvents >
      0,
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Total Employees"
          comparison={data.kpis.totalEmployees}
          icon={Users}
          hint="Within authorized scope"
        />
        <KpiStatCard
          label="Active Employees"
          comparison={data.kpis.activeEmployees}
          icon={CheckCircle2}
          hint="Active accounts"
        />
        <KpiStatCard
          label="Attendance Rate"
          comparison={data.kpis.attendanceRate}
          suffix="%"
          icon={CalendarCheck}
        />
        <KpiStatCard
          label="Completed Visits"
          comparison={data.kpis.completedVisits}
          icon={ClipboardCheck}
        />
        <KpiStatCard
          label="Verification Rate"
          comparison={data.kpis.visitVerificationRate}
          suffix="%"
          icon={CheckCircle2}
        />
        <KpiStatCard
          label="Assignment Completion"
          comparison={data.kpis.assignmentCompletionRate}
          suffix="%"
          icon={Briefcase}
        />
        <KpiStatCard
          label="Pending Assignments"
          comparison={data.kpis.pendingAssignments}
          icon={Clock}
          hint="Open tasks right now"
        />
        <KpiStatCard
          label="Overdue Assignments"
          comparison={data.kpis.overdueAssignments}
          icon={AlertTriangle}
          hint="Past due date"
          invertTrend
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Attendance & Visit Trend</CardTitle>
            <CardDescription>
              Daily recorded attendance vs completed visits ({data.period.startDate} to{' '}
              {data.period.endDate})
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!hasTrends ? (
              <EmptyState
                title="No operational trend records in range"
                description="Records from attendance punch-ins and customer visits will appear here."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trends}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="present"
                      name="Present"
                      stroke={CHART_COLORS.success}
                      fill={CHART_COLORS.success}
                      fillOpacity={0.15}
                    />
                    <Area
                      type="monotone"
                      dataKey="completedVisits"
                      name="Completed Visits"
                      stroke={CHART_COLORS.primary}
                      fill={CHART_COLORS.primary}
                      fillOpacity={0.15}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Assignments & Activity Trend</CardTitle>
            <CardDescription>Daily completed assignments and operational events</CardDescription>
          </CardHeader>
          <CardContent>
            {!hasTrends ? (
              <EmptyState
                title="No assignment or activity events in range"
                description="Completed assignments and system activity events will appear here."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.trends}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="completedAssignments"
                      name="Completed Assignments"
                      fill={CHART_COLORS.primary}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="activityEvents"
                      name="Activity Events"
                      fill={CHART_COLORS.slate}
                      radius={[4, 4, 0, 0]}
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
              Attendance rate, visit verification, and assignment completion (%)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.comparisons.length === 0 ? (
              <EmptyState
                title="No comparison entities available"
                description="Teams or client organizations within your scope will appear here."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.comparisons}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="attendanceRate" name="Attendance %" fill={CHART_COLORS.success} />
                    <Bar
                      dataKey="visitVerificationRate"
                      name="Visit Verified %"
                      fill={CHART_COLORS.primary}
                    />
                    <Bar
                      dataKey="assignmentCompletionRate"
                      name="Assignment Done %"
                      fill={CHART_COLORS.slate}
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
            <CardDescription>Breakdown across verified, pending, flagged, and rejected</CardDescription>
          </CardHeader>
          <CardContent>
            {data.verificationDistribution.every((d) => d.count === 0) ? (
              <EmptyState
                title="No visits in selected period"
                description="Visit verification counts will render once visits are recorded."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.verificationDistribution}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={3}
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
            <Activity className="h-4 w-4 text-primary" />
            Recent Operational Activity
          </CardTitle>
          <CardDescription>Latest database-recorded events within your authorized scope</CardDescription>
        </CardHeader>
        <CardContent>
          {activityEvents.length === 0 ? (
            <p className="text-sm text-muted">No operational activity events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {activityEvents.map((ev) => (
                <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <div className="flex items-center gap-2.5">
                    <Badge variant="default">{ev.eventType}</Badge>
                    <span className="text-foreground">{ev.summary}</span>
                  </div>
                  <span className="text-xs text-muted">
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
