'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  FileBarChart2,
  Lightbulb,
  Loader2,
  MessageSquare,
  Minus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AIBriefingKpiMetric,
  AIBriefingRecord,
  SystemRole,
} from '@tracemind/shared-types';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { formatCount, formatDecimal } from '@/lib/format';
import {
  formatBriefingKpiDisplay,
  getProvenanceInfo,
  parseBriefingSnapshotView,
  STATUS_BADGE_VARIANT,
} from './briefings-helpers';
import { SafeMarkdown } from './safe-markdown';

export function BriefingDetailView({
  briefing,
  currentUserId,
  userRole,
  onRetry,
  isRetrying,
  onRequestDelete,
  isDeleting,
  onDiscuss,
  isOpeningDiscussion,
}: {
  briefing: AIBriefingRecord;
  currentUserId?: string;
  userRole: SystemRole;
  onRetry: () => void;
  isRetrying: boolean;
  onRequestDelete: () => void;
  isDeleting: boolean;
  onDiscuss: () => void;
  isOpeningDiscussion: boolean;
}) {
  const structured = briefing.structuredContent;
  const isInProgress =
    briefing.generationStatus === 'QUEUED' || briefing.generationStatus === 'GENERATING';
  const canDelete =
    userRole === SystemRole.ORGANIZATION_ADMIN ||
    (Boolean(currentUserId) && briefing.requestedByUserId === currentUserId);

  const provenance = React.useMemo(() => getProvenanceInfo(briefing), [briefing]);
  const snapshotView = React.useMemo(
    () => parseBriefingSnapshotView(briefing.metricSnapshot),
    [briefing.metricSnapshot],
  );

  const chartTeams = React.useMemo(
    () =>
      snapshotView.teamRows.slice(0, 8).map((row) => ({
        name: row.name.slice(0, 18),
        attendanceRate: row.attendanceRate,
        assignmentCompletionRate: row.assignmentCompletionRate ?? undefined,
      })),
    [snapshotView.teamRows],
  );

  const isSingleTrendPoint = snapshotView.trends.length === 1;
  const hasTrendActivity = snapshotView.trends.some(
    (t) => t.present + t.late + t.completedVisits + t.completedAssignments > 0,
  );

  return (
    <article className="space-y-6">
      {/* Executive Header */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{briefing.briefingType}</Badge>
            <Badge variant="neutral">
              {briefing.teamName ? `Team: ${briefing.teamName}` : briefing.scopeType}
            </Badge>
            <Badge variant={STATUS_BADGE_VARIANT[briefing.generationStatus]}>
              {briefing.generationStatus}
            </Badge>
            <Badge variant="outline">
              {briefing.generationMode === 'SCHEDULED' ? 'Scheduled Run' : 'On-Demand'}
            </Badge>
            {briefing.isPartialPeriod ? (
              <Badge variant="warning">Partial Period (Includes Today)</Badge>
            ) : null}
            {briefing.generationStatus === 'COMPLETED' ? (
              <Badge variant={provenance.tone}>{provenance.label}</Badge>
            ) : null}
          </div>

          <h2 className="text-xl font-semibold tracking-tight text-foreground break-words">
            {briefing.title}
          </h2>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Reporting Window: {briefing.periodStartKey} to {briefing.periodEndKey} (
                {briefing.timezone})
              </span>
            </span>
            {briefing.generatedAt ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  Snapshot Captured: {new Date(briefing.generatedAt).toLocaleString()}
                </span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {briefing.generationStatus === 'COMPLETED' ? (
            <Button
              type="button"
              size="sm"
              className="min-h-9"
              isLoading={isOpeningDiscussion}
              onClick={onDiscuss}
              data-testid="discuss-briefing-btn"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Discuss with AI
            </Button>
          ) : null}
          {briefing.generationStatus === 'FAILED' || briefing.generationStatus === 'CANCELLED' ? (
            <Button
              type="button"
              size="sm"
              className="min-h-9"
              isLoading={isRetrying}
              onClick={onRetry}
              data-testid="retry-briefing-btn"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Generation
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-9 text-danger-text hover:bg-danger-tint/70"
              disabled={isDeleting}
              onClick={onRequestDelete}
              data-testid="delete-briefing-btn"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          ) : null}
        </div>
      </header>

      {/* Live Generation / Failed State Banners */}
      {isInProgress ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary-tint/40 p-4 text-sm text-foreground"
        >
          <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              {briefing.generationStatus === 'QUEUED'
                ? 'Briefing queued for background BullMQ processing'
                : 'Building authorized analytics snapshot & synthesizing briefing narrative'}
            </p>
            <p className="text-xs text-muted">
              Status refreshes automatically until completion. You can inspect other briefings while
              this snapshot finishes.
            </p>
          </div>
        </div>
      ) : null}

      {briefing.generationStatus === 'FAILED' ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-foreground"
        >
          <p className="font-semibold text-danger-text">
            Briefing generation failed {briefing.errorCode ? `(${briefing.errorCode})` : ''}
          </p>
          <p className="mt-1 text-xs text-muted">
            {briefing.errorMessage ??
              'Unable to complete operational briefing generation for the requested scope.'}
          </p>
        </div>
      ) : null}

      {structured ? (
        <>
          {/* Executive Summary */}
          <section aria-labelledby="briefing-exec-summary-heading">
            <Card className="bg-surface-subtle/35">
              <CardHeader className="pb-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle id="briefing-exec-summary-heading" className="text-sm uppercase tracking-wide text-muted">
                    Executive Summary
                  </CardTitle>
                  <span className="text-[11px] font-medium text-muted">
                    {provenance.description}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="max-w-4xl">
                <SafeMarkdown content={structured.executiveSummary} />
                {briefing.generationStatus === 'COMPLETED' ? (
                  <p className="mt-3 text-[11px] text-muted">
                    Historical snapshot preserved from {briefing.periodStartKey} to{' '}
                    {briefing.periodEndKey}. Discussion via Ask TraceMind references this stored
                    period alongside current authorized analytics tools.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </section>

          {/* Structured Operational Metrics */}
          <section aria-labelledby="briefing-kpis-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="briefing-kpis-heading"
                  className="text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Authoritative Operational Metrics
                </h3>
                <p className="text-[11px] text-muted">
                  Attendance metrics measure Field Agents only; undefined denominators render as —.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {structured.keyMetrics.map((kpi) => (
                <BriefingKpiCard key={kpi.key} kpi={kpi} />
              ))}
            </div>
          </section>

          {/* Period Comparisons */}
          {structured.periodComparison.length > 0 ? (
            <section aria-labelledby="briefing-comparison-heading" className="space-y-2.5">
              <h3
                id="briefing-comparison-heading"
                className="text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Period-over-Period Comparison
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {structured.periodComparison.map((comp, idx) => (
                  <div
                    key={`${comp.label}-${idx}`}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">{comp.label}</p>
                      <p className="mt-0.5 text-xs text-muted">{comp.summary}</p>
                    </div>
                    <DirectionIndicator direction={comp.direction} />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Chronological Daily Execution Trend (when snapshot carries daily trends) */}
          {snapshotView.trends.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <FileBarChart2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  <CardTitle className="text-sm">Snapshot Execution Trend</CardTitle>
                </div>
                <CardDescription>
                  Stored daily operational volume ({snapshotView.trends[0]?.date} to{' '}
                  {snapshotView.trends[snapshotView.trends.length - 1]?.date})
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!hasTrendActivity ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted">
                    No recorded attendance, completed visit, or completed assignment volume across
                    the stored daily buckets.
                  </p>
                ) : (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={snapshotView.trends}>
                        <CartesianGrid {...CHART_GRID_PROPS} />
                        <XAxis dataKey="date" tick={CHART_AXIS_TICK} />
                        <YAxis allowDecimals={false} tick={CHART_AXIS_TICK} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Line
                          type="monotone"
                          dataKey="present"
                          name="Present Check-ins"
                          stroke={CHART_COLORS.primary}
                          strokeWidth={2}
                          dot={isSingleTrendPoint ? { r: 4 } : false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="completedVisits"
                          name="Completed Visits"
                          stroke={CHART_COLORS.info}
                          strokeWidth={2}
                          dot={isSingleTrendPoint ? { r: 4 } : false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="completedAssignments"
                          name="Completed Assignments"
                          stroke={CHART_COLORS.success}
                          strokeWidth={2}
                          dot={isSingleTrendPoint ? { r: 4 } : false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          {/* Stored Team Breakdown Chart + Table */}
          {chartTeams.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <FileBarChart2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  <CardTitle className="text-sm">Authorized Team Snapshot Breakdown</CardTitle>
                </div>
                <CardDescription>
                  Attendance and assignment completion rates captured in the briefing snapshot
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartTeams}>
                      <CartesianGrid {...CHART_GRID_PROPS} />
                      <XAxis dataKey="name" tick={CHART_AXIS_TICK} />
                      <YAxis domain={[0, 100]} tick={CHART_AXIS_TICK} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="attendanceRate"
                        name="Attendance %"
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
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Scrollable team comparison table"
                  className="overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Team</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Team Lead</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Agents</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Attendance</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Completed Visits</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Assignments</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {snapshotView.teamRows.map((row, idx) => (
                        <tr key={`${row.name}-${idx}`}>
                          <td className="px-3 py-2 font-medium text-foreground">{row.name}</td>
                          <td className="px-3 py-2 text-muted">{row.leaderName}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatCount(row.employeesCount)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatDecimal(row.attendanceRate, 1)}%
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatCount(row.completedVisits)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {row.assignmentCompletionRate !== null
                              ? `${formatDecimal(row.assignmentCompletionRate, 1)}%`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Team-Scoped Field Agent Breakdown & Engaged Customers when present */}
          {snapshotView.employeeRows.length > 0 || snapshotView.topCustomers.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {snapshotView.employeeRows.length > 0 ? (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Field Agent Snapshot Summary</CardTitle>
                    <CardDescription>Team-scoped agents at briefing generation</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div
                      tabIndex={0}
                      role="region"
                      aria-label="Scrollable field agent snapshot table"
                      className="overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-subtle text-muted">
                          <tr>
                            <th scope="col" className="px-3 py-2 font-semibold">Agent</th>
                            <th scope="col" className="px-3 py-2 text-right font-semibold">Attendance</th>
                            <th scope="col" className="px-3 py-2 text-right font-semibold">Visits</th>
                            <th scope="col" className="px-3 py-2 text-right font-semibold">Verified</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {snapshotView.employeeRows.slice(0, 8).map((emp, idx) => (
                            <tr key={`${emp.name}-${idx}`}>
                              <td className="px-3 py-2 font-medium text-foreground">{emp.name}</td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatDecimal(emp.attendanceRate, 1)}%
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatCount(emp.completedVisits)}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatDecimal(emp.verificationRate, 1)}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {snapshotView.topCustomers.length > 0 ? (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Customer Engagement Snapshot</CardTitle>
                    <CardDescription>Most active customer sites in period</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div
                      tabIndex={0}
                      role="region"
                      aria-label="Scrollable customer engagement snapshot table"
                      className="overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-subtle text-muted">
                          <tr>
                            <th scope="col" className="px-3 py-2 font-semibold">Customer Site</th>
                            <th scope="col" className="px-3 py-2 text-right font-semibold">Visits</th>
                            <th scope="col" className="px-3 py-2 text-right font-semibold">Verified</th>
                            <th scope="col" className="px-3 py-2 text-right font-semibold">Tasks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {snapshotView.topCustomers.slice(0, 8).map((cust, idx) => (
                            <tr key={`${cust.name}-${idx}`}>
                              <td className="px-3 py-2 font-medium text-foreground">
                                {cust.name}
                                {cust.city ? (
                                  <span className="block text-[11px] font-normal text-muted">
                                    {cust.city}
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatCount(cust.completedVisits)}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatCount(cust.verifiedVisits)}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatCount(cust.completedAssignments)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}

          {/* Positive Observations, Areas Requiring Attention & Advisory Follow-Ups */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <BriefingBulletPanel
              title="Positive Observations"
              items={structured.positiveObservations}
              icon={<CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />}
              emptyLabel="No positive threshold milestones recorded in this period."
            />
            <BriefingBulletPanel
              title="Operational Attention Areas"
              items={structured.attentionRequired}
              icon={<AlertTriangle className="h-4 w-4 text-warning-text" aria-hidden="true" />}
              emptyLabel="No operational exceptions flagged in this briefing."
            />
            <BriefingBulletPanel
              title="Advisory Follow-Ups"
              items={structured.suggestedFollowUps}
              icon={<Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />}
              emptyLabel="Continue routine operational monitoring."
            />
          </div>

          {/* Snapshot Anomalies & Advisory Recommendations Signals */}
          {snapshotView.anomalies || snapshotView.recommendations ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {snapshotView.anomalies ? (
                <Card>
                  <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <ShieldAlert className="h-4 w-4 text-warning-text" aria-hidden="true" />
                        <CardTitle className="text-sm">Snapshot Anomaly Signals</CardTitle>
                      </div>
                      <CardDescription>
                        {formatCount(snapshotView.anomalies.openCount)} open (
                        {formatCount(snapshotView.anomalies.highSeverityOpenCount)} high severity)
                        for review — informational observations, not disciplinary scoring
                      </CardDescription>
                    </div>
                    <Link
                      href="/intelligence?tab=anomalies"
                      className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Review <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {snapshotView.anomalies.recentItems.length === 0 ? (
                      <p className="text-xs text-muted">No recent anomalies captured in snapshot.</p>
                    ) : (
                      snapshotView.anomalies.recentItems.slice(0, 4).map((anom, idx) => (
                        <div
                          key={`${anom.ruleCode}-${idx}`}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border/80 bg-surface-subtle/30 p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-foreground">{anom.title}</p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {anom.category} · {anom.ruleCode}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge
                              variant={
                                anom.severity === 'HIGH'
                                  ? 'danger'
                                  : anom.severity === 'MEDIUM'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {anom.severity}
                            </Badge>
                            <StatusBadge status={anom.status} />
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              ) : null}

              {snapshotView.recommendations ? (
                <Card>
                  <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" />
                        <CardTitle className="text-sm">Advisory Recommendations in Snapshot</CardTitle>
                      </div>
                      <CardDescription>
                        {formatCount(snapshotView.recommendations.openCount)} open advisory actions
                        ({formatCount(snapshotView.recommendations.highPriorityOpenCount)} high
                        priority) — human decision support only
                      </CardDescription>
                    </div>
                    <Link
                      href="/intelligence?tab=recommendations"
                      className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {snapshotView.recommendations.recentItems.length === 0 ? (
                      <p className="text-xs text-muted">
                        No open advisory recommendations included in snapshot.
                      </p>
                    ) : (
                      snapshotView.recommendations.recentItems.slice(0, 4).map((rec, idx) => (
                        <div
                          key={`${rec.ruleCode}-${idx}`}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border/80 bg-surface-subtle/30 p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-foreground">{rec.title}</p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {rec.category} · Advisory status: {rec.status}
                            </p>
                          </div>
                          <Badge
                            variant={
                              rec.priority === 'HIGH'
                                ? 'danger'
                                : rec.priority === 'MEDIUM'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {rec.priority}
                          </Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}

          {/* Data Sources, Provenance & Limitations Transparency Footer */}
          <Card className="bg-surface-subtle/35">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-1.5">
                <Database className="h-4 w-4 text-muted" aria-hidden="true" />
                <CardTitle className="text-xs uppercase tracking-wide text-muted">
                  Data Sources, Provenance & Limitations
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
                <span>
                  <strong className="text-foreground">Provenance:</strong> {provenance.label}
                </span>
                <span>
                  <strong className="text-foreground">Period:</strong> {briefing.periodStartKey} to{' '}
                  {briefing.periodEndKey} ({briefing.timezone})
                </span>
                {briefing.tokenUsage?.totalTokens ? (
                  <span className="font-mono text-[11px]">
                    {formatCount(briefing.tokenUsage.totalTokens)} tokens
                  </span>
                ) : null}
                {typeof briefing.latencyMs === 'number' ? (
                  <span className="font-mono text-[11px]">{briefing.latencyMs} ms</span>
                ) : null}
              </div>

              {briefing.dataSources && briefing.dataSources.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-foreground">Source Modules:</span>
                  {briefing.dataSources.map((src, idx) => (
                    <Badge key={`${src.tool}-${idx}`} variant="outline" className="text-[10px]">
                      {src.serviceMethod}
                    </Badge>
                  ))}
                </div>
              ) : null}

              {briefing.limitations && briefing.limitations.length > 0 ? (
                <div>
                  <p className="font-medium text-foreground">Limitations & Disclosed Scope Notes:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                    {briefing.limitations.map((lim, idx) => (
                      <li key={idx}>{lim}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </article>
  );
}

function BriefingKpiCard({ kpi }: { kpi: AIBriefingKpiMetric }) {
  const formatted = formatBriefingKpiDisplay(kpi);

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{kpi.label}</p>
          {kpi.scopeNote ? (
            <p className="mt-0.5 text-[10px] text-muted/85">{kpi.scopeNote}</p>
          ) : null}
        </div>
        <DirectionIndicator direction={kpi.direction} />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <p className="text-xl font-semibold tabular-nums text-foreground">
          {formatted.displayValue}
        </p>
        {formatted.denominatorText ? (
          <span className="font-mono text-[11px] tabular-nums text-muted">
            {formatted.denominatorText}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[11px] text-muted">{formatted.comparisonText}</p>
    </div>
  );
}

function DirectionIndicator({ direction }: { direction: 'up' | 'down' | 'flat' | 'na' }) {
  if (direction === 'up') {
    return <ArrowUpRight className="h-4 w-4 shrink-0 text-success-text" aria-label="Upward trend" />;
  }
  if (direction === 'down') {
    return <ArrowDownRight className="h-4 w-4 shrink-0 text-danger-text" aria-label="Downward trend" />;
  }
  return <Minus className="h-4 w-4 shrink-0 text-muted" aria-label="No change" />;
}

function BriefingBulletPanel({
  title,
  items,
  icon,
  emptyLabel,
}: {
  title: string;
  items: string[];
  icon: React.ReactNode;
  emptyLabel: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          {icon}
          <CardTitle className="text-xs uppercase tracking-wide">{title}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-xs text-muted">{emptyLabel}</p>
        ) : (
          <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-foreground">
            {items.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
