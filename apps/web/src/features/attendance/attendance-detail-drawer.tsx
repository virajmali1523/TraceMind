'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Clock, FileText, MapPin, ShieldCheck, Users } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/dialog';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { getInitials } from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type AttendanceRecord, operationsService } from '@/services/operations.service';
import {
  formatAttendanceDateKey,
  formatAttendanceRoleLabel,
  formatAttendanceStatusLabel,
  formatPunchTime,
  formatShiftDurationDisplay,
  hasValidCoordinatePair,
  isIncompletePunchOut,
  resolveEmployeeTeams,
} from './attendance-helpers';
import { AttendanceLocationMap } from './attendance-location-map';

export function AttendanceDetailDrawer({
  attendanceId,
  summaryRow,
  onClose,
}: {
  attendanceId: string | null;
  summaryRow?: AttendanceRecord | null;
  onClose: () => void;
}) {
  const { user } = useAuth();

  const detailQuery = useQuery({
    queryKey: ['attendance-detail', user?.id, user?.organizationId, attendanceId],
    queryFn: () => operationsService.getAttendanceDetail(attendanceId!),
    enabled: Boolean(user && attendanceId),
  });

  const detail = detailQuery.data;
  const display = detail ?? summaryRow ?? null;
  const tz = detail?.organization?.timezone ?? user?.organization?.timezone ?? 'UTC';
  const roleCode = display?.user.role?.systemRole;

  return (
    <Modal
      open={Boolean(attendanceId)}
      onClose={onClose}
      variant="drawer"
      title={
        display
          ? `${display.user.firstName} ${display.user.lastName}`
          : 'Attendance Details'
      }
      description={
        display
          ? `${formatAttendanceDateKey(display.attendanceDate)} · ${formatAttendanceRoleLabel(roleCode)}`
          : 'Authoritative attendance telemetry & coordinates'
      }
    >
      {detailQuery.isLoading ? (
        <DetailDrawerSkeleton showMap sections={3} />
      ) : detailQuery.isError ? (
        <InlineErrorBanner
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Unable to load attendance record details.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : detail ? (
        <div className="space-y-5">
          {/* Employee Overview */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/40 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary">
                {getInitials([detail.user.firstName, detail.user.lastName])}
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-foreground">
                  {detail.user.firstName} {detail.user.lastName}
                </h3>
                <p className="truncate text-xs text-muted">
                  {[detail.user.employeeCode, detail.user.email].filter(Boolean).join(' · ')}
                </p>
                {detail.user.jobTitle ? (
                  <p className="mt-0.5 text-xs text-muted">{detail.user.jobTitle}</p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={detail.user.role?.systemRole === SystemRole.TEAM_LEADER ? 'default' : 'outline'}>
                {formatAttendanceRoleLabel(detail.user.role?.systemRole)}
              </Badge>
              <StatusBadge
                status={detail.status}
                label={formatAttendanceStatusLabel(detail.status)}
              />
              {isIncompletePunchOut(detail) ? (
                <StatusBadge status="INCOMPLETE" label="Incomplete Punch-Out" />
              ) : null}
            </div>
          </div>

          {/* Shift Timing & Duration */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Shift Timing & Duration ({tz})
            </h4>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Attendance Date</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                  <CalendarClock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  {formatAttendanceDateKey(detail.attendanceDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Recorded Duration</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                  {detail.totalMinutes !== null && detail.totalMinutes !== undefined
                    ? formatShiftDurationDisplay(detail.totalMinutes)
                    : isIncompletePunchOut(detail)
                      ? 'Pending punch-out'
                      : 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Punch In</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                  {detail.punchInAt ? formatPunchTime(detail.punchInAt, tz, true) : 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Punch Out</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                  {detail.punchOutAt
                    ? formatPunchTime(detail.punchOutAt, tz, true)
                    : isIncompletePunchOut(detail)
                      ? 'Incomplete / Still open'
                      : 'Not recorded'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Team Context</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 text-foreground">
                  <Users className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  {resolveEmployeeTeams(detail.user) || 'Unassigned'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Location Telemetry & Dual Markers */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Punch Locations & Accuracy
            </h4>
            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
                <p className="font-semibold uppercase tracking-wide text-muted">Punch-In Point</p>
                {hasValidCoordinatePair(detail.punchInLat, detail.punchInLng) ? (
                  <>
                    <p className="mt-1 font-mono text-foreground">
                      {detail.punchInLat!.toFixed(5)}, {detail.punchInLng!.toFixed(5)}
                    </p>
                    <p className="mt-0.5 text-muted">
                      {detail.punchInAccuracyM != null
                        ? `Accuracy: ±${Math.round(detail.punchInAccuracyM)}m`
                        : 'Accuracy metadata unavailable'}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-muted">Location Not Recorded</p>
                )}
              </div>

              <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
                <p className="font-semibold uppercase tracking-wide text-muted">Punch-Out Point</p>
                {hasValidCoordinatePair(detail.punchOutLat, detail.punchOutLng) ? (
                  <>
                    <p className="mt-1 font-mono text-foreground">
                      {detail.punchOutLat!.toFixed(5)}, {detail.punchOutLng!.toFixed(5)}
                    </p>
                    <p className="mt-0.5 text-muted">
                      {detail.punchOutAccuracyM != null
                        ? `Accuracy: ±${Math.round(detail.punchOutAccuracyM)}m`
                        : 'Accuracy metadata unavailable'}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-muted">
                    {isIncompletePunchOut(detail) ? 'Shift still open' : 'Location Not Recorded'}
                  </p>
                )}
              </div>
            </div>

            <AttendanceLocationMap
              punchIn={
                hasValidCoordinatePair(detail.punchInLat, detail.punchInLng)
                  ? {
                      lat: detail.punchInLat!,
                      lng: detail.punchInLng!,
                      accuracyM: detail.punchInAccuracyM,
                      timeLabel: formatPunchTime(detail.punchInAt, tz),
                    }
                  : null
              }
              punchOut={
                hasValidCoordinatePair(detail.punchOutLat, detail.punchOutLng)
                  ? {
                      lat: detail.punchOutLat!,
                      lng: detail.punchOutLng!,
                      accuracyM: detail.punchOutAccuracyM,
                      timeLabel: formatPunchTime(detail.punchOutAt, tz),
                    }
                  : null
              }
            />
          </section>

          {/* Notes & Audit Metadata */}
          <section className="space-y-2 rounded-xl border border-border bg-surface p-4 text-xs">
            <h4 className="flex items-center gap-2 font-semibold uppercase tracking-wide text-muted">
              <FileText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Notes & Record Metadata
            </h4>
            <p className="whitespace-pre-wrap text-sm text-foreground">
              {detail.notes?.trim() || 'No attendance notes recorded.'}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                Server-authoritative clock ({tz})
              </span>
              <span className="font-mono">{detail.id}</span>
            </div>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
