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
import { CalendarCheck, Clock, Info, UserCheck, UserX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { type AttendanceAnalyticsResponse } from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';

const STATUS_COLORS: Record<string, string> = {
  PRESENT: CHART_COLORS.success,
  LATE: CHART_COLORS.warning,
  HALF_DAY: CHART_COLORS.primary,
  ABSENT: CHART_COLORS.danger,
};

function formatDuration(minutes: number): string {
  if (!minutes) return '0m';
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
}

export function AttendanceAnalyticsTab({ data }: { data: AttendanceAnalyticsResponse }) {
  const columns: DataTableColumn<AttendanceAnalyticsResponse['employeeBreakdown'][0]>[] = [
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
      key: 'recorded',
      header: 'Recorded / Missing',
      render: (row) => (
        <span className="text-xs text-foreground">
          {row.recordedDays} recorded /{' '}
          <span className="text-muted">{row.missingDays} no record</span>
        </span>
      ),
    },
    { key: 'present', header: 'Present', render: (row) => row.presentDays },
    { key: 'late', header: 'Late', render: (row) => row.lateDays },
    { key: 'halfDay', header: 'Half Day', render: (row) => row.halfDays },
    { key: 'absent', header: 'Absent', render: (row) => row.absentDays },
    {
      key: 'duration',
      header: 'Avg Duration',
      render: (row) => formatDuration(row.avgWorkingMinutes),
    },
    {
      key: 'rate',
      header: 'Attendance Rate',
      render: (row) => <Badge variant="default">{row.attendanceRate}%</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-primary-tint/40 px-4 py-3 text-xs text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>{data.semanticsNote}</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Present / Late</CardDescription>
            <UserCheck className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.presentRecords} / {data.metrics.lateRecords}
            </p>
            <p className="text-xs text-muted">
              Half-day: {data.metrics.halfDayRecords} • Incomplete: {data.metrics.incompleteRecords}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Recorded Absent</CardDescription>
            <UserX className="h-4 w-4 text-danger" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-danger">{data.metrics.absentRecords}</p>
            <p className="text-xs text-muted">Out of {data.metrics.totalRecorded} records</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Attendance / Punctuality</CardDescription>
            <CalendarCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-primary">
              {data.metrics.attendanceRate}% / {data.metrics.punctualityRate}%
            </p>
            <p className="text-xs text-muted">Recorded attendance & on-time rate</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Avg Shift Duration</CardDescription>
            <Clock className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {formatDuration(data.metrics.avgWorkingMinutes)}
            </p>
            <p className="text-xs text-muted">Across completed punch-outs</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Daily Attendance Trend</CardTitle>
            <CardDescription>Daily distribution across Present, Late, Half-Day, and Absent</CardDescription>
          </CardHeader>
          <CardContent>
            {data.dailyTrend.every((d) => d.totalRecorded === 0) ? (
              <EmptyState
                title="No daily attendance records"
                description="No attendance punch-ins exist for the selected date range."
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
                    <Bar dataKey="present" stackId="a" name="Present" fill={CHART_COLORS.success} />
                    <Bar dataKey="late" stackId="a" name="Late" fill={CHART_COLORS.warning} />
                    <Bar dataKey="halfDay" stackId="a" name="Half Day" fill={CHART_COLORS.primary} />
                    <Bar dataKey="absent" stackId="a" name="Absent" fill={CHART_COLORS.danger} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status Distribution & Team Rate</CardTitle>
            <CardDescription>Attendance mix for the selected period</CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalRecorded === 0 ? (
              <EmptyState
                title="No status distribution available"
                description="Attendance status distribution renders when records exist."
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
        <h3 className="text-base font-semibold text-foreground">Employee Attendance Report</h3>
        <DataTable
          columns={columns}
          data={data.employeeBreakdown}
          rowKey={(row) => row.employeeId}
          emptyTitle="No employees in selected scope"
          emptyDescription="Adjust filters or assign employees to teams to inspect attendance metrics."
        />
      </div>
    </div>
  );
}
