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
import { CalendarCheck, Clock, Info, UserCheck, UserX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { formatCount, formatDuration } from '@/lib/format';
import { type AttendanceAnalyticsResponse } from '@/services/analytics.service';
import { formatChartDateShort, paginateSlice } from './analytics-helpers';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

const STATUS_COLORS: Record<string, string> = {
  PRESENT: CHART_COLORS.success,
  LATE: CHART_COLORS.warning,
  HALF_DAY: CHART_COLORS.primary,
  ABSENT: CHART_COLORS.danger,
};

export function AttendanceAnalyticsTab({ data }: { data: AttendanceAnalyticsResponse }) {
  const [pageState, setPageState] = React.useState<{
    ref: AttendanceAnalyticsResponse;
    page: number;
  }>({ ref: data, page: 1 });
  const page = pageState.ref === data ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ ref: data, page: nextPage });
  const periodLabel = `${data.period.startDate} → ${data.period.endDate}`;

  const paged = React.useMemo(
    () => paginateSlice(data.employeeBreakdown, page, 20),
    [data.employeeBreakdown, page],
  );

  const attendedRecords =
    data.metrics.presentRecords + data.metrics.lateRecords + data.metrics.halfDayRecords;

  const columns: DataTableColumn<AttendanceAnalyticsResponse['employeeBreakdown'][0]>[] = [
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
    {
      key: 'recorded',
      header: 'Recorded / No Record',
      render: (row) => (
        <span className="text-xs tabular-nums text-foreground">
          {formatCount(row.recordedDays)} recorded ·{' '}
          <span className="text-muted">{formatCount(row.missingDays)} no record</span>
        </span>
      ),
    },
    {
      key: 'present',
      header: 'Present',
      align: 'right',
      render: (row) => formatCount(row.presentDays),
    },
    {
      key: 'late',
      header: 'Late',
      align: 'right',
      render: (row) => formatCount(row.lateDays),
    },
    {
      key: 'halfDay',
      header: 'Half Day',
      align: 'right',
      render: (row) => formatCount(row.halfDays),
    },
    {
      key: 'absent',
      header: 'Explicit Absent',
      align: 'right',
      render: (row) => formatCount(row.absentDays),
    },
    {
      key: 'duration',
      header: 'Avg Finalized',
      align: 'right',
      render: (row) =>
        row.avgWorkingMinutes > 0 ? formatDuration(row.avgWorkingMinutes) : '—',
    },
    {
      key: 'rate',
      header: 'Attendance Rate',
      align: 'right',
      render: (row) =>
        row.recordedDays > 0 ? (
          <Badge variant="default" className="tabular-nums">
            {row.attendanceRate}%
          </Badge>
        ) : (
          <span className="text-xs text-muted">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-primary-tint/40 px-4 py-3 text-xs leading-relaxed text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-[11px]">
              Field Agents Only ({data.attendanceScope ?? 'FIELD_AGENT'})
            </Badge>
            <span className="font-medium text-foreground">
              {formatCount(data.metrics.totalRecorded)} recorded attendance rows in window
            </span>
          </div>
          <p className="text-muted">
            {data.semanticsNote} Team Leader personal web attendance is managed on{' '}
            <span className="font-medium text-foreground">/attendance</span> and excluded from
            Field Agent KPIs.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Field Agent Attendance Rate"
          value={data.metrics.totalRecorded > 0 ? data.metrics.attendanceRate : null}
          isUnavailable={data.metrics.totalRecorded === 0}
          suffix="%"
          icon={CalendarCheck}
          periodLabel={periodLabel}
          hint={
            data.metrics.totalRecorded > 0
              ? `${formatCount(attendedRecords)} attended / ${formatCount(data.metrics.totalRecorded)} recorded`
              : '0 recorded entries'
          }
          definition="(Present + Late + Half-Day) divided by total recorded Field Agent attendance records. Days without records are never counted as ABSENT."
        />
        <KpiStatCard
          label="On-Time Punctuality"
          value={attendedRecords > 0 ? data.metrics.punctualityRate : null}
          isUnavailable={attendedRecords === 0}
          suffix="%"
          icon={UserCheck}
          periodLabel={periodLabel}
          hint={`${formatCount(data.metrics.presentRecords)} Present · ${formatCount(data.metrics.lateRecords)} Late · ${formatCount(data.metrics.halfDayRecords)} Half-Day`}
          definition="Present records divided by attended records (Present + Late + Half-Day)."
        />
        <KpiStatCard
          label="Explicit Absences"
          value={data.metrics.absentRecords}
          icon={UserX}
          periodLabel={periodLabel}
          hint={`${formatCount(data.metrics.incompleteRecords)} open punch-outs in period`}
          definition="Attendance rows explicitly saved with status ABSENT; unrecorded calendar days appear separately as Missing in the breakdown table."
        />
        <KpiStatCard
          label="Avg Finalized Duration"
          value={data.metrics.avgWorkingMinutes > 0 ? data.metrics.avgWorkingMinutes : null}
          isUnavailable={data.metrics.avgWorkingMinutes === 0}
          unit="min"
          icon={Clock}
          periodLabel={periodLabel}
          hint={
            data.metrics.avgWorkingMinutes > 0
              ? `${formatDuration(data.metrics.avgWorkingMinutes)} avg across closed shifts`
              : 'No finalized punch-outs'
          }
          definition="Mean elapsed shift minutes across recorded Field Agent attendance rows with completed punch-out (excludes open sessions)."
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Daily Field Agent Attendance Mix</CardTitle>
            <CardDescription>
              Daily distribution across Present, Late, Half-Day, and explicit Absent records
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.dailyTrend.every((d) => d.totalRecorded === 0) ? (
              <EmptyState
                title="No daily attendance records"
                description="No Field Agent attendance punch-ins exist for the selected date range."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Stacked bar chart showing daily attendance status counts across Present, Late, Half Day, and Absent"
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
                      dataKey="present"
                      stackId="a"
                      name="Present"
                      fill={CHART_COLORS.success}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="late"
                      stackId="a"
                      name="Late"
                      fill={CHART_COLORS.warning}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="halfDay"
                      stackId="a"
                      name="Half Day"
                      fill={CHART_COLORS.primary}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="absent"
                      stackId="a"
                      name="Absent"
                      fill={CHART_COLORS.danger}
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
            <CardTitle>Status Distribution Share</CardTitle>
            <CardDescription>
              Proportional breakdown across {formatCount(data.metrics.totalRecorded)} recorded rows
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalRecorded === 0 ? (
              <EmptyState
                title="No status distribution available"
                description="Attendance status distribution renders when records exist."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Donut chart showing Field Agent attendance status distribution"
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

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">
            Field Agent Attendance Breakdown
          </h3>
          <span className="text-xs text-muted">
            {formatCount(data.employeeBreakdown.length)} authorized Field Agents
          </span>
        </div>
        <DataTable
          columns={columns}
          data={paged.items}
          rowKey={(row) => row.employeeId}
          loadingLabel="Loading attendance breakdown"
          emptyTitle="No Field Agents in selected scope"
          emptyDescription="Adjust filters or assign Field Agents to teams to inspect attendance metrics."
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
