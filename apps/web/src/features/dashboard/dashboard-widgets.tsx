'use client';

import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Lightbulb,
  type LucideIcon,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartSkeleton, ListSkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, InlineErrorBanner } from '@/components/ui/states';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { formatCount, formatDecimal } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  type ActivityEventRecord,
  type ExecutiveOverviewResponse,
} from '@/services/analytics.service';
import {
  type AIAdminOverviewResponse,
  type AIBriefingRecord,
  type AnomalyOverviewStats,
  type RecommendationOverviewStats,
} from '@tracemind/shared-types';
import { formatShortDateLabel, getActivityDestination } from './dashboard-types';

export interface MetricBreakdownRow {
  label: string;
  value: number | null;
  href?: string;
  badgeTone?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  hint?: string;
}

export function DashboardTrendChart({
  title,
  description,
  trends,
  isLoading,
  isError,
  onRetry,
}: {
  title: string;
  description: string;
  trends?: ExecutiveOverviewResponse['trends'];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  if (isLoading && !trends) {
    return <ChartSkeleton heightClass="h-72" />;
  }

  const rows = trends ?? [];
  const hasActivity = rows.some(
    (t) => t.present + t.late + t.halfDay + t.completedVisits + t.completedAssignments > 0,
  );
  const singleOrSparsePoints = rows.length <= 2;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex-1">
        {isError ? (
          <InlineErrorBanner
            message="Unable to load trend series for this reporting period."
            onRetry={onRetry}
          />
        ) : !hasActivity ? (
          <EmptyState
            title="No operational trend activity in range"
            description="Attendance check-ins, completed visits, and assignment completions in this window will appear here."
          />
        ) : (
          <figure aria-label={title} className="min-w-0 space-y-2 overflow-hidden">
            <div className="h-72 w-full min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%">
                {singleOrSparsePoints ? (
                  <BarChart data={rows}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="date"
                      tick={CHART_AXIS_TICK}
                      tickFormatter={formatShortDateLabel}
                    />
                    <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(val: unknown) => formatCount(Number(val))}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="present"
                      name="Present Attendance"
                      fill={CHART_COLORS.success}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completedVisits"
                      name="Completed Visits"
                      fill={CHART_COLORS.primary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completedAssignments"
                      name="Completed Tasks"
                      fill={CHART_COLORS.secondary}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                ) : (
                  <LineChart data={rows}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="date"
                      tick={CHART_AXIS_TICK}
                      tickFormatter={formatShortDateLabel}
                      minTickGap={24}
                    />
                    <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(val: unknown) => formatCount(Number(val))}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="present"
                      name="Present Attendance"
                      stroke={CHART_COLORS.success}
                      strokeWidth={2}
                      dot={rows.length <= 10 ? { r: 3 } : false}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="completedVisits"
                      name="Completed Visits"
                      stroke={CHART_COLORS.primary}
                      strokeWidth={2}
                      dot={rows.length <= 10 ? { r: 3 } : false}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="completedAssignments"
                      name="Completed Tasks"
                      stroke={CHART_COLORS.secondary}
                      strokeWidth={2}
                      dot={rows.length <= 10 ? { r: 3 } : false}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
            <figcaption className="sr-only">
              Operational time-series tracking daily present attendance, completed customer visits,
              and completed assignments across {rows.length} day(s).
            </figcaption>
          </figure>
        )}
      </CardContent>
    </Card>
  );
}

export function DashboardComparisonChart({
  title,
  description,
  items,
  emptyTitle,
  emptyDescription,
  isLoading,
  isError,
  onRetry,
  footerLink,
}: {
  title: string;
  description: string;
  items?: Array<{
    id: string;
    name: string;
    attendanceRate: number;
    visitVerificationRate: number;
    assignmentCompletionRate: number;
  }>;
  emptyTitle: string;
  emptyDescription: string;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  footerLink?: { label: string; href: string };
}) {
  if (isLoading && !items) {
    return <ChartSkeleton heightClass="h-72" />;
  }

  const rows = (items ?? []).slice(0, 8).map((item) => ({
    ...item,
    shortName: item.name.length > 13 ? `${item.name.slice(0, 12)}…` : item.name,
  }));

  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {footerLink ? (
          <Link
            href={footerLink.href}
            className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{footerLink.label}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="flex-1">
        {isError ? (
          <InlineErrorBanner
            message="Unable to load normalized comparison metrics."
            onRetry={onRetry}
          />
        ) : rows.length === 0 ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : (
          <figure aria-label={title} className="min-w-0 space-y-2 overflow-hidden">
            <div className="h-72 w-full min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 8 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis
                    dataKey="shortName"
                    tick={CHART_AXIS_TICK}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis tick={CHART_AXIS_TICK} domain={[0, 100]} unit="%" />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(val: unknown) => `${formatDecimal(Number(val), 1)}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
                  <Bar
                    dataKey="attendanceRate"
                    name="Attendance %"
                    fill={CHART_COLORS.success}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="visitVerificationRate"
                    name="Visit Verification %"
                    fill={CHART_COLORS.primary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="assignmentCompletionRate"
                    name="Assignment Completion %"
                    fill={CHART_COLORS.secondary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <figcaption className="sr-only">
              Normalized percentage comparison for attendance rate, visit verification rate, and
              assignment completion rate across {rows.length} group(s).
            </figcaption>
          </figure>
        )}
      </CardContent>
    </Card>
  );
}

export function OperationalStatusCard({
  title,
  description,
  icon: Icon,
  rows,
  footerNote,
  action,
  isLoading,
  isError,
  onRetry,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  rows: MetricBreakdownRow[];
  footerNote?: string;
  action?: { label: string; href: string };
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-col gap-1.5 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <CardTitle className="text-base">{title}</CardTitle>
          </div>
          {action ? (
            <Link
              href={action.href}
              className="inline-flex min-h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{action.label}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between space-y-3">
        {isLoading ? (
          <ListSkeleton rows={4} compact label={`Loading ${title}`} />
        ) : isError ? (
          <InlineErrorBanner message={`Unable to load ${title.toLowerCase()}.`} onRetry={onRetry} />
        ) : (
          <dl className="divide-y divide-border/70">
            {rows.map((row) => {
              const formatted =
                row.value === null || Number.isNaN(row.value) ? '—' : formatCount(row.value);
              return (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <dt className="min-w-0">
                    {row.href ? (
                      <Link
                        href={row.href}
                        className="text-sm font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {row.label}
                      </Link>
                    ) : (
                      <span className="text-sm text-foreground">{row.label}</span>
                    )}
                    {row.hint ? <p className="text-[11px] text-muted">{row.hint}</p> : null}
                  </dt>
                  <dd className="shrink-0">
                    {row.badgeTone ? (
                      <Badge variant={row.badgeTone} className="tabular-nums">
                        {formatted}
                      </Badge>
                    ) : (
                      <span className="text-sm font-semibold tabular-nums text-foreground">
                        {formatted}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}

        {footerNote ? (
          <p className="border-t border-border/70 pt-2.5 text-[11px] leading-relaxed text-muted">
            {footerNote}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function RecentActivityCard({
  title = 'Recent Operational Activity',
  description = 'Latest events within your authorized data boundary',
  events,
  isLoading,
  isError,
  onRetry,
  analyticsHref = '/analytics#activity',
}: {
  title?: string;
  description?: string;
  events?: ActivityEventRecord[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  analyticsHref?: string;
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <CardTitle className="text-base">{title}</CardTitle>
          </div>
          <CardDescription className="mt-0.5">{description}</CardDescription>
        </div>
        <Link
          href={analyticsHref}
          className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>Full timeline</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </CardHeader>
      <CardContent className="flex-1">
        {isLoading && !events ? (
          <ListSkeleton rows={5} compact label="Loading recent operational activity" />
        ) : isError ? (
          <InlineErrorBanner
            message="Unable to load recent operational events."
            onRetry={onRetry}
          />
        ) : !events || events.length === 0 ? (
          <EmptyState
            title="No activity recorded yet"
            description="Field check-ins, attendance punches, and task updates in your scope will appear here."
          />
        ) : (
          <ul className="divide-y divide-border/70">
            {events.map((ev) => {
              const destination = getActivityDestination(ev.entityType);
              return (
                <li key={ev.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="break-words text-sm text-foreground">{ev.summary}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                        <Badge variant="outline" className="text-[10px]">
                          {ev.entityType}
                        </Badge>
                        {ev.actor ? (
                          <span>
                            {ev.actor.firstName} {ev.actor.lastName}
                          </span>
                        ) : null}
                        <span className="tabular-nums">
                          {new Date(ev.occurredAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    {destination ? (
                      <Link
                        href={destination}
                        aria-label={`Inspect ${ev.entityType.toLowerCase()} event`}
                        className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function StoredIntelligenceCard({
  title = 'Stored Intelligence Signals',
  description = 'Existing anomalies, advisory recommendations, and latest operational briefings',
  anomalies,
  recommendations,
  briefings,
  adminOverview,
  isLoading,
  isError,
  onRetry,
}: {
  title?: string;
  description?: string;
  anomalies?: AnomalyOverviewStats;
  recommendations?: RecommendationOverviewStats;
  briefings?: AIBriefingRecord[];
  adminOverview?: AIAdminOverviewResponse;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const latestBriefing = briefings?.[0];

  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <CardTitle className="text-base">{title}</CardTitle>
          </div>
          <CardDescription className="mt-0.5">{description}</CardDescription>
        </div>
        <Link
          href="/intelligence"
          className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>Open Workspace</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </CardHeader>
      <CardContent className="flex-1 space-y-4">
        {isLoading ? (
          <ListSkeleton rows={3} label="Loading stored intelligence summary" />
        ) : isError ? (
          <InlineErrorBanner
            message="Unable to load stored intelligence summaries."
            onRetry={onRetry}
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Link
                href="/intelligence#anomalies"
                className="rounded-lg border border-border bg-surface-subtle/40 p-3 transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
                    Open Anomalies
                  </span>
                  <Badge
                    variant={
                      anomalies && anomalies.highSeverityOpenCount > 0 ? 'warning' : 'neutral'
                    }
                    className="tabular-nums"
                  >
                    {anomalies ? formatCount(anomalies.openCount) : '—'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] tabular-nums text-muted">
                  {anomalies
                    ? `${formatCount(anomalies.highSeverityOpenCount)} high severity · ${formatCount(anomalies.underReviewCount)} in review`
                    : 'Anomaly summary unavailable'}
                </p>
              </Link>

              <Link
                href="/intelligence#recommendations"
                className="rounded-lg border border-border bg-surface-subtle/40 p-3 transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Lightbulb className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Advisory Actions
                  </span>
                  <Badge variant="outline" className="tabular-nums">
                    {recommendations ? formatCount(recommendations.openCount) : '—'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] tabular-nums text-muted">
                  {recommendations
                    ? `${formatCount(recommendations.highPriorityOpenCount)} high priority · ${formatCount(recommendations.inProgressCount)} in progress`
                    : 'Recommendations unavailable'}
                </p>
              </Link>
            </div>

            {adminOverview ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-surface-subtle/30 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={adminOverview.serviceAvailability.aiEnabled ? 'success' : 'neutral'}
                  >
                    {adminOverview.serviceAvailability.aiEnabled ? 'AI Ready' : 'AI Disabled'}
                  </Badge>
                  <span className="text-muted">
                    30d Requests:{' '}
                    <strong className="tabular-nums text-foreground">
                      {formatCount(adminOverview.totals.totalRequests)}
                    </strong>
                    {adminOverview.limits.monthlyOrgTokenLimit > 0
                      ? ` · Tokens: ${formatCount(adminOverview.limits.monthlyOrgTokensUsed)} / ${formatCount(adminOverview.limits.monthlyOrgTokenLimit)}`
                      : ''}
                  </span>
                </div>
                <Link
                  href="/intelligence"
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  AI Quota & Health
                </Link>
              </div>
            ) : null}

            <div className="space-y-1.5 border-t border-border/70 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Latest Stored Briefing
                </span>
                <Link
                  href="/intelligence#briefings"
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  All Briefings
                </Link>
              </div>
              {latestBriefing ? (
                <div className="rounded-lg border border-border/80 bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-xs font-semibold text-foreground">
                      {latestBriefing.title}
                    </p>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {latestBriefing.briefingType}
                    </Badge>
                  </div>
                  {latestBriefing.executiveSummary ? (
                    <p className="mt-1 line-clamp-2 text-xs text-muted">
                      {latestBriefing.executiveSummary}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-[11px] tabular-nums text-muted">
                    Window: {latestBriefing.periodStartKey} to {latestBriefing.periodEndKey}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted">
                  No completed stored briefings exist in your current authorization scope yet.
                </p>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export interface QuickActionItem {
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

export function QuickActionsCard({
  title = 'Role-Permitted Quick Actions',
  description = 'Direct shortcuts enforced by your server-side permissions',
  actions,
}: {
  title?: string;
  description?: string;
  actions: QuickActionItem[];
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <CardTitle className="text-base">{title}</CardTitle>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href + action.label}
              href={action.href}
              className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-tint text-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{action.label}</p>
                  <p className="truncate text-xs text-muted">{action.description}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {action.badge ? (
                  <Badge variant="outline" className="tabular-nums">
                    {action.badge}
                  </Badge>
                ) : null}
                <ArrowRight
                  className={cn(
                    'h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5',
                  )}
                  aria-hidden="true"
                />
              </div>
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
}
