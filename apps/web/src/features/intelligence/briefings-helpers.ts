import type {
  AIBriefingKpiMetric,
  AIBriefingRecord,
  AIBriefingScheduleRecord,
  AIBriefingStatus,
  AIBriefingType,
  SystemRole,
} from '@tracemind/shared-types';
import { formatCount, formatDecimal } from '@/lib/format';

export const BRIEFING_WEEKDAYS = [
  { value: '1', label: 'Monday' },
  { value: '2', label: 'Tuesday' },
  { value: '3', label: 'Wednesday' },
  { value: '4', label: 'Thursday' },
  { value: '5', label: 'Friday' },
  { value: '6', label: 'Saturday' },
  { value: '7', label: 'Sunday' },
] as const;

export const STATUS_BADGE_VARIANT: Record<
  AIBriefingStatus,
  'success' | 'warning' | 'danger' | 'outline' | 'secondary'
> = {
  COMPLETED: 'success',
  QUEUED: 'warning',
  GENERATING: 'secondary',
  FAILED: 'danger',
  CANCELLED: 'outline',
};

export interface BriefingTrendPoint {
  date: string;
  present: number;
  late: number;
  absent: number;
  halfDay: number;
  completedVisits: number;
  verifiedVisits: number;
  completedAssignments: number;
}

export interface BriefingTeamComparisonRow {
  name: string;
  leaderName: string;
  employeesCount: number;
  attendanceRate: number;
  completedVisits: number;
  visitVerificationRate: number | null;
  assignmentCompletionRate: number | null;
}

export interface BriefingCustomerRow {
  name: string;
  city: string | null;
  totalVisits: number;
  completedVisits: number;
  verifiedVisits: number;
  completedAssignments: number;
}

export interface BriefingEmployeeRow {
  employeeId?: string;
  name: string;
  teamName?: string;
  attendanceRate: number;
  completedVisits: number;
  verificationRate: number;
  assignmentCompletionRate: number;
}

export interface BriefingSnapshotAnomalyItem {
  title: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  status: string;
  ruleCode: string;
}

export interface BriefingSnapshotRecommendationItem {
  title: string;
  category: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: string;
  ruleCode: string;
  sourceAnomalyId?: string | null;
}

export interface ParsedBriefingSnapshot {
  trends: BriefingTrendPoint[];
  teamRows: BriefingTeamComparisonRow[];
  employeeRows: BriefingEmployeeRow[];
  topCustomers: BriefingCustomerRow[];
  attendanceMetrics: Record<string, number>;
  visitMetrics: Record<string, number>;
  assignmentMetrics: Record<string, number>;
  anomalies: {
    totalAnomalies: number;
    openCount: number;
    highSeverityOpenCount: number;
    resolvedCount: number;
    recentItems: BriefingSnapshotAnomalyItem[];
  } | null;
  recommendations: {
    totalRecommendations: number;
    openCount: number;
    highPriorityOpenCount: number;
    implementedCount: number;
    recentItems: BriefingSnapshotRecommendationItem[];
  } | null;
  hasOperationalRecords: boolean | null;
}

function safeTimezone(tz?: string | null): string {
  const candidate = (tz || '').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function formatDateKeyInTz(date: Date, timezone?: string | null): string {
  const tz = safeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  return `${map.get('year') ?? '1970'}-${map.get('month') ?? '01'}-${map.get('day') ?? '01'}`;
}

function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function validateBriefingCustomRange(
  startDate: string,
  endDate: string,
): { valid: boolean; error: string | null; dayCount: number } {
  if (!startDate || !endDate) {
    return { valid: false, error: 'Select both Start Date and End Date.', dayCount: 0 };
  }
  const s = startDate.slice(0, 10);
  const e = endDate.slice(0, 10);
  if (s > e) {
    return { valid: false, error: 'Start Date cannot be after End Date.', dayCount: 0 };
  }
  const sMs = Date.parse(`${s}T00:00:00Z`);
  const eMs = Date.parse(`${e}T00:00:00Z`);
  if (!Number.isFinite(sMs) || !Number.isFinite(eMs)) {
    return { valid: false, error: 'Enter valid calendar dates.', dayCount: 0 };
  }
  const dayCount = Math.floor((eMs - sMs) / 86_400_000) + 1;
  if (dayCount > 366) {
    return {
      valid: false,
      error: `Selected range is ${dayCount} days; custom briefings are limited to 366 days.`,
      dayCount,
    };
  }
  return { valid: true, error: null, dayCount };
}

export function computeResolvedPeriodPreview(params: {
  briefingType: AIBriefingType;
  timezone?: string | null;
  startDate?: string;
  endDate?: string;
  now?: Date;
}): {
  startDateKey: string;
  endDateKey: string;
  timezone: string;
  isPartialPeriod: boolean;
  valid: boolean;
  error: string | null;
} {
  const tz = safeTimezone(params.timezone);
  const todayKey = formatDateKeyInTz(params.now ?? new Date(), tz);

  if (params.briefingType === 'DAILY') {
    const yesterday = addDaysToKey(todayKey, -1);
    return {
      startDateKey: yesterday,
      endDateKey: yesterday,
      timezone: tz,
      isPartialPeriod: false,
      valid: true,
      error: null,
    };
  }

  if (params.briefingType === 'WEEKLY') {
    const [y, m, d] = todayKey.split('-').map(Number);
    const dow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
    const isoDay = dow === 0 ? 7 : dow;
    const currentWeekMonday = addDaysToKey(todayKey, -(isoDay - 1));
    return {
      startDateKey: addDaysToKey(currentWeekMonday, -7),
      endDateKey: addDaysToKey(currentWeekMonday, -1),
      timezone: tz,
      isPartialPeriod: false,
      valid: true,
      error: null,
    };
  }

  if (params.briefingType === 'MONTHLY') {
    const [y, m] = todayKey.split('-').map(Number);
    const firstOfThisMonth = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, 1));
    const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 24 * 3600 * 1000);
    const endDateKey = lastOfPrevMonth.toISOString().slice(0, 10);
    return {
      startDateKey: `${endDateKey.slice(0, 7)}-01`,
      endDateKey,
      timezone: tz,
      isPartialPeriod: false,
      valid: true,
      error: null,
    };
  }

  const check = validateBriefingCustomRange(params.startDate ?? '', params.endDate ?? '');
  return {
    startDateKey: (params.startDate ?? '').slice(0, 10),
    endDateKey: (params.endDate ?? '').slice(0, 10),
    timezone: tz,
    isPartialPeriod: Boolean(check.valid && (params.endDate ?? '').slice(0, 10) >= todayKey),
    valid: check.valid,
    error: check.error,
  };
}

export function formatBriefingKpiDisplay(kpi: AIBriefingKpiMetric): {
  displayValue: string;
  comparisonText: string;
  denominatorText: string | null;
  isUnavailable: boolean;
} {
  const isZeroPercent =
    kpi.unit === 'percent' &&
    (kpi.dataAvailability === 'zero_records' || kpi.denominator === 0);

  let displayValue = kpi.formattedValue;
  if (isZeroPercent) {
    displayValue = '—';
  } else if (kpi.unit === 'percent' && typeof kpi.value === 'number' && Number.isFinite(kpi.value)) {
    displayValue = `${formatDecimal(kpi.value, Number.isInteger(kpi.value) ? 0 : 1)}%`;
  } else if (kpi.unit === 'count' && /^\d+$/.test(kpi.formattedValue.trim())) {
    displayValue = formatCount(Number(kpi.formattedValue.trim()));
  }

  let comparisonText = 'No prior-period baseline';
  if (isZeroPercent) {
    comparisonText =
      kpi.key === 'geofenceCompliance'
        ? 'Not evaluated (missing coordinates)'
        : 'Zero eligible records in period';
  } else if (kpi.dataAvailability === 'zero_records') {
    comparisonText = 'Zero records in period';
  } else if (kpi.previousValue !== null) {
    if (kpi.comparisonMode === 'percentage_points') {
      const sign = kpi.delta !== null && kpi.delta >= 0 ? '+' : '';
      comparisonText = `Prior: ${kpi.previousValue}% (${sign}${kpi.delta ?? 0} pp)`;
    } else if (kpi.deltaPercent !== null) {
      const sign = kpi.deltaPercent >= 0 ? '+' : '';
      comparisonText = `Prior: ${formatCount(kpi.previousValue)} (${sign}${kpi.deltaPercent}%)`;
    } else {
      comparisonText = `Prior: ${formatCount(kpi.previousValue)}`;
    }
  }

  let denominatorText: string | null = null;
  if (
    typeof kpi.numerator === 'number' &&
    typeof kpi.denominator === 'number' &&
    kpi.denominator > 0
  ) {
    denominatorText = `${formatCount(kpi.numerator)} / ${formatCount(kpi.denominator)}`;
  }

  return {
    displayValue,
    comparisonText,
    denominatorText,
    isUnavailable: isZeroPercent,
  };
}

export function getProvenanceInfo(briefing: AIBriefingRecord): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  description: string;
} {
  if (briefing.generationStatus === 'FAILED') {
    return {
      label: 'Generation Failed',
      tone: 'danger',
      description: briefing.errorCode
        ? `Failed with ${briefing.errorCode}. Retry when operational services are ready.`
        : 'Briefing generation did not complete.',
    };
  }
  if (briefing.generationStatus === 'QUEUED' || briefing.generationStatus === 'GENERATING') {
    return {
      label: briefing.generationStatus === 'QUEUED' ? 'Queued' : 'Generating',
      tone: 'neutral',
      description: 'Synthesizing snapshot and narrative asynchronously.',
    };
  }
  if (briefing.errorCode === 'AI_ACCURACY_VALIDATION_FAILED') {
    return {
      label: 'Accuracy-Validated System Summary',
      tone: 'warning',
      description:
        'AI draft failed numeric/date grounding verification; deterministic snapshot summary applied.',
    };
  }
  if (briefing.isSystemFallback) {
    return {
      label: 'Deterministic System Summary',
      tone: 'warning',
      description:
        'Generated directly from authoritative analytics using the deterministic narrative engine.',
    };
  }
  return {
    label: `AI Synthesized (${briefing.model ?? 'Gemini'})`,
    tone: 'success',
    description:
      'Narrative grounded and verified numerically against the stored PostgreSQL analytics snapshot.',
  };
}

export function formatBriefingScheduleSummary(params: {
  briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scheduledLocalTime: string;
  scheduledWeekday?: number | null;
  scheduledMonthDay?: number | null;
  timezone?: string | null;
}): string {
  const tz = safeTimezone(params.timezone);
  const time = params.scheduledLocalTime || '07:00';
  if (params.briefingType === 'DAILY') {
    return `Runs daily at ${time} (${tz}) for the previous completed day`;
  }
  if (params.briefingType === 'WEEKLY') {
    const dayLabel =
      BRIEFING_WEEKDAYS.find((w) => Number(w.value) === (params.scheduledWeekday ?? 1))?.label ??
      'Monday';
    return `Runs every ${dayLabel} at ${time} (${tz}) for the prior Mon–Sun week`;
  }
  const day = Math.min(28, Math.max(1, params.scheduledMonthDay ?? 1));
  return `Runs on day ${day} of each month at ${time} (${tz}) for the prior calendar month`;
}

export function parseBriefingSnapshotView(
  snapshot: Record<string, unknown> | null | undefined,
): ParsedBriefingSnapshot {
  if (!snapshot || typeof snapshot !== 'object') {
    return {
      trends: [],
      teamRows: [],
      employeeRows: [],
      topCustomers: [],
      attendanceMetrics: {},
      visitMetrics: {},
      assignmentMetrics: {},
      anomalies: null,
      recommendations: null,
      hasOperationalRecords: null,
    };
  }

  const rawTrends = Array.isArray(snapshot.trends) ? snapshot.trends : [];
  const trends: BriefingTrendPoint[] = rawTrends
    .filter((pt): pt is Record<string, unknown> => Boolean(pt && typeof pt === 'object' && typeof (pt as Record<string, unknown>).date === 'string'))
    .map((pt) => ({
      date: String(pt.date),
      present: Number(pt.present ?? 0),
      late: Number(pt.late ?? 0),
      absent: Number(pt.absent ?? 0),
      halfDay: Number(pt.halfDay ?? 0),
      completedVisits: Number(pt.completedVisits ?? 0),
      verifiedVisits: Number(pt.verifiedVisits ?? 0),
      completedAssignments: Number(pt.completedAssignments ?? 0),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const workforceObj =
    snapshot.workforce && typeof snapshot.workforce === 'object'
      ? (snapshot.workforce as Record<string, unknown>)
      : {};
  const rawComparisons = Array.isArray(snapshot.comparisons)
    ? snapshot.comparisons
    : Array.isArray(workforceObj.teamLeaderPerformance)
      ? workforceObj.teamLeaderPerformance
      : [];

  const teamRows: BriefingTeamComparisonRow[] = rawComparisons
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => {
      const attRate = Number(c.attendanceRate ?? 0);
      const completedVisits = Number(c.completedVisits ?? 0);
      const rawVer = c.visitVerificationRate ?? c.verificationRate;
      const rawAsn = c.assignmentCompletionRate;
      return {
        name: String(c.name ?? c.teamName ?? c.organizationName ?? 'Team'),
        leaderName: String(c.leaderName ?? c.teamLeaderName ?? '—'),
        employeesCount: Number(c.employeesCount ?? c.activeEmployees ?? 0),
        attendanceRate: Number.isFinite(attRate) ? attRate : 0,
        completedVisits: Number.isFinite(completedVisits) ? completedVisits : 0,
        visitVerificationRate:
          typeof rawVer === 'number' && Number.isFinite(rawVer) ? rawVer : null,
        assignmentCompletionRate:
          typeof rawAsn === 'number' && Number.isFinite(rawAsn) ? rawAsn : null,
      };
    });

  const rawEmpScorecards = Array.isArray(workforceObj.employeeScorecards)
    ? workforceObj.employeeScorecards
    : [];
  const employeeRows: BriefingEmployeeRow[] = rawEmpScorecards
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .map((e) => ({
      employeeId: typeof e.employeeId === 'string' ? e.employeeId : undefined,
      name: String(e.name ?? 'Agent'),
      teamName: typeof e.teamName === 'string' ? e.teamName : undefined,
      attendanceRate: Number(e.attendanceRate ?? 0),
      completedVisits: Number(e.completedVisits ?? 0),
      verificationRate: Number(e.verificationRate ?? 0),
      assignmentCompletionRate: Number(e.assignmentCompletionRate ?? 0),
    }));

  const custObj =
    snapshot.customers && typeof snapshot.customers === 'object'
      ? (snapshot.customers as Record<string, unknown>)
      : {};
  const rawCust = Array.isArray(custObj.topCustomers) ? custObj.topCustomers : [];
  const topCustomers: BriefingCustomerRow[] = rawCust
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => ({
      name: String(c.name ?? 'Customer'),
      city: typeof c.city === 'string' ? c.city : null,
      totalVisits: Number(c.totalVisits ?? 0),
      completedVisits: Number(c.completedVisits ?? 0),
      verifiedVisits: Number(c.verifiedVisits ?? 0),
      completedAssignments: Number(c.completedAssignments ?? 0),
    }));

  const toNumRecord = (obj: unknown): Record<string, number> => {
    if (!obj || typeof obj !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return out;
  };

  const attObj = (snapshot.attendance as Record<string, unknown> | undefined)?.metrics;
  const visObj = (snapshot.visits as Record<string, unknown> | undefined)?.metrics;
  const asnObj = (snapshot.assignments as Record<string, unknown> | undefined)?.metrics;

  const anomRaw =
    snapshot.anomalies && typeof snapshot.anomalies === 'object'
      ? (snapshot.anomalies as Record<string, unknown>)
      : null;
  const anomalies = anomRaw
    ? {
        totalAnomalies: Number(anomRaw.totalAnomalies ?? 0),
        openCount: Number(anomRaw.openCount ?? 0),
        highSeverityOpenCount: Number(anomRaw.highSeverityOpenCount ?? 0),
        resolvedCount: Number(anomRaw.resolvedCount ?? 0),
        recentItems: Array.isArray(anomRaw.recentItems)
          ? (anomRaw.recentItems as BriefingSnapshotAnomalyItem[])
          : [],
      }
    : null;

  const recRaw =
    snapshot.recommendations && typeof snapshot.recommendations === 'object'
      ? (snapshot.recommendations as Record<string, unknown>)
      : null;
  const recommendations = recRaw
    ? {
        totalRecommendations: Number(recRaw.totalRecommendations ?? 0),
        openCount: Number(recRaw.openCount ?? 0),
        highPriorityOpenCount: Number(recRaw.highPriorityOpenCount ?? 0),
        implementedCount: Number(recRaw.implementedCount ?? 0),
        recentItems: Array.isArray(recRaw.recentItems)
          ? (recRaw.recentItems as BriefingSnapshotRecommendationItem[])
          : [],
      }
    : null;

  return {
    trends,
    teamRows,
    employeeRows,
    topCustomers,
    attendanceMetrics: toNumRecord(attObj),
    visitMetrics: toNumRecord(visObj),
    assignmentMetrics: toNumRecord(asnObj),
    anomalies,
    recommendations,
    hasOperationalRecords:
      typeof snapshot.hasOperationalRecords === 'boolean' ? snapshot.hasOperationalRecords : null,
  };
}

export function canRoleAccessBriefingFilters(role: SystemRole): {
  canFilterScopeType: boolean;
  canChooseTeam: boolean;
} {
  return {
    canFilterScopeType: role === 'ORGANIZATION_ADMIN',
    canChooseTeam: role === 'ORGANIZATION_ADMIN' || role === 'TEAM_LEADER',
  };
}

export function formatScheduleLastStatusLabel(schedule: AIBriefingScheduleRecord): string {
  if (!schedule.lastStatus) return 'Not yet executed';
  return schedule.lastRunAt
    ? `${schedule.lastStatus} · ${new Date(schedule.lastRunAt).toLocaleString()}`
    : schedule.lastStatus;
}
