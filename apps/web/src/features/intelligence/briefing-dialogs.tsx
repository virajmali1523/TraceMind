'use client';

import * as React from 'react';
import { CalendarClock, Pencil, Sparkles, Trash2 } from 'lucide-react';
import {
  AIBriefingRecord,
  AIBriefingScheduleRecord,
  AIBriefingScopeType,
  AIBriefingType,
  SystemRole,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { BriefingScheduleSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import {
  BRIEFING_WEEKDAYS,
  computeResolvedPeriodPreview,
  formatBriefingScheduleSummary,
  formatScheduleLastStatusLabel,
} from './briefings-helpers';

export interface TeamOptionItem {
  id: string;
  name: string;
}

export function GenerateBriefingModal({
  open,
  onClose,
  userRole,
  orgTimezone,
  teams,
  isPending,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  userRole: SystemRole;
  orgTimezone: string;
  teams: TeamOptionItem[];
  isPending: boolean;
  onSubmit: (payload: {
    briefingType: AIBriefingType;
    scopeType: AIBriefingScopeType;
    teamId?: string;
    startDate?: string;
    endDate?: string;
    forceRegenerate: boolean;
  }) => void;
}) {
  const isOrgAdmin = userRole === SystemRole.ORGANIZATION_ADMIN;
  const [genType, setGenType] = React.useState<AIBriefingType>('DAILY');
  const [genScopeType, setGenScopeType] = React.useState<AIBriefingScopeType>(
    isOrgAdmin ? 'ORGANIZATION' : 'TEAM',
  );
  const [genTeamId, setGenTeamId] = React.useState(!isOrgAdmin && teams.length === 1 ? (teams[0]?.id ?? '') : '');
  const [genStartDate, setGenStartDate] = React.useState('');
  const [genEndDate, setGenEndDate] = React.useState('');
  const [genForce, setGenForce] = React.useState(false);

  const scopeOptions = React.useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = [];
    if (isOrgAdmin) {
      opts.push({ value: 'ORGANIZATION', label: 'Organization Scope' });
    }
    opts.push({ value: 'TEAM', label: 'Team Scope' });
    return opts;
  }, [isOrgAdmin]);

  const teamOptions = React.useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = isOrgAdmin
      ? [{ value: '', label: 'Select team...' }]
      : [{ value: '', label: 'All my assigned teams' }];
    return [
      ...base,
      ...teams.map((t) => ({ value: t.id, label: t.name })),
    ];
  }, [isOrgAdmin, teams]);

  const resolvedPreview = React.useMemo(
    () =>
      computeResolvedPeriodPreview({
        briefingType: genType,
        timezone: orgTimezone,
        startDate: genStartDate,
        endDate: genEndDate,
      }),
    [genType, orgTimezone, genStartDate, genEndDate],
  );

  const missingTeamSelection = isOrgAdmin && genScopeType === 'TEAM' && !genTeamId;
  const submitDisabled =
    isPending || !resolvedPreview.valid || missingTeamSelection;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate Operational Briefing"
      description="Synthesizes grounded metrics from authorized TraceMind analytics asynchronously via BullMQ."
    >
      <div className="space-y-4 text-xs">
        <div>
          <span className="mb-1.5 block font-medium text-foreground">Reporting Cadence</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setGenType(t)}
                className={`min-h-9 rounded-lg border px-2 py-2 text-center font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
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
              ? 'Previous completed operational day in organization timezone.'
              : genType === 'WEEKLY'
                ? 'Previous completed Monday–Sunday reporting week.'
                : genType === 'MONTHLY'
                  ? 'Previous completed calendar month.'
                  : 'Validated custom reporting date window (max 366 days).'}
          </p>
        </div>

        {genType === 'CUSTOM' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="briefing-gen-start-date">Start Date</Label>
              <Input
                id="briefing-gen-start-date"
                type="date"
                value={genStartDate}
                onChange={(e) => setGenStartDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="briefing-gen-end-date">End Date</Label>
              <Input
                id="briefing-gen-end-date"
                type="date"
                value={genEndDate}
                onChange={(e) => setGenEndDate(e.target.value)}
              />
            </div>
          </div>
        ) : null}

        {resolvedPreview.valid ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-subtle/50 px-3 py-2 text-[11px] text-foreground">
            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="tabular-nums">
              Resolved Window: <strong>{resolvedPreview.startDateKey}</strong> to{' '}
              <strong>{resolvedPreview.endDateKey}</strong> ({resolvedPreview.timezone})
              {resolvedPreview.isPartialPeriod ? ' · Partial period (includes today)' : ''}
            </span>
          </div>
        ) : resolvedPreview.error ? (
          <InlineErrorBanner message={resolvedPreview.error} />
        ) : null}

        <Select
          id="briefing-gen-scope"
          label="Authorized Scope"
          value={genScopeType}
          onChange={(val) => {
            const next = val as AIBriefingScopeType;
            setGenScopeType(next);
            if (next === 'ORGANIZATION') setGenTeamId('');
          }}
          options={scopeOptions}
        />

        {genScopeType === 'TEAM' ? (
          <Select
            id="briefing-gen-team"
            label="Team"
            value={genTeamId}
            onChange={setGenTeamId}
            options={teamOptions}
            hint={
              missingTeamSelection
                ? 'Choose the team to include in this briefing snapshot.'
                : undefined
            }
          />
        ) : null}

        <label className="flex items-start gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={genForce}
            onChange={(e) => setGenForce(e.target.checked)}
            className="mt-0.5 rounded border-border text-primary focus:ring-primary"
          />
          <span>
            Force fresh generation (bypass completed period cache reuse; otherwise an equivalent
            completed briefing is returned immediately without spending new AI tokens).
          </span>
        </label>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-h-9"
            isLoading={isPending}
            disabled={submitDisabled}
            onClick={() =>
              onSubmit({
                briefingType: genType,
                scopeType: genScopeType,
                ...(genTeamId ? { teamId: genTeamId } : {}),
                ...(genType === 'CUSTOM'
                  ? { startDate: genStartDate, endDate: genEndDate }
                  : {}),
                forceRegenerate: genForce,
              })
            }
            data-testid="submit-generate-briefing-btn"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate Briefing
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function DeleteBriefingDialog({
  briefing,
  onClose,
  isDeleting,
  onConfirm,
}: {
  briefing: AIBriefingRecord | null;
  onClose: () => void;
  isDeleting: boolean;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={Boolean(briefing)}
      onClose={onClose}
      title="Delete Operational Briefing"
      description="Soft-deletes this briefing from workspace history."
    >
      <div className="space-y-4 text-xs text-foreground">
        <p>
          Are you sure you want to delete <strong>{briefing?.title}</strong>? Soft-deleted briefings
          are removed from active history while preserving compliance audit records, and cannot be
          restored from the web UI.
        </p>
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="min-h-9"
            isLoading={isDeleting}
            onClick={onConfirm}
            data-testid="confirm-delete-briefing-btn"
          >
            Delete Briefing
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function BriefingSchedulesModal({
  open,
  onClose,
  userRole,
  orgTimezone,
  teams,
  schedules,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onCreate,
  isCreating,
  onUpdate,
  isUpdating,
  onDelete,
  isDeletingId,
}: {
  open: boolean;
  onClose: () => void;
  userRole: SystemRole;
  orgTimezone: string;
  teams: TeamOptionItem[];
  schedules: AIBriefingScheduleRecord[];
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onCreate: (input: {
    briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    scopeType: AIBriefingScopeType;
    teamId?: string;
    scheduledLocalTime: string;
    scheduledWeekday?: number;
    scheduledMonthDay?: number;
    enabled: boolean;
  }) => void;
  isCreating: boolean;
  onUpdate: (
    id: string,
    input: {
      scheduledLocalTime?: string;
      scheduledWeekday?: number;
      scheduledMonthDay?: number;
      enabled?: boolean;
    },
  ) => void;
  isUpdating: boolean;
  onDelete: (id: string) => void;
  isDeletingId: string | null;
}) {
  const isOrgAdmin = userRole === SystemRole.ORGANIZATION_ADMIN;
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [schedType, setSchedType] = React.useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [schedScopeType, setSchedScopeType] = React.useState<AIBriefingScopeType>(
    isOrgAdmin ? 'ORGANIZATION' : 'TEAM',
  );
  const [schedTeamId, setSchedTeamId] = React.useState(!isOrgAdmin && teams.length === 1 ? (teams[0]?.id ?? '') : '');
  const [schedTime, setSchedTime] = React.useState('07:00');
  const [schedWeekday, setSchedWeekday] = React.useState('1');
  const [schedMonthDay, setSchedMonthDay] = React.useState('1');
  const [schedEnabled, setSchedEnabled] = React.useState(false);

  const resetForm = React.useCallback(() => {
    setEditingId(null);
    setSchedType('DAILY');
    setSchedScopeType(isOrgAdmin ? 'ORGANIZATION' : 'TEAM');
    setSchedTeamId(!isOrgAdmin && teams.length === 1 ? (teams[0]?.id ?? '') : '');
    setSchedTime('07:00');
    setSchedWeekday('1');
    setSchedMonthDay('1');
    setSchedEnabled(false);
  }, [isOrgAdmin, teams]);

  const startEditing = (sch: AIBriefingScheduleRecord) => {
    setEditingId(sch.id);
    setSchedType(sch.briefingType);
    setSchedScopeType(sch.scopeType);
    setSchedTeamId(sch.teamId ?? '');
    setSchedTime(sch.scheduledLocalTime);
    setSchedWeekday(String(sch.scheduledWeekday ?? 1));
    setSchedMonthDay(String(sch.scheduledMonthDay ?? 1));
    setSchedEnabled(sch.enabled);
  };

  const scopeOptions = React.useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = [];
    if (isOrgAdmin) opts.push({ value: 'ORGANIZATION', label: 'Organization Scope' });
    opts.push({ value: 'TEAM', label: 'Team Scope' });
    return opts;
  }, [isOrgAdmin]);

  const teamOptions = React.useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = isOrgAdmin
      ? [{ value: '', label: 'Select team...' }]
      : [{ value: '', label: 'All my assigned teams' }];
    return [...base, ...teams.map((t) => ({ value: t.id, label: t.name }))];
  }, [isOrgAdmin, teams]);

  const monthDayNum = Number(schedMonthDay);
  const validMonthDay =
    schedType !== 'MONTHLY' || (Number.isInteger(monthDayNum) && monthDayNum >= 1 && monthDayNum <= 28);
  const missingTeam = !editingId && isOrgAdmin && schedScopeType === 'TEAM' && !schedTeamId;
  const summaryText = formatBriefingScheduleSummary({
    briefingType: schedType,
    scheduledLocalTime: schedTime,
    scheduledWeekday: Number(schedWeekday),
    scheduledMonthDay: Number(schedMonthDay),
    timezone: orgTimezone,
  });

  const handleSave = () => {
    if (!validMonthDay || missingTeam) return;
    if (editingId) {
      onUpdate(editingId, {
        scheduledLocalTime: schedTime,
        ...(schedType === 'WEEKLY' ? { scheduledWeekday: Number(schedWeekday) } : {}),
        ...(schedType === 'MONTHLY' ? { scheduledMonthDay: Number(schedMonthDay) } : {}),
        enabled: schedEnabled,
      });
      resetForm();
      return;
    }

    onCreate({
      briefingType: schedType,
      scopeType: schedScopeType,
      ...(schedTeamId ? { teamId: schedTeamId } : {}),
      scheduledLocalTime: schedTime,
      ...(schedType === 'WEEKLY' ? { scheduledWeekday: Number(schedWeekday) } : {}),
      ...(schedType === 'MONTHLY' ? { scheduledMonthDay: Number(schedMonthDay) } : {}),
      enabled: schedEnabled,
    });
    resetForm();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Automated Briefing Schedules"
      description="Configure asynchronous recurring briefings evaluated on a 60s server scheduler in your organization timezone. Newly created schedules start paused by default."
    >
      <div className="space-y-4 text-xs">
        <div className="space-y-3 rounded-xl border border-border bg-surface-subtle/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-foreground">
              {editingId ? 'Edit Schedule Configuration' : 'Create Automated Schedule'}
            </h3>
            {editingId ? (
              <Button type="button" size="sm" variant="ghost" onClick={resetForm}>
                Cancel Edit
              </Button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Select
              id="briefing-sched-frequency"
              label="Frequency"
              value={schedType}
              disabled={Boolean(editingId)}
              onChange={(val) => setSchedType(val as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
              options={[
                { value: 'DAILY', label: 'Daily' },
                { value: 'WEEKLY', label: 'Weekly' },
                { value: 'MONTHLY', label: 'Monthly' },
              ]}
            />
            <div>
              <Label htmlFor="briefing-sched-time">Run Time ({orgTimezone})</Label>
              <Input
                id="briefing-sched-time"
                type="time"
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
              />
            </div>
          </div>

          {schedType === 'WEEKLY' ? (
            <Select
              id="briefing-sched-weekday"
              label="Day of Week"
              value={schedWeekday}
              onChange={setSchedWeekday}
              options={BRIEFING_WEEKDAYS.map((w) => ({ value: w.value, label: w.label }))}
            />
          ) : null}

          {schedType === 'MONTHLY' ? (
            <div>
              <Label htmlFor="briefing-sched-monthday">Day of Month (1–28)</Label>
              <Input
                id="briefing-sched-monthday"
                type="number"
                min={1}
                max={28}
                value={schedMonthDay}
                onChange={(e) => setSchedMonthDay(e.target.value)}
                error={!validMonthDay}
              />
              {!validMonthDay ? (
                <p className="mt-1 text-[11px] text-danger-text">
                  Choose a day between 1 and 28.
                </p>
              ) : null}
            </div>
          ) : null}

          {!editingId ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Select
                id="briefing-sched-scope"
                label="Authorized Scope"
                value={schedScopeType}
                onChange={(val) => {
                  const next = val as AIBriefingScopeType;
                  setSchedScopeType(next);
                  if (next === 'ORGANIZATION') setSchedTeamId('');
                }}
                options={scopeOptions}
              />
              {schedScopeType === 'TEAM' ? (
                <Select
                  id="briefing-sched-team"
                  label="Team"
                  value={schedTeamId}
                  onChange={setSchedTeamId}
                  options={teamOptions}
                />
              ) : (
                <div className="flex flex-col justify-end pb-1">
                  <span className="text-[11px] font-medium text-muted">
                    Execution Timezone: {orgTimezone}
                  </span>
                </div>
              )}
            </div>
          ) : null}

          <p className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] text-muted">
            {summaryText}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-2 text-foreground">
              <input
                type="checkbox"
                checked={schedEnabled}
                onChange={(e) => setSchedEnabled(e.target.checked)}
                className="rounded border-border text-primary focus:ring-primary"
              />
              <span>Enable schedule immediately</span>
            </label>
            <Button
              type="button"
              size="sm"
              className="min-h-9"
              disabled={!validMonthDay || missingTeam || isCreating || isUpdating}
              isLoading={isCreating || isUpdating}
              onClick={handleSave}
              data-testid="save-briefing-schedule-btn"
            >
              {editingId ? 'Update Schedule' : 'Save Schedule'}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="font-semibold text-foreground">Your Configured Schedules</h3>
          {isLoading ? (
            <BriefingScheduleSkeleton rows={3} />
          ) : isError ? (
            <InlineErrorBanner
              message={errorMessage ?? 'Unable to load briefing schedules.'}
              onRetry={onRetry}
            />
          ) : schedules.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted">
              No automated briefing schedules configured for your account yet.
            </p>
          ) : (
            schedules.map((sch) => (
              <div
                key={sch.id}
                className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">
                      {sch.briefingType}
                    </Badge>
                    <Badge variant={sch.enabled ? 'success' : 'neutral'} className="text-[10px]">
                      {sch.enabled ? 'Enabled' : 'Paused'}
                    </Badge>
                    <span className="truncate font-medium text-foreground">
                      {sch.teamName ?? sch.organizationName ?? sch.scopeType}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted">
                    {formatBriefingScheduleSummary(sch)}
                    {sch.nextRunAt
                      ? ` · Next: ${new Date(sch.nextRunAt).toLocaleString()}`
                      : ' · Next run paused'}
                  </p>
                  <p className="text-[10px] text-muted">
                    Last run: {formatScheduleLastStatusLabel(sch)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => startEditing(sch)}
                    aria-label={`Edit schedule ${sch.briefingType}`}
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={isUpdating}
                    onClick={() => onUpdate(sch.id, { enabled: !sch.enabled })}
                  >
                    {sch.enabled ? 'Pause' : 'Enable'}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    disabled={isDeletingId === sch.id}
                    aria-label="Delete schedule"
                    onClick={() => onDelete(sch.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-danger-text" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
