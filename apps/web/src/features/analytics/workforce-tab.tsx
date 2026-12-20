'use client';

import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { formatCount, formatDuration } from '@/lib/format';
import { type WorkforceAnalyticsResponse } from '@/services/analytics.service';
import { paginateSlice } from './analytics-helpers';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from './charts-theme';

export function WorkforceAnalyticsTab({ data }: { data: WorkforceAnalyticsResponse }) {
  const [empPageState, setEmpPageState] = React.useState<{
    ref: WorkforceAnalyticsResponse;
    page: number;
  }>({ ref: data, page: 1 });
  const empPage = empPageState.ref === data ? empPageState.page : 1;
  const setEmpPage = (nextPage: number) => setEmpPageState({ ref: data, page: nextPage });

  const pagedEmps = React.useMemo(
    () => paginateSlice(data.employeeScorecards, empPage, 20),
    [data.employeeScorecards, empPage],
  );

  const empColumns: DataTableColumn<WorkforceAnalyticsResponse['employeeScorecards'][0]>[] = [
    {
      key: 'employee',
      header: 'Field Agent',
      render: (row) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate font-semibold text-foreground">{row.name}</p>
            {row.status && row.status !== 'ACTIVE' ? (
              <StatusBadge status={row.status} />
            ) : null}
          </div>
          <p className="truncate text-xs text-muted">
            {row.employeeCode} · {row.teamName}
          </p>
        </div>
      ),
    },
    {
      key: 'leader',
      header: 'Team Leader',
      render: (row) => <span className="text-xs text-foreground">{row.teamLeaderName}</span>,
    },
    {
      key: 'att',
      header: 'Attendance Rate',
      align: 'right',
      render: (row) => (
        <Badge variant="outline" className="tabular-nums">
          {row.attendanceRate}%
        </Badge>
      ),
    },
    {
      key: 'visits',
      header: 'Visits (Out / Verified)',
      align: 'right',
      render: (row) => (
        <span className="text-xs font-medium tabular-nums text-foreground">
          {formatCount(row.completedVisits)} / {formatCount(row.verifiedVisits)} ({row.verificationRate}%)
        </span>
      ),
    },
    {
      key: 'asn',
      header: 'Assignments Done',
      align: 'right',
      render: (row) => (
        <span className="text-xs font-medium tabular-nums text-foreground">
          {formatCount(row.completedAssignments)}/{formatCount(row.totalAssignments)} (
          {row.assignmentCompletionRate}%)
        </span>
      ),
    },
    {
      key: 'avgVisit',
      header: 'Avg Visit',
      align: 'right',
      render: (row) => (
        <span className="text-xs tabular-nums text-muted">
          {row.avgVisitMinutes > 0 ? formatDuration(row.avgVisitMinutes) : '—'}
        </span>
      ),
    },
  ];

  const teamColumns: DataTableColumn<WorkforceAnalyticsResponse['teamLeaderPerformance'][0]>[] = [
    {
      key: 'team',
      header: 'Team & Leader',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{row.name}</p>
          <p className="truncate text-xs text-muted">
            Lead: {row.leaderName} · {row.region}
          </p>
        </div>
      ),
    },
    {
      key: 'size',
      header: 'Field Agents',
      align: 'right',
      render: (row) => formatCount(row.employeesCount),
    },
    {
      key: 'att',
      header: 'Attendance %',
      align: 'right',
      render: (row) => (
        <Badge variant="outline" className="tabular-nums">
          {row.attendanceRate}%
        </Badge>
      ),
    },
    {
      key: 'visits',
      header: 'Completed Visits',
      align: 'right',
      render: (row) => formatCount(row.completedVisits),
    },
    {
      key: 'verif',
      header: 'Verification %',
      align: 'right',
      render: (row) => (
        <Badge variant="default" className="tabular-nums">
          {row.visitVerificationRate}%
        </Badge>
      ),
    },
    {
      key: 'asn',
      header: 'Assignment %',
      align: 'right',
      render: (row) => <span className="tabular-nums">{row.assignmentCompletionRate}%</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-primary-tint/40 px-4 py-3 text-xs leading-relaxed text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span>
          Operational metrics summarize Field Agent execution volume and verified activity counts.
          No synthetic composite productivity rankings or automated performance scores are computed;
          compare employees carefully alongside assignment volume and active tenure.
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Team Operational Rate Comparison</CardTitle>
          <CardDescription>
            Field Agent attendance rate, eligible visit verification %, and assignment completion %
            ({data.period.startDate} → {data.period.endDate})
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.teamLeaderPerformance.length === 0 ? (
            <EmptyState
              title="No teams available in scope"
              description="Create teams and assign Field Agents to inspect team summaries."
            />
          ) : (
            <div
              className="h-72 w-full min-w-0"
              role="img"
              aria-label="Bar chart comparing attendance rate, visit verification rate, and assignment completion rate across authorized teams"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.teamLeaderPerformance}>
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
                    name="Verification %"
                    fill={CHART_COLORS.primary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="assignmentCompletionRate"
                    name="Assignment %"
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

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">Authorized Team Summaries</h3>
          <span className="text-xs text-muted">
            {formatCount(data.teamLeaderPerformance.length)} teams in scope
          </span>
        </div>
        <DataTable
          columns={teamColumns}
          data={data.teamLeaderPerformance}
          rowKey={(row) => row.id}
          loadingLabel="Loading team summaries"
          emptyTitle="No teams in selected scope"
          emptyDescription="Teams within your authorized scope appear here."
        />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">Field Agent Activity Summary</h3>
          <span className="text-xs text-muted">
            {formatCount(data.employeeScorecards.length)} Field Agents in scope
          </span>
        </div>
        <DataTable
          columns={empColumns}
          data={pagedEmps.items}
          rowKey={(row) => row.employeeId}
          loadingLabel="Loading workforce summary"
          emptyTitle="No Field Agents in selected scope"
          emptyDescription="Field Agents within your scope appear here."
          pagination={
            pagedEmps.total > 20
              ? {
                  page: pagedEmps.safePage,
                  limit: 20,
                  total: pagedEmps.total,
                  onPageChange: setEmpPage,
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
