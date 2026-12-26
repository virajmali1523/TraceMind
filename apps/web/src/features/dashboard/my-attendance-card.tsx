'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { AttendanceStatus } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MyAttendanceCardSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { useBrowserGeolocation } from '@/hooks/use-browser-geolocation';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService } from '@/services/operations.service';

const STATUS_BADGE_MAP: Record<AttendanceStatus, 'success' | 'warning' | 'danger' | 'secondary'> = {
  [AttendanceStatus.PRESENT]: 'success',
  [AttendanceStatus.LATE]: 'warning',
  [AttendanceStatus.ABSENT]: 'danger',
  [AttendanceStatus.HALF_DAY]: 'secondary',
};

function formatShiftDuration(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function formatTimeInTimezone(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    });
  } catch {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

export function MyAttendanceCard({ showHistoryLink = true }: { showHistoryLink?: boolean }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const inFlightRef = React.useRef(false);
  const geolocation = useBrowserGeolocation({ timeoutMs: 12_000, enableHighAccuracy: true });
  const [actionType, setActionType] = React.useState<'in' | 'out' | null>(null);
  const [submissionError, setSubmissionError] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState<number | null>(null);

  React.useEffect(() => {
    const initial = window.setTimeout(() => setNowMs(Date.now()), 0);
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, []);

  const todayQuery = useQuery({
    queryKey: ['attendance', 'my-today', user?.id, user?.organizationId],
    queryFn: () => operationsService.getMyTodayAttendance(),
    enabled: Boolean(user),
  });

  const invalidateAttendanceQueries = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['attendance', 'my-today'] }),
      queryClient.invalidateQueries({ queryKey: ['attendance'] }),
      queryClient.invalidateQueries({ queryKey: ['analytics'] }),
    ]);
  }, [queryClient]);

  const punchInMutation = useMutation({
    mutationFn: operationsService.punchIn,
    onSuccess: async (saved) => {
      await invalidateAttendanceQueries();
      notify({
        tone: 'success',
        title: 'Punched in successfully',
        description: `Shift started (${saved.status}). Browser location recorded.`,
      });
    },
  });

  const punchOutMutation = useMutation({
    mutationFn: operationsService.punchOut,
    onSuccess: async (saved) => {
      await invalidateAttendanceQueries();
      notify({
        tone: 'success',
        title: 'Punched out successfully',
        description: `Recorded ${formatShiftDuration(saved.totalMinutes)} working duration.`,
      });
    },
  });

  const handleAttendanceAction = React.useCallback(
    async (mode: 'in' | 'out') => {
      if (inFlightRef.current || punchInMutation.isPending || punchOutMutation.isPending) {
        return;
      }
      inFlightRef.current = true;
      setActionType(mode);
      setSubmissionError(null);

      try {
        const coords = await geolocation.captureLocation();
        const payload = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          ...(coords.positionTimestamp ? { locationTimestamp: coords.positionTimestamp } : {}),
        };

        if (mode === 'in') {
          await punchInMutation.mutateAsync(payload);
        } else {
          await punchOutMutation.mutateAsync(payload);
        }
      } catch (err) {
        if (err instanceof ApiClientError) {
          setSubmissionError(err.message);
        } else if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
          // Handled explicitly via geolocation.error banner
        } else {
          setSubmissionError('Failed to record attendance. Please verify connectivity and retry.');
        }
      } finally {
        inFlightRef.current = false;
        setActionType(null);
      }
    },
    [geolocation, punchInMutation, punchOutMutation],
  );

  if (todayQuery.isLoading && !todayQuery.data) {
    return <MyAttendanceCardSkeleton />;
  }

  if (todayQuery.isError && !todayQuery.data) {
    const message =
      todayQuery.error instanceof ApiClientError
        ? todayQuery.error.message
        : 'Unable to load your attendance status for today.';
    return (
      <InlineErrorBanner message={message} onRetry={() => void todayQuery.refetch()} />
    );
  }

  const today = todayQuery.data;
  const record = today?.record ?? null;
  const tz = today?.timezone ?? user?.organization?.timezone ?? 'UTC';
  const hasPunchedIn = Boolean(record?.punchInAt);
  const hasPunchedOut = Boolean(record?.punchOutAt);
  const isStateStaleError = Boolean(todayQuery.isError && todayQuery.data);
  const isBusy =
    geolocation.isAcquiring ||
    punchInMutation.isPending ||
    punchOutMutation.isPending ||
    isStateStaleError;

  const statusLabel = record
    ? record.status
    : 'Not Punched In';

  const statusVariant = record
    ? STATUS_BADGE_MAP[record.status]
    : 'outline';

  const openMinutes =
    record?.punchInAt && !record.punchOutAt && nowMs !== null
      ? Math.max(0, Math.round((nowMs - new Date(record.punchInAt).getTime()) / 60_000))
      : null;

  return (
    <Card className="border-border bg-surface">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">My Attendance</CardTitle>
            <Badge variant={statusVariant} data-testid="my-attendance-status-badge">
              {statusLabel}
            </Badge>
            {todayQuery.isFetching ? (
              <span className="inline-flex items-center gap-1 text-xs text-muted">
                <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                Syncing
              </span>
            ) : null}
          </div>
          <CardDescription>
            {today?.dateKey ? `${today.dateKey} (${tz})` : 'Today'} • Browser location required only when punching in or out
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasPunchedIn ? (
            <Button
              type="button"
              size="md"
              disabled={isBusy}
              onClick={() => void handleAttendanceAction('in')}
              data-testid="my-attendance-punch-in"
            >
              {isBusy && actionType === 'in' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {geolocation.isAcquiring ? 'Acquiring location…' : 'Punching In…'}
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Punch In
                </>
              )}
            </Button>
          ) : !hasPunchedOut ? (
            <Button
              type="button"
              size="md"
              disabled={isBusy}
              onClick={() => void handleAttendanceAction('out')}
              data-testid="my-attendance-punch-out"
            >
              {isBusy && actionType === 'out' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {geolocation.isAcquiring ? 'Acquiring location…' : 'Punching Out…'}
                </>
              ) : (
                <>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Punch Out
                </>
              )}
            </Button>
          ) : (
            <Badge variant="success" data-testid="my-attendance-completed-badge">
              Shift Completed
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isStateStaleError ? (
          <InlineErrorBanner
            message="Unable to verify current attendance state from the server. Refresh before punching."
            onRetry={() => void todayQuery.refetch()}
          />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Punch-In Time
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-foreground" data-testid="my-attendance-punch-in-time">
              {formatTimeInTimezone(record?.punchInAt, tz)}
            </p>
            {record?.punchInLat !== null && record?.punchInLat !== undefined ? (
              <p className="mt-0.5 text-[11px] text-muted">
                {record.punchInLat.toFixed(4)}, {record.punchInLng?.toFixed(4)}
                {record.punchInAccuracyM !== null && record.punchInAccuracyM !== undefined
                  ? ` (±${Math.round(record.punchInAccuracyM)}m)`
                  : ''}
              </p>
            ) : null}
          </div>

          <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Punch-Out Time
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-foreground" data-testid="my-attendance-punch-out-time">
              {formatTimeInTimezone(record?.punchOutAt, tz)}
            </p>
            {record?.punchOutLat !== null && record?.punchOutLat !== undefined ? (
              <p className="mt-0.5 text-[11px] text-muted">
                {record.punchOutLat.toFixed(4)}, {record.punchOutLng?.toFixed(4)}
                {record.punchOutAccuracyM !== null && record.punchOutAccuracyM !== undefined
                  ? ` (±${Math.round(record.punchOutAccuracyM)}m)`
                  : ''}
              </p>
            ) : null}
          </div>

          <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Working Duration
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground" data-testid="my-attendance-duration">
              <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {record?.totalMinutes !== null && record?.totalMinutes !== undefined
                ? formatShiftDuration(record.totalMinutes)
                : openMinutes !== null
                  ? `${formatShiftDuration(openMinutes)} elapsed (open)`
                  : '—'}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface-subtle/40 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Location Capture
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-foreground">
              <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {geolocation.isAcquiring
                ? 'Waiting for browser location…'
                : geolocation.error
                  ? 'Location capture failed'
                  : geolocation.lastCaptured
                    ? `Captured (±${Math.round(geolocation.lastCaptured.accuracy)}m)`
                    : hasPunchedOut
                      ? 'Check-in & out captured'
                      : hasPunchedIn
                        ? 'Check-in captured'
                        : 'Ready on click'}
            </p>
          </div>
        </div>

        {geolocation.error ? (
          <div
            role="alert"
            data-testid="my-attendance-geo-error"
            className="flex flex-col justify-between gap-3 rounded-lg border border-danger/35 bg-danger-soft/40 p-3 text-xs text-danger-text sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Location Permission / Capture Required</p>
                <p className="mt-0.5 text-foreground">{geolocation.error.message}</p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBusy || (hasPunchedIn && hasPunchedOut)}
              onClick={() => {
                if (!hasPunchedIn) void handleAttendanceAction('in');
                else if (!hasPunchedOut) void handleAttendanceAction('out');
              }}
              data-testid="my-attendance-retry-geo"
            >
              Retry Location
            </Button>
          </div>
        ) : null}

        {submissionError ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/35 bg-danger-soft/40 p-3 text-xs text-danger-text"
          >
            {submissionError}
          </div>
        ) : null}

        <div className="flex flex-col justify-between gap-2 border-t border-border pt-3 text-xs text-muted sm:flex-row sm:items-center">
          <p>
            Single-point browser geolocation is approximate and does not guarantee physical site presence.
          </p>
          {showHistoryLink ? (
            <Link
              href="/attendance?view=self"
              className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="my-attendance-history-link"
            >
              <span>My Attendance History</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
