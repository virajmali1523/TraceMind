'use client';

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
import { CheckCircle2, ClipboardCheck, Clock, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { type VisitAnalyticsResponse } from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';

const VERIF_COLORS: Record<string, string> = {
  VERIFIED: CHART_COLORS.success,
  PENDING: CHART_COLORS.warning,
  FLAGGED: CHART_COLORS.primary,
  REJECTED: CHART_COLORS.danger,
};

export function VisitsAnalyticsTab({ data }: { data: VisitAnalyticsResponse }) {
  const columns: DataTableColumn<VisitAnalyticsResponse['employeeBreakdown'][0]>[] = [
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
    { key: 'total', header: 'Total Visits', render: (row) => row.totalVisits },
    { key: 'completed', header: 'Completed', render: (row) => row.completedVisits },
    { key: 'verified', header: 'Verified', render: (row) => row.verifiedVisits },
    { key: 'flagged', header: 'Flagged', render: (row) => row.flaggedVisits },
    {
      key: 'geofence',
      header: 'Within Geofence',
      render: (row) => <Badge variant="outline">{row.withinGeofence}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Total / Completed</CardDescription>
            <ClipboardCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.totalVisits} / {data.metrics.completedVisits}
            </p>
            <p className="text-xs text-muted">
              Completion Rate: {data.metrics.visitCompletionRate}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Verified / Pending</CardDescription>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-success">
              {data.metrics.verifiedVisits} / {data.metrics.pendingVerification}
            </p>
            <p className="text-xs text-muted">
              Verification Rate: {data.metrics.visitVerificationRate}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Geofence Compliance</CardDescription>
            <ShieldCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-primary">
              {data.metrics.geofenceComplianceRate}%
            </p>
            <p className="text-xs text-muted">
              Flagged: {data.metrics.flaggedVisits} • Rejected: {data.metrics.rejectedVisits}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Avg Visit Duration</CardDescription>
            <Clock className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {data.metrics.avgCompletedDurationMinutes}m
            </p>
            <p className="text-xs text-muted">
              Scheduled: {data.metrics.scheduledVisits} • Missed: {data.metrics.missedVisits}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Daily Visit & Verification Trend</CardTitle>
            <CardDescription>Total visits vs completed vs verified per day</CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalVisits === 0 ? (
              <EmptyState
                title="No visits recorded in range"
                description="Visit trends will appear once field check-ins occur."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.dailyTrend}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Total Visits"
                      stroke={CHART_COLORS.slate}
                      fill={CHART_COLORS.slate}
                      fillOpacity={0.12}
                    />
                    <Area
                      type="monotone"
                      dataKey="completed"
                      name="Completed"
                      stroke={CHART_COLORS.primary}
                      fill={CHART_COLORS.primary}
                      fillOpacity={0.15}
                    />
                    <Area
                      type="monotone"
                      dataKey="verified"
                      name="Verified"
                      stroke={CHART_COLORS.success}
                      fill={CHART_COLORS.success}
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
            <CardTitle>Verification Status Distribution</CardTitle>
            <CardDescription>Outcome breakdown across reviewed & pending visits</CardDescription>
          </CardHeader>
          <CardContent>
            {data.metrics.totalVisits === 0 ? (
              <EmptyState
                title="No visit verification data"
                description="Verification outcomes render when visits exist in range."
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
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.teamComparison}>
                  <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="completedVisits"
                    name="Completed Visits"
                    fill={CHART_COLORS.primary}
                  />
                  <Bar
                    dataKey="visitVerificationRate"
                    name="Verification Rate %"
                    fill={CHART_COLORS.success}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">Employee Visit Performance</h3>
        <DataTable
          columns={columns}
          data={data.employeeBreakdown}
          rowKey={(row) => row.employeeId}
          emptyTitle="No visit records in range"
          emptyDescription="Adjust filters or await field visit check-ins."
        />
      </div>
    </div>
  );
}
