'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Building2, Globe, Shield, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';
import { type PlatformAnalyticsResponse } from '@/services/analytics.service';
import { CHART_COLORS, TOOLTIP_STYLE } from './charts-theme';

export function PlatformAnalyticsTab({ data }: { data: PlatformAnalyticsResponse }) {
  const columns: DataTableColumn<PlatformAnalyticsResponse['organizationComparisons'][0]>[] = [
    {
      key: 'org',
      header: 'Organization',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">{row.name}</p>
          <p className="text-xs text-muted">
            {row.industry} • {row.slug}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.isActive ? 'success' : 'danger'}>
          {row.isActive ? 'ACTIVE' : 'SUSPENDED'}
        </Badge>
      ),
    },
    {
      key: 'workforce',
      header: 'TLs / Employees',
      render: (row) => `${row.teamLeadersCount} / ${row.employeesCount}`,
    },
    {
      key: 'att',
      header: 'Attendance %',
      render: (row) => `${row.attendanceRate}%`,
    },
    {
      key: 'visits',
      header: 'Completed Visits',
      render: (row) => row.completedVisits,
    },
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Organizations</CardDescription>
            <Globe className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{data.summary.totalOrganizations}</p>
            <p className="text-xs text-muted">
              {data.summary.activeOrganizations} active • {data.summary.suspendedOrganizations}{' '}
              suspended
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Organization Admins</CardDescription>
            <Shield className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{data.summary.totalOrgAdmins}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Team Leaders</CardDescription>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{data.summary.totalTeamLeaders}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Field Employees</CardDescription>
            <Building2 className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-primary">{data.summary.totalEmployees}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Organization Growth Over Time</CardTitle>
            <CardDescription>Cumulative onboarded client organizations by month</CardDescription>
          </CardHeader>
          <CardContent>
            {data.organizationGrowth.length === 0 ? (
              <EmptyState
                title="No organization growth data"
                description="Onboarded client organizations will appear here."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.organizationGrowth}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="cumulative"
                      name="Total Orgs"
                      stroke={CHART_COLORS.primary}
                      fill={CHART_COLORS.primary}
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Workforce Distribution by Organization</CardTitle>
            <CardDescription>Team Leaders and Field Employees per organization</CardDescription>
          </CardHeader>
          <CardContent>
            {data.organizationComparisons.length === 0 ? (
              <EmptyState
                title="No organizations available"
                description="Organization workforce counts will display here."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.organizationComparisons}>
                    <CartesianGrid stroke={CHART_COLORS.border} strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.muted }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.muted }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="teamLeadersCount"
                      name="Team Leaders"
                      fill={CHART_COLORS.slate}
                    />
                    <Bar
                      dataKey="employeesCount"
                      name="Field Employees"
                      fill={CHART_COLORS.primary}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">
          Client Organization Operational Comparison
        </h3>
        <DataTable
          columns={columns}
          data={data.organizationComparisons}
          rowKey={(row) => row.id}
          emptyTitle="No client organizations"
          emptyDescription="Provision organizations to compare performance across tenants."
        />
      </div>
    </div>
  );
}
