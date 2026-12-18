'use client';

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
import { type AssignmentAnalyticsResponse } from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';

const STATUS_COLORS: Record<string, string> = {
  PENDING: CHART_COLORS.neutral,
  ASSIGNED: CHART_COLORS.slate,
  IN_PROGRESS: CHART_COLORS.warning,
  COMPLETED: CHART_COLORS.success,
  CANCELLED: CHART_COLORS.danger,
};

export function AssignmentsAnalyticsTab({ data }: { data: AssignmentAnalyticsResponse }) {
  const columns: DataTableColumn<AssignmentAnalyticsResponse['employeeBreakdown'][0]>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">{row.name}</p>
          <p className="text-xs text-muted">
            {row.employeeCode} • {row.teamName}
          </p>
        </div>
      ),
    },
    { key: 'total', header: 'Total', render: (row) => row.total },
    { key: 'inProgress', header: 'In Progress', render: (row) => row.inProgress },
    { key: 'completed', header: 'Completed', render: (row) => row.completed },
    {
      key: 'overdue',
      header: 'Overdue',
      render: (row) =>
        row.overdue > 0 ? (
          <Badge variant="danger">{row.overdue}</Badge>
        ) : (
          <span className="text-xs text-muted">0</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Total / Completed</CardDescription>
            <Briefcase className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.totalAssignments} / {data.metrics.completedCount}
            </p>
            <p className="text-xs text-muted">Completion Rate: {data.metrics.completionRate}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Active Workload</CardDescription>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.assignedCount + data.metrics.inProgressCount}
            </p>
            <p className="text-xs text-muted">
              Pending: {data.metrics.pendingCount} • In Progress: {data.metrics.inProgressCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Overdue Tasks</CardDescription>
            <AlertTriangle className="h-4 w-4 text-danger" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-danger">{data.metrics.overdueCount}</p>
            <p className="text-xs text-muted">Cancelled: {data.metrics.cancelledCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Avg Turnaround</CardDescription>
            <Clock className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.avgCompletionHours}h
            </p>
            <p className="text-xs text-muted">From creation to completion</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Created vs Completed Assignments</CardTitle>
            <CardDescription>Daily assignment throughput over selected period</CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalAssignments === 0 ? (
              <EmptyState
                title="No assignments created in range"
                description="Assignment trends will display when tasks are created or completed."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.dailyTrend}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="created" name="Created" fill={CHART_COLORS.slate} />
                    <Bar dataKey="completed" name="Completed" fill={CHART_COLORS.primary} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status & Priority Distribution</CardTitle>
            <CardDescription>Breakdown across current assignment lifecycle states</CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalAssignments === 0 ? (
              <EmptyState
                title="No assignment status data"
                description="Status breakdown renders when assignments exist in range."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.statusDistribution}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={3}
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

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">Employee Assignment Breakdown</h3>
        <DataTable
          columns={columns}
          data={data.employeeBreakdown}
          rowKey={(row) => row.employeeId}
          emptyTitle="No assigned employee tasks in range"
          emptyDescription="Assignments assigned to field employees appear here."
        />
      </div>
    </div>
  );
}
