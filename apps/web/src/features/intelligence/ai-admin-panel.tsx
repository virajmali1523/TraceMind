'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Cpu, Database, Gauge, RefreshCw, Server } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SettingsSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useAuth } from '@/providers/auth-provider';
import { intelligenceService } from '@/services/intelligence.service';
import { analyticsService } from '@/services/analytics.service';

export function AIAdminPanel() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isAuthorized =
    user?.role === SystemRole.SUPER_ADMIN || user?.role === SystemRole.ORGANIZATION_ADMIN;

  const [days, setDays] = React.useState(30);
  const [selectedOrgId, setSelectedOrgId] = React.useState('');

  const orgsQuery = useQuery({
    queryKey: ['analytics-filters-admin'],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: 'last_30_days',
        startDate: '',
        endDate: '',
        organizationId: '',
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
    enabled: Boolean(user && isSuperAdmin),
  });

  const adminQuery = useQuery({
    queryKey: ['intelligence', 'admin-overview', selectedOrgId, days],
    queryFn: () =>
      intelligenceService.getAdminOverview({
        ...(isSuperAdmin && selectedOrgId ? { organizationId: selectedOrgId } : {}),
        days,
      }),
    enabled: Boolean(user && isAuthorized),
  });

  if (!isAuthorized) {
    return null;
  }

  if (adminQuery.isLoading && !adminQuery.data) {
    return <SettingsSkeleton isAdmin />;
  }

  if (adminQuery.isError || !adminQuery.data) {
    return (
      <ErrorState
        description="Unable to load AI administration telemetry."
        onRetry={() => void adminQuery.refetch()}
      />
    );
  }

  const data = adminQuery.data;
  const orgs = orgsQuery.data?.organizations ?? [];
  const stateVariant: 'success' | 'secondary' | 'warning' =
    data.serviceAvailability.serviceState === 'ready'
      ? 'success'
      : data.serviceAvailability.serviceState === 'disabled'
        ? 'secondary'
        : 'warning';

  const dailyPct =
    data.limits.dailyOrgTokenLimit > 0
      ? Math.min(100, Math.round((data.limits.dailyOrgTokensUsed / data.limits.dailyOrgTokenLimit) * 100))
      : 0;
  const monthlyPct =
    data.limits.monthlyOrgTokenLimit > 0
      ? Math.min(
          100,
          Math.round((data.limits.monthlyOrgTokensUsed / data.limits.monthlyOrgTokenLimit) * 100),
        )
      : 0;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-primary" />
            <CardTitle>AI Intelligence Administration & Usage Quotas</CardTitle>
            <Badge variant={stateVariant}>
              {data.serviceAvailability.serviceState.replace(/_/g, ' ').toUpperCase()}
            </Badge>
          </div>
          <CardDescription>
            {isSuperAdmin
              ? 'Platform AI service health, queue telemetry, provider-reported token usage, and configured quotas.'
              : 'Organization AI usage telemetry, fallback rate, and daily/monthly token quotas.'}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && orgs.length > 0 && (
            <select
              aria-label="Filter AI administration by organization"
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
            >
              <option value="">All Organizations (Platform)</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="AI usage reporting window"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>
          <Button size="sm" variant="outline" onClick={() => void adminQuery.refetch()}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <Server className="h-3.5 w-3.5" /> Provider & Model
            </div>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {data.serviceAvailability.provider}
            </p>
            <p className="text-xs text-muted">
              {data.serviceAvailability.model ?? 'Not configured'}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <Activity className="h-3.5 w-3.5" /> AI Requests ({days}d)
            </div>
            <p className="mt-1 text-xl font-bold text-foreground">{data.totals.totalRequests}</p>
            <p className="text-xs text-muted">
              {data.totals.failedRequests} failed • {data.totals.fallbackRequests} fallback
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <Gauge className="h-3.5 w-3.5" /> Provider Tokens
            </div>
            <p className="mt-1 text-xl font-bold text-foreground">
              {data.totals.totalTokens !== null ? data.totals.totalTokens.toLocaleString() : 'N/A'}
            </p>
            <p className="text-xs text-muted">
              {data.totals.avgLatencyMs !== null ? `Avg ${data.totals.avgLatencyMs}ms` : 'No latency samples'}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Rate / Tool Limits
            </div>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {data.limits.queryRateLimitPerMin} req/min/user
            </p>
            <p className="text-xs text-muted">
              {data.limits.maxToolCalls} max tools • {data.limits.maxQueryConcurrency} concurrent
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Est. Cost (Configured Rates)
            </div>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {data.totals.estimatedCostUsd !== null
                ? `~$${data.totals.estimatedCostUsd.toFixed(4)} USD`
                : 'Unset'}
            </p>
            <p className="text-xs text-muted">
              {data.totals.costEstimateConfigured ? 'Estimate only' : 'No pricing configured'}
            </p>
          </div>
        </div>

        {data.organizationId && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium">
                <span>Daily Token Quota Usage</span>
                <span>
                  {data.limits.dailyOrgTokensUsed.toLocaleString()} /{' '}
                  {data.limits.dailyOrgTokenLimit > 0
                    ? data.limits.dailyOrgTokenLimit.toLocaleString()
                    : 'Unlimited'}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-subtle">
                <div className="h-full bg-primary" style={{ width: `${dailyPct}%` }} />
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium">
                <span>Monthly Token Quota Usage</span>
                <span>
                  {data.limits.monthlyOrgTokensUsed.toLocaleString()} /{' '}
                  {data.limits.monthlyOrgTokenLimit > 0
                    ? data.limits.monthlyOrgTokenLimit.toLocaleString()
                    : 'Unlimited'}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-subtle">
                <div className="h-full bg-primary" style={{ width: `${monthlyPct}%` }} />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Usage Breakdown by Feature
            </h3>
            {data.byFeature.length === 0 ? (
              <p className="text-xs text-muted">No AI operations recorded in this period.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {data.byFeature.map((f) => (
                  <div
                    key={f.feature}
                    className="flex items-center justify-between border-b border-border/60 pb-1 last:border-0"
                  >
                    <span className="font-medium text-foreground">{f.feature.replace(/_/g, ' ')}</span>
                    <span className="text-muted">
                      {f.requests} req • {f.fallback} fb •{' '}
                      {f.totalTokens !== null ? `${f.totalTokens.toLocaleString()} tok` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isSuperAdmin ? (
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <Database className="h-3.5 w-3.5" /> BullMQ AI Queue Health
              </div>
              {data.queues.length === 0 ? (
                <p className="text-xs text-muted">Queue status unavailable.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {data.queues.map((q) => (
                    <div
                      key={q.queueName}
                      className="flex items-center justify-between border-b border-border/60 pb-1 last:border-0"
                    >
                      <span className="font-mono text-foreground">{q.queueName}</span>
                      <span className="text-muted">
                        wait: {q.waiting} | active: {q.active} | failed: {q.failed}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                Top Users in Period
              </h3>
              {data.byUser.length === 0 ? (
                <p className="text-xs text-muted">No user-initiated AI usage in this period.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {data.byUser.slice(0, 6).map((u) => (
                    <div
                      key={u.userId}
                      className="flex items-center justify-between border-b border-border/60 pb-1 last:border-0"
                    >
                      <span className="font-medium text-foreground">{u.name}</span>
                      <span className="text-muted">
                        {u.requests} req •{' '}
                        {u.totalTokens !== null ? `${u.totalTokens.toLocaleString()} tok` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {data.limitations.length > 0 && (
          <div className="rounded-lg border border-border bg-surface-subtle p-3 text-xs text-muted">
            {data.limitations.map((lim, i) => (
              <p key={i}>• {lim}</p>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
