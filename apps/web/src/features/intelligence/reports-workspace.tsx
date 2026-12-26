'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileBarChart2,
  FileText,
  Filter,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  AIBriefingGenerationMode,
  AIBriefingScopeType,
  IntelligenceReportFormat,
  IntelligenceReportStatus,
  IntelligenceReportSummaryRecord,
  IntelligenceReportType,
  SystemRole,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  AIReportsWorkspaceSkeleton,
  ReportDetailSkeleton,
  ReportHistorySkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { VisitEntityPicker } from '@/features/visits/visit-entity-picker';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { analyticsService } from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { ReportOverviewChartsSection } from './report-charts';
import { ReportDetailView, ReportStatusBadge } from './report-detail-view';
import { DeleteReportConfirmModal, ReportSchedulesModal } from './report-dialogs';
import {
  buildReportKpiSummary,
  buildReportListConciseSummary,
  canRoleAccessReportsControls,
  computeReportDatePresetRange,
  getReportProvenanceInfo,
  previewReportCadencePeriod,
  REPORT_CADENCE_OPTIONS,
  REPORT_DATE_PRESET_OPTIONS,
  REPORT_FORMATS,
  REPORT_MODE_FILTER_OPTIONS,
  REPORT_SCOPE_FILTER_OPTIONS,
  REPORT_SORT_OPTIONS,
  REPORT_STATUS_FILTER_OPTIONS,
  REPORT_TEMPLATE_CATALOG,
  REPORT_TEMPLATE_OPTIONS,
  REPORT_TYPE_FILTER_OPTIONS,
  ReportDatePreset,
  ReportSortBy,
  validateReportDateRange,
} from './reports-helpers';

const LIST_PAGE_SIZE = 15;

export function ReportsWorkspace({
  initialReportId,
  onDiscussConversation,
}: {
  initialReportId?: string | null;
  onDiscussConversation: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const orgTimezone = user?.organization?.timezone ?? 'UTC';
  const scopeKey = `${user?.id ?? 'anon'}:${role}:${user?.organizationId ?? 'none'}`;
  const perms = canRoleAccessReportsControls(role);

  // Generation Builder State
  const [builderType, setBuilderType] =
    React.useState<IntelligenceReportType>('EXECUTIVE_PERFORMANCE');
  const [builderCadence, setBuilderCadence] = React.useState<
    'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'
  >('WEEKLY');
  const [builderTeamId, setBuilderTeamId] = React.useState<string>('');
  const [builderEmployeeId, setBuilderEmployeeId] = React.useState<string>('');
  const [builderStartDate, setBuilderStartDate] = React.useState<string>('');
  const [builderEndDate, setBuilderEndDate] = React.useState<string>('');
  const [builderFormats, setBuilderFormats] = React.useState<IntelligenceReportFormat[]>(['PDF']);
  const [forceRegenerate, setForceRegenerate] = React.useState(false);

  // History Filters & Pagination State
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [filterType, setFilterType] = React.useState<IntelligenceReportType | 'ALL'>('ALL');
  const [filterStatus, setFilterStatus] = React.useState<IntelligenceReportStatus | 'ALL'>('ALL');
  const [filterScope, setFilterScope] = React.useState<AIBriefingScopeType | 'ALL'>('ALL');
  const [filterMode, setFilterMode] = React.useState<AIBriefingGenerationMode | 'ALL'>('ALL');
  const [filterTeamId, setFilterTeamId] = React.useState<string>('');
  const [filterEmployeeId, setFilterEmployeeId] = React.useState<string>('');
  const [datePreset, setDatePreset] = React.useState<ReportDatePreset>('all');
  const [filterStartDate, setFilterStartDate] = React.useState<string>('');
  const [filterEndDate, setFilterEndDate] = React.useState<string>('');
  const [sortBy, setSortBy] = React.useState<ReportSortBy>('generatedAt');
  const [moreFiltersOpen, setMoreFiltersOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);

  // Master-detail & Dialog State
  const [manualReportId, setManualReportId] = React.useState<string | null>(initialReportId ?? null);
  const [mobilePane, setMobilePane] = React.useState<'list' | 'detail'>(
    initialReportId ? 'detail' : 'list',
  );
  const [activeFormatAction, setActiveFormatAction] =
    React.useState<IntelligenceReportFormat | null>(null);
  const [deleteTarget, setDeleteTarget] =
    React.useState<IntelligenceReportSummaryRecord | null>(null);
  const [schedulesOpen, setSchedulesOpen] = React.useState(false);
  const [togglingScheduleId, setTogglingScheduleId] = React.useState<string | null>(null);
  const [deletingScheduleId, setDeletingScheduleId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const builderDateValidation = React.useMemo(
    () =>
      builderCadence === 'CUSTOM'
        ? validateReportDateRange(builderStartDate, builderEndDate, 90)
        : { valid: true, error: null },
    [builderCadence, builderStartDate, builderEndDate],
  );
  const builderCustomMissing =
    builderCadence === 'CUSTOM' && (!builderStartDate || !builderEndDate);

  const filterDateValidation = React.useMemo(
    () => validateReportDateRange(filterStartDate, filterEndDate, 366),
    [filterStartDate, filterEndDate],
  );
  const filterDateInvalid = !filterDateValidation.valid;

  const activeFilterCount =
    (debouncedSearch ? 1 : 0) +
    (filterType !== 'ALL' ? 1 : 0) +
    (filterStatus !== 'ALL' ? 1 : 0) +
    (filterScope !== 'ALL' ? 1 : 0) +
    (filterMode !== 'ALL' ? 1 : 0) +
    (filterTeamId ? 1 : 0) +
    (filterEmployeeId ? 1 : 0) +
    (filterStartDate ? 1 : 0) +
    (filterEndDate ? 1 : 0);

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilterType('ALL');
    setFilterStatus('ALL');
    setFilterScope('ALL');
    setFilterMode('ALL');
    setFilterTeamId('');
    setFilterEmployeeId('');
    setDatePreset('all');
    setFilterStartDate('');
    setFilterEndDate('');
    setSortBy('generatedAt');
    setPage(1);
  };

  const filtersQuery = useQuery({
    queryKey: ['analytics-filters-for-reports', scopeKey],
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
      reportType: filterType !== 'ALL' ? filterType : undefined,
      generationStatus: filterStatus !== 'ALL' ? filterStatus : undefined,
      scopeType: filterScope !== 'ALL' ? filterScope : undefined,
      generationMode: filterMode !== 'ALL' ? filterMode : undefined,
      teamId: filterTeamId || undefined,
      employeeId: filterEmployeeId || undefined,
      startDate: !filterDateInvalid && filterStartDate ? filterStartDate : undefined,
      endDate: !filterDateInvalid && filterEndDate ? filterEndDate : undefined,
      search: debouncedSearch || undefined,
    }),
    [
      filterType,
      filterStatus,
      filterScope,
      filterMode,
      filterTeamId,
      filterEmployeeId,
      filterDateInvalid,
      filterStartDate,
      filterEndDate,
      debouncedSearch,
    ],
  );

  const overviewQuery = useQuery({
    queryKey: ['reports-overview', scopeKey, sharedFilterParams],
    queryFn: () =>
      intelligenceService.getReportsOverview({
        ...sharedFilterParams,
        days: 30,
      }),
    enabled: Boolean(user) && !isSuperAdmin && perms.canViewWorkspace && !filterDateInvalid,
  });

  const listQuery = useQuery({
    queryKey: ['reports-list', scopeKey, page, sortBy, sharedFilterParams],
    queryFn: () =>
      intelligenceService.listReports({
        page,
        limit: LIST_PAGE_SIZE,
        sortBy,
        sortOrder: sortBy === 'title' || sortBy === 'reportType' ? 'asc' : 'desc',
        ...sharedFilterParams,
      }),
    enabled: Boolean(user) && !isSuperAdmin && perms.canViewWorkspace && !filterDateInvalid,
  });

  const items = React.useMemo(() => listQuery.data?.items ?? [], [listQuery.data?.items]);
  const meta = listQuery.data?.meta;

  const activeReportId = React.useMemo(() => {
    if (manualReportId) {
      if (items.length === 0 || items.some((i) => i.id === manualReportId)) {
        return manualReportId;
      }
      if (activeFilterCount === 0 && initialReportId === manualReportId) {
        return manualReportId;
      }
    }
    return items[0]?.id ?? null;
  }, [manualReportId, items, activeFilterCount, initialReportId]);

  const detailQuery = useQuery({
    queryKey: ['report-detail', scopeKey, activeReportId],
    queryFn: () => intelligenceService.getReport(activeReportId!),
    enabled: Boolean(user) && Boolean(activeReportId) && !isSuperAdmin && perms.canViewWorkspace,
  });

  const activeReportSummary = React.useMemo(
    () => items.find((i) => i.id === activeReportId) ?? null,
    [items, activeReportId],
  );

  const isSelectedProcessing =
    detailQuery.data?.generationStatus === 'QUEUED' ||
    detailQuery.data?.generationStatus === 'GENERATING' ||
    activeReportSummary?.generationStatus === 'QUEUED' ||
    activeReportSummary?.generationStatus === 'GENERATING';

  const statusPollQuery = useQuery({
    queryKey: ['report-status-poll', scopeKey, activeReportId],
    queryFn: () => intelligenceService.getReportStatus(activeReportId!),
    enabled: Boolean(user) && Boolean(activeReportId) && Boolean(isSelectedProcessing),
    refetchInterval: isSelectedProcessing ? 2500 : false,
  });

  const polledStatus = statusPollQuery.data?.generationStatus;
  React.useEffect(() => {
    if (!polledStatus || !activeReportId) return;
    if (
      polledStatus === 'COMPLETED' ||
      polledStatus === 'FAILED' ||
      polledStatus === 'CANCELLED'
    ) {
      void queryClient.invalidateQueries({ queryKey: ['report-detail', scopeKey, activeReportId] });
      void queryClient.invalidateQueries({ queryKey: ['reports-list', scopeKey] });
      void queryClient.invalidateQueries({ queryKey: ['reports-overview', scopeKey] });
    }
  }, [polledStatus, activeReportId, queryClient, scopeKey]);

  const hasAnyProcessingInList = items.some(
    (item) => item.generationStatus === 'QUEUED' || item.generationStatus === 'GENERATING',
  );
  React.useEffect(() => {
    if (!hasAnyProcessingInList || isSelectedProcessing) return;
    const timer = window.setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ['reports-list', scopeKey] });
      void queryClient.invalidateQueries({ queryKey: ['reports-overview', scopeKey] });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasAnyProcessingInList, isSelectedProcessing, queryClient, scopeKey]);

  const schedulesQuery = useQuery({
    queryKey: ['report-schedules', scopeKey],
    queryFn: () => intelligenceService.listReportSchedules(),
    enabled: Boolean(user) && schedulesOpen && !isSuperAdmin && perms.canManageSchedules,
  });

  const teamOptions = React.useMemo(() => filtersQuery.data?.teams ?? [], [filtersQuery.data?.teams]);
  const employeeOptions = React.useMemo(
    () => filtersQuery.data?.employees ?? [],
    [filtersQuery.data?.employees],
  );

  const effectiveBuilderTeamId =
    !perms.canSelectOrganizationScope && !builderTeamId && teamOptions.length === 1
      ? teamOptions[0]!.id
      : builderTeamId;

  const generateMutation = useMutation({
    mutationFn: () => {
      const resolvedScope: AIBriefingScopeType =
        effectiveBuilderTeamId || !perms.canSelectOrganizationScope ? 'TEAM' : 'ORGANIZATION';
      return intelligenceService.generateReport({
        reportType: builderType,
        cadence: builderCadence,
        scopeType: resolvedScope,
        ...(effectiveBuilderTeamId ? { teamId: effectiveBuilderTeamId } : {}),
        ...(builderEmployeeId ? { employeeId: builderEmployeeId } : {}),
        ...(builderCadence === 'CUSTOM'
          ? { startDate: builderStartDate, endDate: builderEndDate }
          : {}),
        formats: builderFormats,
        forceRegenerate,
      });
    },
    onSuccess: (res) => {
      setManualReportId(res.report.id);
      setMobilePane('detail');
      void queryClient.invalidateQueries({ queryKey: ['reports-list', scopeKey] });
      void queryClient.invalidateQueries({ queryKey: ['reports-overview', scopeKey] });
      void queryClient.invalidateQueries({ queryKey: ['report-detail', scopeKey, res.report.id] });
      notify({
        tone: 'success',
        title: res.reused ? 'Reused matching completed report' : 'Report generation queued',
        description: res.reused
          ? 'Loaded existing authorized snapshot without redundant AI usage.'
          : 'Snapshot & export artifacts are rendering in the background.',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Report generation failed',
        description: err instanceof Error ? err.message : 'Unable to queue report.',
      });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (reportId: string) => intelligenceService.retryReport(reportId),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['report-detail', scopeKey, res.report.id] });
      void queryClient.invalidateQueries({ queryKey: ['reports-list', scopeKey] });
      void queryClient.invalidateQueries({ queryKey: ['reports-overview', scopeKey] });
      notify({
        tone: 'success',
        title: 'Retry queued',
        description: 'Report generation has been re-enqueued.',
      });
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        void queryClient.invalidateQueries({ queryKey: ['report-detail', scopeKey, activeReportId] });
      }
      notify({
        tone: 'error',
        title: 'Retry failed',
        description: err instanceof Error ? err.message : 'Unable to retry report.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (reportId: string) => intelligenceService.deleteReport(reportId),
    onSuccess: (_, deletedId) => {
      setDeleteTarget(null);
      if (manualReportId === deletedId) {
        setManualReportId(null);
        setMobilePane('list');
      }
      void queryClient.invalidateQueries({ queryKey: ['reports-list', scopeKey] });
      void queryClient.invalidateQueries({ queryKey: ['reports-overview', scopeKey] });
      void queryClient.removeQueries({ queryKey: ['report-detail', scopeKey, deletedId] });
      notify({ tone: 'success', title: 'Report removed' });
    },
    onError: (err) => {
      setDeleteTarget(null);
      notify({
        tone: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete report.',
      });
    },
  });

  const discussMutation = useMutation({
    mutationFn: (reportId: string) => intelligenceService.discussReport(reportId),
    onSuccess: (res) => onDiscussConversation(res.conversationId),
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Unable to start AI discussion',
        description: err instanceof Error ? err.message : 'Please try again.',
      }),
  });

  const createScheduleMutation = useMutation({
    mutationFn: intelligenceService.createReportSchedule,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['report-schedules', scopeKey] });
      notify({
        tone: 'success',
        title: 'Schedule created (paused)',
        description: 'Enable the schedule when you want automated recurring reports to run.',
      });
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Failed to create schedule',
        description: err instanceof Error ? err.message : 'Verify schedule parameters.',
      }),
  });

  const handleToggleSchedule = async (sched: { id: string; enabled: boolean }) => {
    setTogglingScheduleId(sched.id);
    try {
      await intelligenceService.updateReportSchedule(sched.id, { enabled: !sched.enabled });
      await queryClient.invalidateQueries({ queryKey: ['report-schedules', scopeKey] });
      notify({
        tone: 'success',
        title: sched.enabled ? 'Schedule paused' : 'Schedule enabled',
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to update schedule',
        description: err instanceof Error ? err.message : 'Please retry.',
      });
    } finally {
      setTogglingScheduleId(null);
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    setDeletingScheduleId(scheduleId);
    try {
      await intelligenceService.deleteReportSchedule(scheduleId);
      await queryClient.invalidateQueries({ queryKey: ['report-schedules', scopeKey] });
      notify({ tone: 'success', title: 'Schedule deleted' });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to delete schedule',
        description: err instanceof Error ? err.message : 'Please retry.',
      });
    } finally {
      setDeletingScheduleId(null);
    }
  };

  /**
   * UX-006: Avoid firing a redundant POST /export when a COMPLETED artifact already exists.
   */
  const handleFormatAction = async (fmt: IntelligenceReportFormat) => {
    const activeReport = detailQuery.data;
    if (!activeReport || activeFormatAction) return;
    setActiveFormatAction(fmt);
    try {
      const existing = activeReport.files.find(
        (f) => f.format === fmt && f.generationStatus === 'COMPLETED',
      );
      if (existing) {
        await intelligenceService.downloadReportFile(
          activeReport.id,
          existing.id,
          existing.fileName,
        );
        notify({ tone: 'success', title: `Downloaded ${fmt} report` });
        return;
      }

      const exported = await intelligenceService.exportReportFormat(activeReport.id, fmt);
      await queryClient.invalidateQueries({
        queryKey: ['report-detail', scopeKey, activeReport.id],
      });
      await queryClient.invalidateQueries({ queryKey: ['reports-list', scopeKey] });
      await intelligenceService.downloadReportFile(
        activeReport.id,
        exported.id,
        exported.fileName,
      );
      notify({ tone: 'success', title: `Generated & downloaded ${fmt} report` });
    } catch (err) {
      notify({
        tone: 'error',
        title: `${fmt} export failed`,
        description: err instanceof Error ? err.message : 'Export failed.',
      });
    } finally {
      setActiveFormatAction(null);
    }
  };

  const toggleBuilderFormat = (fmt: IntelligenceReportFormat) => {
    setBuilderFormats((prev) =>
      prev.includes(fmt)
        ? prev.length > 1
          ? prev.filter((item) => item !== fmt)
          : prev
        : [...prev, fmt],
    );
  };

  if (isSuperAdmin || !perms.canViewWorkspace) {
    return (
      <EmptyState
        title="Operational Workspace Only"
        description="Operational AI Reports belong to tenant Organization Admin and Team Leader workspaces."
      />
    );
  }

  const isInitialLoading =
    overviewQuery.isLoading && listQuery.isLoading && !overviewQuery.data && !listQuery.data;
  if (isInitialLoading) {
    return <AIReportsWorkspaceSkeleton />;
  }

  if (listQuery.isError && !listQuery.data) {
    return (
      <ErrorState
        title="Unable to load AI Reports workspace"
        description="Could not retrieve report history from the intelligence service."
        onRetry={() => {
          void overviewQuery.refetch();
          void listQuery.refetch();
        }}
      />
    );
  }

  const overview = overviewQuery.data;
  const kpi = buildReportKpiSummary(overview);
  const selectedReport = detailQuery.data;
  const activeTemplate = REPORT_TEMPLATE_CATALOG[builderType];

  const builderTeamSelectOptions = perms.canSelectOrganizationScope
    ? [
        { value: '', label: 'All Authorized Teams (Org-Wide)' },
        ...teamOptions.map((t) => ({ value: t.id, label: `Team: ${t.name}` })),
      ]
    : teamOptions.length > 1
      ? [
          { value: '', label: `All My Assigned Teams (${teamOptions.length})` },
          ...teamOptions.map((t) => ({ value: t.id, label: `Team: ${t.name}` })),
        ]
      : teamOptions.map((t) => ({ value: t.id, label: `Team: ${t.name}` }));

  const filterTeamSelectOptions = [
    { value: '', label: 'All Authorized Teams' },
    ...teamOptions.map((t) => ({ value: t.id, label: t.name })),
  ];

  const employeePickerOptions = employeeOptions.map((e) => ({
    value: e.id,
    label: `${e.firstName} ${e.lastName}`.trim(),
    hint: e.employeeCode ?? undefined,
  }));

  const handleSelectReport = (id: string) => {
    setManualReportId(id);
    setMobilePane('detail');
  };

  return (
    <div className="space-y-4">
      {/* Workspace Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">
              AI Operational Reports & Exports
            </h1>
            <Badge variant="neutral">{perms.scopeLabel}</Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              {orgTimezone}
            </Badge>
          </div>
          <p className="text-xs text-muted">
            Authoritative point-in-time KPI snapshots paired with grounded narratives and verifiable PDF, Excel (.xlsx), and formula-safe CSV artifacts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9 xl:hidden"
            onClick={() => setMobilePane((prev) => (prev === 'list' ? 'detail' : 'list'))}
            data-testid="toggle-report-view-btn"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {mobilePane === 'list'
              ? 'View Preview'
              : `Report History (${formatCount(items.length)})`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            onClick={() => setSchedulesOpen(true)}
            data-testid="open-report-schedules-btn"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Scheduled Reports
          </Button>
        </div>
      </div>

      {/* Role-Scoped Filtered KPI Strip (Full Filtered Dataset) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Total Reports
            </span>
            <FileBarChart2 className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {overview ? formatCount(kpi.total) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {overview
              ? `${formatCount(overview.onDemandCount)} on-demand · ${formatCount(overview.scheduledCount)} scheduled`
              : 'Across filtered scope'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Completed
            </span>
            <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-success-text">
            {overview ? formatCount(kpi.completed) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Snapshot & artifacts ready</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Queued / Generating
            </span>
            <Clock className="h-4 w-4 text-warning-text" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-warning-text">
            {overview ? formatCount(kpi.processing) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Active background worker jobs</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Failed / Attention
            </span>
            <AlertCircle className="h-4 w-4 text-danger-text" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-danger-text">
            {overview ? formatCount(kpi.failed) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {kpi.cancelled > 0
              ? `${formatCount(kpi.cancelled)} cancelled`
              : 'Retryable from detail view'}
          </p>
        </div>
      </div>

      {/* Inline Report Builder (1-click Generate Report preserved) */}
      <div className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Generate Operational Report
            </h3>
            <p className="text-xs text-muted">{activeTemplate.description}</p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted">
            <span>Period preview:</span>
            <span className="font-mono text-foreground">
              {previewReportCadencePeriod(builderCadence, builderStartDate, builderEndDate, orgTimezone)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="report-builder-template" className="mb-1 block text-[11px] text-muted">
              Report Template
            </Label>
            <Select
              id="report-builder-template"
              value={builderType}
              onChange={(val) => setBuilderType(val as IntelligenceReportType)}
              options={REPORT_TEMPLATE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              aria-label="Report template"
              data-testid="builder-report-type-select"
            />
          </div>

          <div>
            <Label htmlFor="report-builder-cadence" className="mb-1 block text-[11px] text-muted">
              Period Cadence
            </Label>
            <Select
              id="report-builder-cadence"
              value={builderCadence}
              onChange={(val) =>
                setBuilderCadence(val as 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM')
              }
              options={REPORT_CADENCE_OPTIONS}
              aria-label="Report period cadence"
              data-testid="builder-cadence-select"
            />
          </div>

          <div>
            <Label htmlFor="report-builder-team" className="mb-1 block text-[11px] text-muted">
              Team Scope
            </Label>
            <Select
              id="report-builder-team"
              value={effectiveBuilderTeamId}
              onChange={(val) => {
                setBuilderTeamId(val);
                setBuilderEmployeeId('');
              }}
              options={
                builderTeamSelectOptions.length > 0
                  ? builderTeamSelectOptions
                  : [{ value: '', label: 'Authorized Scope' }]
              }
              aria-label="Report team scope"
              data-testid="builder-team-select"
            />
          </div>

          <div>
            <Label htmlFor="report-builder-employee" className="mb-1 block text-[11px] text-muted">
              Employee Scope (Optional)
            </Label>
            <VisitEntityPicker
              id="report-builder-employee"
              label="Employee Scope"
              placeholder="All authorized employees"
              searchPlaceholder="Search employee name or code..."
              options={employeePickerOptions}
              value={builderEmployeeId}
              onChange={setBuilderEmployeeId}
            />
          </div>
        </div>

        {builderCadence === 'CUSTOM' ? (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border/80 bg-surface-subtle/30 p-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="builder-start-date" className="mb-1 block text-[11px] text-muted">
                Start Date ({orgTimezone})
              </Label>
              <Input
                id="builder-start-date"
                type="date"
                value={builderStartDate}
                onChange={(e) => setBuilderStartDate(e.target.value)}
                className="min-h-9"
              />
            </div>
            <div>
              <Label htmlFor="builder-end-date" className="mb-1 block text-[11px] text-muted">
                End Date ({orgTimezone})
              </Label>
              <Input
                id="builder-end-date"
                type="date"
                value={builderEndDate}
                onChange={(e) => setBuilderEndDate(e.target.value)}
                className="min-h-9"
              />
            </div>
            {!builderDateValidation.valid && builderDateValidation.error ? (
              <div className="sm:col-span-2">
                <InlineErrorBanner message={builderDateValidation.error} />
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5" role="group" aria-label="Export formats">
              <span className="mr-1 text-[11px] font-medium text-muted">Export Formats:</span>
              {REPORT_FORMATS.map((fmt) => {
                const selected = builderFormats.includes(fmt);
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleBuilderFormat(fmt)}
                    className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-surface text-foreground hover:bg-surface-subtle'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted">
              <input
                type="checkbox"
                checked={forceRegenerate}
                onChange={(e) => setForceRegenerate(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span>Force fresh snapshot</span>
            </label>
          </div>

          <Button
            type="button"
            variant="primary"
            className="min-h-9"
            isLoading={generateMutation.isPending}
            disabled={
              generateMutation.isPending ||
              !builderDateValidation.valid ||
              builderCustomMissing
            }
            onClick={() => generateMutation.mutate()}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Generate Report
          </Button>
        </div>
      </div>

      {/* Overview Charts (Respect Active History Filters) */}
      {overview && overview.totalReports > 0 ? (
        <ReportOverviewChartsSection overview={overview} />
      ) : null}

      {/* Master-Detail Report History & Detail Workspace */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        {/* Left Pane: Report History + Server Filters + Pagination */}
        <section
          aria-label="Report history"
          className={`w-full shrink-0 rounded-xl border border-border bg-surface p-3.5 shadow-xs xl:w-[390px] 2xl:w-[420px] space-y-3 ${
            mobilePane === 'detail' ? 'hidden xl:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Report History
              </h3>
              {meta ? (
                <Badge variant="neutral" className="text-[10px]">
                  {formatCount(meta.total)}
                </Badge>
              ) : null}
            </div>
            {activeFilterCount > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-9 px-2 text-xs text-primary"
                onClick={resetAllFilters}
                data-testid="reset-report-filters-btn"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset ({activeFilterCount})
              </Button>
            ) : null}
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search report title or team..."
              aria-label="Search reports"
              className="min-h-9 pl-8"
              data-testid="report-search-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Select
              value={filterType}
              onChange={(val) => {
                setFilterType(val as IntelligenceReportType | 'ALL');
                setPage(1);
              }}
              options={REPORT_TYPE_FILTER_OPTIONS}
              aria-label="Filter by template"
              data-testid="filter-report-type-select"
            />
            <Select
              value={filterStatus}
              onChange={(val) => {
                setFilterStatus(val as IntelligenceReportStatus | 'ALL');
                setPage(1);
              }}
              options={REPORT_STATUS_FILTER_OPTIONS}
              aria-label="Filter by status"
              data-testid="filter-report-status-select"
            />
            <Select
              value={filterMode}
              onChange={(val) => {
                setFilterMode(val as AIBriefingGenerationMode | 'ALL');
                setPage(1);
              }}
              options={REPORT_MODE_FILTER_OPTIONS}
              aria-label="Filter by generation source"
            />
            <Select
              value={sortBy}
              onChange={(val) => {
                setSortBy(val as ReportSortBy);
                setPage(1);
              }}
              options={REPORT_SORT_OPTIONS}
              aria-label="Sort reports"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-9 w-full justify-between text-xs"
              onClick={() => setMoreFiltersOpen((prev) => !prev)}
              aria-expanded={moreFiltersOpen}
              data-testid="toggle-more-report-filters-btn"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Scope, Team & Date Filters
              </span>
              <span className="text-[11px] text-muted">
                {moreFiltersOpen ? 'Hide' : 'Show'}
              </span>
            </Button>
          </div>

          {moreFiltersOpen ? (
            <div className="space-y-2 rounded-lg border border-border/80 bg-surface-subtle/30 p-2.5">
              {perms.canSelectOrganizationScope ? (
                <Select
                  value={filterScope}
                  onChange={(val) => {
                    setFilterScope(val as AIBriefingScopeType | 'ALL');
                    setPage(1);
                  }}
                  options={REPORT_SCOPE_FILTER_OPTIONS}
                  aria-label="Filter by scope"
                />
              ) : null}

              <Select
                value={filterTeamId}
                onChange={(val) => {
                  setFilterTeamId(val);
                  setPage(1);
                }}
                options={filterTeamSelectOptions}
                aria-label="Filter by team"
              />

              <VisitEntityPicker
                id="filter-report-employee"
                label="Employee Filter"
                placeholder="All employees"
                searchPlaceholder="Search employee..."
                options={employeePickerOptions}
                value={filterEmployeeId}
                onChange={(val) => {
                  setFilterEmployeeId(val);
                  setPage(1);
                }}
              />

              <Select
                value={datePreset}
                onChange={(val) => {
                  const preset = val as ReportDatePreset;
                  setDatePreset(preset);
                  const range = computeReportDatePresetRange(preset, orgTimezone);
                  if (preset !== 'custom') {
                    setFilterStartDate(range.startDate);
                    setFilterEndDate(range.endDate);
                  }
                  setPage(1);
                }}
                options={REPORT_DATE_PRESET_OPTIONS}
                aria-label="Filter by date range preset"
              />

              {datePreset === 'custom' || filterStartDate || filterEndDate ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="filter-start-date" className="mb-1 block text-[10px] text-muted">
                      From
                    </Label>
                    <Input
                      id="filter-start-date"
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => {
                        setDatePreset('custom');
                        setFilterStartDate(e.target.value);
                        setPage(1);
                      }}
                      className="min-h-9"
                    />
                  </div>
                  <div>
                    <Label htmlFor="filter-end-date" className="mb-1 block text-[10px] text-muted">
                      To
                    </Label>
                    <Input
                      id="filter-end-date"
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => {
                        setDatePreset('custom');
                        setFilterEndDate(e.target.value);
                        setPage(1);
                      }}
                      className="min-h-9"
                    />
                  </div>
                </div>
              ) : null}

              {filterDateInvalid && filterDateValidation.error ? (
                <InlineErrorBanner message={filterDateValidation.error} />
              ) : null}
            </div>
          ) : null}

          {/* Report List Items */}
          {listQuery.isLoading ? (
            <ReportHistorySkeleton rows={4} />
          ) : listQuery.isError ? (
            <ErrorState
              title="Failed to load report list"
              description="Refresh to retry querying operational report history."
              onRetry={() => void listQuery.refetch()}
            />
          ) : items.length === 0 ? (
            activeFilterCount > 0 ? (
              <div className="rounded-lg border border-dashed border-border p-5 text-center space-y-2">
                <p className="text-xs font-semibold text-foreground">
                  No reports match current filters
                </p>
                <p className="text-[11px] text-muted">
                  Clear one or more template, status, team, or date filters to view available history.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9"
                  onClick={resetAllFilters}
                >
                  Reset Filters
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-5 text-center space-y-1">
                <p className="text-xs font-semibold text-foreground">No reports generated yet</p>
                <p className="text-[11px] text-muted">
                  Select a template and cadence above to generate your first downloadable operational report.
                </p>
              </div>
            )
          ) : (
            <div className="space-y-2" role="list" aria-label="Generated reports">
              {items.map((rep) => {
                const selected = rep.id === activeReportId;
                const prov = getReportProvenanceInfo(rep);
                return (
                  <button
                    key={rep.id}
                    type="button"
                    role="listitem"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => handleSelectReport(rep.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? 'border-primary bg-primary-tint/35 shadow-xs'
                        : 'border-border/80 bg-surface hover:border-border hover:bg-surface-subtle/40'
                    }`}
                    data-testid={`report-list-item-${rep.id}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <ReportStatusBadge status={rep.generationStatus} />
                      <span className="font-mono text-[10px] text-muted">
                        {REPORT_TEMPLATE_CATALOG[rep.reportType]?.shortLabel ?? rep.reportType}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs font-semibold text-foreground">
                      {rep.title}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-muted">
                      {buildReportListConciseSummary(rep)}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-muted">
                      <span>
                        {rep.periodStartKey} → {rep.periodEndKey}
                      </span>
                      <span>{prov.isAiGenerated ? 'AI' : 'Deterministic'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Pagination Footer */}
          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
              <span className="text-[11px] text-muted">
                Page {meta.page} of {meta.totalPages} ({formatCount(meta.total)})
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9 px-2.5"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous reports page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Prev
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9 px-2.5"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  aria-label="Next reports page"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </section>

        {/* Right Pane: Structured Report Detail & Preview */}
        <section
          aria-label="Selected report preview"
          className={`w-full max-w-full min-w-0 flex-1 overflow-x-hidden rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-5 ${
            mobilePane === 'list' ? 'hidden xl:block' : 'block'
          }`}
        >
          <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5 xl:hidden">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-9"
              onClick={() => setMobilePane('list')}
              data-testid="back-to-reports-list-btn"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Report History
            </Button>
            {isSelectedProcessing ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-warning-text">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Generating...
              </span>
            ) : null}
          </div>

          {!activeReportId ? (
            <EmptyState
              title="No report selected"
              description={
                activeFilterCount > 0
                  ? 'Reset or adjust history filters to preview a report.'
                  : 'Generate a report above or select one from the history list.'
              }
            />
          ) : detailQuery.isLoading ? (
            <ReportDetailSkeleton />
          ) : detailQuery.isError ? (
            <ErrorState
              title="Unable to load report details"
              description="Could not retrieve the full report snapshot or file metadata."
              onRetry={() => void detailQuery.refetch()}
            />
          ) : selectedReport ? (
            <ReportDetailView
              report={selectedReport}
              actorId={user?.id}
              actorRole={role}
              activeFormatAction={activeFormatAction}
              isRetrying={retryMutation.isPending}
              isDeleting={deleteMutation.isPending}
              isDiscussing={discussMutation.isPending}
              onDownloadOrExport={(fmt) => void handleFormatAction(fmt)}
              onRetry={() => retryMutation.mutate(selectedReport.id)}
              onRequestDelete={() => setDeleteTarget(activeReportSummary ?? { ...selectedReport, availableFormats: selectedReport.files.filter((f) => f.generationStatus === 'COMPLETED').map((f) => f.format) })}
              onDiscuss={() => discussMutation.mutate(selectedReport.id)}
            />
          ) : null}
        </section>
      </div>

      {/* Modals */}
      <DeleteReportConfirmModal
        report={deleteTarget}
        isPending={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
      />

      <ReportSchedulesModal
        open={schedulesOpen}
        onClose={() => setSchedulesOpen(false)}
        schedules={schedulesQuery.data ?? []}
        isLoading={schedulesQuery.isLoading}
        isError={schedulesQuery.isError}
        onRetryLoad={() => void schedulesQuery.refetch()}
        canSelectOrganizationScope={perms.canSelectOrganizationScope}
        teamOptions={teamOptions}
        defaultTimezone={orgTimezone}
        onCreateSchedule={(input) => createScheduleMutation.mutate(input)}
        isCreating={createScheduleMutation.isPending}
        onToggleSchedule={(sched) => void handleToggleSchedule(sched)}
        onDeleteSchedule={(id) => void handleDeleteSchedule(id)}
        togglingScheduleId={togglingScheduleId}
        deletingScheduleId={deletingScheduleId}
      />
    </div>
  );
}
