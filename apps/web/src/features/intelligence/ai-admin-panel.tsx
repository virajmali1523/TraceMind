'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Cpu, Database, Gauge, RefreshCw, Server } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, type SelectOption } from '@/components/ui/select';
import { SettingsSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { intelligenceService } from '@/services/intelligence.service';
import { operationsService } from '@/services/operations.service';

export function AIAdminPanel() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isAuthorized =
    user?.role === SystemRole.SUPER_ADMIN || user?.role === SystemRole.ORGANIZATION_ADMIN;

  const [days, setDays] = React.useState(30);
  const [selectedOrgId, setSelectedOrgId] = React.useState('');

  const orgsQuery = useQuery({
    queryKey: ['platform', 'organizations', 'ai-admin'],
    queryFn: () => operationsService.getPlatformOrganizations(),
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
  const orgs = orgsQuery.data?.items ?? [];
  const orgOptions: SelectOption[] = [
    { value: '', label: 'All Organizations (Platform)' },
    ...orgs.map((o) => ({ value: o.id, label: o.name })),
  ];
  const windowOptions: SelectOption[] = [
    { value: '7', label: 'Last 7 Days' },
    { value: '30', label: 'Last 30 Days' },
    { value: '90', label: 'Last 90 Days' },
  ];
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
      <CardHeader className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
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
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {isSuperAdmin && orgs.length > 0 && (
            <div className="w-full min-w-0 sm:w-[220px]">
              <Select
                id="ai-admin-org-filter"
                aria-label="Filter AI administration by organization"
                value={selectedOrgId}
                onChange={setSelectedOrgId}
                options={orgOptions}
              />
            </div>
          )}
          <div className="w-full min-w-0 sm:w-[152px]">
            <Select
              id="ai-admin-window-filter"
              aria-label="AI usage reporting window"
              value={String(days)}
              onChange={(val) => setDays(Number(val))}
              options={windowOptions}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="min-h-9"
            onClick={() => void adminQuery.refetch()}
          >
            <RefreshCw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <div className="min-w-0 rounded-xl border border-border bg-surface-subtle p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <Server className="h-3.5 w-3.5" aria-hidden="true" /> Provider & Model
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
              <Activity className="h-3.5 w-3.5" aria-hidden="true" /> AI Requests ({days}d)
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
              {formatCount(data.totals.totalRequests)}
            </p>
            <p className="text-xs tabular-nums text-muted">
              {formatCount(data.totals.failedRequests)} failed • {formatCount(data.totals.fallbackRequests)} fallback
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <Gauge className="h-3.5 w-3.5" aria-hidden="true" /> Provider Tokens
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
              {data.totals.totalTokens !== null ? formatCount(data.totals.totalTokens) : 'N/A'}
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
