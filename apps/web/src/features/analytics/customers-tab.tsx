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
import { Briefcase, Building2, CheckCircle2, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { type CustomerAnalyticsResponse } from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';

export function CustomersAnalyticsTab({ data }: { data: CustomerAnalyticsResponse }) {
  const columns: DataTableColumn<CustomerAnalyticsResponse['customerBreakdown'][0]>[] = [
    {
      key: 'customer',
      header: 'Customer / Site',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">{row.name}</p>
          <p className="text-xs text-muted">
            {row.companyName} • {row.city}
          </p>
        </div>
      ),
    },
    {
      key: 'geofence',
      header: 'Geofence',
      render: (row) => <Badge variant="outline">{row.geofenceRadiusM}m</Badge>,
    },
    {
      key: 'visits',
      header: 'Visits (Total / Verified)',
      render: (row) => `${row.totalVisits} / ${row.verifiedVisits}`,
    },
    {
      key: 'asn',
      header: 'Assignments (Done / Total)',
      render: (row) => `${row.completedAssignments} / ${row.totalAssignments}`,
    },
    {
      key: 'lastVisit',
      header: 'Last Visit',
      render: (row) => (
        <span className="text-xs text-muted">
          {row.lastVisitAt ? new Date(row.lastVisitAt).toLocaleDateString() : 'Never'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Total Customers</CardDescription>
            <Building2 className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{data.metrics.totalCustomers}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Engaged Customers</CardDescription>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-success">{data.metrics.engagedCustomers}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Period Visits</CardDescription>
            <MapPin className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-primary">{data.metrics.totalVisitsInPeriod}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Period Assignments</CardDescription>
            <Briefcase className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.totalAssignmentsInPeriod}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Top Customers by Visit Frequency</CardTitle>
          <CardDescription>Most visited customer sites in the selected date window</CardDescription>
        </CardHeader>
        <CardContent>
          {data.topCustomers.every((c) => c.totalVisits === 0) ? (
            <EmptyState
              title="No customer visits in period"
              description="Customer engagement bars render once site visits are recorded."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topCustomers}>
                  <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="totalVisits" name="Total Visits" fill={CHART_COLORS.slate} />
                  <Bar dataKey="verifiedVisits" name="Verified Visits" fill={CHART_COLORS.primary} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">Customer Engagement Report</h3>
        <DataTable
          columns={columns}
          data={data.customerBreakdown}
          rowKey={(row) => row.customerId}
          emptyTitle="No customers in scope"
          emptyDescription="Add customers to inspect visit frequency and assignment engagement."
        />
      </div>
    </div>
  );
}
