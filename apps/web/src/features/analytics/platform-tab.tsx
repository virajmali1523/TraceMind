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
import { formatCount } from '@/lib/format';
import { type PlatformAnalyticsResponse } from '@/services/analytics.service';
import { CHART_AXIS_TICK, CHART_COLORS, CHART_GRID_PROPS, TOOLTIP_STYLE } from './charts-theme';

export function PlatformAnalyticsTab({ data }: { data: PlatformAnalyticsResponse }) {
  const columns: DataTableColumn<PlatformAnalyticsResponse['organizationSummaries'][number]>[] = [
    {
      key: 'org',
      header: 'Organization',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{row.name}</p>
          <p className="truncate text-xs text-muted">
            {row.industry} · <span className="font-mono">{row.slug}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.isActive ? 'success' : 'danger'}>
          {row.isActive ? 'Active' : 'Suspended'}
        </Badge>
      ),
    },
    {
      key: 'teams',
      header: 'Teams',
      align: 'right',
      render: (row) => formatCount(row.teamsCount),
    },
    {
      key: 'orgAdmins',
      header: 'Org Admins',
      align: 'right',
      render: (row) => formatCount(row.orgAdminsCount),
    },
    {
      key: 'tls',
      header: 'Team Leaders',
      align: 'right',
      render: (row) => formatCount(row.teamLeadersCount),
    },
    {
      key: 'employees',
      header: 'Field Employees',
      align: 'right',
      render: (row) => formatCount(row.employeesCount),
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (row) => (
        <span className="font-mono text-xs text-muted">{row.createdAt.slice(0, 10)}</span>
      ),
    },
  ];

  const orgBars = data.organizationSummaries.map((item) => ({
    ...item,
    shortName: item.name.length > 13 ? `${item.name.slice(0, 12)}…` : item.name,
  }));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Organizations</CardDescription>
            <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {formatCount(data.summary.totalOrganizations)}
            </p>
            <p className="text-xs tabular-nums text-muted">
              {formatCount(data.summary.activeOrganizations)} active ·{' '}
              {formatCount(data.summary.suspendedOrganizations)} suspended
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">
              Organization Admins
            </CardDescription>
            <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {formatCount(data.summary.totalOrgAdmins)}
            </p>
            <p className="text-xs tabular-nums text-muted">
              {formatCount(data.summary.totalUsers)} total platform accounts
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Team Leaders</CardDescription>
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {formatCount(data.summary.totalTeamLeaders)}
            </p>
            <p className="text-xs tabular-nums text-muted">
              Across {formatCount(data.summary.totalTeams)} teams
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardDescription className="text-xs font-semibold uppercase">Field Employees</CardDescription>
            <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-primary">
              {formatCount(data.summary.totalEmployees)}
            </p>
            <p className="text-xs text-muted">Registered mobile accounts</p>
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
              <div className="h-72 w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.organizationGrowth}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="month" tick={CHART_AXIS_TICK} />
                    <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="cumulative"
                      name="Total Orgs"
                      stroke={CHART_COLORS.primary}
                      fill={CHART_COLORS.primary}
                      fillOpacity={0.18}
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
            <CardTitle>Account Distribution by Organization</CardTitle>
            <CardDescription>
              Registered Team Leaders and Field Employee accounts per tenant
            </CardDescription>
          </CardHeader>
          <CardContent>
            {orgBars.length === 0 ? (
              <EmptyState
                title="No organizations available"
                description="Organization account counts will display here."
              />
            ) : (
              <div className="h-72 w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={orgBars} margin={{ top: 4, right: 8, left: -12, bottom: 8 }}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="shortName"
                      tick={CHART_AXIS_TICK}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={48}
                    />
                    <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="teamLeadersCount"
                      name="Team Leaders"
                      fill={CHART_COLORS.slate}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="employeesCount"
                      name="Field Employees"
                      fill={CHART_COLORS.primary}
                      isAnimationActive={false}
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
          Client Organization Directory Summary
        </h3>
        <DataTable
          columns={columns}
          data={data.organizationSummaries}
          rowKey={(row) => row.id}
          emptyTitle="No client organizations"
          emptyDescription="Provision organizations to track platform directory scale."
        />
      </div>
    </div>
  );
}
