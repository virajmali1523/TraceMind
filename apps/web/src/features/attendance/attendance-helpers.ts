import { AttendanceStatus, SystemRole } from '@tracemind/shared-types';
import type { AttendanceAnalyticsResponse } from '@/services/analytics.service';
import type { AttendanceRecord } from '@/services/operations.service';

export type AttendanceDatePreset =
  | ''
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export function formatDateKeyInTimezone(date: Date, timezone = 'UTC'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function resolveAttendanceDatePresetRange(
  preset: Exclude<AttendanceDatePreset, '' | 'custom'>,
  timezone = 'UTC',
  now: Date = new Date(),
): { startDate: string; endDate: string } {
  const todayKey = formatDateKeyInTimezone(now, timezone);
  const [year, month] = todayKey.split('-').map(Number);

  switch (preset) {
    case 'today':
      return { startDate: todayKey, endDate: todayKey };
    case 'yesterday': {
      const yKey = addDaysToDateKey(todayKey, -1);
      return { startDate: yKey, endDate: yKey };
    }
    case 'last_7_days':
      return { startDate: addDaysToDateKey(todayKey, -6), endDate: todayKey };
    case 'last_30_days':
      return { startDate: addDaysToDateKey(todayKey, -29), endDate: todayKey };
    case 'this_month': {
      const first = `${year}-${String(month).padStart(2, '0')}-01`;
      return { startDate: first, endDate: todayKey };
    }
    case 'last_month': {
      const firstOfThisMonth = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1));
      const lastDayPrevMonth = new Date(firstOfThisMonth.getTime() - 86_400_000);
      const prevYear = lastDayPrevMonth.getUTCFullYear();
      const prevMonth = String(lastDayPrevMonth.getUTCMonth() + 1).padStart(2, '0');
      const endPrev = lastDayPrevMonth.toISOString().slice(0, 10);
      return { startDate: `${prevYear}-${prevMonth}-01`, endDate: endPrev };
    }
  }
}

export function validateCustomDateRange(
  startDate: string,
  endDate: string,
): { valid: true } | { valid: false; message: string } {
  if (!startDate || !endDate) {
    return { valid: true };
  }
  if (startDate > endDate) {
    return { valid: false, message: 'From Date cannot be later than To Date.' };
  }
  return { valid: true };
}

export function formatAttendanceDateKey(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  // AttendanceDate is stored as @db.Date UTC calendar midnight — always format in UTC to prevent local day shifts
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatPunchTime(
  iso: string | null | undefined,
  timezone?: string,
  includeDate = false,
): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const options: Intl.DateTimeFormatOptions = includeDate
    ? {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        ...(timezone ? { timeZone: timezone } : {}),
      }
    : {
        hour: '2-digit',
        minute: '2-digit',
        ...(timezone ? { timeZone: timezone } : {}),
      };
  try {
    return new Intl.DateTimeFormat('en-US', options).format(date);
  } catch {
    const fallback: Intl.DateTimeFormatOptions = includeDate
      ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { hour: '2-digit', minute: '2-digit' };
    return new Intl.DateTimeFormat('en-US', fallback).format(date);
  }
}

export function formatShiftDurationDisplay(minutes?: number | null): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) {
    return '—';
  }
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function isIncompletePunchOut(
  record: Pick<AttendanceRecord, 'punchInAt' | 'punchOutAt'>,
): boolean {
  return Boolean(record.punchInAt && !record.punchOutAt);
}

export function hasValidCoordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function describeAttendanceLocationSummary(
  record: Pick<
    AttendanceRecord,
    'punchInLat' | 'punchInLng' | 'punchInAccuracyM' | 'punchOutLat' | 'punchOutLng'
  >,
): { label: string; detail: string; hasAny: boolean } {
  const hasIn = hasValidCoordinatePair(record.punchInLat, record.punchInLng);
  const hasOut = hasValidCoordinatePair(record.punchOutLat, record.punchOutLng);
  if (hasIn && hasOut) {
    return {
      label: 'In & Out Recorded',
      detail:
        record.punchInAccuracyM != null
          ? `Punch-in ±${Math.round(record.punchInAccuracyM)}m`
          : 'Coordinates stored',
      hasAny: true,
    };
  }
  if (hasIn) {
    return {
      label: 'Punch-In Only',
      detail:
        record.punchInAccuracyM != null
          ? `±${Math.round(record.punchInAccuracyM)}m accuracy`
          : 'Coordinates stored',
      hasAny: true,
    };
  }
  if (hasOut) {
    return {
      label: 'Punch-Out Only',
      detail: 'Punch-in location not recorded',
      hasAny: true,
    };
  }
  return {
    label: 'Location Not Recorded',
    detail: 'No coordinates stored',
    hasAny: false,
  };
}

export function formatAttendanceRoleLabel(role?: SystemRole | null): string {
  if (role === SystemRole.TEAM_LEADER) return 'Team Leader';
  if (role === SystemRole.FIELD_AGENT) return 'Field Agent';
  return 'Employee';
}

export function formatAttendanceStatusLabel(status: AttendanceStatus): string {
  switch (status) {
    case AttendanceStatus.PRESENT:
      return 'Present';
    case AttendanceStatus.LATE:
      return 'Late';
    case AttendanceStatus.ABSENT:
      return 'Absent';
    case AttendanceStatus.HALF_DAY:
      return 'Half Day';
    default:
      return status;
  }
}

export function resolveEmployeeTeams(user: AttendanceRecord['user']): string {
  const memberTeams = (user.teamMemberships ?? []).map((tm) => tm.team.name);
  const led = (user.ledTeams ?? []).map((t) => t.name);
  return Array.from(new Set([...memberTeams, ...led].filter(Boolean))).join(', ');
}

export function summarizeAttendanceAnalytics(analytics?: AttendanceAnalyticsResponse) {
  if (!analytics) return null;
  const totalEmployees = analytics.employeeBreakdown.length;
  const totalMissingDays = analytics.employeeBreakdown.reduce(
    (sum, emp) => sum + Math.max(0, emp.missingDays),
    0,
  );
  return {
    totalEmployees,
    totalMissingDays,
    ...analytics.metrics,
  };
}
