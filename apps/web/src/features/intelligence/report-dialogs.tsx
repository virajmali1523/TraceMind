'use client';

import * as React from 'react';
import { CalendarClock, Loader2, Trash2 } from 'lucide-react';
import type {
  AIBriefingScopeType,
  IntelligenceReportFormat,
  IntelligenceReportScheduleRecord,
  IntelligenceReportSummaryRecord,
  IntelligenceReportType,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ListSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import {
  getReportScopeLabel,
  REPORT_FORMATS,
  REPORT_TEMPLATE_OPTIONS,
  SCHEDULE_FREQUENCY_OPTIONS,
} from './reports-helpers';

export function DeleteReportConfirmModal({
  report,
  isPending,
  onClose,
  onConfirm,
}: {
  report: IntelligenceReportSummaryRecord | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!report) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title="Delete Intelligence Report"
      description="This action permanently removes the report from active history and deletes its exported PDF, XLSX, and CSV artifacts from storage."
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-lg border border-border bg-surface-subtle/50 p-3 space-y-1">
          <p className="font-semibold text-foreground">{report.title}</p>
          <p className="text-[11px] text-muted">
            Scope: {getReportScopeLabel(report)} · Artifacts:{' '}
            {report.files.length > 0 ? report.files.length : 0} file(s)
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            disabled={isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="danger"
            className="min-h-9"
            isLoading={isPending}
            disabled={isPending}
            onClick={onConfirm}
            data-testid="confirm-delete-report-btn"
          >
            Delete Report
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Monday' },
  { value: '2', label: 'Tuesday' },
  { value: '3', label: 'Wednesday' },
  { value: '4', label: 'Thursday' },
  { value: '5', label: 'Friday' },
  { value: '6', label: 'Saturday' },
  { value: '7', label: 'Sunday' },
];

export function ReportSchedulesModal({
  open,
  onClose,
  schedules,
  isLoading,
  isError,
  onRetryLoad,
  canSelectOrganizationScope,
  teamOptions,
  defaultTimezone,
  onCreateSchedule,
  isCreating,
  onToggleSchedule,
  onDeleteSchedule,
  togglingScheduleId,
  deletingScheduleId,
}: {
  open: boolean;
  onClose: () => void;
  schedules: IntelligenceReportScheduleRecord[];
  isLoading: boolean;
  isError: boolean;
  onRetryLoad: () => void;
  canSelectOrganizationScope: boolean;
  teamOptions: Array<{ id: string; name: string }>;
  defaultTimezone: string;
  onCreateSchedule: (input: {
    reportType: IntelligenceReportType;
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    scopeType?: AIBriefingScopeType;
    teamId?: string;
    formats: IntelligenceReportFormat[];
    scheduledLocalTime: string;
    scheduledWeekday?: number;
    scheduledMonthDay?: number;
  }) => void;
  isCreating: boolean;
  onToggleSchedule: (schedule: IntelligenceReportScheduleRecord) => void;
  onDeleteSchedule: (scheduleId: string) => void;
  togglingScheduleId: string | null;
  deletingScheduleId: string | null;
}) {
  const [reportType, setReportType] = React.useState<IntelligenceReportType>('EXECUTIVE_PERFORMANCE');
  const [frequency, setFrequency] = React.useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('WEEKLY');
  const [teamId, setTeamId] = React.useState<string>('');
  const [localTime, setLocalTime] = React.useState('08:00');
  const [weekday, setWeekday] = React.useState('1');
  const [monthDay, setMonthDay] = React.useState('1');
  const [formats, setFormats] = React.useState<IntelligenceReportFormat[]>(['PDF']);

  const scheduleTeamOptions = React.useMemo(() => {
    const base = canSelectOrganizationScope
      ? [{ value: '', label: 'Entire Organization' }]
      : teamOptions.length > 1
        ? [{ value: '', label: 'All My Assigned Teams' }]
        : [];
    return [
      ...base,
      ...teamOptions.map((t) => ({ value: t.id, label: `Team: ${t.name}` })),
    ];
  }, [canSelectOrganizationScope, teamOptions]);

  const effectiveTeamId =
    !canSelectOrganizationScope && !teamId && teamOptions.length === 1
      ? teamOptions[0]!.id
      : teamId;

  const toggleFormat = (fmt: IntelligenceReportFormat) => {
    setFormats((prev) =>
      prev.includes(fmt)
        ? prev.length > 1
          ? prev.filter((item) => item !== fmt)
          : prev
        : [...prev, fmt],
    );
  };

  const handleCreate = () => {
    const resolvedScope: AIBriefingScopeType =
      effectiveTeamId || !canSelectOrganizationScope ? 'TEAM' : 'ORGANIZATION';
    onCreateSchedule({
      reportType,
      frequency,
      scopeType: resolvedScope,
      ...(effectiveTeamId ? { teamId: effectiveTeamId } : {}),
      formats,
      scheduledLocalTime: localTime || '08:00',
      ...(frequency === 'WEEKLY' ? { scheduledWeekday: Number(weekday) || 1 } : {}),
      ...(frequency === 'MONTHLY'
        ? { scheduledMonthDay: Math.min(28, Math.max(1, Number(monthDay) || 1)) }
        : {}),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Recurring Report Schedules"
      description={`New recurring schedules are created paused by default (${defaultTimezone}) until explicitly enabled.`}
      panelClassName="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-surface-subtle/35 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">Create Schedule Rule</p>
            <span className="text-[11px] text-muted">Paused by default</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label htmlFor="sched-report-type" className="mb-1 block text-[11px] text-muted">
                Template
              </Label>
              <Select
                id="sched-report-type"
                value={reportType}
                onChange={(val) => setReportType(val as IntelligenceReportType)}
                options={REPORT_TEMPLATE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                aria-label="Schedule template"
              />
            </div>

            <div>
              <Label htmlFor="sched-frequency" className="mb-1 block text-[11px] text-muted">
                Cadence
              </Label>
              <Select
                id="sched-frequency"
                value={frequency}
                onChange={(val) => setFrequency(val as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                options={SCHEDULE_FREQUENCY_OPTIONS}
                aria-label="Schedule frequency"
              />
            </div>

            <div>
              <Label htmlFor="sched-scope-team" className="mb-1 block text-[11px] text-muted">
                Scope
              </Label>
              <Select
                id="sched-scope-team"
                value={effectiveTeamId}
                onChange={setTeamId}
                options={
                  scheduleTeamOptions.length > 0
                    ? scheduleTeamOptions
                    : [{ value: '', label: 'Authorized Scope' }]
                }
                aria-label="Schedule team scope"
              />
            </div>

            <div>
              <Label htmlFor="sched-time" className="mb-1 block text-[11px] text-muted">
                Local Time
              </Label>
              <Input
                id="sched-time"
                type="time"
                value={localTime}
                onChange={(e) => setLocalTime(e.target.value)}
                className="min-h-9"
              />
            </div>

            {frequency === 'WEEKLY' ? (
              <div>
                <Label htmlFor="sched-weekday" className="mb-1 block text-[11px] text-muted">
                  Day of Week
                </Label>
                <Select
                  id="sched-weekday"
                  value={weekday}
                  onChange={setWeekday}
                  options={WEEKDAY_OPTIONS}
                  aria-label="Schedule day of week"
                />
              </div>
            ) : null}

            {frequency === 'MONTHLY' ? (
              <div>
                <Label htmlFor="sched-monthday" className="mb-1 block text-[11px] text-muted">
                  Day of Month (1–28)
                </Label>
                <Input
                  id="sched-monthday"
                  type="number"
                  min={1}
                  max={28}
                  value={monthDay}
                  onChange={(e) => setMonthDay(e.target.value)}
                  className="min-h-9"
                />
              </div>
            ) : null}

            <div>
              <span className="mb-1 block text-[11px] font-medium text-muted">Formats</span>
              <div className="flex flex-wrap gap-1.5">
                {REPORT_FORMATS.map((fmt) => {
                  const selected = formats.includes(fmt);
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => toggleFormat(fmt)}
                      aria-pressed={selected}
                      className={`min-h-9 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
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
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="min-h-9"
              isLoading={isCreating}
              disabled={isCreating}
              onClick={handleCreate}
            >
              Add Schedule (Paused)
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">Existing Schedules</p>
          {isLoading ? (
            <ListSkeleton rows={2} compact label="Loading report schedules" />
          ) : isError ? (
            <ErrorState
              title="Unable to load schedules"
              description="Refresh to fetch existing report schedule definitions."
              onRetry={onRetryLoad}
            />
          ) : schedules.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted">
              No automated report schedules configured for your account yet.
            </p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
              {schedules.map((sched) => (
                <div
                  key={sched.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">{sched.reportType}</span>
                      <Badge variant="outline">{sched.frequency}</Badge>
                      <Badge variant={sched.enabled ? 'success' : 'neutral'}>
                        {sched.enabled ? 'Enabled' : 'Paused'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted">
                      Scope: {sched.teamName ?? sched.organizationName ?? 'Organization'} · Time:{' '}
                      {sched.scheduledLocalTime} ({sched.timezone}) · Formats:{' '}
                      {sched.formats.join(', ')}
                    </p>
                    {sched.nextRunAt ? (
                      <p className="inline-flex items-center gap-1 text-[11px] text-muted">
                        <CalendarClock className="h-3 w-3" aria-hidden="true" />
                        Next run: {sched.nextRunAt.slice(0, 16).replace('T', ' ')} UTC
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-9"
                      disabled={togglingScheduleId === sched.id}
                      onClick={() => onToggleSchedule(sched)}
                    >
                      {togglingScheduleId === sched.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : null}
                      {sched.enabled ? 'Pause' : 'Enable'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-9 border-danger/40 text-danger-text hover:bg-danger-soft/40"
                      disabled={deletingScheduleId === sched.id}
                      onClick={() => onDeleteSchedule(sched.id)}
                      aria-label={`Delete schedule for ${sched.reportType}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
