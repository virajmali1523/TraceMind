'use client';

import * as React from 'react';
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
import { CheckCircle2, ClipboardCheck, Clock, Info, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { formatCount, formatDuration } from '@/lib/format';
import { type VisitAnalyticsResponse } from '@/services/analytics.service';
import {
  countActiveNonEmptyDates,
  formatChartDateShort,
  isSingleDayRange,
  paginateSlice,
} from './analytics-helpers';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

const VERIF_COLORS: Record<string, string> = {
  VERIFIED: CHART_COLORS.success,
  PENDING: CHART_COLORS.info,
  FLAGGED: CHART_COLORS.warning,
  REJECTED: CHART_COLORS.danger,
};

export function VisitsAnalyticsTab({ data }: { data: VisitAnalyticsResponse }) {
  const [pageState, setPageState] = React.useState<{
    ref: VisitAnalyticsResponse;
    page: number;
  }>({ ref: data, page: 1 });
  const page = pageState.ref === data ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ ref: data, page: nextPage });
  const periodLabel = `${data.period.startDate} → ${data.period.endDate}`;

  const paged = React.useMemo(
    () => paginateSlice(data.employeeBreakdown, page, 20),
    [data.employeeBreakdown, page],
  );

  const activeOutcomeDenom =
    data.metrics.activeOutcomeDenominator ??
    Math.max(0, data.metrics.totalVisits - data.metrics.cancelledVisits);
  const verifEligibleDenom =
    data.metrics.verificationEligibleDenominator ??
    data.metrics.checkedInVisits + data.metrics.completedVisits;
  const geoEvalCount = data.metrics.geofenceEvaluatedCount ?? 0;
  const geoNotEvalCount = data.metrics.geofenceNotEvaluatedCount ?? 0;

  const singlePointTrend =
    isSingleDayRange(data.period.startDate, data.period.endDate) ||
    countActiveNonEmptyDates(data.dailyTrend, ['total', 'completed', 'verified']) <= 1;

  const columns: DataTableColumn<VisitAnalyticsResponse['employeeBreakdown'][0]>[] = [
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
      key: 'total',
      header: 'Total Visits',
      align: 'right',
      render: (row) => formatCount(row.totalVisits),
    },
    {
      key: 'completed',
      header: 'Checked Out',
      align: 'right',
      render: (row) => formatCount(row.completedVisits),
    },
    {
      key: 'verified',
      header: 'Verified',
      align: 'right',
      render: (row) => formatCount(row.verifiedVisits),
    },
    {
      key: 'flagged',
      header: 'Flagged',
      align: 'right',
      render: (row) =>
        row.flaggedVisits > 0 ? (
          <Badge variant="warning" className="tabular-nums">
            {formatCount(row.flaggedVisits)}
          </Badge>
        ) : (
          <span className="tabular-nums text-xs text-muted">0</span>
        ),
    },
    {
      key: 'geofence',
      header: 'Evaluated Within Geofence',
      align: 'right',
      render: (row) => (
        <Badge variant="outline" className="tabular-nums">
          {formatCount(row.withinGeofence)}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-primary-tint/40 px-4 py-3 text-xs leading-relaxed text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium text-foreground">
            Geofence Evaluation Coverage: {formatCount(geoEvalCount)} evaluated ·{' '}
            {formatCount(geoNotEvalCount)} not evaluated (missing site or check-in coordinates)
          </p>
          <p className="text-muted">
            Visits missing customer site coordinates (
            {formatCount(data.metrics.geofenceNoCustomerCoordsCount ?? 0)}) or check-in coordinates (
            {formatCount(data.metrics.geofenceNoCheckInCoordsCount ?? 0)}) are excluded from geofence
            compliance failures and never recalculated retroactively.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Visit Completion Rate"
          value={activeOutcomeDenom > 0 ? data.metrics.visitCompletionRate : null}
          isUnavailable={activeOutcomeDenom === 0}
          suffix="%"
          icon={ClipboardCheck}
          periodLabel={periodLabel}
          hint={`${formatCount(data.metrics.completedVisits)} / ${formatCount(activeOutcomeDenom)} non-cancelled`}
          definition="CHECKED_OUT visits divided by (Total Visits minus CANCELLED visits)."
        />
        <KpiStatCard
          label="Visit Verification Rate"
          value={verifEligibleDenom > 0 ? data.metrics.visitVerificationRate : null}
          isUnavailable={verifEligibleDenom === 0}
          suffix="%"
          icon={CheckCircle2}
          periodLabel={periodLabel}
          hint={`${formatCount(data.metrics.verifiedVisits)} verified · ${formatCount(data.metrics.pendingVerification)} pending`}
          definition="VERIFIED visits divided by eligible CHECKED_IN + CHECKED_OUT visits (scheduled, missed, and cancelled visits excluded)."
        />
        <KpiStatCard
          label="Geofence Compliance"
          value={geoEvalCount > 0 ? data.metrics.geofenceComplianceRate : null}
          isUnavailable={geoEvalCount === 0}
          suffix="%"
          icon={ShieldCheck}
          periodLabel={periodLabel}
          hint={
            geoEvalCount > 0
              ? `${formatCount(data.metrics.withinGeofenceCount)} within / ${formatCount(geoEvalCount)} evaluated`
              : 'Not evaluated (0 visits have both coords)'
          }
          definition="Check-ins verified within customer geofence radius divided strictly by visits where distanceFromSiteM was evaluated."
        />
        <KpiStatCard
          label="Avg Recorded Duration"
          value={
            data.metrics.avgCompletedDurationMinutes > 0
              ? data.metrics.avgCompletedDurationMinutes
              : null
          }
          isUnavailable={data.metrics.avgCompletedDurationMinutes === 0}
          unit="min"
          icon={Clock}
          periodLabel={periodLabel}
          hint={
            data.metrics.avgCompletedDurationMinutes > 0
              ? `${formatDuration(data.metrics.avgCompletedDurationMinutes)} · ${formatCount(data.metrics.missedVisits)} missed · ${formatCount(data.metrics.cancelledVisits)} cancelled`
              : `${formatCount(data.metrics.scheduledVisits)} scheduled · ${formatCount(data.metrics.missedVisits)} missed`
          }
          definition="Average minutes between checkedInAt and checkedOutAt across CHECKED_OUT visits."
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Daily Visit & Verification Volume</CardTitle>
            <CardDescription>Total vs Checked-Out vs Verified visits per day</CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalVisits === 0 ? (
              <EmptyState
                title="No visits recorded in range"
                description="Visit trends appear once field check-ins or scheduled visits exist."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Area chart displaying daily total visits, checked-out visits, and verified visits"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.dailyTrend}>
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
                      dataKey="total"
                      name="Total Visits"
                      stroke={CHART_COLORS.secondary}
                      fill={CHART_COLORS.secondary}
                      fillOpacity={0.12}
                      dot={singlePointTrend ? { r: 4 } : false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="completed"
                      name="Checked Out"
                      stroke={CHART_COLORS.primary}
                      fill={CHART_COLORS.primary}
                      fillOpacity={0.14}
                      dot={singlePointTrend ? { r: 4 } : false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="verified"
                      name="Verified"
                      stroke={CHART_COLORS.success}
                      fill={CHART_COLORS.success}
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
            <CardTitle>Verification Outcome Mix</CardTitle>
            <CardDescription>
              Split across Verified ({formatCount(data.metrics.verifiedVisits)}), Pending (
              {formatCount(data.metrics.pendingVerification)}), Flagged (
              {formatCount(data.metrics.flaggedVisits)}), and Rejected (
              {formatCount(data.metrics.rejectedVisits)})
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalVisits === 0 ? (
              <EmptyState
                title="No visit verification data"
                description="Verification outcomes render when visits exist in range."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Donut chart showing visit verification distribution"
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
                          fill={VERIF_COLORS[entry.status] ?? CHART_COLORS.neutral}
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

      {data.teamComparison.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Team Visit Volume & Verification Rate</CardTitle>
            <CardDescription>
              Completed visit counts (left axis) vs verified share of checked-in/out visits (right
              axis %)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              className="h-64 w-full min-w-0"
              role="img"
              aria-label="Dual-axis bar chart showing completed visits count on left axis and verification rate percentage on right axis by team"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.teamComparison}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="name" tick={CHART_AXIS_TICK} />
                  <YAxis yAxisId="left" tick={CHART_AXIS_TICK} allowDecimals={false} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tick={CHART_AXIS_TICK}
                    unit="%"
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="completedVisits"
                    name="Completed Visits"
                    fill={CHART_COLORS.primary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    yAxisId="right"
                    dataKey="visitVerificationRate"
                    name="Verification Rate %"
                    fill={CHART_COLORS.success}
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
            Field Agent Visit Performance
          </h3>
          <span className="text-xs text-muted">
            {formatCount(data.employeeBreakdown.length)} employees with visits in period
          </span>
        </div>
        <DataTable
          columns={columns}
          data={paged.items}
          rowKey={(row) => row.employeeId}
          loadingLabel="Loading visit performance breakdown"
          emptyTitle="No visit records in range"
          emptyDescription="Adjust filters or await field visit check-ins."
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
