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
import { Briefcase, Building2, CheckCircle2, Info, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { formatCount } from '@/lib/format';
import { type CustomerAnalyticsResponse } from '@/services/analytics.service';
import { paginateSlice } from './analytics-helpers';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

export function CustomersAnalyticsTab({
  data,
  isTeamLeader,
}: {
  data: CustomerAnalyticsResponse;
  isTeamLeader?: boolean;
}) {
  const [pageState, setPageState] = React.useState<{
    ref: CustomerAnalyticsResponse;
    page: number;
  }>({ ref: data, page: 1 });
  const page = pageState.ref === data ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ ref: data, page: nextPage });
  const periodLabel = `${data.period.startDate} → ${data.period.endDate}`;

  const paged = React.useMemo(
    () => paginateSlice(data.customerBreakdown, page, 20),
    [data.customerBreakdown, page],
  );

  const columns: DataTableColumn<CustomerAnalyticsResponse['customerBreakdown'][0]>[] = [
    {
      key: 'customer',
      header: 'Customer / Site',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{row.name}</p>
          <p className="truncate text-xs text-muted">
            {row.companyName} · {row.city}
          </p>
        </div>
      ),
    },
    {
      key: 'geofence',
      header: 'Geofence Limit',
      align: 'right',
      render: (row) => (
        <Badge variant="outline" className="tabular-nums">
          {formatCount(row.geofenceRadiusM)}m
        </Badge>
      ),
    },
    {
      key: 'visits',
      header: 'Visits (Total / Verified)',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums">
          {formatCount(row.totalVisits)} / {formatCount(row.verifiedVisits)}
        </span>
      ),
    },
    {
      key: 'asn',
      header: 'Assignments (Done / Total)',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums">
          {formatCount(row.completedAssignments)} / {formatCount(row.totalAssignments)}
        </span>
      ),
    },
    {
      key: 'lastVisit',
      header: 'Last Visit',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums text-xs text-muted">
          {row.lastVisitAt ? row.lastVisitAt.slice(0, 10) : 'No visit in period'}
        </span>
      ),
    },
  ];

  const topChartRows = data.topCustomers.map((c) => ({
    ...c,
    shortName: c.name.length > 14 ? `${c.name.slice(0, 13)}…` : c.name,
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-primary-tint/40 px-4 py-3 text-xs leading-relaxed text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span>
          {isTeamLeader
            ? 'Customer master profiles are shared across your organization, while all visit counts, verification metrics, and assignment activity reflect strictly your assigned teams. Zero activity in a period does not imply account churn.'
            : 'Customer engagement counts reflect recorded visits and assignments in the selected window. Customers with zero activity in range may simply fall outside the active cadence.'}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Customer Sites"
          value={data.metrics.totalCustomers}
          icon={Building2}
          periodLabel="Authorized directory"
          hint="Active customer accounts"
          definition="Non-deleted customer sites visible inside the organization directory."
        />
        <KpiStatCard
          label="Engaged in Period"
          value={data.metrics.engagedCustomers}
          icon={CheckCircle2}
          periodLabel={periodLabel}
          hint={
            data.metrics.totalCustomers > 0
              ? `${Math.round((data.metrics.engagedCustomers / data.metrics.totalCustomers) * 100)}% with >=1 scoped visit/task`
              : '0 customers'
          }
          definition="Customers with at least one authorized visit or non-cancelled assignment recorded in the selected date range."
        />
        <KpiStatCard
          label="Site Visits in Period"
          value={data.metrics.totalVisitsInPeriod}
          icon={MapPin}
          periodLabel={periodLabel}
          hint="Within authorized scope"
          definition="Total customer site visits matching the active role, team, employee, and date filters."
        />
        <KpiStatCard
          label="Customer Assignments"
          value={data.metrics.totalAssignmentsInPeriod}
          icon={Briefcase}
          periodLabel={periodLabel}
          hint="Created in selected period"
          definition="Assignments associated with authorized customers created during the active date range."
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Top Customers by Visit Frequency</CardTitle>
          <CardDescription>
            Top 10 most visited customer sites within your authorized scope ({periodLabel})
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.topCustomers.every((c) => c.totalVisits === 0) ? (
            <EmptyState
              title="No customer visits in period"
              description="Customer engagement bars render once site visits are recorded."
            />
          ) : (
            <div
              className="h-72 w-full min-w-0"
              role="img"
              aria-label="Bar chart displaying top 10 customers by total visits and verified visits"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topChartRows} margin={{ top: 4, right: 8, left: -12, bottom: 8 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis
                    dataKey="shortName"
                    tick={CHART_AXIS_TICK}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={46}
                  />
                  <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="totalVisits"
                    name="Total Visits"
                    fill={CHART_COLORS.secondary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="verifiedVisits"
                    name="Verified Visits"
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

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">Customer Engagement Report</h3>
          <span className="text-xs text-muted">
            {formatCount(data.customerBreakdown.length)} customer accounts
          </span>
        </div>
        <DataTable
          columns={columns}
          data={paged.items}
          rowKey={(row) => row.customerId}
          loadingLabel="Loading customer engagement"
          emptyTitle="No customers in scope"
          emptyDescription="Add customers to inspect visit frequency and assignment engagement."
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
