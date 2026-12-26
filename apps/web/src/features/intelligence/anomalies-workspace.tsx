'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  ListFilter,
  Play,
  Search,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  AnomalyCategory,
  AnomalySeverity,
  AnomalyStatus,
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
  AnomaliesWorkspaceSkeleton,
  AnomalyDetailSkeleton,
  AnomalyListSkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { VisitEntityPicker } from '@/features/visits/visit-entity-picker';
import {
  ANOMALY_CATEGORY_OPTIONS,
  ANOMALY_RULE_OPTIONS,
  ANOMALY_SEVERITY_OPTIONS,
  ANOMALY_SORT_OPTIONS,
  ANOMALY_STATUS_META,
  ANOMALY_STATUS_OPTIONS,
  AnomalyDatePreset,
  AnomalySortBy,
  buildAnomalyEntityLabel,
  buildAnomalyKpiSummary,
  canRoleAccessAnomalyControls,
  computeAnomalyDatePresetRange,
  validateAnomalyDateRange,
} from './anomalies-helpers';
import { AnomalyChartsSection } from './anomaly-charts';
import { AnomalyDetailView, SeverityBadge } from './anomaly-detail-view';
import {
  AnomalyRulesModal,
  AnomalyRunsModal,
  AnomalyStatusConfirmModal,
} from './anomaly-dialogs';

const LIST_PAGE_SIZE = 15;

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
  const orgTimezone = user?.organization?.timezone ?? 'UTC';
  const scopeKey = `${user?.id ?? 'anon'}:${role}:${user?.organizationId ?? 'none'}`;
  const perms = canRoleAccessAnomalyControls(role);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<AnomalyCategory | 'ALL'>('ALL');
  const [severityFilter, setSeverityFilter] = React.useState<AnomalySeverity | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<AnomalyStatus | 'ALL'>('ALL');
  const [ruleFilter, setRuleFilter] = React.useState<string>('ALL');
  const [teamFilter, setTeamFilter] = React.useState<string>('');
  const [employeeFilter, setEmployeeFilter] = React.useState<string>('');
  const [datePreset, setDatePreset] = React.useState<AnomalyDatePreset>('all');
  const [startDate, setStartDate] = React.useState<string>('');
  const [endDate, setEndDate] = React.useState<string>('');
  const [sortBy, setSortBy] = React.useState<AnomalySortBy>('lastDetectedAt');
  const [moreFiltersOpen, setMoreFiltersOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);

  const [manualAnomalyId, setManualAnomalyId] = React.useState<string | null>(
    initialAnomalyId ?? null,
  );
  const [mobilePane, setMobilePane] = React.useState<'list' | 'detail'>(
    initialAnomalyId ? 'detail' : 'list',
  );

  const [rulesModalOpen, setRulesModalOpen] = React.useState(false);
  const [runsModalOpen, setRunsModalOpen] = React.useState(false);
  const [reviewNotes, setReviewNotes] = React.useState('');
  const [pendingConfirmStatus, setPendingConfirmStatus] = React.useState<
    'RESOLVED' | 'DISMISSED' | 'OPEN' | null
  >(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const dateValidation = React.useMemo(
    () => validateAnomalyDateRange(startDate, endDate),
    [startDate, endDate],
  );
  const dateFilterInvalid = !dateValidation.valid;

  const activeFilterCount =
    (debouncedSearch ? 1 : 0) +
    (categoryFilter !== 'ALL' ? 1 : 0) +
    (severityFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (ruleFilter !== 'ALL' ? 1 : 0) +
    (teamFilter ? 1 : 0) +
    (employeeFilter ? 1 : 0) +
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0);

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryFilter('ALL');
    setSeverityFilter('ALL');
    setStatusFilter('ALL');
    setRuleFilter('ALL');
    setTeamFilter('');
    setEmployeeFilter('');
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
    setSortBy('lastDetectedAt');
    setPage(1);
  };

  const handleDatePresetChange = (nextPreset: AnomalyDatePreset) => {
    setDatePreset(nextPreset);
    if (nextPreset === 'custom') {
      return;
    }
    const range = computeAnomalyDatePresetRange(nextPreset, orgTimezone);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    setPage(1);
  };

  const filtersQuery = useQuery({
    queryKey: ['analytics', 'filters', 'anomalies', scopeKey],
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
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const sharedFilterParams = React.useMemo(
    () => ({
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
      ...(severityFilter !== 'ALL' ? { severity: severityFilter } : {}),
      ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      ...(ruleFilter !== 'ALL' ? { ruleCode: ruleFilter } : {}),
      ...(teamFilter ? { teamId: teamFilter } : {}),
      ...(employeeFilter ? { employeeId: employeeFilter } : {}),
      ...(startDate && !dateFilterInvalid ? { startDate } : {}),
      ...(endDate && !dateFilterInvalid ? { endDate } : {}),
    }),
    [
      debouncedSearch,
      categoryFilter,
      severityFilter,
      statusFilter,
      ruleFilter,
      teamFilter,
      employeeFilter,
      startDate,
      endDate,
      dateFilterInvalid,
    ],
  );

  const overviewQuery = useQuery({
    queryKey: ['intelligence', 'anomalies', 'overview', scopeKey, sharedFilterParams],
    queryFn: () =>
      intelligenceService.getAnomaliesOverview({
        ...sharedFilterParams,
        days: 30,
      }),
    enabled: Boolean(user) && !isSuperAdmin && !dateFilterInvalid,
  });

  const listQuery = useQuery({
    queryKey: [
      'intelligence',
      'anomalies',
      'list',
      scopeKey,
      sharedFilterParams,
      sortBy,
      page,
    ],
    queryFn: () =>
      intelligenceService.listAnomalies({
        page,
        limit: LIST_PAGE_SIZE,
        ...sharedFilterParams,
        sortBy,
        sortOrder: 'desc',
      }),
    enabled: Boolean(user) && !isSuperAdmin && !dateFilterInvalid,
  });

  const anomalyList = React.useMemo(
    () => listQuery.data?.items ?? [],
    [listQuery.data?.items],
  );

  const selectedId = React.useMemo(() => {
    const hint = manualAnomalyId ?? initialAnomalyId ?? null;
    if (hint && anomalyList.some((item) => item.id === hint)) {
      return hint;
    }
    if (hint && initialAnomalyId === hint) {
      return hint;
    }
    return anomalyList[0]?.id ?? null;
  }, [manualAnomalyId, initialAnomalyId, anomalyList]);

  const detailQuery = useQuery({
    queryKey: ['intelligence', 'anomaly', scopeKey, selectedId],
    queryFn: () => intelligenceService.getAnomaly(selectedId!),
    enabled: Boolean(user) && !isSuperAdmin && Boolean(selectedId),
  });

  const historyQuery = useQuery({
    queryKey: ['intelligence', 'anomaly', 'history', scopeKey, selectedId],
    queryFn: () => intelligenceService.getAnomalyHistory(selectedId!),
    enabled: Boolean(user) && !isSuperAdmin && Boolean(selectedId),
  });

  const rulesQuery = useQuery({
    queryKey: ['intelligence', 'anomaly-rules', scopeKey],
    queryFn: () => intelligenceService.listAnomalyRules(),
    enabled: Boolean(user) && !isSuperAdmin && rulesModalOpen,
  });

  const runsQuery = useQuery({
    queryKey: ['intelligence', 'anomaly-runs', scopeKey],
    queryFn: () => intelligenceService.listAnomalyRuns(),
    enabled: Boolean(user) && !isSuperAdmin && runsModalOpen,
    refetchInterval: (q) => {
      if (!runsModalOpen) return false;
      const runs = q.state.data ?? [];
      return runs.some((r) => r.status === 'QUEUED' || r.status === 'RUNNING') ? 3000 : false;
    },
  });

  const triggerRunMutation = useMutation({
    mutationFn: () => intelligenceService.triggerAnomalyDetection(),
    onSuccess: (res) => {
      setRunsModalOpen(true);
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomalies'] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly-runs', scopeKey] });
      notify({
        tone: 'success',
        title: `Queued ${res.queuedCount} anomaly evaluation job(s)`,
        description: 'Inspect run outcomes in Detection Evaluation Runs.',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to run detection',
        description: err instanceof ApiClientError || err instanceof Error ? err.message : 'Request rejected',
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      expectedStatus,
      notes,
    }: {
      id: string;
      status: AnomalyStatus;
      expectedStatus?: AnomalyStatus;
      notes?: string;
    }) =>
      intelligenceService.updateAnomalyStatus(id, {
        status,
        expectedStatus,
        reviewNotes: notes,
      }),
    onSuccess: (updated) => {
      setPendingConfirmStatus(null);
      setReviewNotes('');
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomalies'] });
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'anomaly', scopeKey, updated.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'anomaly', 'history', scopeKey, updated.id],
      });
      notify({
        tone: 'success',
        title: `Anomaly moved to ${ANOMALY_STATUS_META[updated.status]?.label ?? updated.status}`,
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof ApiClientError || err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const explainMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) =>
      intelligenceService.explainAnomaly(id, force),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'anomaly', scopeKey, updated.id],
      });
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
        enabled: payload.enabled,
        observationWindowDays: payload.observationWindowDays,
        minimumSampleSize: payload.minimumSampleSize,
        thresholdConfiguration: payload.thresholdConfiguration,
        resetToDefaults: payload.resetToDefaults,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'anomaly-rules', scopeKey] });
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

  if (isSuperAdmin) {
    return (
      <EmptyState
        title="Platform Governance Scope Active"
        description="Super Admin accounts do not inspect tenant operational anomalies. Manage platform AI administration in Settings."
      />
    );
  }

  const ov = overviewQuery.data;
  const kpis = buildAnomalyKpiSummary(ov);
  const totalAnomalies = listQuery.data?.meta.total ?? 0;
  const totalPages = listQuery.data?.meta.totalPages ?? 1;
  const rangeStart = totalAnomalies === 0 ? 0 : (page - 1) * LIST_PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalAnomalies, page * LIST_PAGE_SIZE);

  const teams = filtersQuery.data?.teams ?? [];
  const employees = filtersQuery.data?.employees ?? [];

  if (
    (overviewQuery.isLoading && !ov) ||
    (listQuery.isLoading && !listQuery.data)
  ) {
    return <AnomaliesWorkspaceSkeleton />;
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
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">
              Operational Anomaly Detection
            </h1>
            <Badge variant="outline">
              {perms.canRunDetection ? 'Organization Scope' : 'Team Leader Scope'}
            </Badge>
            <Badge variant="neutral" className="font-mono text-[10px]">
              {ov?.timezone ?? orgTimezone}
            </Badge>
          </div>
          <p className="text-xs text-muted">
            Deterministic & baseline-driven operational observations for human management review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-9 xl:hidden"
            onClick={() => setMobilePane((m) => (m === 'list' ? 'detail' : 'list'))}
            aria-expanded={mobilePane === 'detail'}
            data-testid="toggle-anomaly-view-btn"
          >
            {mobilePane === 'detail' ? (
              <>
                <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
                Anomaly List ({formatCount(totalAnomalies)})
              </>
            ) : (
              <>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                View Detail
              </>
            )}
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
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            {perms.canEditRules ? 'Configure Rules' : 'View Rules'}
          </Button>

          {perms.canRunDetection ? (
            <Button
              type="button"
              size="sm"
              className="min-h-9"
              isLoading={triggerRunMutation.isPending}
              disabled={triggerRunMutation.isPending}
              onClick={() => triggerRunMutation.mutate()}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Run Detection
            </Button>
          ) : null}
        </div>
      </div>

      {/* 4-Card Compact Role-Scoped KPI Summary (Complete Filtered Dataset) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {activeFilterCount > 0 ? 'Matching Anomalies' : 'Total Anomalies'}
            </span>
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(kpis.total)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {activeFilterCount > 0
              ? `${activeFilterCount} filter(s) active`
              : 'Across your authorized scope'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
              High Severity
            </span>
            <ShieldAlert className="h-4 w-4 text-danger-text" aria-hidden="true" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(kpis.highTotal)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted">
            {formatCount(kpis.highOpen)} active / unresolved
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Open & In Review
            </span>
            <Clock className="h-4 w-4 text-warning-text" aria-hidden="true" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(kpis.unresolved)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted">
            {formatCount(kpis.open)} open · {formatCount(kpis.inReview)} acknowledged/review
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Resolved
            </span>
            <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />
          </div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatCount(kpis.resolved)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted">
            {formatCount(kpis.dismissed)} dismissed
          </p>
        </div>
      </div>

      {/* Filtered Analytics Charts */}
      {ov ? <AnomalyChartsSection overview={ov} /> : null}

      {/* Master-Detail Anomaly List & Detail Pane */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        {/* Left List & Filter Rail */}
        <aside
          className={`w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs xl:flex xl:w-[380px] 2xl:w-[400px] ${
            mobilePane === 'list' || totalAnomalies === 0 ? 'flex' : 'hidden'
          }`}
          aria-label="Anomaly list and filters"
        >
          <div className="space-y-2.5 border-b border-border bg-surface-subtle/40 p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <Input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                aria-label="Search anomalies by title, rule, entity, or summary"
                placeholder="Search title, rule, employee, team..."
                className="h-9 pl-8 pr-8 text-xs"
              />
              {searchInput ? (
                <button
                  type="button"
                  aria-label="Clear anomaly search"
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

            <div className="grid grid-cols-2 gap-2">
              <Select
                id="anomalies-filter-severity"
                label="Severity"
                value={severityFilter}
                onChange={(val) => {
                  setSeverityFilter(val as AnomalySeverity | 'ALL');
                  setPage(1);
                }}
                options={ANOMALY_SEVERITY_OPTIONS}
              />

              <Select
                id="anomalies-filter-status"
                label="Status"
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val as AnomalyStatus | 'ALL');
                  setPage(1);
                }}
                options={ANOMALY_STATUS_OPTIONS}
              />

              <Select
                id="anomalies-filter-category"
                label="Anomaly Type"
                value={categoryFilter}
                onChange={(val) => {
                  setCategoryFilter(val as AnomalyCategory | 'ALL');
                  setPage(1);
                }}
                options={ANOMALY_CATEGORY_OPTIONS}
              />

              <Select
                id="anomalies-filter-sort"
                label="Sort By"
                value={sortBy}
                onChange={(val) => setSortBy(val as AnomalySortBy)}
                options={ANOMALY_SORT_OPTIONS}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs"
                aria-expanded={moreFiltersOpen}
                onClick={() => setMoreFiltersOpen((v) => !v)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                More Filters
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </Button>
              {activeFilterCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-xs text-muted hover:text-foreground"
                  onClick={resetAllFilters}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  Reset Filters
                </Button>
              ) : null}
            </div>

            {moreFiltersOpen ? (
              <div className="space-y-2.5 border-t border-border/70 pt-2.5">
                <Select
                  id="anomalies-filter-rule"
                  label="Detection Rule"
                  value={ruleFilter}
                  onChange={(val) => {
                    setRuleFilter(val);
                    setPage(1);
                  }}
                  options={ANOMALY_RULE_OPTIONS}
                />

                {perms.canFilterTeams && teams.length > 0 ? (
                  <VisitEntityPicker
                    id="anomalies-filter-team"
                    label="Authorized Team"
                    placeholder="All Authorized Teams"
                    searchPlaceholder="Search teams..."
                    value={teamFilter}
                    onChange={(val) => {
                      setTeamFilter(val);
                      setPage(1);
                    }}
                    isLoading={filtersQuery.isLoading}
                    options={[
                      { value: '', label: 'All Authorized Teams' },
                      ...teams.map((tm) => ({ value: tm.id, label: tm.name })),
                    ]}
                  />
                ) : null}

                {perms.canFilterEmployees && employees.length > 0 ? (
                  <VisitEntityPicker
                    id="anomalies-filter-employee"
                    label="Authorized Employee"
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
                      ...employees.map((emp) => ({
                        value: emp.id,
                        label: `${emp.firstName} ${emp.lastName}`,
                        sublabel: emp.employeeCode ?? undefined,
                      })),
                    ]}
                  />
                ) : null}

                <Select
                  id="anomalies-filter-date-preset"
                  label="Date Range"
                  value={datePreset}
                  onChange={(val) => handleDatePresetChange(val as AnomalyDatePreset)}
                  options={[
                    { value: 'all', label: 'All Observation Windows' },
                    { value: 'last_7_days', label: 'Last 7 Days' },
                    { value: 'last_30_days', label: 'Last 30 Days' },
                    { value: 'this_month', label: 'This Month' },
                    { value: 'custom', label: 'Custom Date Range' },
                  ]}
                />

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="anomalies-filter-start">From</Label>
                    <Input
                      id="anomalies-filter-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setDatePreset('custom');
                        setStartDate(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                  <div>
                    <Label htmlFor="anomalies-filter-end">To</Label>
                    <Input
                      id="anomalies-filter-end"
                      type="date"
                      value={endDate}
                      onChange={(e) => {
                        setDatePreset('custom');
                        setEndDate(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                </div>

                {dateFilterInvalid && dateValidation.error ? (
                  <InlineErrorBanner message={dateValidation.error} />
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Paginated Anomaly List */}
          <div className="max-h-[620px] divide-y divide-border/70 overflow-y-auto">
            {listQuery.isFetching && anomalyList.length === 0 ? (
              <div className="p-3">
                <AnomalyListSkeleton rows={5} />
              </div>
            ) : anomalyList.length === 0 ? (
              <div className="space-y-3 p-6 text-center">
                <p className="text-xs font-medium text-foreground">
                  {activeFilterCount > 0
                    ? 'No operational anomalies match these filters.'
                    : 'No operational anomalies detected yet.'}
                </p>
                <p className="text-[11px] text-muted">
                  {activeFilterCount > 0
                    ? 'Adjust or reset filters to inspect all detected observations.'
                    : 'Trigger an authorized evaluation run or wait for the scheduled scan.'}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {activeFilterCount > 0 ? (
                    <Button type="button" size="sm" variant="outline" onClick={resetAllFilters}>
                      Reset Filters
                    </Button>
                  ) : null}
                  {activeFilterCount === 0 && perms.canRunDetection ? (
                    <Button
                      type="button"
                      size="sm"
                      isLoading={triggerRunMutation.isPending}
                      onClick={() => triggerRunMutation.mutate()}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Run Detection
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              anomalyList.map((item) => {
                const isSelected = item.id === selectedId;
                const statusMeta = ANOMALY_STATUS_META[item.status];
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-anomaly-item="true"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      setManualAnomalyId(item.id);
                      setMobilePane('detail');
                    }}
                    className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                      isSelected
                        ? 'border-l-4 border-l-primary bg-primary-tint/50'
                        : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SeverityBadge severity={item.severity} />
                        <Badge variant={statusMeta.variant} className="text-[10px]">
                          {statusMeta.label}
                        </Badge>
                      </div>
                      <span className="text-[10px] font-medium tabular-nums text-muted">
                        x{formatCount(item.occurrenceCount)}
                      </span>
                    </div>

                    <p className="line-clamp-2 text-xs font-semibold text-foreground">
                      {item.title}
                    </p>
                    <p className="line-clamp-1 text-[11px] text-muted">{item.summary}</p>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                      <span className="truncate">{buildAnomalyEntityLabel(item)}</span>
                      <span className="shrink-0 tabular-nums">
                        {new Date(item.lastDetectedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Pagination Footer */}
          {totalAnomalies > 0 ? (
            <div className="flex items-center justify-between border-t border-border bg-surface-subtle/40 px-3 py-2 text-[11px] text-muted">
              <span className="tabular-nums">
                Showing {formatCount(rangeStart)}–{formatCount(rangeEnd)} of{' '}
                {formatCount(totalAnomalies)}
              </span>
              {totalPages > 1 ? (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="min-h-9 min-w-9"
                    disabled={page <= 1}
                    aria-label="Previous page"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <span className="tabular-nums">
                    {page}/{totalPages}
                  </span>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="min-h-9 min-w-9"
                    disabled={page >= totalPages}
                    aria-label="Next page"
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </aside>

        {/* Right Detail Pane */}
        <section
          className={`min-w-0 flex-1 rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-6 ${
            mobilePane === 'detail' && totalAnomalies > 0 ? 'block' : 'hidden xl:block'
          }`}
          aria-label="Selected operational anomaly detail"
        >
          {!selectedId ? (
            <EmptyState
              title="No anomaly selected"
              description={
                activeFilterCount > 0
                  ? 'No anomalies match your current filters. Clear filters to view observations.'
                  : 'Select an operational anomaly from the list or run detection to inspect findings.'
              }
            />
          ) : detailQuery.isLoading ? (
            <AnomalyDetailSkeleton />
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
            <AnomalyDetailView
              anomaly={detailQuery.data}
              history={historyQuery.data ?? []}
              historyLoading={historyQuery.isLoading}
              historyError={historyQuery.isError}
              onRetryHistory={() => void historyQuery.refetch()}
              reviewNotes={reviewNotes}
              onReviewNotesChange={setReviewNotes}
              onImmediateStatusUpdate={(status) =>
                statusMutation.mutate({
                  id: detailQuery.data.id,
                  status,
                  expectedStatus: detailQuery.data.status,
                  notes: reviewNotes.trim() || undefined,
                })
              }
              onRequestConfirmStatus={(status) => setPendingConfirmStatus(status)}
              isUpdatingStatus={statusMutation.isPending}
              onExplain={(force) =>
                explainMutation.mutate({ id: detailQuery.data.id, force })
              }
              isExplaining={explainMutation.isPending}
              onDiscuss={() => discussMutation.mutate(detailQuery.data.id)}
              isDiscussing={discussMutation.isPending}
            />
          )}
        </section>
      </div>

      {/* Confirmation Dialog for Resolve / Dismiss / Reopen */}
      <AnomalyStatusConfirmModal
        anomaly={detailQuery.data ?? null}
        targetStatus={pendingConfirmStatus}
        reviewNotes={reviewNotes}
        onReviewNotesChange={setReviewNotes}
        isPending={statusMutation.isPending}
        onClose={() => {
          if (!statusMutation.isPending) setPendingConfirmStatus(null);
        }}
        onConfirm={() => {
          if (!detailQuery.data || !pendingConfirmStatus) return;
          statusMutation.mutate({
            id: detailQuery.data.id,
            status: pendingConfirmStatus,
            expectedStatus: detailQuery.data.status,
            notes: reviewNotes.trim(),
          });
        }}
      />

      {/* Rule Configuration Modal */}
      <AnomalyRulesModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        canEdit={perms.canEditRules}
        rules={rulesQuery.data ?? []}
        isLoading={rulesQuery.isLoading}
        isError={rulesQuery.isError}
        errorMessage={rulesQuery.error instanceof Error ? rulesQuery.error.message : undefined}
        onRetry={() => void rulesQuery.refetch()}
        isSaving={updateRuleMutation.isPending}
        onSave={(payload) => updateRuleMutation.mutate(payload)}
      />

      {/* Detection Run History Modal */}
      <AnomalyRunsModal
        open={runsModalOpen}
        onClose={() => setRunsModalOpen(false)}
        runs={runsQuery.data ?? []}
        isLoading={runsQuery.isLoading}
        isError={runsQuery.isError}
        errorMessage={runsQuery.error instanceof Error ? runsQuery.error.message : undefined}
        onRetry={() => void runsQuery.refetch()}
      />
    </div>
  );
}
