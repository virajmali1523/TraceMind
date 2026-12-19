'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Lightbulb,
  MessageSquare,
  Play,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import {
  OperationalRecommendationRecord,
  RecommendationCategory,
  RecommendationPriority,
  RecommendationStatus,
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

const PRIORITY_BADGE: Record<RecommendationPriority, 'outline' | 'warning' | 'danger'> = {
  LOW: 'outline',
  MEDIUM: 'warning',
  HIGH: 'danger',
};

const STATUS_BADGE: Record<
  RecommendationStatus,
  'danger' | 'warning' | 'secondary' | 'success' | 'outline'
> = {
  OPEN: 'danger',
  ACKNOWLEDGED: 'warning',
  IN_PROGRESS: 'secondary',
  IMPLEMENTED: 'success',
  DISMISSED: 'outline',
  EXPIRED: 'outline',
};

export function RecommendationsWorkspace({
  initialRecommendationId,
  onDiscussConversation,
}: {
  initialRecommendationId?: string | null;
  onDiscussConversation: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const isAdmin = role === SystemRole.SUPER_ADMIN || role === SystemRole.ORGANIZATION_ADMIN;

  const [selectedOrgId, setSelectedOrgId] = React.useState<string>('');
  const [selectedTeamId, setSelectedTeamId] = React.useState<string>('');
  const [categoryFilter, setCategoryFilter] = React.useState<RecommendationCategory | ''>('');
  const [priorityFilter, setPriorityFilter] = React.useState<RecommendationPriority | ''>('');
  const [statusFilter, setStatusFilter] = React.useState<RecommendationStatus | ''>('');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialRecommendationId ?? null,
  );
  const [reviewNotes, setReviewNotes] = React.useState('');
  const [showRunsModal, setShowRunsModal] = React.useState(false);

  const filtersQuery = useQuery({
    queryKey: ['analytics-filters', selectedOrgId],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: 'last_30_days',
        startDate: '',
        endDate: '',
        organizationId: selectedOrgId,
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
  });

  const overviewQuery = useQuery({
    queryKey: ['recommendations-overview', selectedOrgId, selectedTeamId],
    queryFn: () =>
      intelligenceService.getRecommendationsOverview({
        organizationId: selectedOrgId || undefined,
        teamId: selectedTeamId || undefined,
      }),
  });

  const listQuery = useQuery({
    queryKey: [
      'recommendations-list',
      page,
      selectedOrgId,
      selectedTeamId,
      categoryFilter,
      priorityFilter,
      statusFilter,
      search,
    ],
    queryFn: () =>
      intelligenceService.listRecommendations({
        page,
        limit: 12,
        organizationId: selectedOrgId || undefined,
        teamId: selectedTeamId || undefined,
        category: categoryFilter || undefined,
        priority: priorityFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      }),
  });

  const activeId = selectedId ?? listQuery.data?.items[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ['recommendation-detail', activeId],
    queryFn: () => intelligenceService.getRecommendation(activeId!),
    enabled: Boolean(activeId),
  });

  const historyQuery = useQuery({
    queryKey: ['recommendation-history', activeId],
    queryFn: () => intelligenceService.getRecommendationHistory(activeId!),
    enabled: Boolean(activeId),
  });

  const runsQuery = useQuery({
    queryKey: ['recommendation-runs', selectedOrgId],
    queryFn: () => intelligenceService.listRecommendationRuns(selectedOrgId || undefined),
    enabled: showRunsModal,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: RecommendationStatus; notes?: string }) =>
      intelligenceService.updateRecommendationStatus(id, { status, notes }),
    onSuccess: (updated) => {
      setReviewNotes('');
      void queryClient.invalidateQueries({ queryKey: ['recommendations-overview'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations-list'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendation-detail', updated.id] });
      void queryClient.invalidateQueries({ queryKey: ['recommendation-history', updated.id] });
      notify({
        tone: 'success',
        title: 'Recommendation status updated',
        description: `Status recorded as ${updated.status}. Operational records remain unchanged.`,
      });
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Unable to update status',
        description: err instanceof Error ? err.message : 'Provide meaningful review notes where required.',
      }),
  });

  const enhanceMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force?: boolean }) =>
      intelligenceService.enhanceRecommendation(id, Boolean(force)),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['recommendation-detail', updated.id] });
      notify({
        tone: 'success',
        title: 'Advisory explanation ready',
        description: updated.aiExplanation?.isSystemFallback
          ? 'Generated using deterministic fallback rules.'
          : 'Grounded explanation generated via Gemini.',
      });
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Explanation failed',
        description: err instanceof Error ? err.message : 'AI explanation unavailable.',
      }),
  });

  const discussMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.discussRecommendation(id),
    onSuccess: (res) => onDiscussConversation(res.conversationId),
  });

  const generateMutation = useMutation({
    mutationFn: () => intelligenceService.triggerRecommendationGeneration(selectedOrgId || undefined),
    onSuccess: (res) => {
      notify({
        tone: 'success',
        title: 'Recommendation evaluation queued',
        description: `Queued ${res.queuedCount} background evaluation job(s).`,
      });
      setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['recommendations-overview'] });
        void queryClient.invalidateQueries({ queryKey: ['recommendations-list'] });
      }, 1500);
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Unable to queue evaluation',
        description: err instanceof Error ? err.message : 'Rate limit or permission error.',
      }),
  });

  const overview = overviewQuery.data;
  const items = listQuery.data?.items ?? [];
  const meta = listQuery.data?.meta;
  const selectedRec: OperationalRecommendationRecord | undefined = detailQuery.data;

  const orgOptions = filtersQuery.data?.organizations ?? [];
  const teamOptions = filtersQuery.data?.teams ?? [];

  if (overviewQuery.isLoading && listQuery.isLoading && !overview && !listQuery.data) {
    return <IntelligenceWorkspaceSkeleton mode="recommendations" />;
  }

  if (listQuery.isError) {
    return (
      <ErrorState
        description="Unable to load Smart Recommendations."
        onRetry={() => void listQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold text-foreground">
              Smart Operational Recommendations
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            Evidence-based management advisories derived deterministically from analytics & active anomalies. Advisory only — never modifies operational data autonomously.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowRunsModal(true)}
          >
            <History className="mr-1.5 h-3.5 w-3.5" />
            Evaluation Runs
          </Button>
          {isAdmin && (
            <Button
              size="sm"
              isLoading={generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
            >
              <Play className="mr-1.5 h-3.5 w-3.5" />
              Evaluate Now
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      {overview && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-muted">Total Recommendations</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{overview.totalRecommendations}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-muted">Open Advisory</p>
            <p className="mt-1 text-2xl font-bold text-primary">{overview.openCount}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-muted">High Priority Open</p>
            <p className="mt-1 text-2xl font-bold text-danger">{overview.highPriorityOpenCount}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-muted">In Progress</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {overview.acknowledgedCount + overview.inProgressCount}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-muted">Implemented</p>
            <p className="mt-1 text-2xl font-bold text-success">{overview.implementedCount}</p>
          </div>
        </div>
      )}

      {/* Category Distribution Chart */}
      {overview && overview.byCategory.some((c) => c.count > 0) && (
        <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">
            Recommendations by Operational Category
          </h3>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.byCategory}>
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis dataKey="category" tick={CHART_AXIS_TICK} />
                <YAxis allowDecimals={false} tick={CHART_AXIS_TICK} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" fill={CHART_COLORS.primary} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-surface p-3.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search recommendations by rule or title"
            placeholder="Search rule or recommendation..."
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground focus:border-primary focus:outline-none"
          />
        </div>
        {isSuperAdmin && (
          <select
            aria-label="Filter recommendations by organization"
            value={selectedOrgId}
            onChange={(e) => {
              setSelectedOrgId(e.target.value);
              setSelectedTeamId('');
              setPage(1);
            }}
            className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          >
            <option value="">All Organizations</option>
            {orgOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
        <select
          value={selectedTeamId}
          onChange={(e) => {
            setSelectedTeamId(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
        >
          <option value="">All Teams</option>
          {teamOptions.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as RecommendationCategory | '');
            setPage(1);
          }}
          className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
        >
          <option value="">All Categories</option>
          <option value="ATTENDANCE">Attendance</option>
          <option value="VISITS">Visits</option>
          <option value="ASSIGNMENTS">Assignments</option>
          <option value="CUSTOMERS">Customers</option>
          <option value="WORKFORCE">Workforce</option>
        </select>
        <div className="flex gap-2">
          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value as RecommendationPriority | '');
              setPage(1);
            }}
            className="w-1/2 rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground"
          >
            <option value="">Priority</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as RecommendationStatus | '');
              setPage(1);
            }}
            className="w-1/2 rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground"
          >
            <option value="">Status</option>
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="IMPLEMENTED">Implemented</option>
            <option value="DISMISSED">Dismissed</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </div>
      </div>

      {/* Main Split View */}
      {listQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ListSkeleton rows={4} label="Loading recommendations" />
          </div>
          <div className="lg:col-span-7">
            <DetailDrawerSkeleton sections={3} />
          </div>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No operational recommendations found"
          description="Run an evaluation or adjust filters to inspect advisory recommendations."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left List */}
          <div className="space-y-2.5 lg:col-span-5">
            {items.map((item) => {
              const isSelected = activeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-primary bg-primary-tint/50 shadow-xs'
                      : 'border-border bg-surface hover:border-primary/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={PRIORITY_BADGE[item.priority]}>{item.priority}</Badge>
                      <Badge variant={STATUS_BADGE[item.status]}>{item.status}</Badge>
                    </div>
                    <span className="text-[11px] font-medium text-muted">{item.category}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-semibold text-foreground">
                    {item.title}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                    <span>
                      {item.teamName ?? item.customerName ?? item.organizationName ?? 'Organization'}
                    </span>
                    <span>Evaluated {item.lastEvaluatedAt.slice(0, 10)}</span>
                  </div>
                </button>
              );
            })}

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs text-muted">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span>
                  Page {meta.page} of {meta.totalPages} ({meta.total} total)
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>

          {/* Right Detail Panel */}
          <div className="lg:col-span-7">
            {detailQuery.isLoading && !selectedRec ? (
              <div className="rounded-xl border border-border bg-surface p-5">
                <DetailDrawerSkeleton sections={3} />
              </div>
            ) : selectedRec ? (
              <div className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={PRIORITY_BADGE[selectedRec.priority]}>
                        {selectedRec.priority} PRIORITY
                      </Badge>
                      <Badge variant={STATUS_BADGE[selectedRec.status]}>{selectedRec.status}</Badge>
                      <span className="rounded bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-muted">
                        {selectedRec.ruleCode} v{selectedRec.ruleVersion}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-foreground">{selectedRec.title}</h3>
                    <p className="text-xs text-muted">
                      Scope: {selectedRec.employeeName ?? selectedRec.customerName ?? selectedRec.teamName ?? selectedRec.organizationName ?? 'Organization'}
                      {' · '}Evidence v{selectedRec.evidenceVersion}
                      {' · '}Expires {selectedRec.expiresAt.slice(0, 10)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={enhanceMutation.isPending}
                      onClick={() =>
                        enhanceMutation.mutate({
                          id: selectedRec.id,
                          force: selectedRec.explanationStatus === 'COMPLETED',
                        })
                      }
                    >
                      <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
                      {selectedRec.aiExplanation ? 'Refresh AI Explanation' : 'AI Explain'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={discussMutation.isPending}
                      onClick={() => discussMutation.mutate(selectedRec.id)}
                    >
                      <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
                      Discuss with AI
                    </Button>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-foreground">{selectedRec.summary}</p>

                {/* Linked Anomaly Deep Link */}
                {selectedRec.sourceAnomalyId && (
                  <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs">
                    <span>
                      Linked Anomaly: <strong>{selectedRec.sourceAnomalyTitle ?? selectedRec.sourceAnomalyId}</strong>
                    </span>
                    <Link
                      href={`/intelligence?tab=anomalies&anomalyId=${selectedRec.sourceAnomalyId}`}
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      Inspect Anomaly <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                )}

                {/* Bound Metric References */}
                {selectedRec.metricReferences.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                      Supporting Quantitative Evidence
                    </h4>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {selectedRec.metricReferences.map((ref) => (
                        <div
                          key={`${ref.metricKey}-${ref.scopeLabel}`}
                          className="rounded-lg border border-border bg-background p-2.5 text-xs"
                        >
                          <p className="font-medium text-muted">{ref.label}</p>
                          <p className="mt-0.5 text-base font-bold text-foreground">
                            {ref.observedValue}{' '}
                            <span className="text-xs font-normal text-muted">{ref.unit}</span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {ref.baselineOrThreshold !== null
                              ? `Threshold / Baseline: ${ref.baselineOrThreshold} ${ref.unit} · `
                              : ''}
                            {ref.periodStart} to {ref.periodEnd}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Suggested Review Steps */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    Suggested Management Review Steps ({selectedRec.suggestedActionType})
                  </h4>
                  <ul className="space-y-1.5 text-xs text-foreground">
                    {selectedRec.suggestedActions.map((step) => (
                      <li key={step} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* AI Explanation Box */}
                {selectedRec.aiExplanation && (
                  <div className="rounded-lg border border-primary/30 bg-primary-tint/30 p-3.5 text-xs">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-primary">
                        {selectedRec.aiExplanation.isSystemFallback
                          ? 'System-Generated Explanation'
                          : `AI Explanation (${selectedRec.aiExplanation.model ?? 'Gemini'})`}
                      </span>
                      <span className="text-[11px] text-muted">
                        {selectedRec.aiExplanation.generatedAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="text-foreground">{selectedRec.aiExplanation.explanation}</p>
                    <p className="mt-1.5 text-muted">{selectedRec.aiExplanation.whyRelevant}</p>
                  </div>
                )}

                {/* Limitations */}
                {selectedRec.limitations.length > 0 && (
                  <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-foreground">
                      <AlertCircle className="h-3.5 w-3.5 text-warning" />
                      Evidence Scope & Limitations
                    </div>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {selectedRec.limitations.map((lim) => (
                        <li key={lim}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Lifecycle Actions */}
                <div className="space-y-2.5 border-t border-border pt-4">
                  <textarea
                    rows={2}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Add management review notes (required for Implemented, Dismissed, or Reopen)..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    {selectedRec.status === 'OPEN' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            id: selectedRec.id,
                            status: 'ACKNOWLEDGED',
                            notes: reviewNotes || undefined,
                          })
                        }
                      >
                        Acknowledge
                      </Button>
                    )}
                    {(selectedRec.status === 'OPEN' || selectedRec.status === 'ACKNOWLEDGED') && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            id: selectedRec.id,
                            status: 'IN_PROGRESS',
                            notes: reviewNotes || undefined,
                          })
                        }
                      >
                        Start Review
                      </Button>
                    )}
                    {(selectedRec.status === 'OPEN' ||
                      selectedRec.status === 'ACKNOWLEDGED' ||
                      selectedRec.status === 'IN_PROGRESS') && (
                      <>
                        <Button
                          size="sm"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              id: selectedRec.id,
                              status: 'IMPLEMENTED',
                              notes: reviewNotes,
                            })
                          }
                        >
                          Confirm Implemented
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              id: selectedRec.id,
                              status: 'DISMISSED',
                              notes: reviewNotes,
                            })
                          }
                        >
                          Dismiss
                        </Button>
                      </>
                    )}
                    {(selectedRec.status === 'IMPLEMENTED' ||
                      selectedRec.status === 'DISMISSED' ||
                      selectedRec.status === 'EXPIRED') && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({
                            id: selectedRec.id,
                            status: 'OPEN',
                            notes: reviewNotes,
                          })
                        }
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reopen
                      </Button>
                    )}
                  </div>
                </div>

                {/* Review History Timeline */}
                {historyQuery.data && historyQuery.data.length > 0 && (
                  <div className="border-t border-border pt-3">
                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      <Clock className="h-3.5 w-3.5" />
                      Lifecycle Audit History
                    </h4>
                    <div className="space-y-1.5 text-xs">
                      {historyQuery.data.map((ev) => (
                        <div key={ev.id} className="rounded-lg bg-background px-3 py-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-foreground">
                              {ev.actorName}: {ev.previousStatus} → {ev.newStatus}
                            </span>
                            <span className="text-[11px] text-muted">
                              {ev.createdAt.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                          {ev.notes && <p className="mt-0.5 text-muted">{ev.notes}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                title="Select a recommendation"
                description="Choose any recommendation from the list to inspect evidence and manage review lifecycle."
              />
            )}
          </div>
        </div>
      )}

      {/* Evaluation Runs Modal */}
      <Modal
        open={showRunsModal}
        onClose={() => setShowRunsModal(false)}
        title="Recommendation Generation Runs"
      >
        <div className="space-y-2 text-xs">
          {runsQuery.isLoading ? (
            <ListSkeleton rows={3} compact label="Loading run history" />
          ) : (runsQuery.data ?? []).length === 0 ? (
            <p className="text-muted">No recommendation evaluation runs recorded yet.</p>
          ) : (
            (runsQuery.data ?? []).map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-2.5"
              >
                <div>
                  <p className="font-semibold text-foreground">
                    {run.triggerType} · {run.status}
                  </p>
                  <p className="text-[11px] text-muted">
                    {run.organizationName ?? 'Organization'} · Generated {run.generatedCount} · Expired {run.expiredCount}
                  </p>
                </div>
                <span className="text-[11px] text-muted">
                  {run.createdAt.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
