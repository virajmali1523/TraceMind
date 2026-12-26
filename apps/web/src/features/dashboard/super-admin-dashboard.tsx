'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  Building2,
  Cpu,
  GitBranch,
  Globe,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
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
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { ChartSkeleton, DashboardSkeleton, ListSkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import {
  CHART_AXIS_TICK,
  CHART_AXIS_TICK_COMPACT,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  analyticsService,
  type PlatformAnalyticsResponse,
} from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { operationsService } from '@/services/operations.service';
import { DashboardHeader } from './dashboard-header';
import {
  DEFAULT_DASHBOARD_DATE_STATE,
  isCustomDateRangeValid,
  toAnalyticsFilters,
  type DashboardDateState,
} from './dashboard-types';
import { QuickActionsCard } from './dashboard-widgets';

function formatCompactRoleAxisLabel(roleLabel: string): string {
  const lower = roleLabel.toLowerCase();
  if (lower.includes('organization')) return 'Org Admins';
  if (lower.includes('team')) return 'Team Leads';
  if (lower.includes('field') || lower.includes('agent')) return 'Field Agents';
  if (lower.includes('super')) return 'Super Admins';
  return roleLabel;
}

export function SuperAdminDashboard() {
  const { user } = useAuth();
  const [dateState, setDateState] = React.useState<DashboardDateState>(DEFAULT_DASHBOARD_DATE_STATE);
  const filters = React.useMemo(() => toAnalyticsFilters(dateState), [dateState]);
  const validRange = isCustomDateRangeValid(dateState);
  const rangeKey = `${dateState.preset}:${dateState.startDate}:${dateState.endDate}`;

  const platformQuery = useQuery({
    queryKey: ['dashboard', 'platform-governance', user?.id, user?.role, rangeKey],
    queryFn: () => analyticsService.getPlatformAnalytics(filters),
    enabled: Boolean(user) && validRange,
  });

  const aiAdminQuery = useQuery({
    queryKey: ['dashboard', 'ai-admin-overview', user?.id, user?.role],
    queryFn: () => intelligenceService.getAdminOverview({ days: 30 }),
    enabled: Boolean(user),
  });

  const auditQuery = useQuery({
    queryKey: ['dashboard', 'platform-audit', user?.id, user?.role],
    queryFn: () => operationsService.getAuditLogs(undefined),
    enabled: Boolean(user),
  });

  const initialLoading = platformQuery.isLoading && !platformQuery.data;

  if (initialLoading) {
    return <DashboardSkeleton role={user?.role} />;
  }

  if (platformQuery.isError) {
    const message =
      platformQuery.error instanceof ApiClientError
        ? platformQuery.error.message
        : 'Unable to load platform governance metrics.';
    return (
      <ErrorState
        description={message}
        onRetry={() => {
          void platformQuery.refetch();
        }}
      />
    );
  }

  const platform = platformQuery.data;
  const aiAdmin = aiAdminQuery.data;
  const auditItems = (auditQuery.data?.items ?? []).slice(0, 6);

  const periodSummary = platform
    ? `${platform.period.startDate} to ${platform.period.endDate}`
    : undefined;
  const isRefreshing = platformQuery.isFetching || aiAdminQuery.isFetching;

  const orgColumns: DataTableColumn<PlatformAnalyticsResponse['organizationSummaries'][number]>[] = [
    {
      key: 'organization',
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
      key: 'teamsCount',
      header: 'Teams',
      align: 'right',
      render: (row) => formatCount(row.teamsCount),
    },
    {
      key: 'orgAdminsCount',
      header: 'Org Admins',
      align: 'right',
      render: (row) => formatCount(row.orgAdminsCount),
    },
    {
      key: 'teamLeadersCount',
      header: 'Team Leaders',
      align: 'right',
      render: (row) => formatCount(row.teamLeadersCount),
    },
    {
      key: 'employeesCount',
      header: 'Field Employees',
      align: 'right',
      render: (row) => formatCount(row.employeesCount),
    },
    {
      key: 'createdAt',
      header: 'Onboarded',
      render: (row) => (
        <span className="font-mono text-xs text-muted">{row.createdAt.slice(0, 10)}</span>
      ),
    },
  ];

  const queueTotalWaiting =
    aiAdmin?.queues.reduce((sum, q) => sum + Math.max(0, q.waiting + q.active), 0) ?? 0;

  return (
    <div className="space-y-6">
      <DashboardHeader
        title="Platform Overview"
        subtitle="Tenant provisioning, account directory structure, AI quota consumption, and platform health"
        scopeBadge="Platform Governance"
        timezoneLabel={platform?.period.timezone ?? 'UTC'}
        periodSummary={periodSummary}
        dateState={dateState}
        onDateStateChange={setDateState}
        primaryAction={{ label: 'Manage Organizations', href: '/platform/organizations' }}
        isFetching={isRefreshing}
        onRefresh={() => {
          void platformQuery.refetch();
          void aiAdminQuery.refetch();
          void auditQuery.refetch();
        }}
      />

      {aiAdminQuery.isError || auditQuery.isError ? (
        <InlineErrorBanner
          message="Some platform governance telemetry panels could not refresh. Core directory metrics remain available."
          onRetry={() => {
            void aiAdminQuery.refetch();
            void auditQuery.refetch();
          }}
        />
      ) : null}

      <section aria-label="Platform governance metrics">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiStatCard
            label="Client Organizations"
            value={platform?.summary.totalOrganizations ?? null}
            icon={Globe}
            periodLabel="Tenant registry"
            hint={
              platform
                ? `${formatCount(platform.summary.activeOrganizations)} active · ${formatCount(platform.summary.suspendedOrganizations)} suspended`
                : 'Organization directory'
            }
            definition="Total provisioned client organizations separated into active and suspended workspaces."
          />
          <KpiStatCard
            label="Registered Platform Users"
            value={platform?.summary.totalUsers ?? null}
            icon={Users}
            periodLabel="All roles"
            hint={
              platform
                ? `${formatCount(platform.summary.totalTeams)} teams configured`
                : 'Global account directory'
            }
            definition="All non-deleted user accounts registered across TraceMind (Platform and Tenant accounts)."
          />
          <KpiStatCard
            label="Organization Admins"
            value={platform?.summary.totalOrgAdmins ?? null}
            icon={Shield}
            periodLabel="Tenant owners"
            hint="Organization governance accounts"
            definition="Administrator accounts responsible for operating their respective client organizations."
          />
          <KpiStatCard
            label="Team Leaders"
            value={platform?.summary.totalTeamLeaders ?? null}
            icon={GitBranch}
            periodLabel="Directory roster"
            hint="Web team manager accounts"
            definition="Assigned Team Leader accounts across all registered organizations."
          />
          <KpiStatCard
            label="Field Employees"
            value={platform?.summary.totalEmployees ?? null}
            icon={Users}
            periodLabel="Mobile-only accounts"
            hint="No web portal access"
            definition="Registered mobile Field Employee accounts across client organizations (count only; operational data stays private to each organization)."
          />
          <KpiStatCard
            label="AI Service Requests"
            value={aiAdmin ? aiAdmin.totals.totalRequests : null}
            icon={Cpu}
            periodLabel="Last 30 days"
            hint={
              aiAdmin
                ? `Service ${aiAdmin.serviceAvailability.serviceState.replace(/_/g, ' ')} · ${formatCount(queueTotalWaiting)} queued/active jobs`
                : 'Platform AI service'
            }
            definition="Aggregated platform AI request metadata and queue state without accessing tenant operational payloads."
            isLoading={aiAdminQuery.isLoading && !aiAdmin}
            isUnavailable={aiAdminQuery.isError}
          />
        </div>
      </section>

      <section aria-label="Platform adoption and role charts" className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Organization Growth Over Time</CardTitle>
            <CardDescription>Cumulative onboarded client organizations by month</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            {!platform || platform.organizationGrowth.length === 0 ? (
              <EmptyState
                title="No organization onboarding history"
                description="Provisioned organizations will populate the onboarding timeline."
              />
            ) : (
              <figure aria-label="Organization growth over time" className="min-w-0 space-y-2 overflow-hidden">
                <div className="h-72 w-full min-w-0 overflow-hidden">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={platform.organizationGrowth}>
                      <CartesianGrid {...CHART_GRID_PROPS} />
                      <XAxis dataKey="month" tick={CHART_AXIS_TICK} />
                      <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(val: unknown) => formatCount(Number(val))}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Area
                        type="monotone"
                        dataKey="cumulative"
                        name="Cumulative Organizations"
                        stroke={CHART_COLORS.primary}
                        fill={CHART_COLORS.primary}
                        fillOpacity={0.18}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <figcaption className="sr-only">
                  Monthly cumulative organization onboarding count across TraceMind.
                </figcaption>
              </figure>
            )}
          </CardContent>
        </Card>

        {!platform ? (
          <ChartSkeleton heightClass="h-72" />
        ) : (
          <Card className="flex flex-col">
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div className="min-w-0">
                <CardTitle>Platform Role Distribution</CardTitle>
                <CardDescription>
                  Registered user accounts grouped by TraceMind RBAC role
                </CardDescription>
              </div>
              <Link
                href="/platform/users"
                className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Global users</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>
            <CardContent className="flex-1">
              {platform.roleDistribution.length === 0 ? (
                <EmptyState
                  title="No registered accounts"
                  description="Account distribution across roles will appear here."
                />
              ) : (
                <figure aria-label="Platform role distribution" className="min-w-0 space-y-2 overflow-hidden">
                  <div className="h-72 w-full min-w-0 overflow-hidden">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={platform.roleDistribution.map((entry) => ({
                          roleLabel: entry.role,
                          shortLabel: formatCompactRoleAxisLabel(entry.role),
                          count: entry.count,
                        }))}
                        margin={{ top: 4, right: 8, left: -12, bottom: 10 }}
                      >
                        <CartesianGrid {...CHART_GRID_PROPS} />
                        <XAxis
                          dataKey="shortLabel"
                          tick={CHART_AXIS_TICK_COMPACT}
                          interval={0}
                        />
                        <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelFormatter={(_label, payload) =>
                            (payload?.[0]?.payload as { roleLabel?: string } | undefined)?.roleLabel ??
                            String(_label ?? '')
                          }
                          formatter={(val: unknown) => formatCount(Number(val))}
                        />
                        <Bar
                          dataKey="count"
                          name="Registered Accounts"
                          fill={CHART_COLORS.secondary}
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <figcaption className="sr-only">
                    Account distribution across Organization Admins, Team Leaders, Field Employees,
                    and Super Admins.
                  </figcaption>
                </figure>
              )}
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-label="Client organization administrative directory">
        <Card>
          <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <CardTitle>Organization Directory Summary</CardTitle>
              <CardDescription>
                Administrative status, team count, and account hierarchy per client organization
              </CardDescription>
            </div>
            <Link
              href="/platform/organizations"
              className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Manage organizations</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={orgColumns}
              data={platform?.organizationSummaries ?? []}
              rowKey={(row) => row.id}
              isLoading={platformQuery.isLoading && !platform}
              isFetching={platformQuery.isFetching && Boolean(platform)}
              emptyTitle="No organizations registered"
              emptyDescription="Provision a client organization to manage tenants."
            />
          </CardContent>
        </Card>
      </section>

      <section
        aria-label="AI infrastructure usage, governance audit trail, and shortcuts"
        className="grid gap-6 lg:grid-cols-3"
      >
        <Card className="flex flex-col">
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <CardTitle className="text-base">AI Infrastructure & Quotas</CardTitle>
              </div>
              <CardDescription className="mt-0.5">
                Service health, token metadata, and BullMQ queues (last 30 days)
              </CardDescription>
            </div>
            <Link
              href="/settings"
              className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>AI Admin</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent className="flex-1 space-y-3">
            {aiAdminQuery.isLoading && !aiAdmin ? (
              <ListSkeleton rows={4} compact label="Loading AI infrastructure telemetry" />
            ) : aiAdminQuery.isError || !aiAdmin ? (
              <InlineErrorBanner
                message="Unable to load AI quota and queue telemetry."
                onRetry={() => void aiAdminQuery.refetch()}
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle/50 p-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {aiAdmin.serviceAvailability.provider.toUpperCase()} ·{' '}
                      {aiAdmin.serviceAvailability.model ?? 'Model unconfigured'}
                    </p>
                    <p className="text-[11px] tabular-nums text-muted">
                      {formatCount(aiAdmin.totals.succeededRequests)} succeeded ·{' '}
                      {formatCount(aiAdmin.totals.fallbackRequests)} fallback ·{' '}
                      {formatCount(aiAdmin.totals.failedRequests)} failed
                    </p>
                  </div>
                  <Badge variant={aiAdmin.serviceAvailability.aiEnabled ? 'success' : 'neutral'}>
                    {aiAdmin.serviceAvailability.serviceState.replace(/_/g, ' ').toUpperCase()}
                  </Badge>
                </div>

                <dl className="divide-y divide-border/70 text-sm">
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-muted">Total Reported Tokens</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {aiAdmin.totals.totalTokens !== null
                        ? formatCount(aiAdmin.totals.totalTokens)
                        : '0 (Fallbacks)'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-muted">Org Daily / Monthly Limit</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {formatCount(aiAdmin.limits.dailyOrgTokenLimit)} /{' '}
                      {formatCount(aiAdmin.limits.monthlyOrgTokenLimit)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-muted">Active Background Queues</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {formatCount(aiAdmin.queues.length)} queues ({formatCount(queueTotalWaiting)} pending)
                    </dd>
                  </div>
                </dl>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <CardTitle className="text-base">Recent Platform Audit Trail</CardTitle>
              </div>
              <CardDescription className="mt-0.5">
                Tenant provisioning, status changes, and platform authentication events
              </CardDescription>
            </div>
            <Link
              href="/settings"
              className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>All logs</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent className="flex-1">
            {auditQuery.isLoading && !auditQuery.data ? (
              <ListSkeleton rows={5} compact label="Loading governance audit events" />
            ) : auditQuery.isError ? (
              <InlineErrorBanner
                message="Unable to load governance audit events."
                onRetry={() => void auditQuery.refetch()}
              />
            ) : auditItems.length === 0 ? (
              <EmptyState
                title="No governance events recorded"
                description="Organization provisioning and authentication events appear here."
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {auditItems.map((ev) => (
                  <li key={ev.id} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {ev.action}
                      </Badge>
                      <span className="font-mono text-[11px] text-muted">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">
                      {ev.actor
                        ? `${ev.actor.firstName} ${ev.actor.lastName} (${ev.actor.email})`
                        : 'Platform System'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <QuickActionsCard
          title="Platform Governance Actions"
          description="Administrative routes restricted strictly to platform governance"
          actions={[
            {
              label: 'Client Organizations',
              description: 'Provision workspaces, activate or suspend tenants',
              href: '/platform/organizations',
              icon: Building2,
              badge: platform ? formatCount(platform.summary.totalOrganizations) : undefined,
            },
            {
              label: 'Global User Directory',
              description: 'Inspect Org Admins, Team Leaders, and mobile accounts',
              href: '/platform/users',
              icon: Users,
              badge: platform ? formatCount(platform.summary.totalUsers) : undefined,
            },
            {
              label: 'Administrative Hierarchy',
              description: 'View tenant -> admin -> team leader -> member structure',
              href: '/hierarchy',
              icon: GitBranch,
            },
            {
              label: 'Platform Governance Analytics',
              description: 'Inspect tenant growth and role distribution trends',
              href: '/analytics',
              icon: BarChart3,
            },
            {
              label: 'Platform Settings & AI Quotas',
              description: 'Review queue health, AI quotas, and security audit logs',
              href: '/settings',
              icon: ShieldCheck,
            },
          ]}
        />
      </section>
    </div>
  );
}
