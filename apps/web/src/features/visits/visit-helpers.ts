import { VisitStatus, VisitVerificationStatus } from '@tracemind/shared-types';
import {
  formatDateKeyInTimezone,
  addDaysToDateKey,
  hasValidCoordinatePair,
  validateCustomDateRange,
} from '@/features/attendance/attendance-helpers';
import type { VisitRecord } from '@/services/operations.service';

export type VisitDatePreset =
  | ''
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export { validateCustomDateRange, hasValidCoordinatePair };

export function resolveVisitDatePresetRange(
  preset: Exclude<VisitDatePreset, '' | 'custom'>,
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
    case 'this_month':
      return { startDate: `${year}-${String(month).padStart(2, '0')}-01`, endDate: todayKey };
    case 'last_month': {
      const firstOfThisMonth = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1));
      const lastDayPrev = new Date(firstOfThisMonth.getTime() - 86_400_000);
      const prevYear = lastDayPrev.getUTCFullYear();
      const prevMonth = String(lastDayPrev.getUTCMonth() + 1).padStart(2, '0');
      return {
        startDate: `${prevYear}-${prevMonth}-01`,
        endDate: lastDayPrev.toISOString().slice(0, 10),
      };
    }
  }
}

export function formatVisitDate(
  iso: string | null | undefined,
  timezone = 'UTC',
): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: timezone,
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

export function formatVisitTime(
  iso: string | null | undefined,
  timezone = 'UTC',
  includeDate = false,
): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      ...(includeDate ? { month: 'short', day: 'numeric' } : {}),
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone,
    }).format(dt);
  } catch {
    return dt.toISOString().slice(11, 16);
  }
}

export function isIncompleteCheckOut(visit: Pick<VisitRecord, 'status' | 'checkedInAt' | 'checkedOutAt'>): boolean {
  return (
    visit.status === VisitStatus.CHECKED_IN &&
    Boolean(visit.checkedInAt) &&
    !visit.checkedOutAt
  );
}

export function formatVisitDuration(
  visit: Pick<VisitRecord, 'status' | 'checkedInAt' | 'checkedOutAt'>,
): string {
  if (!visit.checkedInAt) {
    return visit.status === VisitStatus.SCHEDULED ? 'Scheduled' : 'Unavailable';
  }
  if (!visit.checkedOutAt) {
    return isIncompleteCheckOut(visit) ? 'Open check-in' : 'Unavailable';
  }
  const startMs = new Date(visit.checkedInAt).getTime();
  const endMs = new Date(visit.checkedOutAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return 'Unavailable';
  }
  const mins = Math.round((endMs - startMs) / 60_000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export type GeofenceEvaluationState =
  | 'WITHIN'
  | 'OUTSIDE'
  | 'NO_CHECKIN_COORDS'
  | 'NO_CUSTOMER_COORDS'
  | 'NOT_EVALUATED';

export interface GeofenceEvaluationSummary {
  state: GeofenceEvaluationState;
  label: string;
  detail: string;
  badgeVariant: 'success' | 'danger' | 'neutral';
  distanceM: number | null;
  radiusM: number;
}

export function evaluateVisitGeofence(
  visit: Pick<
    VisitRecord,
    'checkInLat' | 'checkInLng' | 'distanceFromSiteM' | 'isWithinGeofence'
  > & {
    customer?: Pick<VisitRecord['customer'], 'latitude' | 'longitude' | 'geofenceRadiusM'> | null;
  },
): GeofenceEvaluationSummary {
  const radiusM = visit.customer?.geofenceRadiusM ?? 150;
  const hasCheckIn = hasValidCoordinatePair(visit.checkInLat, visit.checkInLng);
  const hasCustomerCoords = hasValidCoordinatePair(
    visit.customer?.latitude,
    visit.customer?.longitude,
  );
  const hasDistance =
    visit.distanceFromSiteM !== null &&
    visit.distanceFromSiteM !== undefined &&
    Number.isFinite(visit.distanceFromSiteM);

  if (hasDistance) {
    const rounded = Math.round(visit.distanceFromSiteM!);
    if (visit.isWithinGeofence) {
      return {
        state: 'WITHIN',
        label: 'Within Geofence',
        detail: `${rounded}m from site (limit ${radiusM}m)`,
        badgeVariant: 'success',
        distanceM: rounded,
        radiusM,
      };
    }
    return {
      state: 'OUTSIDE',
      label: 'Outside Geofence',
      detail: `${rounded}m from site (limit ${radiusM}m)`,
      badgeVariant: 'danger',
      distanceM: rounded,
      radiusM,
    };
  }

  if (!hasCustomerCoords && hasCheckIn) {
    return {
      state: 'NO_CUSTOMER_COORDS',
      label: 'Not Evaluated',
      detail: 'Customer site has no coordinates configured',
      badgeVariant: 'neutral',
      distanceM: null,
      radiusM,
    };
  }

  if (!hasCheckIn && hasCustomerCoords) {
    return {
      state: 'NO_CHECKIN_COORDS',
      label: 'Location Not Recorded',
      detail: 'Check-in coordinates not recorded',
      badgeVariant: 'neutral',
      distanceM: null,
      radiusM,
    };
  }

  if (!hasCheckIn && !hasCustomerCoords) {
    return {
      state: 'NOT_EVALUATED',
      label: 'Not Evaluated',
      detail: 'Check-in & site coordinates unavailable',
      badgeVariant: 'neutral',
      distanceM: null,
      radiusM,
    };
  }

  return {
    state: 'NOT_EVALUATED',
    label: 'Not Evaluated',
    detail: 'Geofence evaluation pending',
    badgeVariant: 'neutral',
    distanceM: null,
    radiusM,
  };
}

export function formatVisitLifecycleLabel(status: VisitStatus | string): string {
  switch (status) {
    case VisitStatus.SCHEDULED:
      return 'Scheduled';
    case VisitStatus.CHECKED_IN:
      return 'Checked In';
    case VisitStatus.CHECKED_OUT:
      return 'Checked Out';
    case VisitStatus.MISSED:
      return 'Missed';
    case VisitStatus.CANCELLED:
      return 'Cancelled';
    default:
      return status;
  }
}

export function formatVisitVerificationLabel(
  status: VisitVerificationStatus | string,
): string {
  switch (status) {
    case VisitVerificationStatus.PENDING:
      return 'Pending Review';
    case VisitVerificationStatus.VERIFIED:
      return 'Verified';
    case VisitVerificationStatus.FLAGGED:
      return 'Flagged';
    case VisitVerificationStatus.REJECTED:
      return 'Rejected';
    default:
      return status;
  }
}

export function getCustomerLocationText(
  customer: Pick<VisitRecord['customer'], 'addressLine1' | 'city' | 'state'> | null | undefined,
): string {
  if (!customer) return 'Location not listed';
  const parts = [customer.addressLine1, customer.city, customer.state].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Address not listed';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function canReviewVisit(visit: Pick<VisitRecord, 'status'>): boolean {
  return (
    visit.status === VisitStatus.CHECKED_IN ||
    visit.status === VisitStatus.CHECKED_OUT
  );
}
