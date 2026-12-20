'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  Plus,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AIBriefingScopeType,
  AIBriefingStatus,
  AIBriefingType,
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  BriefingDetailSkeleton,
  BriefingHistorySkeleton,
  OperationalBriefingsWorkspaceSkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { VisitEntityPicker } from '@/features/visits/visit-entity-picker';
import { BriefingDetailView } from './briefing-detail-view';
import {
  BriefingSchedulesModal,
  DeleteBriefingDialog,
  GenerateBriefingModal,
} from './briefing-dialogs';
import { STATUS_BADGE_VARIANT } from './briefings-helpers';

const LIST_PAGE_SIZE = 15;

export function BriefingsWorkspace({
  initialBriefingId,
  onDiscussConversation,
}: {
  initialBriefingId?: string | null;
  onDiscussConversation: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = role === SystemRole.ORGANIZATION_ADMIN;
  const orgTimezone = user?.organization?.timezone ?? 'UTC';
  const scopeKey = `${user?.id ?? 'anon'}:${role}:${user?.organizationId ?? 'none'}`;

  const [typeFilter, setTypeFilter] = React.useState<AIBriefingType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<AIBriefingStatus | 'ALL'>('ALL');
  const [scopeFilter, setScopeFilter] = React.useState<AIBriefingScopeType | 'ALL'>('ALL');
  const [teamFilter, setTeamFilter] = React.useState<string>('');
  const [startDateFilter, setStartDateFilter] = React.useState<string>('');
  const [endDateFilter, setEndDateFilter] = React.useState<string>('');
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);

  const [manualSelectedId, setManualSelectedId] = React.useState<string | null>(
    initialBriefingId ?? null,
  );
  const [mobilePane, setMobilePane] = React.useState<'document' | 'history'>('document');

  const [generateModalOpen, setGenerateModalOpen] = React.useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = React.useState(false);
  const [pendingDeleteBriefingId, setPendingDeleteBriefingId] = React.useState<string | null>(null);
  const [deletingScheduleId, setDeletingScheduleId] = React.useState<string | null>(null);

  const effectiveSelectedHint = manualSelectedId ?? initialBriefingId ?? null;

  const dateFilterInvalid = Boolean(
    startDateFilter && endDateFilter && startDateFilter > endDateFilter,
  );

  const activeFilterCount =
    (typeFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (scopeFilter !== 'ALL' ? 1 : 0) +
    (teamFilter ? 1 : 0) +
    (startDateFilter ? 1 : 0) +
    (endDateFilter ? 1 : 0);

  const clearAllFilters = () => {
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setScopeFilter('ALL');
    setTeamFilter('');
    setStartDateFilter('');
    setEndDateFilter('');
    setPage(1);
  };

  const filtersQuery = useQuery({
    queryKey: ['analytics', 'filters', 'briefings', scopeKey],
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

  const briefingsQuery = useQuery({
    queryKey: [
      'intelligence',
      'briefings',
      scopeKey,
      typeFilter,
      statusFilter,
      scopeFilter,
      teamFilter,
      startDateFilter,
      endDateFilter,
      page,
    ],
    queryFn: () =>
      intelligenceService.listBriefings({
        page,
        limit: LIST_PAGE_SIZE,
        ...(typeFilter !== 'ALL' ? { briefingType: typeFilter } : {}),
        ...(statusFilter !== 'ALL' ? { generationStatus: statusFilter } : {}),
        ...(isOrgAdmin && scopeFilter !== 'ALL' ? { scopeType: scopeFilter } : {}),
        ...(teamFilter ? { teamId: teamFilter } : {}),
        ...(startDateFilter && !dateFilterInvalid ? { startDate: startDateFilter } : {}),
        ...(endDateFilter && !dateFilterInvalid ? { endDate: endDateFilter } : {}),
      }),
    enabled: Boolean(user) && !isSuperAdmin && !dateFilterInvalid,
  });

  const schedulesQuery = useQuery({
    queryKey: ['intelligence', 'briefing-schedules', scopeKey],
    queryFn: () => intelligenceService.listBriefingSchedules(),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const briefingList = React.useMemo(
    () => briefingsQuery.data?.items ?? [],
    [briefingsQuery.data?.items],
  );

  const selectedBriefingId = React.useMemo(() => {
    if (effectiveSelectedHint && briefingList.some((b) => b.id === effectiveSelectedHint)) {
      return effectiveSelectedHint;
    }
    if (effectiveSelectedHint && initialBriefingId === effectiveSelectedHint) {
      return effectiveSelectedHint;
    }
    if (briefingList.length === 0) return null;
    return (
      (briefingList.find((b) => b.generationStatus === 'COMPLETED') ?? briefingList[0])?.id ?? null
    );
  }, [effectiveSelectedHint, initialBriefingId, briefingList]);

  const detailQuery = useQuery({
    queryKey: ['intelligence', 'briefing', scopeKey, selectedBriefingId],
    queryFn: () => intelligenceService.getBriefing(selectedBriefingId!),
    enabled: Boolean(user) && !isSuperAdmin && Boolean(selectedBriefingId),
    refetchInterval: (query) => {
      const st = query.state.data?.generationStatus;
      return st === 'QUEUED' || st === 'GENERATING' ? 2500 : false;
    },
  });

  const prevStatusRef = React.useRef<AIBriefingStatus | undefined>(undefined);
  React.useEffect(() => {
    const currentStatus = detailQuery.data?.generationStatus;
    const prev = prevStatusRef.current;
    if (
      (prev === 'QUEUED' || prev === 'GENERATING') &&
      (currentStatus === 'COMPLETED' || currentStatus === 'FAILED' || currentStatus === 'CANCELLED')
    ) {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings', scopeKey] });
    }
    prevStatusRef.current = currentStatus;
  }, [detailQuery.data?.generationStatus, queryClient, scopeKey]);

  const generateMutation = useMutation({
    mutationFn: (payload: {
      briefingType: AIBriefingType;
      scopeType: AIBriefingScopeType;
      teamId?: string;
      startDate?: string;
      endDate?: string;
      forceRegenerate: boolean;
    }) => intelligenceService.generateBriefing(payload),
    onSuccess: (res) => {
      setGenerateModalOpen(false);
      setManualSelectedId(res.briefing.id);
      setMobilePane('document');
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings', scopeKey] });
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'briefing', scopeKey, res.briefing.id],
      });
      notify({
        tone: 'success',
        title: res.reused ? 'Reused matching completed briefing' : 'Briefing generation queued',
        description: res.reused
          ? 'An equivalent completed briefing already exists for this reporting period and scope.'
          : 'Building authorized analytics snapshot in the background.',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to generate briefing',
        description: err instanceof ApiClientError || err instanceof Error ? err.message : 'Request rejected',
      });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.retryBriefing(id),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings', scopeKey] });
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'briefing', scopeKey, res.briefing.id],
      });
      notify({ tone: 'success', title: 'Briefing retry queued' });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Retry failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.deleteBriefing(id),
    onSuccess: () => {
      setPendingDeleteBriefingId(null);
      setManualSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings', scopeKey] });
      notify({ tone: 'success', title: 'Briefing soft-deleted from workspace history' });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to delete briefing',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const discussMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.discussBriefing(id),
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

  const createScheduleMutation = useMutation({
    mutationFn: (input: {
      briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
      scopeType: AIBriefingScopeType;
      teamId?: string;
      scheduledLocalTime: string;
      scheduledWeekday?: number;
      scheduledMonthDay?: number;
      enabled: boolean;
    }) => intelligenceService.createBriefingSchedule(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'briefing-schedules', scopeKey],
      });
      notify({ tone: 'success', title: 'Briefing schedule saved' });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to create schedule',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const updateScheduleMutation = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: {
        scheduledLocalTime?: string;
        scheduledWeekday?: number;
        scheduledMonthDay?: number;
        enabled?: boolean;
      };
    }) => intelligenceService.updateBriefingSchedule(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'briefing-schedules', scopeKey],
      });
      notify({ tone: 'success', title: 'Schedule updated' });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to update schedule',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const deleteScheduleMutation = useMutation({
    mutationFn: (id: string) => {
      setDeletingScheduleId(id);
      return intelligenceService.deleteBriefingSchedule(id);
    },
    onSuccess: () => {
      setDeletingScheduleId(null);
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'briefing-schedules', scopeKey],
      });
      notify({ tone: 'success', title: 'Schedule removed' });
    },
    onError: (err) => {
      setDeletingScheduleId(null);
      notify({
        tone: 'error',
        title: 'Unable to delete schedule',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  if (isSuperAdmin) {
    return (
      <EmptyState
        title="Platform Governance Scope Active"
        description="Super Admin accounts do not access tenant operational briefings. Manage platform AI health telemetry in Settings."
      />
    );
  }

  if (briefingsQuery.isLoading && !briefingsQuery.data) {
    return <OperationalBriefingsWorkspaceSkeleton />;
  }

  if (briefingsQuery.isError) {
    return (
      <ErrorState
        description={
          briefingsQuery.error instanceof Error
            ? briefingsQuery.error.message
            : 'Unable to load operational briefings.'
        }
        onRetry={() => void briefingsQuery.refetch()}
      />
    );
  }

  const teams = filtersQuery.data?.teams ?? [];
  const totalBriefings = briefingsQuery.data?.meta.total ?? 0;
  const totalPages = briefingsQuery.data?.meta.totalPages ?? 1;
  const rangeStart = totalBriefings === 0 ? 0 : (page - 1) * LIST_PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalBriefings, page * LIST_PAGE_SIZE);

  const schedules = schedulesQuery.data ?? [];
  const activeSchedulesCount = schedules.filter((s) => s.enabled).length;
  const selected = detailQuery.data;
  const latestVisible = briefingList[0] ?? null;

  const deleteTarget =
    selected && selected.id === pendingDeleteBriefingId
      ? selected
      : briefingList.find((b) => b.id === pendingDeleteBriefingId) ?? null;

  return (
    <div className="space-y-4">
      {/* Workspace Header & Actions */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground">Operational Briefings</h2>
            <Badge variant="outline">
              {isOrgAdmin ? 'Organization Scope' : 'Team Leader Scope'}
            </Badge>
            <Badge variant="neutral" className="font-mono text-[10px]">
              {orgTimezone}
            </Badge>
          </div>
          <p className="text-xs text-muted">
            Executive management briefings generated from stored operational snapshots and
            background schedules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-9 xl:hidden"
            onClick={() => setMobilePane((m) => (m === 'history' ? 'document' : 'history'))}
            aria-expanded={mobilePane === 'history'}
            data-testid="toggle-briefing-history-btn"
          >
            {mobilePane === 'history' ? (
              <>
                <FileText className="h-3.5 w-3.5" />
                View Briefing
              </>
            ) : (
              <>
                <History className="h-3.5 w-3.5" />
                History ({formatCount(totalBriefings)})
              </>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            onClick={() => setSettingsModalOpen(true)}
            data-testid="briefing-schedules-btn"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Schedules ({schedulesQuery.isLoading ? '…' : `${activeSchedulesCount}/${schedules.length}`})
          </Button>

          <Button
            type="button"
            size="sm"
            className="min-h-9"
            onClick={() => setGenerateModalOpen(true)}
            data-testid="generate-briefing-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            Generate Briefing
          </Button>
        </div>
      </div>

      {/* Exact Server-Supported Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
            {activeFilterCount > 0 ? 'Matching Briefings' : 'Authorized Briefings'}
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {formatCount(totalBriefings)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {activeFilterCount > 0
              ? `${activeFilterCount} filter(s) active`
              : 'Within your role scope'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Latest Reporting Window
          </p>
          {latestVisible ? (
            <>
              <p className="mt-1 truncate text-sm font-semibold tabular-nums text-foreground">
                {latestVisible.periodStartKey === latestVisible.periodEndKey
                  ? latestVisible.periodStartKey
                  : `${latestVisible.periodStartKey} to ${latestVisible.periodEndKey}`}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                <span>{latestVisible.briefingType}</span>
                <span>·</span>
                <span>{latestVisible.generationStatus}</span>
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm font-semibold text-muted">—</p>
              <p className="mt-1 text-[11px] text-muted">No matching briefings</p>
            </>
          )}
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Personal Schedules
            </p>
            <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          </div>
          {schedulesQuery.isLoading ? (
            <Skeleton className="mt-1.5 h-6 w-24" />
          ) : schedulesQuery.isError ? (
            <p className="mt-1 text-xs text-danger-text">Unavailable</p>
          ) : (
            <>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatCount(activeSchedulesCount)}{' '}
                <span className="text-xs font-normal text-muted">
                  / {formatCount(schedules.length)} enabled
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-muted">Evaluated in {orgTimezone}</p>
            </>
          )}
        </div>
      </div>

      {/* Responsive History + Executive Reading Workspace */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        {/* Left History & Filter Rail (on <xl: only visible when mobilePane === 'history' or empty) */}
        <aside
          className={`w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs xl:flex xl:w-[340px] 2xl:w-[360px] ${
            mobilePane === 'history' || totalBriefings === 0 ? 'flex' : 'hidden'
          }`}
          aria-label="Briefing history and filters"
        >
          <div className="space-y-2.5 border-b border-border bg-surface-subtle/40 p-3.5">
            <div className="grid grid-cols-2 gap-2">
              <Select
                id="briefings-filter-type"
                label="Cadence"
                value={typeFilter}
                onChange={(val) => {
                  setTypeFilter(val as AIBriefingType | 'ALL');
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All Cadences' },
                  { value: 'DAILY', label: 'Daily' },
                  { value: 'WEEKLY', label: 'Weekly' },
                  { value: 'MONTHLY', label: 'Monthly' },
                  { value: 'CUSTOM', label: 'Custom' },
                ]}
              />

              <Select
                id="briefings-filter-status"
                label="Status"
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val as AIBriefingStatus | 'ALL');
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All Statuses' },
                  { value: 'COMPLETED', label: 'Completed' },
                  { value: 'QUEUED', label: 'Queued' },
                  { value: 'GENERATING', label: 'Generating' },
                  { value: 'FAILED', label: 'Failed' },
                  { value: 'CANCELLED', label: 'Cancelled' },
                ]}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs"
                aria-expanded={advancedFiltersOpen}
                onClick={() => setAdvancedFiltersOpen((v) => !v)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                More Filters
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </Button>
              {activeFilterCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-xs text-muted hover:text-foreground"
                  onClick={clearAllFilters}
                >
                  <X className="h-3 w-3" />
                  Clear Filters
                </Button>
              ) : null}
            </div>

            {advancedFiltersOpen ? (
              <div className="space-y-2.5 border-t border-border/70 pt-2.5">
                {isOrgAdmin ? (
                  <Select
                    id="briefings-filter-scope"
                    label="Briefing Scope"
                    value={scopeFilter}
                    onChange={(val) => {
                      const next = val as AIBriefingScopeType | 'ALL';
                      setScopeFilter(next);
                      if (next === 'ORGANIZATION') setTeamFilter('');
                      setPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'All Scopes' },
                      { value: 'ORGANIZATION', label: 'Organization' },
                      { value: 'TEAM', label: 'Team' },
                    ]}
                  />
                ) : null}

                {teams.length > 0 ? (
                  <VisitEntityPicker
                    id="briefings-filter-team"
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

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="briefings-filter-start">Period From</Label>
                    <Input
                      id="briefings-filter-start"
                      type="date"
                      value={startDateFilter}
                      onChange={(e) => {
                        setStartDateFilter(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                  <div>
                    <Label htmlFor="briefings-filter-end">Period To</Label>
                    <Input
                      id="briefings-filter-end"
                      type="date"
                      value={endDateFilter}
                      onChange={(e) => {
                        setEndDateFilter(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                </div>
                {dateFilterInvalid ? (
                  <InlineErrorBanner message="Period From date cannot be after Period To date." />
                ) : null}
              </div>
            ) : null}
          </div>

          {/* History Items List */}
          <div className="max-h-[600px] overflow-y-auto divide-y divide-border/70">
            {briefingsQuery.isFetching && briefingList.length === 0 ? (
              <div className="p-3">
                <BriefingHistorySkeleton rows={4} />
              </div>
            ) : briefingList.length === 0 ? (
              <div className="space-y-3 p-6 text-center">
                <p className="text-xs font-medium text-foreground">
                  {activeFilterCount > 0
                    ? 'No operational briefings match these filters.'
                    : 'No operational briefings generated yet.'}
                </p>
                <p className="text-[11px] text-muted">
                  {activeFilterCount > 0
                    ? 'Adjust filters or generate a briefing for your selected period.'
                    : 'Generate a Daily, Weekly, Monthly, or Custom briefing to review snapshot metrics.'}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {activeFilterCount > 0 ? (
                    <Button type="button" size="sm" variant="outline" onClick={clearAllFilters}>
                      Clear Filters
                    </Button>
                  ) : null}
                  <Button type="button" size="sm" onClick={() => setGenerateModalOpen(true)}>
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate Briefing
                  </Button>
                </div>
              </div>
            ) : (
              briefingList.map((item) => {
                const isSelected = item.id === selectedBriefingId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-briefing-item="true"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      setManualSelectedId(item.id);
                      setMobilePane('document');
                    }}
                    className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                      isSelected
                        ? 'border-l-4 border-l-primary bg-primary-tint/50'
                        : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {item.briefingType}
                        </Badge>
                        <Badge
                          variant={STATUS_BADGE_VARIANT[item.generationStatus]}
                          className="text-[10px]"
                        >
                          {item.generationStatus}
                        </Badge>
                      </div>
                      <span className="text-[10px] font-medium text-muted">
                        {item.generationMode === 'SCHEDULED' ? 'Scheduled' : 'Manual'}
                        {item.generationStatus === 'COMPLETED'
                          ? item.isSystemFallback
                            ? ' · System'
                            : ' · AI'
                          : ''}
                      </span>
                    </div>

                    <p className="line-clamp-2 text-xs font-semibold text-foreground">{item.title}</p>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                      <span className="tabular-nums">
                        {item.periodStartKey === item.periodEndKey
                          ? item.periodStartKey
                          : `${item.periodStartKey} -> ${item.periodEndKey}`}
                      </span>
                      <span className="truncate font-mono text-[10px]">{item.timezone}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Pagination Footer */}
          {totalBriefings > 0 ? (
            <div className="flex items-center justify-between border-t border-border bg-surface-subtle/40 px-3 py-2 text-[11px] text-muted">
              <span className="tabular-nums">
                Showing {formatCount(rangeStart)}–{formatCount(rangeEnd)} of{' '}
                {formatCount(totalBriefings)}
              </span>
              {totalPages > 1 ? (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={page <= 1}
                    aria-label="Previous page"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="tabular-nums">
                    {page}/{totalPages}
                  </span>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={page >= totalPages}
                    aria-label="Next page"
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </aside>

        {/* Main Executive Briefing Document Pane */}
        <section
          className={`min-w-0 flex-1 rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-6 ${
            mobilePane === 'document' && totalBriefings > 0 ? 'block' : 'hidden xl:block'
          }`}
          aria-label="Selected operational briefing document"
        >
          {!selectedBriefingId ? (
            <EmptyState
              title="No operational briefing selected"
              description="Choose a briefing from history or generate a Daily, Weekly, Monthly, or Custom management briefing."
              action={
                <Button type="button" onClick={() => setGenerateModalOpen(true)}>
                  <Sparkles className="h-4 w-4" />
                  Generate Briefing
                </Button>
              }
            />
          ) : detailQuery.isLoading ? (
            <BriefingDetailSkeleton />
          ) : detailQuery.isError || !selected ? (
            <ErrorState
              description={
                detailQuery.error instanceof Error
                  ? detailQuery.error.message
                  : 'Unable to load briefing snapshot.'
              }
              onRetry={() => void detailQuery.refetch()}
            />
          ) : (
            <BriefingDetailView
              briefing={selected}
              currentUserId={user?.id}
              userRole={role}
              onRetry={() => retryMutation.mutate(selected.id)}
              isRetrying={retryMutation.isPending}
              onRequestDelete={() => setPendingDeleteBriefingId(selected.id)}
              isDeleting={deleteMutation.isPending}
              onDiscuss={() => discussMutation.mutate(selected.id)}
              isOpeningDiscussion={discussMutation.isPending}
            />
          )}
        </section>
      </div>

      {/* Modals */}
      {generateModalOpen ? (
        <GenerateBriefingModal
          open
          onClose={() => setGenerateModalOpen(false)}
          userRole={role}
          orgTimezone={orgTimezone}
          teams={teams}
          isPending={generateMutation.isPending}
          onSubmit={(payload) => generateMutation.mutate(payload)}
        />
      ) : null}

      <DeleteBriefingDialog
        briefing={deleteTarget}
        onClose={() => setPendingDeleteBriefingId(null)}
        isDeleting={deleteMutation.isPending}
        onConfirm={() => {
          if (pendingDeleteBriefingId) deleteMutation.mutate(pendingDeleteBriefingId);
        }}
      />

      {settingsModalOpen ? (
        <BriefingSchedulesModal
          open
          onClose={() => setSettingsModalOpen(false)}
          userRole={role}
          orgTimezone={orgTimezone}
          teams={teams}
          schedules={schedules}
          isLoading={schedulesQuery.isLoading}
          isError={schedulesQuery.isError}
          errorMessage={
            schedulesQuery.error instanceof Error ? schedulesQuery.error.message : undefined
          }
          onRetry={() => void schedulesQuery.refetch()}
          onCreate={(input) => createScheduleMutation.mutate(input)}
          isCreating={createScheduleMutation.isPending}
          onUpdate={(id, input) => updateScheduleMutation.mutate({ id, input })}
          isUpdating={updateScheduleMutation.isPending}
          onDelete={(id) => deleteScheduleMutation.mutate(id)}
          isDeletingId={deletingScheduleId}
        />
      ) : null}
    </div>
  );
}
