'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  Lightbulb,
  Link2,
  Play,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  RecommendationCategory,
  RecommendationGenerationSource,
  RecommendationPriority,
  RecommendationStatus,
  SystemRole,
} from '@tracemind/shared-types';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { analyticsService } from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { useAuth } from '@/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  RecommendationDetailSkeleton,
  RecommendationListSkeleton,
  SmartRecommendationsWorkspaceSkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { VisitEntityPicker } from '@/features/visits/visit-entity-picker';
import { RecommendationChartsSection } from './recommendation-charts';
import {
  PriorityBadge,
  RecommendationDetailView,
  RecStatusBadge,
} from './recommendation-detail-view';
import {
  RecommendationRulesModal,
  RecommendationRunsModal,
  RecommendationStatusConfirmModal,
} from './recommendation-dialogs';
import {
  buildRecommendationEntityLabel,
  buildRecommendationKpiSummary,
  canRoleAccessRecommendationControls,
  computeRecommendationDatePresetRange,
  getRecommendationSource,
  RECOMMENDATION_CATEGORY_LABELS,
  RECOMMENDATION_CATEGORY_OPTIONS,
  RECOMMENDATION_PRIORITY_OPTIONS,
  RECOMMENDATION_RULE_OPTIONS,
  RECOMMENDATION_SORT_OPTIONS,
  RECOMMENDATION_SOURCE_OPTIONS,
  RECOMMENDATION_STATUS_META,
  RECOMMENDATION_STATUS_OPTIONS,
  RecommendationDatePreset,
  RecommendationSortBy,
  validateRecommendationDateRange,
} from './recommendations-helpers';

const LIST_PAGE_SIZE = 15;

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
  const orgTimezone = user?.organization?.timezone ?? 'UTC';
  const scopeKey = `${user?.id ?? 'anon'}:${role}:${user?.organizationId ?? 'none'}`;
  const perms = canRoleAccessRecommendationControls(role);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<RecommendationCategory | 'ALL'>('ALL');
  const [priorityFilter, setPriorityFilter] = React.useState<RecommendationPriority | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<RecommendationStatus | 'ALL'>('ALL');
  const [sourceFilter, setSourceFilter] = React.useState<RecommendationGenerationSource | 'ALL'>(
    'ALL',
  );
  const [ruleFilter, setRuleFilter] = React.useState<string>('ALL');
  const [teamFilter, setTeamFilter] = React.useState<string>('');
  const [employeeFilter, setEmployeeFilter] = React.useState<string>('');
  const [datePreset, setDatePreset] = React.useState<RecommendationDatePreset>('all');
  const [startDate, setStartDate] = React.useState<string>('');
  const [endDate, setEndDate] = React.useState<string>('');
  const [sortBy, setSortBy] = React.useState<RecommendationSortBy>('lastEvaluatedAt');
  const [moreFiltersOpen, setMoreFiltersOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);

  const [manualRecId, setManualRecId] = React.useState<string | null>(
    initialRecommendationId ?? null,
  );
  const [mobilePane, setMobilePane] = React.useState<'list' | 'detail'>(
    initialRecommendationId ? 'detail' : 'list',
  );

  const [rulesModalOpen, setRulesModalOpen] = React.useState(false);
  const [runsModalOpen, setRunsModalOpen] = React.useState(false);
  const [reviewNotes, setReviewNotes] = React.useState('');
  const [pendingConfirmStatus, setPendingConfirmStatus] = React.useState<
    'IMPLEMENTED' | 'DISMISSED' | 'OPEN' | null
  >(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const dateValidation = React.useMemo(
    () => validateRecommendationDateRange(startDate, endDate),
    [startDate, endDate],
  );
  const dateFilterInvalid = !dateValidation.valid;

  const activeFilterCount =
    (debouncedSearch ? 1 : 0) +
    (categoryFilter !== 'ALL' ? 1 : 0) +
    (priorityFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (sourceFilter !== 'ALL' ? 1 : 0) +
    (ruleFilter !== 'ALL' ? 1 : 0) +
    (teamFilter ? 1 : 0) +
    (employeeFilter ? 1 : 0) +
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0);

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryFilter('ALL');
    setPriorityFilter('ALL');
    setStatusFilter('ALL');
    setSourceFilter('ALL');
    setRuleFilter('ALL');
    setTeamFilter('');
    setEmployeeFilter('');
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
    setSortBy('lastEvaluatedAt');
    setPage(1);
  };

  const filtersQuery = useQuery({
    queryKey: ['analytics-filters-for-recommendations', scopeKey],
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
    enabled: Boolean(user) && !isSuperAdmin && perms.canViewWorkspace,
    staleTime: 60_000,
  });

  const sharedFilterParams = React.useMemo(
    () => ({
      teamId: teamFilter || undefined,
      employeeId: employeeFilter || undefined,
      ruleCode: ruleFilter !== 'ALL' ? ruleFilter : undefined,
      category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
      priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
      status: statusFilter !== 'ALL' ? statusFilter : undefined,
      source: sourceFilter !== 'ALL' ? sourceFilter : undefined,
      startDate: !dateFilterInvalid && startDate ? startDate : undefined,
      endDate: !dateFilterInvalid && endDate ? endDate : undefined,
      search: debouncedSearch || undefined,
    }),
    [
      teamFilter,
      employeeFilter,
      ruleFilter,
      categoryFilter,
      priorityFilter,
      statusFilter,
      sourceFilter,
      dateFilterInvalid,
      startDate,
      endDate,
      debouncedSearch,
    ],
  );

  const overviewQuery = useQuery({
    queryKey: ['recommendations-overview', scopeKey, sharedFilterParams],
    queryFn: () =>
      intelligenceService.getRecommendationsOverview({
        ...sharedFilterParams,
        days: 30,
      }),
    enabled: Boolean(user) && !isSuperAdmin && perms.canViewWorkspace && !dateFilterInvalid,
  });

  const listQuery = useQuery({
    queryKey: ['recommendations-list', scopeKey, page, sortBy, sharedFilterParams],
    queryFn: () =>
      intelligenceService.listRecommendations({
        page,
        limit: LIST_PAGE_SIZE,
        sortBy,
        sortOrder: 'desc',
        ...sharedFilterParams,
      }),
    enabled: Boolean(user) && !isSuperAdmin && perms.canViewWorkspace && !dateFilterInvalid,
  });

  const items = React.useMemo(() => listQuery.data?.items ?? [], [listQuery.data?.items]);
  const meta = listQuery.data?.meta;

  const activeRecId = React.useMemo(() => {
    if (manualRecId) return manualRecId;
    return items[0]?.id ?? null;
  }, [manualRecId, items]);

  const detailQuery = useQuery({
    queryKey: ['recommendation-detail', scopeKey, activeRecId],
    queryFn: () => intelligenceService.getRecommendation(activeRecId!),
    enabled: Boolean(user) && Boolean(activeRecId) && !isSuperAdmin,
  });

  const historyQuery = useQuery({
    queryKey: ['recommendation-history', scopeKey, activeRecId],
    queryFn: () => intelligenceService.getRecommendationHistory(activeRecId!),
    enabled: Boolean(user) && Boolean(activeRecId) && !isSuperAdmin,
  });

  const rulesQuery = useQuery({
    queryKey: ['recommendation-rules', scopeKey],
    queryFn: () => intelligenceService.listRecommendationRules(),
    enabled: Boolean(user) && rulesModalOpen && !isSuperAdmin,
    staleTime: 300_000,
  });

  const runsQuery = useQuery({
    queryKey: ['recommendation-runs', scopeKey],
    queryFn: () => intelligenceService.listRecommendationRuns(),
    enabled: Boolean(user) && runsModalOpen && !isSuperAdmin,
  });

  const syncRecommendationCaches = (recommendationId: string) => {
    void queryClient.invalidateQueries({ queryKey: ['recommendations-overview', scopeKey] });
    void queryClient.invalidateQueries({ queryKey: ['recommendations-list', scopeKey] });
    void queryClient.invalidateQueries({
      queryKey: ['recommendation-detail', scopeKey, recommendationId],
    });
    void queryClient.invalidateQueries({
      queryKey: ['recommendation-history', scopeKey, recommendationId],
    });
  };

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      expectedStatus,
      notes,
    }: {
      id: string;
      status: RecommendationStatus;
      expectedStatus?: RecommendationStatus;
      notes?: string;
    }) => intelligenceService.updateRecommendationStatus(id, { status, expectedStatus, notes }),
    onSuccess: (updated) => {
      setReviewNotes('');
      setPendingConfirmStatus(null);
      syncRecommendationCaches(updated.id);
      const label = RECOMMENDATION_STATUS_META[updated.status]?.label ?? updated.status;
      notify({
        tone: 'success',
        title: `Recommendation moved to ${label}`,
        description: 'Status recorded cleanly. Operational records remain unchanged.',
      });
    },
    onError: (err, vars) => {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        setPendingConfirmStatus(null);
        syncRecommendationCaches(vars.id);
        notify({
          tone: 'warning',
          title: 'Status changed concurrently',
          description: 'Another reviewer updated this recommendation. Latest state loaded.',
        });
        return;
      }
      notify({
        tone: 'error',
        title: 'Unable to update status',
        description:
          err instanceof Error
            ? err.message
            : 'Provide at least 5 characters of review notes where required.',
      });
    },
  });

  const enhanceMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force?: boolean }) =>
      intelligenceService.enhanceRecommendation(id, Boolean(force)),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ['recommendation-detail', scopeKey, updated.id],
      });
      notify({
        tone: 'success',
        title: 'Advisory explanation ready',
        description: updated.aiExplanation?.isSystemFallback
          ? 'Deterministic system fallback generated (AI disabled or unavailable).'
          : 'Grounded narrative guidance synthesized via Gemini.',
      });
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Explanation failed',
        description: err instanceof Error ? err.message : 'Unable to generate explanation.',
      }),
  });

  const discussMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.discussRecommendation(id),
    onSuccess: (res) => onDiscussConversation(res.conversationId),
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Unable to open AI discussion',
        description: err instanceof Error ? err.message : 'Please try again.',
      }),
  });

  const generateMutation = useMutation({
    mutationFn: () => intelligenceService.triggerRecommendationGeneration(),
    onSuccess: (res) => {
      setRunsModalOpen(true);
      notify({
        tone: 'success',
        title: 'Recommendation evaluation queued',
        description: `Queued ${formatCount(res.queuedCount)} evaluation job(s).`,
      });
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['recommendation-runs', scopeKey] });
        void queryClient.invalidateQueries({ queryKey: ['recommendations-overview', scopeKey] });
        void queryClient.invalidateQueries({ queryKey: ['recommendations-list', scopeKey] });
      }, 1500);
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Unable to queue evaluation',
        description: err instanceof Error ? err.message : 'Rate limit or permission error.',
      }),
  });

  if (!perms.canViewWorkspace) {
    return (
      <EmptyState
        title="Operational Workspace Only"
        description="Smart Recommendations belong to tenant Organization Admin and Team Leader workspaces."
      />
    );
  }

  const isInitialLoading =
    overviewQuery.isLoading && listQuery.isLoading && !overviewQuery.data && !listQuery.data;
  if (isInitialLoading) {
    return <SmartRecommendationsWorkspaceSkeleton />;
  }

  if (listQuery.isError && !listQuery.data) {
    return (
      <ErrorState
        title="Unable to load Smart Recommendations"
        description="Could not fetch operational recommendations from the intelligence service."
        onRetry={() => {
          void overviewQuery.refetch();
          void listQuery.refetch();
        }}
      />
    );
  }

  const overview = overviewQuery.data;
  const kpi = buildRecommendationKpiSummary(overview);
  const selectedRec = detailQuery.data;
  const teamOptions = filtersQuery.data?.teams ?? [];
  const employeeOptions = filtersQuery.data?.employees ?? [];

  const teamSelectOptions = [
    { value: '', label: 'All Authorized Teams' },
    ...teamOptions.map((t) => ({ value: t.id, label: t.name })),
  ];

  const handleSelectRec = (id: string) => {
    setManualRecId(id);
    setReviewNotes('');
    setMobilePane('detail');
  };

  return (
    <div className="space-y-4">
      {/* Workspace Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">
              Smart Operational Recommendations
            </h1>
            <Badge variant="neutral">{perms.scopeLabel}</Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              {orgTimezone}
            </Badge>
          </div>
          <p className="text-xs text-muted">
            Evidence-based management advisories synthesized deterministically from operational records and active anomalies. Advisory only — never modifies operational data autonomously.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9 xl:hidden"
            onClick={() => setMobilePane((prev) => (prev === 'list' ? 'detail' : 'list'))}
            data-testid="toggle-recommendation-view-btn"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {mobilePane === 'list'
              ? 'View Detail'
              : `Recommendation List (${formatCount(items.length)})`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            onClick={() => setRunsModalOpen(true)}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Evaluation Runs
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            onClick={() => setRulesModalOpen(true)}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            View Rules
          </Button>
          {perms.canEvaluateNow ? (
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="min-h-9"
              isLoading={generateMutation.isPending}
              disabled={generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Evaluate Now
            </Button>
          ) : null}
        </div>
      </div>

      {/* Role-Scoped Filtered KPI Strip (Full Filtered Dataset) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Total Recommendations
            </span>
            <Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {overview ? formatCount(kpi.total) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Across filtered scope</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              High Priority Open
            </span>
            <ShieldAlert className="h-4 w-4 text-danger-text" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {overview ? formatCount(kpi.highPriorityOpen) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {overview
              ? `${formatCount(kpi.highPriorityTotal)} total high-priority`
              : 'Loading priority counts'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Pending & Actionable
            </span>
            <Clock className="h-4 w-4 text-warning-text" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {overview ? formatCount(kpi.pendingActionable) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {overview
              ? `${formatCount(kpi.openCount)} open · ${formatCount(kpi.acknowledgedAndInProgress)} in review`
              : 'Loading status counts'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Implemented
            </span>
            <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {overview ? formatCount(kpi.implementedCount) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {overview
              ? `${formatCount(kpi.dismissedAndExpiredCount)} dismissed or expired`
              : 'Loading completion counts'}
          </p>
        </div>
      </div>

      {/* Filtered Analytics Charts */}
      {overview && overview.totalRecommendations > 0 ? (
        <RecommendationChartsSection overview={overview} />
      ) : null}

      {/* Master-Detail Workspace */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        {/* Left Pane: Search, Filters, List, Pagination */}
        <section
          aria-label="Recommendations list and filters"
          className={`w-full shrink-0 space-y-3 rounded-xl border border-border bg-surface p-3.5 shadow-xs xl:w-[380px] 2xl:w-[400px] ${
            mobilePane === 'list' ? 'block' : 'hidden xl:block'
          }`}
        >
          {/* Debounced Search */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              aria-label="Search recommendations by title, rule, entity, or summary"
              placeholder="Search title, rule, employee, team..."
              className="h-9 pl-8 pr-8 text-xs"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear recommendation search"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                className="absolute right-2 top-2 rounded p-0.5 text-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Primary Select Filters */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Select
              label="Priority"
              value={priorityFilter}
              onChange={(val) => {
                setPriorityFilter(val as RecommendationPriority | 'ALL');
                setPage(1);
              }}
              options={RECOMMENDATION_PRIORITY_OPTIONS}
            />
            <Select
              label="Status"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val as RecommendationStatus | 'ALL');
                setPage(1);
              }}
              options={RECOMMENDATION_STATUS_OPTIONS}
            />
            <Select
              label="Category"
              value={categoryFilter}
              onChange={(val) => {
                setCategoryFilter(val as RecommendationCategory | 'ALL');
                setPage(1);
              }}
              options={RECOMMENDATION_CATEGORY_OPTIONS}
            />
            <Select
              label="Sort By"
              value={sortBy}
              onChange={(val) => {
                setSortBy(val as RecommendationSortBy);
                setPage(1);
              }}
              options={RECOMMENDATION_SORT_OPTIONS}
            />
          </div>

          {/* Expandable Advanced Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs"
              aria-expanded={moreFiltersOpen}
              onClick={() => setMoreFiltersOpen((prev) => !prev)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {moreFiltersOpen ? 'Fewer Filters' : 'More Filters'}
              {activeFilterCount > 0 ? (
                <Badge variant="neutral" className="ml-1 text-[10px]">
                  {activeFilterCount}
                </Badge>
              ) : null}
            </Button>
            {activeFilterCount > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs text-primary"
                onClick={resetAllFilters}
              >
                Reset Filters
              </Button>
            ) : null}
          </div>

          {moreFiltersOpen ? (
            <div className="space-y-2.5 rounded-lg border border-border bg-surface-subtle/35 p-2.5">
              <Select
                label="Generation Source"
                value={sourceFilter}
                onChange={(val) => {
                  setSourceFilter(val as RecommendationGenerationSource | 'ALL');
                  setPage(1);
                }}
                options={RECOMMENDATION_SOURCE_OPTIONS}
              />
              <Select
                label="Generation Rule"
                value={ruleFilter}
                onChange={(val) => {
                  setRuleFilter(val);
                  setPage(1);
                }}
                options={RECOMMENDATION_RULE_OPTIONS}
              />
              <Select
                label="Team Scope"
                value={teamFilter}
                onChange={(val) => {
                  setTeamFilter(val);
                  setPage(1);
                }}
                options={teamSelectOptions}
              />
              <VisitEntityPicker
                id="recommendations-employee-picker"
                label="Affected Employee"
                placeholder="All Authorized Employees"
                searchPlaceholder="Search name or code..."
                value={employeeFilter}
                onChange={(val) => {
                  setEmployeeFilter(val);
                  setPage(1);
                }}
                isLoading={filtersQuery.isLoading}
                options={[
                  { value: '', label: 'All Authorized Employees' },
                  ...employeeOptions.map((emp) => ({
                    value: emp.id,
                    label: `${emp.firstName} ${emp.lastName}`,
                    sublabel: emp.employeeCode ?? undefined,
                  })),
                ]}
              />
              <Select
                label={`Evaluation Window (${orgTimezone})`}
                value={datePreset}
                onChange={(val) => {
                  const preset = val as RecommendationDatePreset;
                  setDatePreset(preset);
                  if (preset !== 'custom') {
                    const range = computeRecommendationDatePresetRange(preset, orgTimezone);
                    setStartDate(range.startDate);
                    setEndDate(range.endDate);
                  }
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: 'All Recorded Dates' },
                  { value: 'today', label: 'Today' },
                  { value: 'last_7_days', label: 'Last 7 Days' },
                  { value: 'last_30_days', label: 'Last 30 Days' },
                  { value: 'custom', label: 'Custom Range' },
                ]}
              />
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="recommendations-filter-start">From</Label>
                  <Input
                    id="recommendations-filter-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setDatePreset('custom');
                      setStartDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="recommendations-filter-end">To</Label>
                  <Input
                    id="recommendations-filter-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setDatePreset('custom');
                      setEndDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
              {dateValidation.error ? (
                <InlineErrorBanner message={dateValidation.error} />
              ) : null}
            </div>
          ) : null}

          {/* List Body */}
          {dateFilterInvalid ? (
            <EmptyState
              title="Adjust date filters"
              description={dateValidation.error ?? 'Select a valid chronological date window.'}
              action={
                <Button type="button" size="sm" variant="outline" onClick={resetAllFilters}>
                  Reset Filters
                </Button>
              }
            />
          ) : listQuery.isLoading ? (
            <RecommendationListSkeleton rows={5} />
          ) : items.length === 0 ? (
            <EmptyState
              title={
                activeFilterCount > 0
                  ? 'No recommendations match these filters.'
                  : 'No operational recommendations found'
              }
              description={
                activeFilterCount > 0
                  ? 'Try clearing or widening one or more filter criteria.'
                  : perms.canEvaluateNow
                    ? 'Run an evaluation to inspect evidence-grounded operational advisories.'
                    : 'Recommendations within your authorized team scope will appear once evaluated.'
              }
              action={
                activeFilterCount > 0 ? (
                  <Button type="button" size="sm" variant="outline" onClick={resetAllFilters}>
                    Reset Filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const isSelected = activeRecId === item.id;
                const src = getRecommendationSource(item);
                const entityLabel = buildRecommendationEntityLabel(item);
                const catShort = RECOMMENDATION_CATEGORY_LABELS[item.category]?.short ?? item.category;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-recommendation-item="true"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => handleSelectRec(item.id)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-primary bg-primary-tint/35 shadow-xs'
                        : 'border-border/80 bg-surface hover:border-primary/40 hover:bg-surface-subtle/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RecStatusBadge status={item.status} />
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                        {src === 'ANOMALY_LINKED' ? (
                          <Link2 className="h-3 w-3 text-primary" aria-hidden="true" />
                        ) : (
                          <Activity className="h-3 w-3" aria-hidden="true" />
                        )}
                        {catShort}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs font-semibold leading-snug text-foreground">
                      {item.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted">{item.summary}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                      <span className="truncate font-medium">{entityLabel}</span>
                      <span className="shrink-0 tabular-nums">
                        {item.lastEvaluatedAt.slice(0, 10)}
                      </span>
                    </div>
                  </button>
                );
              })}

              {meta ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted">
                  <span className="tabular-nums">
                    Showing {formatCount((meta.page - 1) * meta.limit + 1)}–
                    {formatCount(Math.min(meta.page * meta.limit, meta.total))} of{' '}
                    {formatCount(meta.total)}
                  </span>
                  {meta.totalPages > 1 ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-2"
                        disabled={page <= 1}
                        aria-label="Previous recommendation page"
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <span className="px-1 tabular-nums">
                        {meta.page}/{meta.totalPages}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-2"
                        disabled={page >= meta.totalPages}
                        aria-label="Next recommendation page"
                        onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                      >
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </section>

        {/* Right Pane: Detailed Recommendation Evidence & Review */}
        <section
          aria-label="Selected recommendation details"
          className={`min-w-0 flex-1 rounded-xl border border-border bg-surface p-5 shadow-xs ${
            mobilePane === 'detail' ? 'block' : 'hidden xl:block'
          }`}
        >
          {detailQuery.isLoading && !selectedRec ? (
            <RecommendationDetailSkeleton />
          ) : detailQuery.isError ? (
            <ErrorState
              title="Unable to load recommendation details"
              description="Could not fetch full evidence and review controls for this recommendation."
              onRetry={() => void detailQuery.refetch()}
            />
          ) : selectedRec ? (
            <RecommendationDetailView
              recommendation={selectedRec}
              history={historyQuery.data ?? []}
              historyLoading={historyQuery.isLoading}
              historyError={historyQuery.isError}
              onRetryHistory={() => void historyQuery.refetch()}
              reviewNotes={reviewNotes}
              onReviewNotesChange={setReviewNotes}
              onImmediateStatusUpdate={(nextStatus) =>
                statusMutation.mutate({
                  id: selectedRec.id,
                  status: nextStatus,
                  expectedStatus: selectedRec.status,
                  notes: reviewNotes.trim() || undefined,
                })
              }
              onRequestConfirmStatus={(nextStatus) => setPendingConfirmStatus(nextStatus)}
              isUpdatingStatus={statusMutation.isPending}
              onEnhance={(force) => enhanceMutation.mutate({ id: selectedRec.id, force })}
              isEnhancing={enhanceMutation.isPending}
              onDiscuss={() => discussMutation.mutate(selectedRec.id)}
              isDiscussing={discussMutation.isPending}
            />
          ) : (
            <EmptyState
              title="Select a recommendation"
              description="Choose any advisory from the list to inspect deterministic evidence, linked anomalies, and review history."
            />
          )}
        </section>
      </div>

      {/* Confirmation & Inspection Modals */}
      <RecommendationStatusConfirmModal
        recommendation={selectedRec ?? null}
        targetStatus={pendingConfirmStatus}
        reviewNotes={reviewNotes}
        onReviewNotesChange={setReviewNotes}
        isPending={statusMutation.isPending}
        onClose={() => setPendingConfirmStatus(null)}
        onConfirm={() => {
          if (!selectedRec || !pendingConfirmStatus) return;
          statusMutation.mutate({
            id: selectedRec.id,
            status: pendingConfirmStatus,
            expectedStatus: selectedRec.status,
            notes: reviewNotes.trim(),
          });
        }}
      />

      <RecommendationRulesModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        rules={rulesQuery.data ?? []}
        isLoading={rulesQuery.isLoading}
        isError={rulesQuery.isError}
        onRetry={() => void rulesQuery.refetch()}
      />

      <RecommendationRunsModal
        open={runsModalOpen}
        onClose={() => setRunsModalOpen(false)}
        runs={runsQuery.data ?? []}
        isLoading={runsQuery.isLoading}
        isError={runsQuery.isError}
        onRetry={() => void runsQuery.refetch()}
      />
    </div>
  );
}
