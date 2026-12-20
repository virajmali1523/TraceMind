'use client';

import * as React from 'react';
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
import { Building2, Cpu, Globe, Shield, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState, InlineErrorBanner } from '@/components/ui/states';
import { formatCount } from '@/lib/format';
import type { AIAdminOverviewResponse } from '@tracemind/shared-types';
import { type PlatformAnalyticsResponse } from '@/services/analytics.service';
import { CHART_AXIS_TICK, CHART_COLORS, CHART_GRID_PROPS, TOOLTIP_STYLE } from './charts-theme';
import { KpiStatCard } from './kpi-stat-card';

export function PlatformAnalyticsTab({
  data,
  aiAdmin,
  aiAdminLoading,
  aiAdminError,
  onRetryAiAdmin,
}: {
  data: PlatformAnalyticsResponse;
  aiAdmin?: AIAdminOverviewResponse;
  aiAdminLoading?: boolean;
  aiAdminError?: boolean;
  onRetryAiAdmin?: () => void;
}) {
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

  const superAdminsCount =
    data.summary.totalSuperAdmins ??
    Math.max(
      0,
      data.summary.totalUsers -
        data.summary.totalOrgAdmins -
        data.summary.totalTeamLeaders -
        data.summary.totalEmployees,
    );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Organizations"
          value={data.summary.totalOrganizations}
          icon={Globe}
          periodLabel="Platform UTC registry"
          hint={`${formatCount(data.summary.activeOrganizations)} active · ${formatCount(data.summary.suspendedOrganizations)} suspended`}
          definition="Non-deleted client organizations provisioned on the TraceMind platform."
        />
        <KpiStatCard
          label="Organization Admins"
          value={data.summary.totalOrgAdmins}
          icon={Shield}
          periodLabel="Administrative accounts"
          hint={`${formatCount(data.summary.totalUsers)} total accounts (incl. ${formatCount(superAdminsCount)} Super Admins)`}
          definition="Organization-level administrator accounts across selected client tenants."
        />
        <KpiStatCard
          label="Team Leaders"
          value={data.summary.totalTeamLeaders}
          icon={Users}
          periodLabel="Structural directory"
          hint={`Across ${formatCount(data.summary.totalTeams)} teams`}
          definition="Team Leader accounts managing operational teams inside registered tenants."
        />
        <KpiStatCard
          label="Field Employees"
          value={data.summary.totalEmployees}
          icon={Building2}
          periodLabel="Mobile-only accounts"
          hint="Registered mobile accounts"
          definition="Field Agent mobile accounts registered across client organizations (no operational metrics exposed)."
        />
      </div>

      {/* Authorized AI Infrastructure & Quota Health Card */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4 text-primary" aria-hidden="true" />
              Platform AI Infrastructure & Quota Health
            </CardTitle>
            <CardDescription>
              Aggregate LLM gateway status, token quotas, and 30-day usage telemetry (zero client
              prompts or operational content)
            </CardDescription>
          </div>
          {aiAdmin ? (
            <Badge
              variant={
                aiAdmin.serviceAvailability.serviceState === 'ready'
                  ? 'success'
                  : aiAdmin.serviceAvailability.serviceState === 'disabled'
                    ? 'neutral'
                    : 'warning'
              }
            >
              Service: {aiAdmin.serviceAvailability.serviceState.toUpperCase()}
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          {aiAdminError ? (
            <InlineErrorBanner
              message="Unable to load AI infrastructure telemetry right now."
              onRetry={onRetryAiAdmin}
            />
          ) : aiAdminLoading || !aiAdmin ? (
            <p className="text-xs text-muted">Loading AI infrastructure telemetry…</p>
          ) : (
            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
                <p className="text-muted">Provider / Model</p>
                <p className="mt-1 font-mono font-semibold text-foreground">
                  {aiAdmin.serviceAvailability.model || 'Not configured'}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
                <p className="text-muted">30-Day AI Requests</p>
                <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                  {formatCount(aiAdmin.totals.totalRequests)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
                <p className="text-muted">30-Day Total Tokens</p>
                <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                  {aiAdmin.totals.totalTokens !== null ? formatCount(aiAdmin.totals.totalTokens) : '0'}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
                <p className="text-muted">Monthly Token Cap</p>
                <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                  {formatCount(aiAdmin.limits.monthlyOrgTokenLimit)}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Organization Growth Over Time</CardTitle>
            <CardDescription>Cumulative onboarded client organizations by month (UTC)</CardDescription>
          </CardHeader>
          <CardContent>
            {data.organizationGrowth.length === 0 ? (
              <EmptyState
                title="No organization growth data"
                description="Onboarded client organizations appear here."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0 overflow-hidden"
                role="img"
                aria-label="Area chart showing cumulative organization growth by month"
              >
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
                      dot={{ r: 3 }}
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
                description="Organization account counts display here."
              />
            ) : (
              <div
                className="h-72 w-full min-w-0 overflow-hidden"
                role="img"
                aria-label="Grouped bar chart showing Team Leaders and Field Employees registered per tenant"
              >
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
                      fill={CHART_COLORS.secondary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="employeesCount"
                      name="Field Employees"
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
      </div>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">
          Client Organization Directory Summary
        </h3>
        <DataTable
          columns={columns}
          data={data.organizationSummaries}
          rowKey={(row) => row.id}
          loadingLabel="Loading organization summary"
          emptyTitle="No client organizations"
          emptyDescription="Provision organizations to track platform directory scale."
        />
      </div>
    </div>
  );
}
