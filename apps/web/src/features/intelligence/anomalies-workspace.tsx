'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  MessageSquare,
  Play,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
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
  CHART_AXIS_TICK_COMPACT,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import {
  AnomalyCategory,
  AnomalyRuleConfigurationView,
  AnomalySeverity,
  AnomalyStatus,
  OperationalAnomalyRecord,
  SystemRole,
} from '@tracemind/shared-types';
import { analyticsService } from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { useAuth } from '@/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import {
  DetailDrawerSkeleton,
  IntelligenceWorkspaceSkeleton,
  ListSkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

const SEVERITY_BADGE: Record<AnomalySeverity, 'outline' | 'warning' | 'danger'> = {
  LOW: 'outline',
  MEDIUM: 'warning',
  HIGH: 'danger',
};

const STATUS_BADGE: Record<
  AnomalyStatus,
  'danger' | 'warning' | 'secondary' | 'success' | 'outline'
> = {
  OPEN: 'danger',
  ACKNOWLEDGED: 'warning',
  UNDER_REVIEW: 'secondary',
  RESOLVED: 'success',
  DISMISSED: 'outline',
};

export function AnomaliesWorkspace({
  initialAnomalyId,
  onDiscussConversation,
}: {
  initialAnomalyId?: string | null;
  onDiscussConversation: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const isAdmin = role === SystemRole.SUPER_ADMIN || role === SystemRole.ORGANIZATION_ADMIN;

  const [selectedOrgId, setSelectedOrgId] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<AnomalyCategory | 'ALL'>('ALL');
  const [severityFilter, setSeverityFilter] = React.useState<AnomalySeverity | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<AnomalyStatus | 'ALL'>('ALL');
  const [sortBy, setSortBy] = React.useState<'lastDetectedAt' | 'severity' | 'occurrenceCount'>(
    'lastDetectedAt',
  );
  const [page, setPage] = React.useState(1);

  const [manualAnomalyId, setSelectedAnomalyId] = React.useState<string | null>(
    initialAnomalyId ?? null,
  );
  const [rulesModalOpen, setRulesModalOpen] = React.useState(false);
  const [runsModalOpen, setRunsModalOpen] = React.useState(false);
  const [reviewNotes, setReviewNotes] = React.useState('');

  const filterOrgQuery = useQuery({
    queryKey: ['analytics', 'filters', 'anomalies', selectedOrgId],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: 'last_30_days',
        startDate: '',
        endDate: '',
        organizationId: isSuperAdmin ? selectedOrgId : '',
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
    enabled: isSuperAdmin,
  });

  const overviewQuery = useQuery({
    queryKey: ['intelligence', 'anomalies', 'overview', selectedOrgId],
    queryFn: () =>
      intelligenceService.getAnomaliesOverview({
        ...(isSuperAdmin && selectedOrgId ? { organizationId: selectedOrgId } : {}),
        days: 30,
      }),
  });

  const listQuery = useQuery({
    queryKey: [
      'intelligence',
      'anomalies',
      'list',
      selectedOrgId,
      search,
      categoryFilter,
      severityFilter,
      statusFilter,
      sortBy,
      page,
    ],
    queryFn: () =>
      intelligenceService.listAnomalies({
        page,
        limit: 15,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
        ...(severityFilter !== 'ALL' ? { severity: severityFilter } : {}),
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        ...(isSuperAdmin && selectedOrgId ? { organizationId: selectedOrgId } : {}),
        sortBy,
        sortOrder: 'desc',
      }),
  });

  const anomalyList = React.useMemo(() => listQuery.data?.items ?? [], [listQuery.data?.items]);
  const selectedId = React.useMemo(() => {
    if (manualAnomalyId) return manualAnomalyId;
    return anomalyList[0]?.id ?? null;
  }, [manualAnomalyId, anomalyList]);

  const detailQuery = useQuery({
    queryKey: ['intelligence', 'anomaly', selectedId],
    queryFn: () => intelligenceService.getAnomaly(selectedId!),
    enabled: Boolean(selectedId),
  });

  const historyQuery = useQuery({
    queryKey: ['intelligence', 'anomaly', 'history', selectedId],
    queryFn: () => intelligenceService.getAnomalyHistory(selectedId!),
    enabled: Boolean(selectedId),
  });

  const rulesQuery = useQuery({
    queryKey: ['intelligence', 'anomaly-rules', selectedOrgId],
    queryFn: () =>
      intelligenceService.listAnomalyRules(isSuperAdmin && selectedOrgId ? selectedOrgId : undefined),
    enabled: rulesModalOpen,
  });

  const runsQuery = useQuery({
    queryKey: ['intelligence', 'anomaly-runs', selectedOrgId],
    queryFn: () =>
      intelligenceService.listAnomalyRuns(isSuperAdmin && selectedOrgId ? selectedOrgId : undefined),
    enabled: runsModalOpen,
    refetchInterval: (q) => {
      if (!runsModalOpen) return false;
      const runs = q.state.data ?? [];
      return runs.some((r) => r.status === 'QUEUED' || r.status === 'RUNNING') ? 3000 : false;
    },
  });

  const triggerRunMutation = useMutation({
    mutationFn: () =>
      intelligenceService.triggerAnomalyDetection(
        isSuperAdmin && selectedOrgId ? selectedOrgId : undefined,
      ),
    onSuccess: (res) => {
      setRunsModalOpen(true);
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomalies'] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly-runs'] });
      notify({
        tone: 'success',
        title: `Queued ${res.queuedCount} anomaly evaluation job(s)`,
        description: 'Inspect run results cleanly in Detection Runs history.',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to run detection',
        description: err instanceof Error ? err.message : 'Request rejected',
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: AnomalyStatus; notes?: string }) =>
      intelligenceService.updateAnomalyStatus(id, { status, reviewNotes: notes }),
    onSuccess: (updated) => {
      setReviewNotes('');
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomalies'] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly', updated.id] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly', 'history', updated.id] });
      notify({ tone: 'success', title: `Anomaly updated to ${updated.status}` });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const explainMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) =>
      intelligenceService.explainAnomaly(id, force),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly', updated.id] });
      notify({
        tone: 'success',
        title: updated.aiExplanation?.isSystemFallback
          ? 'System explanation generated'
          : 'AI explanation ready',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to explain anomaly',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const discussMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.discussAnomaly(id),
    onSuccess: (res) => {
      onDiscussConversation(res.conversationId);
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to open discussion',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const updateRuleMutation = useMutation({
    mutationFn: (payload: {
      ruleCode: string;
      enabled?: boolean;
      observationWindowDays?: number;
      minimumSampleSize?: number;
      thresholdConfiguration?: Record<string, number>;
      resetToDefaults?: boolean;
    }) =>
      intelligenceService.updateAnomalyRule(payload.ruleCode, {
        ...(isSuperAdmin && selectedOrgId ? { organizationId: selectedOrgId } : {}),
        enabled: payload.enabled,
        observationWindowDays: payload.observationWindowDays,
        minimumSampleSize: payload.minimumSampleSize,
        thresholdConfiguration: payload.thresholdConfiguration,
        resetToDefaults: payload.resetToDefaults,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly-rules'] });
      notify({ tone: 'success', title: `Updated ${updated.ruleCode} (v${updated.version})` });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Rule update rejected',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const ov = overviewQuery.data;

  if (overviewQuery.isLoading && listQuery.isLoading && !ov && !listQuery.data) {
    return <IntelligenceWorkspaceSkeleton mode="anomalies" />;
  }

  if (overviewQuery.isError || listQuery.isError) {
    return (
      <ErrorState
        description={
          (overviewQuery.error ?? listQuery.error) instanceof Error
            ? ((overviewQuery.error ?? listQuery.error) as Error).message
            : 'Unable to load anomaly detection workspace.'
        }
        onRetry={() => {
          void overviewQuery.refetch();
          void listQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs">
        <div>
          <h1 className="text-base font-semibold text-foreground">
            Operational Anomaly Detection
          </h1>
          <p className="text-xs text-muted">
            Deterministic & baseline-driven observations for human management review.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin ? (
            <select
              value={selectedOrgId}
              onChange={(e) => {
                setSelectedOrgId(e.target.value);
                setSelectedAnomalyId(null);
                setPage(1);
              }}
              aria-label="Filter by organization"
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
            >
              <option value="">All Organizations</option>
              {(filterOrgQuery.data?.organizations ?? []).map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          ) : null}

          <Button type="button" size="sm" variant="outline" onClick={() => setRunsModalOpen(true)}>
            <History className="h-3.5 w-3.5" />
            Evaluation Runs
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setRulesModalOpen(true)}>
            <Settings className="h-3.5 w-3.5" />
            {isAdmin ? 'Configure Rules' : 'View Rules'}
          </Button>
          {isAdmin ? (
            <Button
              type="button"
              size="sm"
              isLoading={triggerRunMutation.isPending}
              onClick={() => triggerRunMutation.mutate()}
            >
              <Play className="h-3.5 w-3.5" />
              Run Detection
            </Button>
          ) : null}
        </div>
      </div>

      {/* Overview KPI Strip */}
      {ov ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard label="Total Detected" value={ov.totalAnomalies} icon={<Activity className="h-4 w-4 text-primary" />} />
          <StatCard label="Open Review" value={ov.openCount} icon={<AlertTriangle className="h-4 w-4 text-danger" />} />
          <StatCard label="High Severity Open" value={ov.highSeverityOpenCount} icon={<ShieldAlert className="h-4 w-4 text-danger" />} />
          <StatCard label="Under Review" value={ov.underReviewCount + ov.acknowledgedCount} icon={<Clock className="h-4 w-4 text-warning" />} />
          <StatCard label="Resolved" value={ov.resolvedCount} icon={<CheckCircle2 className="h-4 w-4 text-success" />} />
        </div>
      ) : null}

      {/* Visual Breakdown (API-driven only when data exists) */}
      {ov && ov.totalAnomalies > 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">
              Anomalies by Category
            </h2>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ov.byCategory}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="category" tick={CHART_AXIS_TICK_COMPACT} />
                  <YAxis allowDecimals={false} tick={CHART_AXIS_TICK_COMPACT} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" name="Anomalies" fill={CHART_COLORS.primary} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">
              Detection Trend (30 Days)
            </h2>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ov.recentTrend.slice(-14)}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="date" tick={CHART_AXIS_TICK_COMPACT} />
                  <YAxis allowDecimals={false} tick={CHART_AXIS_TICK_COMPACT} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="count" name="Total" stroke={CHART_COLORS.primary} strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="highSeverity" name="High Severity" stroke={CHART_COLORS.secondary} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : null}

      {/* Master-Detail Anomaly List + Review Drawer */}
      <div className="flex min-h-[540px] flex-col gap-4 lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs lg:w-96">
          <div className="border-b border-border bg-surface-subtle/50 p-3 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                aria-label="Search anomalies by title, rule, or summary"
                placeholder="Search title, rule, summary..."
                className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter anomalies by category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value as AnomalyCategory | 'ALL');
                  setPage(1);
                }}
                className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
              >
                <option value="ALL">All Categories</option>
                <option value="ATTENDANCE">Attendance</option>
                <option value="VISITS">Visits</option>
                <option value="ASSIGNMENTS">Assignments</option>
                <option value="WORKFORCE">Workforce</option>
                <option value="CUSTOMERS">Customers</option>
              </select>

              <select
                aria-label="Filter anomalies by severity"
                value={severityFilter}
                onChange={(e) => {
                  setSeverityFilter(e.target.value as AnomalySeverity | 'ALL');
                  setPage(1);
                }}
                className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
              >
                <option value="ALL">All Severities</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>

              <select
                aria-label="Filter anomalies by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as AnomalyStatus | 'ALL');
                  setPage(1);
                }}
                className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
              >
                <option value="ALL">All Statuses</option>
                <option value="OPEN">Open</option>
                <option value="ACKNOWLEDGED">Acknowledged</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="RESOLVED">Resolved</option>
                <option value="DISMISSED">Dismissed</option>
              </select>

              <select
                aria-label="Sort anomalies"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'lastDetectedAt' | 'severity' | 'occurrenceCount')
                }
                className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
              >
                <option value="lastDetectedAt">Newest Detected</option>
                <option value="severity">Highest Severity</option>
                <option value="occurrenceCount">Most Recurring</option>
              </select>
            </div>
          </div>

          <div className="flex-1 divide-y divide-border/70 overflow-y-auto">
            {listQuery.isLoading ? (
              <div className="p-3">
                <ListSkeleton rows={5} label="Loading anomalies" />
              </div>
            ) : anomalyList.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                No operational anomalies matched the selected filters.
              </div>
            ) : (
              anomalyList.map((item) => {
                const isSelected = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedAnomalyId(item.id)}
                    className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-primary-tint/60 border-l-2 border-l-primary'
                        : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={SEVERITY_BADGE[item.severity]} className="text-[10px]">
                          {item.severity}
                        </Badge>
                        <Badge variant={STATUS_BADGE[item.status]} className="text-[10px]">
                          {item.status}
                        </Badge>
                      </div>
                      <span className="text-[10px] text-muted">
                        x{item.occurrenceCount}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs font-semibold text-foreground">
                      {item.title}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>{item.teamName ?? item.employeeName ?? item.customerName ?? item.category}</span>
                      <span>{new Date(item.lastDetectedAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {(listQuery.data?.meta.totalPages ?? 1) > 1 ? (
            <div className="flex items-center justify-between border-t border-border bg-surface-subtle/40 px-3 py-2 text-xs">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </Button>
              <span className="text-muted">
                Page {page} / {listQuery.data?.meta.totalPages ?? 1}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={page >= (listQuery.data?.meta.totalPages ?? 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </aside>

        {/* Detail View */}
        <section className="flex-1 overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-xs">
          {!selectedId ? (
            <EmptyState
              title="No anomalies to inspect"
              description="Select a detected operational anomaly on the left or trigger an authorized detection run."
            />
          ) : detailQuery.isLoading ? (
            <DetailDrawerSkeleton sections={3} />
          ) : detailQuery.isError || !detailQuery.data ? (
            <ErrorState
              description={
                detailQuery.error instanceof Error
                  ? detailQuery.error.message
                  : 'Unable to load anomaly detail.'
              }
              onRetry={() => void detailQuery.refetch()}
            />
          ) : (
            <AnomalyDetailPanel
              anomaly={detailQuery.data}
              history={historyQuery.data ?? []}
              reviewNotes={reviewNotes}
              onReviewNotesChange={setReviewNotes}
              onStatusUpdate={(status) =>
                statusMutation.mutate({
                  id: detailQuery.data.id,
                  status,
                  notes: reviewNotes.trim() || undefined,
                })
              }
              isUpdatingStatus={statusMutation.isPending}
              onExplain={(force) => explainMutation.mutate({ id: detailQuery.data.id, force })}
              isExplaining={explainMutation.isPending}
              onDiscuss={() => discussMutation.mutate(detailQuery.data.id)}
              isDiscussing={discussMutation.isPending}
            />
          )}
        </section>
      </div>

      {/* Rule Configuration Modal */}
      <Modal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        title="Anomaly Rule Registry & Thresholds"
        description={
          isAdmin
            ? 'Adjust thresholds safely; updates increment rule version for auditability.'
            : 'Read-only view of active anomaly rules and sample-size safeguards.'
        }
      >
        <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1 text-xs">
          {rulesQuery.isLoading ? (
            <ListSkeleton rows={4} label="Loading anomaly rules" />
          ) : (
            (rulesQuery.data ?? []).map((rule) => (
              <RuleConfigCard
                key={rule.ruleCode}
                rule={rule}
                canEdit={isAdmin}
                isSaving={updateRuleMutation.isPending}
                onSave={(payload) => updateRuleMutation.mutate(payload)}
              />
            ))
          )}
        </div>
      </Modal>

      {/* Detection Run History Modal */}
      <Modal
        open={runsModalOpen}
        onClose={() => setRunsModalOpen(false)}
        title="Detection Evaluation Runs"
        description="Scheduled and manual operational evaluation execution history."
      >
        <div className="max-h-[65vh] space-y-2.5 overflow-y-auto text-xs">
          {runsQuery.isLoading ? (
            <ListSkeleton rows={4} label="Loading detection runs" />
          ) : (runsQuery.data?.length ?? 0) === 0 ? (
            <p className="py-6 text-center text-muted">No anomaly evaluation runs recorded yet.</p>
          ) : (
            runsQuery.data?.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">
                      {run.triggerType}
                    </Badge>
                    <Badge
                      variant={
                        run.status === 'COMPLETED'
                          ? 'success'
                          : run.status === 'FAILED'
                            ? 'danger'
                            : 'warning'
                      }
                      className="text-[10px]"
                    >
                      {run.status}
                    </Badge>
                    {run.organizationName ? (
                      <span className="font-semibold text-foreground">{run.organizationName}</span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-muted">
                    Created {new Date(run.createdAt).toLocaleString()} · Evaluated {run.evaluatedRuleCount} · Detected {run.detectedCount} · Insufficient Data {run.insufficientDataCount} · Skipped {run.skippedCount}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">{label}</span>
        {icon}
      </div>
      <p className="mt-1.5 text-2xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function AnomalyDetailPanel({
  anomaly,
  history,
  reviewNotes,
  onReviewNotesChange,
  onStatusUpdate,
  isUpdatingStatus,
  onExplain,
  isExplaining,
  onDiscuss,
  isDiscussing,
}: {
  anomaly: OperationalAnomalyRecord;
  history: Array<{
    id: string;
    actorName: string | null;
    previousStatus: AnomalyStatus;
    newStatus: AnomalyStatus;
    reviewNotes: string | null;
    createdAt: string;
  }>;
  reviewNotes: string;
  onReviewNotesChange: (v: string) => void;
  onStatusUpdate: (s: AnomalyStatus) => void;
  isUpdatingStatus: boolean;
  onExplain: (force: boolean) => void;
  isExplaining: boolean;
  onDiscuss: () => void;
  isDiscussing: boolean;
}) {
  const moduleLink =
    anomaly.category === 'ATTENDANCE'
      ? '/attendance'
      : anomaly.category === 'VISITS'
        ? '/visits'
        : anomaly.category === 'ASSIGNMENTS'
          ? '/assignments'
          : anomaly.category === 'CUSTOMERS'
            ? '/customers'
            : '/workforce';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={SEVERITY_BADGE[anomaly.severity]}>{anomaly.severity}</Badge>
            <Badge variant={STATUS_BADGE[anomaly.status]}>{anomaly.status}</Badge>
            <Badge variant="outline">{anomaly.category}</Badge>
            <Badge variant="outline">{anomaly.detectionMethod}</Badge>
            <Badge variant="outline">
              {anomaly.ruleCode} (v{anomaly.ruleVersion})
            </Badge>
          </div>
          <h2 className="text-lg font-semibold text-foreground">{anomaly.title}</h2>
          <p className="text-xs text-muted">
            Window: {anomaly.observationStart.slice(0, 10)} to {anomaly.observationEnd.slice(0, 10)} · First detected {new Date(anomaly.firstDetectedAt).toLocaleString()} · Occurrences: {anomaly.occurrenceCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={moduleLink}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground hover:bg-surface-subtle"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Inspect Records
          </Link>
          <Button type="button" size="sm" variant="outline" isLoading={isDiscussing} onClick={onDiscuss}>
            <MessageSquare className="h-3.5 w-3.5" />
            Discuss with AI
          </Button>
          <Button
            type="button"
            size="sm"
            isLoading={isExplaining}
            onClick={() => onExplain(anomaly.explanationStatus !== 'NOT_REQUESTED')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {anomaly.aiExplanation ? 'Refresh Explanation' : 'Generate AI Explanation'}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface-subtle/50 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
          Detected Observation Summary
        </h3>
        <p className="mt-1.5 text-sm text-foreground">{anomaly.summary}</p>
      </div>

      {/* Deterministic Metrics vs Baseline */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Observed Metric
          </h4>
          <dl className="mt-2 space-y-1 text-xs">
            {Object.entries(anomaly.observedMetric).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <dt className="text-muted">{k}</dt>
                <dd className="font-semibold text-foreground">{String(v)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Baseline / Threshold
          </h4>
          <dl className="mt-2 space-y-1 text-xs">
            {anomaly.baselineMetric ? (
              Object.entries(anomaly.baselineMetric).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-semibold text-foreground">{String(v)}</dd>
                </div>
              ))
            ) : (
              <p className="text-muted">Threshold-based deterministic evaluation.</p>
            )}
          </dl>
        </div>
      </div>

      {/* Supporting Evidence & Limitations */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-3.5 text-xs">
          <h4 className="font-semibold uppercase tracking-wide text-muted">Supporting Evidence</h4>
          <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-surface-subtle p-2.5 text-[11px] text-foreground">
            {JSON.stringify(anomaly.evidence, null, 2)}
          </pre>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 text-xs">
          <h4 className="font-semibold uppercase tracking-wide text-muted">
            Data Limitations & Responsible Use
          </h4>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-muted">
            {anomaly.limitations.length > 0 ? (
              anomaly.limitations.map((lim, i) => <li key={i}>{lim}</li>)
            ) : (
              <li>Observations support management review and do not imply fault or misconduct.</li>
            )}
          </ul>
        </div>
      </div>

      {/* AI / System Explanation */}
      {anomaly.aiExplanation ? (
        <div className="rounded-xl border border-primary/25 bg-primary-tint/25 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wide text-primary">
              Management Review Explanation
            </span>
            <Badge variant={anomaly.aiExplanation.isSystemFallback ? 'warning' : 'success'}>
              {anomaly.aiExplanation.isSystemFallback
                ? 'System-Generated Fallback'
                : `AI Synthesized (${anomaly.aiExplanation.model ?? 'Gemini'})`}
            </Badge>
          </div>
          <p className="text-sm text-foreground">{anomaly.aiExplanation.summary}</p>
          <p className="text-muted">
            <strong>Why review is needed:</strong> {anomaly.aiExplanation.whyReviewNeeded}
          </p>
          {anomaly.aiExplanation.suggestedReviewSteps.length > 0 ? (
            <div>
              <p className="font-semibold text-foreground">Suggested Review Steps:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                {anomaly.aiExplanation.suggestedReviewSteps.map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Review Actions */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3 text-xs">
        <h3 className="font-semibold uppercase tracking-wide text-muted">
          Human Review Workflow
        </h3>
        <textarea
          rows={2}
          value={reviewNotes}
          onChange={(e) => onReviewNotesChange(e.target.value)}
          placeholder="Add review context or resolution notes (required for Resolve, Dismiss, or Reopen)..."
          className="w-full rounded-lg border border-border bg-surface-subtle p-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <div className="flex flex-wrap gap-2">
          {anomaly.status === 'OPEN' ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              isLoading={isUpdatingStatus}
              onClick={() => onStatusUpdate('ACKNOWLEDGED')}
            >
              Acknowledge
            </Button>
          ) : null}
          {anomaly.status === 'OPEN' || anomaly.status === 'ACKNOWLEDGED' ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              isLoading={isUpdatingStatus}
              onClick={() => onStatusUpdate('UNDER_REVIEW')}
            >
              Start Review
            </Button>
          ) : null}
          {anomaly.status !== 'RESOLVED' && anomaly.status !== 'DISMISSED' ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="success"
                isLoading={isUpdatingStatus}
                disabled={reviewNotes.trim().length < 5}
                onClick={() => onStatusUpdate('RESOLVED')}
              >
                Resolve
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                isLoading={isUpdatingStatus}
                disabled={reviewNotes.trim().length < 5}
                onClick={() => onStatusUpdate('DISMISSED')}
              >
                Dismiss
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              isLoading={isUpdatingStatus}
              disabled={reviewNotes.trim().length < 5}
              onClick={() => onStatusUpdate('OPEN')}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reopen
            </Button>
          )}
        </div>
      </div>

      {/* Review Timeline */}
      {history.length > 0 ? (
        <div className="rounded-xl border border-border bg-surface p-4 text-xs">
          <h3 className="mb-2 font-semibold uppercase tracking-wide text-muted">
            Review Audit History
          </h3>
          <div className="space-y-2">
            {history.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-1.5 last:border-b-0">
                <div>
                  <span className="font-semibold text-foreground">{ev.actorName ?? 'System'}</span>{' '}
                  <span className="text-muted">
                    moved {ev.previousStatus} → {ev.newStatus}
                  </span>
                  {ev.reviewNotes ? (
                    <p className="mt-0.5 text-muted">“{ev.reviewNotes}”</p>
                  ) : null}
                </div>
                <span className="text-[10px] text-muted">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RuleConfigCard({
  rule,
  canEdit,
  isSaving,
  onSave,
}: {
  rule: AnomalyRuleConfigurationView;
  canEdit: boolean;
  isSaving: boolean;
  onSave: (payload: {
    ruleCode: string;
    enabled?: boolean;
    observationWindowDays?: number;
    minimumSampleSize?: number;
    thresholdConfiguration?: Record<string, number>;
    resetToDefaults?: boolean;
  }) => void;
}) {
  const [enabled, setEnabled] = React.useState(rule.enabled);
  const [windowDays, setWindowDays] = React.useState(rule.observationWindowDays);
  const [minSample, setMinSample] = React.useState(rule.minimumSampleSize);
  const [thresholds, setThresholds] = React.useState<Record<string, number>>(
    rule.thresholdConfiguration,
  );

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="text-[10px]">{rule.category}</Badge>
            <span className="font-semibold text-foreground">{rule.name}</span>
            <span className="text-[10px] text-muted">v{rule.version}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-muted">{rule.description}</p>
        </div>

        {canEdit ? (
          <label className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Enabled
          </label>
        ) : (
          <Badge variant={rule.enabled ? 'outline' : 'danger'}>
            {rule.enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        )}
      </div>

      <p className="text-[10px] text-muted">Severity criteria: {rule.severityCriteria}</p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <label className="block text-[10px] text-muted">Window (Days)</label>
          <input
            type="number"
            aria-label={`${rule.name} window days`}
            disabled={!canEdit}
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="h-8 w-full rounded border border-border bg-surface-subtle px-2 text-xs text-foreground"
          />
        </div>
        <div>
          <label className="block text-[10px] text-muted">Min Sample</label>
          <input
            type="number"
            aria-label={`${rule.name} minimum sample size`}
            disabled={!canEdit}
            value={minSample}
            onChange={(e) => setMinSample(Number(e.target.value))}
            className="h-8 w-full rounded border border-border bg-surface-subtle px-2 text-xs text-foreground"
          />
        </div>
        {Object.entries(thresholds).map(([k, val]) => (
          <div key={k}>
            <label className="block truncate text-[10px] text-muted">{k}</label>
            <input
              type="number"
              aria-label={`${rule.name} threshold ${k}`}
              disabled={!canEdit}
              value={val}
              onChange={(e) =>
                setThresholds((prev) => ({ ...prev, [k]: Number(e.target.value) }))
              }
              className="h-8 w-full rounded border border-border bg-surface-subtle px-2 text-xs text-foreground"
            />
          </div>
        ))}
      </div>

      {canEdit ? (
        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={isSaving}
            onClick={() => onSave({ ruleCode: rule.ruleCode, resetToDefaults: true })}
          >
            Reset Defaults
          </Button>
          <Button
            type="button"
            size="sm"
            isLoading={isSaving}
            onClick={() =>
              onSave({
                ruleCode: rule.ruleCode,
                enabled,
                observationWindowDays: windowDays,
                minimumSampleSize: minSample,
                thresholdConfiguration: thresholds,
              })
            }
          >
            Save Rule
          </Button>
        </div>
      ) : null}
    </div>
  );
}
