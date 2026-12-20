'use client';

import * as React from 'react';
import {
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
import { AlertTriangle, Briefcase, CheckCircle2, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { formatCount, formatDecimal } from '@/lib/format';
import { type AssignmentAnalyticsResponse } from '@/services/analytics.service';
import { formatChartDateShort, paginateSlice } from './analytics-helpers';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

const STATUS_COLORS: Record<string, string> = {
  PENDING: CHART_COLORS.info,
  ASSIGNED: CHART_COLORS.secondary,
  IN_PROGRESS: CHART_COLORS.warning,
  COMPLETED: CHART_COLORS.success,
  CANCELLED: CHART_COLORS.danger,
};

export function AssignmentsAnalyticsTab({ data }: { data: AssignmentAnalyticsResponse }) {
  const [pageState, setPageState] = React.useState<{
    ref: AssignmentAnalyticsResponse;
    page: number;
  }>({ ref: data, page: 1 });
  const page = pageState.ref === data ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ ref: data, page: nextPage });
  const periodLabel = `${data.period.startDate} → ${data.period.endDate}`;

  const paged = React.useMemo(
    () => paginateSlice(data.employeeBreakdown, page, 20),
    [data.employeeBreakdown, page],
  );

  const nonCancelled = Math.max(0, data.metrics.totalAssignments - data.metrics.cancelledCount);
  const activeWorkload =
    data.metrics.pendingCount + data.metrics.assignedCount + data.metrics.inProgressCount;

  const columns: DataTableColumn<AssignmentAnalyticsResponse['employeeBreakdown'][0]>[] = [
    {
      key: 'employee',
      header: 'Field Agent',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{row.name}</p>
          <p className="truncate text-xs text-muted">
            {row.employeeCode} · {row.teamName}
          </p>
        </div>
      ),
    },
    { key: 'total', header: 'Total Created', align: 'right', render: (row) => formatCount(row.total) },
    {
      key: 'inProgress',
      header: 'In Progress',
      align: 'right',
      render: (row) => formatCount(row.inProgress),
    },
    {
      key: 'completed',
      header: 'Completed',
      align: 'right',
      render: (row) => formatCount(row.completed),
    },
    {
      key: 'overdue',
      header: 'Overdue Open',
      align: 'right',
      render: (row) =>
        row.overdue > 0 ? (
          <Badge variant="danger" className="tabular-nums">
            {formatCount(row.overdue)}
          </Badge>
        ) : (
          <span className="tabular-nums text-xs text-muted">0</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Completion Rate"
          value={nonCancelled > 0 ? data.metrics.completionRate : null}
          isUnavailable={nonCancelled === 0}
          suffix="%"
          icon={Briefcase}
          periodLabel={periodLabel}
          hint={`${formatCount(data.metrics.completedCount)} completed / ${formatCount(nonCancelled)} eligible`}
          definition="COMPLETED tasks divided by non-cancelled assignments created within the period."
        />
        <KpiStatCard
          label="Active Open Tasks"
          value={activeWorkload}
          icon={CheckCircle2}
          periodLabel={periodLabel}
          hint={`Pending: ${formatCount(data.metrics.pendingCount)} · Assigned: ${formatCount(data.metrics.assignedCount)} · Active: ${formatCount(data.metrics.inProgressCount)}`}
          definition="Non-terminal tasks created in this period currently in PENDING, ASSIGNED, or IN_PROGRESS status."
        />
        <KpiStatCard
          label="Overdue Open Tasks"
          value={data.metrics.overdueCount}
          icon={AlertTriangle}
          periodLabel={periodLabel}
          hint={`Cancelled excluded: ${formatCount(data.metrics.cancelledCount)}`}
          definition="Non-completed, non-cancelled assignments created in this period whose dueAt timestamp is earlier than now."
        />
        <KpiStatCard
          label="Avg Completion Time"
          value={data.metrics.avgCompletionHours > 0 ? data.metrics.avgCompletionHours : null}
          isUnavailable={data.metrics.avgCompletionHours === 0}
          unit="hrs"
          icon={Clock}
          periodLabel={periodLabel}
          hint={
            data.metrics.completedCount > 0
              ? `${formatDecimal(data.metrics.avgCompletionHours, 1)}h from creation to completedAt`
              : 'No completed assignments in period'
          }
          definition="Mean elapsed hours between createdAt and completedAt across COMPLETED assignments."
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Created vs Completed Assignments</CardTitle>
            <CardDescription>
              Daily creation (createdAt) vs completions (completedAt) in window
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalAssignments === 0 ? (
              <EmptyState
                title="No assignments created in range"
                description="Assignment trends display when tasks are created or completed."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Bar chart comparing daily created vs completed assignments"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.dailyTrend}>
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
                      dataKey="created"
                      name="Created"
                      fill={CHART_COLORS.secondary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      fill={CHART_COLORS.primary}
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
            <CardTitle>Current Status Mix</CardTitle>
            <CardDescription>
              Current state breakdown for {formatCount(data.metrics.totalAssignments)} period
              assignments
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalAssignments === 0 ? (
              <EmptyState
                title="No assignment status data"
                description="Status breakdown renders when assignments exist in range."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Donut chart displaying current assignment status distribution"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.statusDistribution}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={3}
                      isAnimationActive={false}
                    >
                      {data.statusDistribution.map((entry) => (
                        <Cell
                          key={entry.status}
                          fill={STATUS_COLORS[entry.status] ?? CHART_COLORS.neutral}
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

      {data.priorityDistribution.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Priority Distribution</CardTitle>
            <CardDescription>Volume by operational priority tier across selected window</CardDescription>
          </CardHeader>
          <CardContent>
            <div
              className="h-56 w-full min-w-0"
              role="img"
              aria-label="Bar chart showing assignment volume across Low, Medium, High, and Urgent priorities"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.priorityDistribution}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="priority" tick={CHART_AXIS_TICK} />
                  <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar
                    dataKey="count"
                    name="Assignments"
                    fill={CHART_COLORS.primary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">
            Field Agent Assignment Breakdown
          </h3>
          <span className="text-xs text-muted">
            {formatCount(data.employeeBreakdown.length)} assignees in period
          </span>
        </div>
        <DataTable
          columns={columns}
          data={paged.items}
          rowKey={(row) => row.employeeId}
          loadingLabel="Loading assignment breakdown"
          emptyTitle="No assigned employee tasks in range"
          emptyDescription="Assignments assigned to Field Agents appear here."
          pagination={
            paged.total > 20
              ? {
                  page: paged.safePage,
                  limit: 20,
                  total: paged.total,
                  onPageChange: setPage,
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
