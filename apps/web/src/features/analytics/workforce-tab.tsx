'use client';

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
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { type WorkforceAnalyticsResponse } from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';

export function WorkforceAnalyticsTab({ data }: { data: WorkforceAnalyticsResponse }) {
  const empColumns: DataTableColumn<WorkforceAnalyticsResponse['employeeScorecards'][0]>[] = [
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
    {
      key: 'leader',
      header: 'Team Leader',
      render: (row) => <span className="text-xs text-foreground">{row.teamLeaderName}</span>,
    },
    {
      key: 'att',
      header: 'Attendance',
      render: (row) => <Badge variant="outline">{row.attendanceRate}%</Badge>,
    },
    {
      key: 'visits',
      header: 'Visits (Done / Verified)',
      render: (row) => (
        <span className="text-xs font-medium text-foreground">
          {row.completedVisits} / {row.verifiedVisits} ({row.verificationRate}%)
        </span>
      ),
    },
    {
      key: 'asn',
      header: 'Assignments Done',
      render: (row) => (
        <span className="text-xs font-medium text-foreground">
          {row.completedAssignments}/{row.totalAssignments} ({row.assignmentCompletionRate}%)
        </span>
      ),
    },
    {
      key: 'avgVisit',
      header: 'Avg Visit',
      render: (row) => <span className="text-xs text-muted">{row.avgVisitMinutes}m</span>,
    },
  ];

  const teamColumns: DataTableColumn<WorkforceAnalyticsResponse['teamLeaderPerformance'][0]>[] = [
    {
      key: 'team',
      header: 'Team & Leader',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">{row.name}</p>
          <p className="text-xs text-muted">
            TL: {row.leaderName} • {row.region}
          </p>
        </div>
      ),
    },
    { key: 'size', header: 'Employees', render: (row) => row.employeesCount },
    {
      key: 'att',
      header: 'Attendance %',
      render: (row) => <Badge variant="outline">{row.attendanceRate}%</Badge>,
    },
    { key: 'visits', header: 'Completed Visits', render: (row) => row.completedVisits },
    {
      key: 'verif',
      header: 'Verification %',
      render: (row) => <Badge variant="default">{row.visitVerificationRate}%</Badge>,
    },
    {
      key: 'asn',
      header: 'Assignment %',
      render: (row) => `${row.assignmentCompletionRate}%`,
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Team Leader & Team Productivity Comparison</CardTitle>
          <CardDescription>
            Attendance rate, visit verification rate, and assignment completion across teams
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.teamLeaderPerformance.length === 0 ? (
            <EmptyState
              title="No teams available in scope"
              description="Create teams and assign employees to compare team productivity."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.teamLeaderPerformance}>
                  <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="attendanceRate" name="Attendance %" fill={CHART_COLORS.success} />
                  <Bar
                    dataKey="visitVerificationRate"
                    name="Verification %"
                    fill={CHART_COLORS.primary}
                  />
                  <Bar
                    dataKey="assignmentCompletionRate"
                    name="Assignment %"
                    fill={CHART_COLORS.slate}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">Team Leader Scorecards</h3>
        <DataTable
          columns={teamColumns}
          data={data.teamLeaderPerformance}
          rowKey={(row) => row.id}
          emptyTitle="No teams in selected scope"
          emptyDescription="Teams within your authorized scope will appear here."
        />
      </div>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">Employee Productivity Scorecards</h3>
        <DataTable
          columns={empColumns}
          data={data.employeeScorecards}
          rowKey={(row) => row.employeeId}
          emptyTitle="No employees in selected scope"
          emptyDescription="Field employees within your scope will appear here."
        />
      </div>
    </div>
  );
}
