'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Loader2,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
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
  AIBriefingKpiMetric,
  AIBriefingRecord,
  AIBriefingScopeType,
  AIBriefingStatus,
  AIBriefingType,
  SystemRole,
} from '@tracemind/shared-types';
import { analyticsService } from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { useAuth } from '@/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import {
  IntelligenceWorkspaceSkeleton,
  ListSkeleton,
  ReportPreviewSkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

const WEEKDAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
];

const STATUS_BADGE: Record<
  AIBriefingStatus,
  'success' | 'warning' | 'danger' | 'outline' | 'secondary'
> = {
  COMPLETED: 'success',
  QUEUED: 'warning',
  GENERATING: 'secondary',
  FAILED: 'danger',
  CANCELLED: 'outline',
};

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

  const [typeFilter, setTypeFilter] = React.useState<AIBriefingType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<AIBriefingStatus | 'ALL'>('ALL');
  const [page, setPage] = React.useState(1);
  const [manualSelectedId, setSelectedBriefingId] = React.useState<string | null>(
    initialBriefingId ?? null,
  );

  const [generateModalOpen, setGenerateModalOpen] = React.useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = React.useState(false);

  // Generate form state
  const [genType, setGenType] = React.useState<AIBriefingType>('DAILY');
  const [genScopeType, setGenScopeType] = React.useState<AIBriefingScopeType>(
    isSuperAdmin ? 'PLATFORM' : isOrgAdmin ? 'ORGANIZATION' : 'TEAM',
  );
  const [genOrgId, setGenOrgId] = React.useState<string>('');
  const [genTeamId, setGenTeamId] = React.useState<string>('');
  const [genStartDate, setGenStartDate] = React.useState<string>('');
  const [genEndDate, setGenEndDate] = React.useState<string>('');
  const [genForce, setGenForce] = React.useState(false);

  // Schedule form state
  const [schedType, setSchedType] = React.useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [schedScopeType, setSchedScopeType] = React.useState<AIBriefingScopeType>(
    isSuperAdmin ? 'PLATFORM' : isOrgAdmin ? 'ORGANIZATION' : 'TEAM',
  );
  const [schedOrgId, setSchedOrgId] = React.useState<string>('');
  const [schedTeamId, setSchedTeamId] = React.useState<string>('');
  const [schedTime, setSchedTime] = React.useState('07:00');
  const [schedWeekday, setSchedWeekday] = React.useState(1);
  const [schedMonthDay, setSchedMonthDay] = React.useState(1);
  const [schedEnabled, setSchedEnabled] = React.useState(false);

  const filtersQuery = useQuery({
    queryKey: ['analytics', 'filters', 'briefings', genOrgId || schedOrgId],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: 'last_30_days',
        startDate: '',
        endDate: '',
        organizationId: isSuperAdmin ? (genOrgId || schedOrgId) : '',
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
  });

  const briefingsQuery = useQuery({
    queryKey: ['intelligence', 'briefings', typeFilter, statusFilter, page],
    queryFn: () =>
      intelligenceService.listBriefings({
        page,
        limit: 15,
        ...(typeFilter !== 'ALL' ? { briefingType: typeFilter } : {}),
        ...(statusFilter !== 'ALL' ? { generationStatus: statusFilter } : {}),
      }),
  });

  const briefingList = React.useMemo(
    () => briefingsQuery.data?.items ?? [],
    [briefingsQuery.data?.items],
  );

  const selectedBriefingId = React.useMemo(() => {
    if (manualSelectedId) return manualSelectedId;
    if (briefingList.length === 0) return null;
    return (
      briefingList.find((b) => b.generationStatus === 'COMPLETED') ?? briefingList[0]
    )?.id ?? null;
  }, [manualSelectedId, briefingList]);

  const detailQuery = useQuery({
    queryKey: ['intelligence', 'briefing', selectedBriefingId],
    queryFn: () => intelligenceService.getBriefing(selectedBriefingId!),
    enabled: Boolean(selectedBriefingId),
    refetchInterval: (query) => {
      const st = query.state.data?.generationStatus;
      return st === 'QUEUED' || st === 'GENERATING' ? 2500 : false;
    },
  });

  const schedulesQuery = useQuery({
    queryKey: ['intelligence', 'briefing-schedules'],
    queryFn: () => intelligenceService.listBriefingSchedules(),
    enabled: settingsModalOpen,
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      intelligenceService.generateBriefing({
        briefingType: genType,
        scopeType: genScopeType,
        ...(isSuperAdmin && genOrgId ? { organizationId: genOrgId } : {}),
        ...(genTeamId ? { teamId: genTeamId } : {}),
        ...(genType === 'CUSTOM' ? { startDate: genStartDate, endDate: genEndDate } : {}),
        forceRegenerate: genForce,
      }),
    onSuccess: (res) => {
      setGenerateModalOpen(false);
      setSelectedBriefingId(res.briefing.id);
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings'] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefing', res.briefing.id] });
      notify({
        tone: 'success',
        title: res.reused ? 'Reused matching completed briefing' : 'Briefing generation queued',
        description: res.reused
          ? 'Equivalent reporting period & scope already completed.'
          : 'Analyzing authorized operational records in the background.',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Unable to generate briefing',
        description: err instanceof Error ? err.message : 'Request rejected',
      });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.retryBriefing(id),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings'] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefing', res.briefing.id] });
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
      setSelectedBriefingId(null);
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefings'] });
      notify({ tone: 'success', title: 'Briefing deleted' });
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
    mutationFn: () =>
      intelligenceService.createBriefingSchedule({
        briefingType: schedType,
        scopeType: schedScopeType,
        ...(isSuperAdmin && schedOrgId ? { organizationId: schedOrgId } : {}),
        ...(schedTeamId ? { teamId: schedTeamId } : {}),
        scheduledLocalTime: schedTime,
        ...(schedType === 'WEEKLY' ? { scheduledWeekday: schedWeekday } : {}),
        ...(schedType === 'MONTHLY' ? { scheduledMonthDay: schedMonthDay } : {}),
        enabled: schedEnabled,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefing-schedules'] });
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

  const toggleScheduleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      intelligenceService.updateBriefingSchedule(id, { enabled }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefing-schedules'] });
    },
  });

  const deleteScheduleMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.deleteBriefingSchedule(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'briefing-schedules'] });
      notify({ tone: 'success', title: 'Schedule removed' });
    },
  });

  const selected = detailQuery.data;
  const organizations = filtersQuery.data?.organizations ?? [];
  const teams = filtersQuery.data?.teams ?? [];

  if (briefingsQuery.isLoading && !briefingsQuery.data) {
    return <IntelligenceWorkspaceSkeleton mode="briefings" />;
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

  return (
    <div className="flex h-full min-h-[580px] flex-col gap-4 lg:flex-row">
      {/* Left History & Filter Rail */}
      <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs lg:w-80">
        <div className="border-b border-border bg-surface-subtle/50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Operational Briefings</h2>
              <p className="text-[11px] text-muted">Scheduled & on-demand management reports</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => setSettingsModalOpen(true)}
                title="Briefing Settings & Schedules"
                aria-label="Briefing Settings"
              >
                <Settings className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setGenerateModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Generate
              </Button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as AIBriefingType | 'ALL');
                setPage(1);
              }}
              aria-label="Filter by briefing cadence"
              className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="ALL">All Cadences</option>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="CUSTOM">Custom</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as AIBriefingStatus | 'ALL');
                setPage(1);
              }}
              aria-label="Filter by status"
              className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="ALL">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="QUEUED">Queued</option>
              <option value="GENERATING">Generating</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border/70">
          {briefingList.length === 0 ? (
            <div className="p-5 text-center text-xs text-muted">
              No operational briefings match the selected filters. Click <strong>Generate</strong> to create one.
            </div>
          ) : (
            briefingList.map((item) => {
              const isSelected = item.id === selectedBriefingId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedBriefingId(item.id)}
                  className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-primary-tint/60 border-l-2 border-l-primary'
                      : 'hover:bg-surface-subtle/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {item.briefingType}
                      </Badge>
                      <Badge variant={STATUS_BADGE[item.generationStatus]} className="text-[10px]">
                        {item.generationStatus}
                      </Badge>
                    </div>
                    <span className="text-[10px] text-muted">
                      {item.generationMode === 'SCHEDULED' ? 'Auto' : 'Manual'}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs font-semibold text-foreground">{item.title}</p>
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>
                      {item.periodStartKey === item.periodEndKey
                        ? item.periodStartKey
                        : `${item.periodStartKey} -> ${item.periodEndKey}`}
                    </span>
                    <span>{item.timezone}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {(briefingsQuery.data?.meta.totalPages ?? 1) > 1 ? (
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
              Page {page} / {briefingsQuery.data?.meta.totalPages ?? 1}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={page >= (briefingsQuery.data?.meta.totalPages ?? 1)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </aside>

      {/* Main Briefing Detail View */}
      <section className="flex-1 overflow-y-auto rounded-xl border border-border bg-surface shadow-xs p-5">
        {!selectedBriefingId ? (
          <EmptyState
            title="No briefing selected"
            description="Select an existing operational briefing from the list or generate a new daily, weekly, monthly, or custom briefing."
            action={
              <Button type="button" onClick={() => setGenerateModalOpen(true)}>
                <Sparkles className="h-4 w-4" />
                Generate Briefing
              </Button>
            }
          />
        ) : detailQuery.isLoading ? (
          <ReportPreviewSkeleton />
        ) : detailQuery.isError || !selected ? (
          <ErrorState
            description={
              detailQuery.error instanceof Error
                ? detailQuery.error.message
                : 'Unable to load briefing details.'
            }
            onRetry={() => void detailQuery.refetch()}
          />
        ) : (
          <BriefingDetailView
            briefing={selected}
            onRetry={() => retryMutation.mutate(selected.id)}
            isRetrying={retryMutation.isPending}
            onDelete={() => deleteMutation.mutate(selected.id)}
            isDeleting={deleteMutation.isPending}
            onDiscuss={() => discussMutation.mutate(selected.id)}
            isOpeningDiscussion={discussMutation.isPending}
          />
        )}
      </section>

      {/* Generate Briefing Modal */}
      <Modal
        open={generateModalOpen}
        onClose={() => setGenerateModalOpen(false)}
        title="Generate Operational Briefing"
        description="Synthesizes grounded metrics from authorized TraceMind analytics."
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="mb-1.5 block font-medium text-foreground">Reporting Cadence</label>
            <div className="grid grid-cols-4 gap-2">
              {(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setGenType(t)}
                  className={`rounded-lg border px-2 py-2 text-center font-medium transition-colors ${
                    genType === t
                      ? 'border-primary bg-primary-tint text-primary'
                      : 'border-border bg-surface text-muted hover:bg-surface-subtle'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              {genType === 'DAILY'
                ? 'Summarizes the previous completed operational day.'
                : genType === 'WEEKLY'
                  ? 'Summarizes the previous completed Monday–Sunday reporting week.'
                  : genType === 'MONTHLY'
                    ? 'Summarizes the previous completed calendar month.'
                    : 'Choose a validated custom reporting range (up to 366 days).'}
            </p>
          </div>

          {genType === 'CUSTOM' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="briefing-gen-start-date" className="mb-1 block font-medium text-foreground">
                  Start Date
                </label>
                <input
                  id="briefing-gen-start-date"
                  type="date"
                  value={genStartDate}
                  onChange={(e) => setGenStartDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
                />
              </div>
              <div>
                <label htmlFor="briefing-gen-end-date" className="mb-1 block font-medium text-foreground">
                  End Date
                </label>
                <input
                  id="briefing-gen-end-date"
                  type="date"
                  value={genEndDate}
                  onChange={(e) => setGenEndDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
                />
              </div>
            </div>
          ) : null}

          <div>
            <label htmlFor="briefing-gen-scope" className="mb-1 block font-medium text-foreground">
              Authorized Scope
            </label>
            <select
              id="briefing-gen-scope"
              value={genScopeType}
              onChange={(e) => {
                const next = e.target.value as AIBriefingScopeType;
                setGenScopeType(next);
                if (next === 'PLATFORM') {
                  setGenOrgId('');
                  setGenTeamId('');
                } else if (next === 'ORGANIZATION') {
                  setGenTeamId('');
                }
              }}
              className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
            >
              {isSuperAdmin ? <option value="PLATFORM">Platform-Wide (UTC)</option> : null}
              {isSuperAdmin || isOrgAdmin ? (
                <option value="ORGANIZATION">Organization Scope</option>
              ) : null}
              <option value="TEAM">Team Scope</option>
            </select>
          </div>

          {isSuperAdmin && genScopeType !== 'PLATFORM' ? (
            <div>
              <label className="mb-1 block font-medium text-foreground">Organization</label>
              <select
                value={genOrgId}
                onChange={(e) => {
                  setGenOrgId(e.target.value);
                  setGenTeamId('');
                }}
                className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
              >
                <option value="">Select organization...</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.timezone})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {genScopeType === 'TEAM' ? (
            <div>
              <label className="mb-1 block font-medium text-foreground">Team</label>
              <select
                value={genTeamId}
                onChange={(e) => setGenTeamId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
              >
                <option value="">
                  {isSuperAdmin || isOrgAdmin ? 'Select team...' : 'All my assigned teams'}
                </option>
                {teams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={genForce}
              onChange={(e) => setGenForce(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            Force fresh generation (ignore cached completed briefing for identical period)
          </label>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setGenerateModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              isLoading={generateMutation.isPending}
              disabled={
                (genType === 'CUSTOM' && (!genStartDate || !genEndDate)) ||
                (isSuperAdmin && genScopeType !== 'PLATFORM' && !genOrgId) ||
                ((isSuperAdmin || isOrgAdmin) && genScopeType === 'TEAM' && !genTeamId)
              }
              onClick={() => generateMutation.mutate()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Generate Briefing
            </Button>
          </div>
        </div>
      </Modal>

      {/* Briefing Settings / Automated Schedules Modal */}
      <Modal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        title="Automated Briefing Schedules"
        description="Configure scheduled daily, weekly, or monthly reports. Disabled by default."
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-border bg-surface-subtle/40 p-3.5 space-y-3">
            <h3 className="font-semibold text-foreground">Create Schedule</h3>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="briefing-sched-frequency" className="mb-1 block text-muted">
                  Frequency
                </label>
                <select
                  id="briefing-sched-frequency"
                  value={schedType}
                  onChange={(e) => setSchedType(e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </div>
              <div>
                <label htmlFor="briefing-sched-time" className="mb-1 block text-muted">
                  Local Time (24h)
                </label>
                <input
                  id="briefing-sched-time"
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                />
              </div>
            </div>

            {schedType === 'WEEKLY' ? (
              <div>
                <label htmlFor="briefing-sched-weekday" className="mb-1 block text-muted">
                  Day of Week
                </label>
                <select
                  id="briefing-sched-weekday"
                  value={schedWeekday}
                  onChange={(e) => setSchedWeekday(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                >
                  {WEEKDAYS.map((w) => (
                    <option key={w.value} value={w.value}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {schedType === 'MONTHLY' ? (
              <div>
                <label htmlFor="briefing-sched-monthday" className="mb-1 block text-muted">
                  Day of Month (1–28)
                </label>
                <input
                  id="briefing-sched-monthday"
                  type="number"
                  min={1}
                  max={28}
                  value={schedMonthDay}
                  onChange={(e) => setSchedMonthDay(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                />
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="briefing-sched-scope" className="mb-1 block text-muted">
                  Scope
                </label>
                <select
                  id="briefing-sched-scope"
                  value={schedScopeType}
                  onChange={(e) => {
                    const next = e.target.value as AIBriefingScopeType;
                    setSchedScopeType(next);
                    if (next === 'PLATFORM') {
                      setSchedOrgId('');
                      setSchedTeamId('');
                    }
                  }}
                  className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                >
                  {isSuperAdmin ? <option value="PLATFORM">Platform (UTC)</option> : null}
                  {isSuperAdmin || isOrgAdmin ? (
                    <option value="ORGANIZATION">Organization</option>
                  ) : null}
                  <option value="TEAM">Team</option>
                </select>
              </div>

              {isSuperAdmin && schedScopeType !== 'PLATFORM' ? (
                <div>
                  <label className="mb-1 block text-muted">Organization</label>
                  <select
                    value={schedOrgId}
                    onChange={(e) => {
                      setSchedOrgId(e.target.value);
                      setSchedTeamId('');
                    }}
                    className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                  >
                    <option value="">Select org...</option>
                    {organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : schedScopeType === 'TEAM' ? (
                <div>
                  <label className="mb-1 block text-muted">Team</label>
                  <select
                    value={schedTeamId}
                    onChange={(e) => setSchedTeamId(e.target.value)}
                    className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                  >
                    <option value="">
                      {isSuperAdmin || isOrgAdmin ? 'Select team...' : 'My assigned teams'}
                    </option>
                    {teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-end">
                  <span className="text-[11px] text-muted">
                    Timezone: {user?.organization?.timezone ?? 'UTC'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  checked={schedEnabled}
                  onChange={(e) => setSchedEnabled(e.target.checked)}
                />
                Enable immediately
              </label>
              <Button
                type="button"
                size="sm"
                isLoading={createScheduleMutation.isPending}
                onClick={() => createScheduleMutation.mutate()}
              >
                Save Schedule
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold text-foreground">Configured Schedules</h3>
            {schedulesQuery.isLoading ? (
              <ListSkeleton rows={3} compact label="Loading schedules" />
            ) : (schedulesQuery.data?.length ?? 0) === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted">
                No automated briefing schedules configured yet.
              </p>
            ) : (
              schedulesQuery.data?.map((sch) => (
                <div
                  key={sch.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {sch.briefingType}
                      </Badge>
                      <Badge variant={sch.enabled ? 'success' : 'outline'} className="text-[10px]">
                        {sch.enabled ? 'Active' : 'Paused'}
                      </Badge>
                      <span className="truncate font-medium text-foreground">
                        {sch.teamName ?? sch.organizationName ?? 'Platform'}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted">
                      Runs at {sch.scheduledLocalTime} ({sch.timezone})
                      {sch.nextRunAt ? ` · Next: ${new Date(sch.nextRunAt).toLocaleString()}` : ''}
                    </p>
                    {sch.lastStatus ? (
                      <p className="text-[10px] text-muted">
                        Last run: {sch.lastStatus}
                        {sch.lastRunAt ? ` (${new Date(sch.lastRunAt).toLocaleString()})` : ''}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toggleScheduleMutation.mutate({ id: sch.id, enabled: !sch.enabled })
                      }
                    >
                      {sch.enabled ? 'Pause' : 'Enable'}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Delete schedule"
                      onClick={() => deleteScheduleMutation.mutate(sch.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-danger" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

function BriefingDetailView({
  briefing,
  onRetry,
  isRetrying,
  onDelete,
  isDeleting,
  onDiscuss,
  isOpeningDiscussion,
}: {
  briefing: AIBriefingRecord;
  onRetry: () => void;
  isRetrying: boolean;
  onDelete: () => void;
  isDeleting: boolean;
  onDiscuss: () => void;
  isOpeningDiscussion: boolean;
}) {
  const structured = briefing.structuredContent;
  const isInProgress =
    briefing.generationStatus === 'QUEUED' || briefing.generationStatus === 'GENERATING';

  const chartData = React.useMemo(() => {
    const snap = briefing.metricSnapshot;
    if (!snap || typeof snap !== 'object') return [];
    const platform = snap.platform as { organizationComparisons?: Array<Record<string, unknown>> } | undefined;
    const rawList =
      platform?.organizationComparisons ??
      (snap.comparisons as Array<Record<string, unknown>> | undefined) ??
      [];
    if (!Array.isArray(rawList)) return [];
    return rawList.slice(0, 8).map((item) => ({
      name: String(item.name ?? item.organizationName ?? item.teamName ?? 'Scope').slice(0, 18),
      attendanceRate: Number(item.attendanceRate ?? 0),
      assignmentCompletionRate: Number(item.assignmentCompletionRate ?? 0),
    }));
  }, [briefing.metricSnapshot]);

  return (
    <div className="space-y-5">
      {/* Top Briefing Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{briefing.briefingType}</Badge>
            <Badge variant="outline">{briefing.scopeType}</Badge>
            <Badge variant={STATUS_BADGE[briefing.generationStatus]}>
              {briefing.generationStatus}
            </Badge>
            {briefing.isPartialPeriod ? (
              <Badge variant="warning">Partial Period (Includes Today)</Badge>
            ) : null}
            {briefing.generationStatus === 'COMPLETED' ? (
              <Badge variant={briefing.isSystemFallback ? 'warning' : 'success'}>
                {briefing.isSystemFallback
                  ? 'System-Generated Fallback Summary'
                  : `AI Synthesized (${briefing.model ?? 'Gemini'})`}
              </Badge>
            ) : null}
          </div>

          <h1 className="text-lg font-semibold text-foreground">{briefing.title}</h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="h-3.5 w-3.5" />
              Period: {briefing.periodStartKey} to {briefing.periodEndKey} ({briefing.timezone})
            </span>
            {briefing.generatedAt ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                Generated: {new Date(briefing.generatedAt).toLocaleString()}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {briefing.generationStatus === 'COMPLETED' ? (
            <Button
              type="button"
              size="sm"
              isLoading={isOpeningDiscussion}
              onClick={onDiscuss}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Discuss with AI
            </Button>
          ) : null}
          {briefing.generationStatus === 'FAILED' || briefing.generationStatus === 'CANCELLED' ? (
            <Button type="button" size="sm" isLoading={isRetrying} onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            isLoading={isDeleting}
            onClick={onDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>

      {/* Queued / Generating Status */}
      {isInProgress ? (
        <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary-tint/40 p-4 text-sm text-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <div>
            <p className="font-semibold">
              {briefing.generationStatus === 'QUEUED'
                ? 'Briefing queued for background processing...'
                : 'Collecting authorized analytics snapshot & synthesizing briefing...'}
            </p>
            <p className="text-xs text-muted">
              Status updates automatically. Job ID: {briefing.jobId ?? 'pending'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Failed Status */}
      {briefing.generationStatus === 'FAILED' ? (
        <div className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm">
          <p className="font-semibold text-danger">
            Briefing generation failed {briefing.errorCode ? `(${briefing.errorCode})` : ''}
          </p>
          <p className="mt-1 text-xs text-muted">
            {briefing.errorMessage ?? 'Unable to generate operational briefing for the selected scope.'}
          </p>
        </div>
      ) : null}

      {/* Executive Summary */}
      {structured ? (
        <>
          <div className="rounded-xl border border-border bg-surface-subtle/50 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Executive Summary
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">
              {structured.executiveSummary}
            </p>
          </div>

          {/* Authoritative Backend KPIs */}
          <div>
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
              Key Performance Indicators
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {structured.keyMetrics.map((kpi) => (
                <KpiMetricCard key={kpi.key} kpi={kpi} />
              ))}
            </div>
          </div>

          {/* Period Comparisons */}
          {structured.periodComparison.length > 0 ? (
            <div>
              <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
                Period-over-Period Comparison
              </h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {structured.periodComparison.map((comp, idx) => (
                  <div
                    key={`${comp.label}-${idx}`}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border bg-surface p-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground">{comp.label}</p>
                      <p className="mt-0.5 text-xs text-muted">{comp.summary}</p>
                    </div>
                    <DirectionIcon direction={comp.direction} />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Team / Org Comparison Chart when snapshot includes comparison series */}
          {chartData.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="mb-3 flex items-center gap-2">
                <FileBarChart2 className="h-4 w-4 text-primary" />
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Performance Breakdown
                </h2>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="name" tick={CHART_AXIS_TICK} />
                    <YAxis domain={[0, 100]} tick={CHART_AXIS_TICK} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="attendanceRate" name="Attendance %" fill={CHART_COLORS.primary} radius={[4, 4, 0, 0]} />
                    <Bar
                      dataKey="assignmentCompletionRate"
                      name="Assignment Completion %"
                      fill={CHART_COLORS.secondary}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : null}

          {/* Observations, Attention Required, Follow-ups */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <BulletSection
              title="Positive Observations"
              items={structured.positiveObservations}
              icon={<CheckCircle2 className="h-4 w-4 text-success" />}
              emptyLabel="No positive threshold milestones in this period."
            />
            <BulletSection
              title="Areas Requiring Attention"
              items={structured.attentionRequired}
              icon={<AlertTriangle className="h-4 w-4 text-warning" />}
              emptyLabel="No immediate operational bottlenecks flagged."
            />
            <BulletSection
              title="Suggested Follow-Ups"
              items={structured.suggestedFollowUps}
              icon={<Sparkles className="h-4 w-4 text-primary" />}
              emptyLabel="Continue routine operational monitoring."
            />
          </div>

          {/* Data Sources & Limitations Footer */}
          <div className="rounded-xl border border-border bg-surface-subtle/40 p-3.5 text-xs space-y-2">
            {briefing.dataSources && briefing.dataSources.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-foreground">Data Sources:</span>
                {briefing.dataSources.map((src, i) => (
                  <Badge key={`${src.tool}-${i}`} variant="outline" className="text-[10px]">
                    {src.serviceMethod}
                  </Badge>
                ))}
              </div>
            ) : null}

            {briefing.limitations && briefing.limitations.length > 0 ? (
              <div>
                <p className="font-semibold text-foreground">Limitations & Notes:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                  {briefing.limitations.map((lim, i) => (
                    <li key={i}>{lim}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

function KpiMetricCard({ kpi }: { kpi: AIBriefingKpiMetric }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted">{kpi.label}</p>
        <DirectionIcon direction={kpi.direction} />
      </div>
      <p className="mt-1.5 text-xl font-semibold text-foreground">{kpi.formattedValue}</p>
      <p className="mt-1 text-[11px] text-muted">
        {kpi.dataAvailability === 'zero_records'
          ? 'Zero records in period'
          : kpi.previousValue === null
            ? 'No prior-period baseline'
            : kpi.comparisonMode === 'percentage_points'
              ? `Prior: ${kpi.previousValue}% (${kpi.delta !== null && kpi.delta >= 0 ? '+' : ''}${kpi.delta} pp)`
              : kpi.deltaPercent !== null
                ? `Prior: ${kpi.previousValue} (${kpi.deltaPercent >= 0 ? '+' : ''}${kpi.deltaPercent}%)`
                : `Prior: ${kpi.previousValue}`}
      </p>
    </div>
  );
}

function DirectionIcon({ direction }: { direction: 'up' | 'down' | 'flat' | 'na' }) {
  if (direction === 'up') return <ArrowUpRight className="h-4 w-4 text-success shrink-0" />;
  if (direction === 'down') return <ArrowDownRight className="h-4 w-4 text-danger shrink-0" />;
  return <Minus className="h-4 w-4 text-muted shrink-0" />;
}

function BulletSection({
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
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">{title}</h3>
      </div>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-muted">{emptyLabel}</p>
      ) : (
        <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs text-foreground">
          {items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
