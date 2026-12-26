import type {
  AnomalyCategory,
  AnomalyDetectionMethod,
  AnomalyOverviewStats,
  AnomalySeverity,
  AnomalyStatus,
  OperationalAnomalyRecord,
  SystemRole,
} from '@tracemind/shared-types';
import { formatCount, formatDecimal } from '@/lib/format';
import { formatDateKeyInTz } from './briefings-helpers';

export type AnomalyDatePreset = 'all' | 'last_7_days' | 'last_30_days' | 'this_month' | 'custom';
export type AnomalySortBy = 'lastDetectedAt' | 'severity' | 'occurrenceCount';

export const ANOMALY_CATEGORY_OPTIONS: Array<{ value: AnomalyCategory | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Types' },
  { value: 'ATTENDANCE', label: 'Attendance' },
  { value: 'VISITS', label: 'Visits' },
  { value: 'ASSIGNMENTS', label: 'Assignments' },
  { value: 'WORKFORCE', label: 'Workforce' },
  { value: 'CUSTOMERS', label: 'Customers' },
];

export const ANOMALY_SEVERITY_OPTIONS: Array<{ value: AnomalySeverity | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Severities' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
];

export const ANOMALY_STATUS_OPTIONS: Array<{ value: AnomalyStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { value: 'UNDER_REVIEW', label: 'Under Review' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'DISMISSED', label: 'Dismissed' },
];

export const ANOMALY_SORT_OPTIONS: Array<{ value: AnomalySortBy; label: string }> = [
  { value: 'lastDetectedAt', label: 'Newest Detected' },
  { value: 'severity', label: 'Highest Severity' },
  { value: 'occurrenceCount', label: 'Most Recurring' },
];

export const ANOMALY_RULE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All Detection Rules' },
  { value: 'REPEATED_LATE_ATTENDANCE', label: 'Repeated Late Attendance' },
  { value: 'MISSING_PUNCH_OUT', label: 'Missing Punch-Out' },
  { value: 'SHORT_RECORDED_WORK_DURATION', label: 'Short Work Duration' },
  { value: 'MISSING_ATTENDANCE_RECORDS', label: 'Missing Attendance Logs' },
  { value: 'ATTENDANCE_RATE_DECLINE', label: 'Attendance Rate Decline' },
  { value: 'REPEATED_REJECTED_VISITS', label: 'Repeated Rejected Visits' },
  { value: 'HIGH_VISIT_REJECTION_RATE', label: 'High Visit Rejection Rate' },
  { value: 'HIGH_MISSED_VISIT_RATE', label: 'High Missed Visit Rate' },
  { value: 'REPEATED_GEOFENCE_VERIFICATION_FAILURE', label: 'Geofence Verification Failures' },
  { value: 'INCOMPLETE_VISIT_CHECKOUT', label: 'Incomplete Visit Check-Out' },
  { value: 'VISIT_COMPLETION_DECLINE', label: 'Visit Completion Decline' },
  { value: 'REPEATED_OVERDUE_ASSIGNMENTS', label: 'Repeated Overdue Assignments' },
  { value: 'HIGH_OVERDUE_ASSIGNMENT_RATE', label: 'High Overdue Assignment Rate' },
  { value: 'HIGH_PRIORITY_ASSIGNMENT_OVERDUE', label: 'High-Priority Overdue' },
  { value: 'ASSIGNMENT_COMPLETION_DECLINE', label: 'Assignment Completion Decline' },
  { value: 'WORKLOAD_IMBALANCE', label: 'Team Workload Imbalance' },
  { value: 'CUSTOMER_ACTIVITY_DECLINE', label: 'Customer Activity Decline' },
];

export const SEVERITY_META: Record<
  AnomalySeverity,
  {
    label: string;
    shortLabel: string;
    variant: 'danger' | 'warning' | 'neutral';
    rank: number;
  }
> = {
  HIGH: { label: 'High Severity', shortLabel: 'HIGH', variant: 'danger', rank: 3 },
  MEDIUM: { label: 'Medium Severity', shortLabel: 'MEDIUM', variant: 'warning', rank: 2 },
  LOW: { label: 'Low Severity', shortLabel: 'LOW', variant: 'neutral', rank: 1 },
};

export const ANOMALY_STATUS_META: Record<
  AnomalyStatus,
  {
    label: string;
    variant: 'danger' | 'warning' | 'info' | 'success' | 'neutral';
  }
> = {
  OPEN: { label: 'Open', variant: 'danger' },
  ACKNOWLEDGED: { label: 'Acknowledged', variant: 'warning' },
  UNDER_REVIEW: { label: 'Under Review', variant: 'info' },
  RESOLVED: { label: 'Resolved', variant: 'success' },
  DISMISSED: { label: 'Dismissed', variant: 'neutral' },
};

export const CATEGORY_LABELS: Record<AnomalyCategory, { full: string; short: string }> = {
  ATTENDANCE: { full: 'Attendance', short: 'Attend.' },
  VISITS: { full: 'Visits', short: 'Visits' },
  ASSIGNMENTS: { full: 'Assignments', short: 'Assign.' },
  WORKFORCE: { full: 'Workforce', short: 'Workforce' },
  CUSTOMERS: { full: 'Customers', short: 'Customers' },
};

export const DETECTION_METHOD_LABELS: Record<AnomalyDetectionMethod, string> = {
  DETERMINISTIC_RULE: 'Deterministic Rule',
  STATISTICAL_BASELINE: 'Statistical Baseline',
  HYBRID: 'Hybrid Rule & Baseline',
};

const METRIC_LABELS: Record<string, string> = {
  lateCount: 'Late Check-Ins',
  recordedEntries: 'Recorded Entries',
  missingPunchOutCount: 'Missing Punch-Outs',
  shortSessionCount: 'Short Sessions',
  completedNonHalfDayCount: 'Completed Non-Half-Day Entries',
  missingDaysCount: 'Unlogged Days',
  observedDaysCount: 'Observed Calendar Days',
  attendanceRatePercent: 'Attendance Rate',
  rejectedCount: 'Rejected Visits',
  reviewedVisits: 'Reviewed Visits',
  rejectionRatePercent: 'Rejection Rate',
  missedCount: 'Missed / Overdue Visits',
  missedRatePercent: 'Missed Visit Rate',
  geofenceFailureCount: 'Out-of-Geofence Events',
  evaluatedVisits: 'Geofence-Evaluated Visits',
  incompleteCheckouts: 'Open Visit Check-Ins',
  completedVisits: 'Completed Visits',
  overdueCount: 'Overdue Assignments',
  totalDue: 'Due Assignments',
  overdueRatePercent: 'Overdue Rate',
  overdueHighPriorityCount: 'Overdue High/Urgent Assignments',
  urgentCount: 'Urgent Assignments',
  completedAssignments: 'Completed Assignments',
  maxOpenAssignments: 'Max Open Assignments',
  ratioToTeamMedian: 'Ratio to Team Median',
  currentPeriodVisits: 'Current Period Visits',
  relativeDropPercent: 'Drop vs Baseline',
  sampleSize: 'Evaluated Sample Size',
  threshold: 'Rule Threshold',
  minLateCount: 'Min Late Threshold',
  minShortCount: 'Min Short Sessions',
  minDurationMinutes: 'Min Duration (min)',
  minMissingDays: 'Min Missing Days',
  minRejectedCount: 'Min Rejected Visits',
  maxRejectionRatePercent: 'Max Rejection Rate',
  maxMissedRatePercent: 'Max Missed Visit Rate',
  minOverdueCount: 'Min Overdue Count',
  maxOverdueRatePercent: 'Max Overdue Rate',
  minThreshold: 'Rule Threshold',
  graceHourLocal: 'Workday Grace Hour (Local)',
  graceHoursOpen: 'Open Grace Hours',
  medianPercent: 'Baseline Median',
  medianVisits: 'Baseline Median Visits',
  medianCompleted: 'Baseline Median Completed',
  priorPeriodVisits: 'Prior Period Visits',
  thresholdDropPercent: 'Drop Threshold',
  teamMedianOpenAssignments: 'Team Median Open',
  minOpenAssignments: 'Min Open in Team',
  teamAgentCount: 'Team Agents Evaluated',
  q1: 'Baseline Q1',
  q3: 'Baseline Q3',
  mad: 'Median Abs. Deviation (MAD)',
  modifiedZScore: 'Modified Z-Score',
  lowerFence: 'IQR Lower Fence',
};

export interface FormattedMetricItem {
  key: string;
  label: string;
  value: string;
  isUnavailable: boolean;
}

export interface ActualVsExpectedRow {
  label: string;
  observed: string;
  expected: string;
}

export interface SupportingEvidenceView {
  items: Array<{ label: string; value: string }>;
  datePills: string[];
  linkedRecordCount: number | null;
  linkedRecordLabel: string | null;
}

export function formatMetricValue(key: string, raw: unknown): { value: string; isUnavailable: boolean } {
  if (raw === null || raw === undefined || raw === '') {
    return { value: 'Unavailable', isUnavailable: true };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { value: 'Unavailable', isUnavailable: true };
    if (key.toLowerCase().includes('percent') || key.toLowerCase().includes('rate') || key === 'q1' || key === 'q3') {
      return { value: `${formatDecimal(raw, Number.isInteger(raw) ? 0 : 1)}%`, isUnavailable: false };
    }
    if (key.toLowerCase().includes('minutes')) {
      return { value: `${formatCount(raw)} min`, isUnavailable: false };
    }
    if (key.toLowerCase().includes('hour')) {
      return { value: `${raw}:00`, isUnavailable: false };
    }
    if (key === 'ratioToTeamMedian') {
      return { value: `${formatDecimal(raw, 1)}x`, isUnavailable: false };
    }
    if (key === 'modifiedZScore' || key === 'mad' || key === 'lowerFence') {
      return { value: formatDecimal(raw, 2), isUnavailable: false };
    }
    return { value: formatCount(raw), isUnavailable: false };
  }
  if (typeof raw === 'boolean') {
    return { value: raw ? 'Yes' : 'No', isUnavailable: false };
  }
  return { value: String(raw), isUnavailable: false };
}

export function formatMetricRecord(
  record: Record<string, unknown> | null | undefined,
): FormattedMetricItem[] {
  if (!record || typeof record !== 'object') return [];
  return Object.entries(record)
    .filter(([key]) => key !== 'unit')
    .map(([key, raw]) => {
      const formatted = formatMetricValue(key, raw);
      const fallbackLabel = key
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (c) => c.toUpperCase())
        .trim();
      return {
        key,
        label: METRIC_LABELS[key] ?? fallbackLabel,
        value: formatted.value,
        isUnavailable: formatted.isUnavailable,
      };
    });
}

export function buildActualVsExpectedRows(anomaly: OperationalAnomalyRecord): ActualVsExpectedRow[] {
  const obs = anomaly.observedMetric ?? {};
  const base = anomaly.baselineMetric ?? {};
  const rows: ActualVsExpectedRow[] = [];

  const pushPair = (label: string, obsKey: string, baseKey: string, comparator = '≤') => {
    if (obs[obsKey] === undefined) return;
    const o = formatMetricValue(obsKey, obs[obsKey]).value;
    const b =
      base[baseKey] !== undefined
        ? `${comparator} ${formatMetricValue(baseKey, base[baseKey]).value}`
        : 'Rule threshold';
    rows.push({ label, observed: o, expected: b });
  };

  switch (anomaly.ruleCode) {
    case 'REPEATED_LATE_ATTENDANCE':
      pushPair('Late Check-Ins', 'lateCount', 'threshold', '<');
      break;
    case 'MISSING_PUNCH_OUT':
      pushPair('Missing Punch-Outs', 'missingPunchOutCount', 'threshold', '<');
      break;
    case 'SHORT_RECORDED_WORK_DURATION':
      pushPair('Short Work Sessions', 'shortSessionCount', 'minShortCount', '<');
      if (base.minDurationMinutes !== undefined) {
        rows.push({
          label: 'Session Duration Standard',
          observed: 'Below minimum',
          expected: `≥ ${formatMetricValue('minDurationMinutes', base.minDurationMinutes).value}`,
        });
      }
      break;
    case 'MISSING_ATTENDANCE_RECORDS':
      pushPair('Unlogged Calendar Days', 'missingDaysCount', 'minMissingDays', '<');
      break;
    case 'ATTENDANCE_RATE_DECLINE':
      pushPair('Attendance Rate', 'attendanceRatePercent', 'medianPercent', 'Baseline median');
      break;
    case 'REPEATED_REJECTED_VISITS':
      pushPair('Rejected Visits', 'rejectedCount', 'minRejectedCount', '<');
      break;
    case 'HIGH_VISIT_REJECTION_RATE':
      pushPair('Visit Rejection Rate', 'rejectionRatePercent', 'maxRejectionRatePercent', '≤');
      break;
    case 'HIGH_MISSED_VISIT_RATE':
      pushPair('Missed Visit Rate', 'missedRatePercent', 'maxMissedRatePercent', '≤');
      break;
    case 'REPEATED_GEOFENCE_VERIFICATION_FAILURE':
      pushPair('Out-of-Geofence Events', 'geofenceFailureCount', 'threshold', '<');
      break;
    case 'INCOMPLETE_VISIT_CHECKOUT':
      pushPair('Open Checked-In Visits', 'incompleteCheckouts', 'threshold', '<');
      break;
    case 'VISIT_COMPLETION_DECLINE':
      pushPair('Completed Visits', 'completedVisits', 'medianVisits', 'Baseline median');
      break;
    case 'REPEATED_OVERDUE_ASSIGNMENTS':
      pushPair('Overdue Open Assignments', 'overdueCount', 'minOverdueCount', '<');
      break;
    case 'HIGH_OVERDUE_ASSIGNMENT_RATE':
      pushPair('Overdue Assignment Rate', 'overdueRatePercent', 'maxOverdueRatePercent', '≤');
      break;
    case 'HIGH_PRIORITY_ASSIGNMENT_OVERDUE':
      pushPair('Overdue High/Urgent Assignments', 'overdueHighPriorityCount', 'minThreshold', '<');
      break;
    case 'ASSIGNMENT_COMPLETION_DECLINE':
      pushPair('Completed Assignments', 'completedAssignments', 'medianCompleted', 'Baseline median');
      break;
    case 'WORKLOAD_IMBALANCE':
      pushPair('Max Agent Open Assignments', 'maxOpenAssignments', 'teamMedianOpenAssignments', 'Team median');
      break;
    case 'CUSTOMER_ACTIVITY_DECLINE':
      pushPair('Current Period Visits', 'currentPeriodVisits', 'priorPeriodVisits', 'Prior period');
      break;
    default:
      break;
  }

  return rows;
}

export function formatSupportingEvidence(anomaly: OperationalAnomalyRecord): SupportingEvidenceView {
  const ev = anomaly.evidence ?? {};
  const items: Array<{ label: string; value: string }> = [];
  const datePills: string[] = [];
  let linkedRecordCount: number | null = null;
  let linkedRecordLabel: string | null = null;

  if (typeof ev.sampleSize === 'number') {
    items.push({ label: 'Evaluated Sample Size', value: `${formatCount(ev.sampleSize)} record(s)` });
  }
  if (typeof ev.teamMemberCount === 'number') {
    items.push({ label: 'Team Agents Evaluated', value: formatCount(ev.teamMemberCount) });
  }
  if (typeof ev.percentagePointDrop === 'number') {
    items.push({
      label: 'Attendance Drop vs Baseline',
      value: `${formatDecimal(ev.percentagePointDrop, 1)} pp`,
    });
  }
  if (Array.isArray(ev.durationsMinutes) && ev.durationsMinutes.length > 0) {
    items.push({
      label: 'Flagged Session Durations',
      value: ev.durationsMinutes.map((d) => `${formatCount(Number(d))} min`).join(', '),
    });
  }
  if (Array.isArray(ev.baselineWindowRates) && ev.baselineWindowRates.length > 0) {
    items.push({
      label: 'Prior Weekly Attendance Rates',
      value: ev.baselineWindowRates.map((r) => `${formatDecimal(Number(r), 1)}%`).join(' · '),
    });
  }
  if (Array.isArray(ev.baselineWindowCounts) && ev.baselineWindowCounts.length > 0) {
    items.push({
      label: 'Prior Weekly Visit Counts',
      value: ev.baselineWindowCounts.map((c) => formatCount(Number(c))).join(' · '),
    });
  }
  if (Array.isArray(ev.baselineWindowCompleted) && ev.baselineWindowCompleted.length > 0) {
    items.push({
      label: 'Prior Weekly Completed Assignments',
      value: ev.baselineWindowCompleted.map((c) => formatCount(Number(c))).join(' · '),
    });
  }

  for (const dateKey of ['dates', 'missingDateKeys'] as const) {
    const arr = ev[dateKey];
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (typeof item === 'string' && item.trim()) datePills.push(item.trim());
      }
    }
  }

  const idFields: Array<{ key: string; label: string }> = [
    { key: 'attendanceIds', label: 'Attendance records referenced' },
    { key: 'visitIds', label: 'Visit records referenced' },
    { key: 'rejectedVisitIds', label: 'Rejected visit records referenced' },
    { key: 'missedVisitIds', label: 'Missed visit records referenced' },
    { key: 'assignmentIds', label: 'Assignment records referenced' },
  ];

  for (const field of idFields) {
    const arr = ev[field.key];
    if (Array.isArray(arr) && arr.length > 0) {
      linkedRecordCount = arr.length;
      linkedRecordLabel = field.label;
      break;
    }
  }

  return { items, datePills, linkedRecordCount, linkedRecordLabel };
}

export function buildAnomalyEntityLabel(anomaly: OperationalAnomalyRecord): string {
  if (anomaly.employeeName && anomaly.teamName) {
    return `${anomaly.employeeName} (${anomaly.teamName})`;
  }
  return (
    anomaly.employeeName ??
    anomaly.teamName ??
    anomaly.customerName ??
    anomaly.organizationName ??
    CATEGORY_LABELS[anomaly.category]?.full ??
    'Organization Scope'
  );
}

export function buildAnomalyModuleLink(anomaly: OperationalAnomalyRecord): string {
  if (anomaly.category === 'ATTENDANCE') return '/attendance';
  if (anomaly.category === 'VISITS') return '/visits';
  if (anomaly.category === 'ASSIGNMENTS') return '/assignments';
  if (anomaly.category === 'CUSTOMERS') return '/customers';
  return '/workforce';
}

export function computeAnomalyDatePresetRange(
  preset: Exclude<AnomalyDatePreset, 'custom'>,
  timezone?: string | null,
  now = new Date(),
): { startDate: string; endDate: string } {
  if (preset === 'all') {
    return { startDate: '', endDate: '' };
  }
  const todayKey = formatDateKeyInTz(now, timezone);
  const addDays = (delta: number) => {
    const [y, m, d] = todayKey.split('-').map(Number);
    return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + delta))
      .toISOString()
      .slice(0, 10);
  };
  if (preset === 'last_7_days') {
    return { startDate: addDays(-6), endDate: todayKey };
  }
  if (preset === 'last_30_days') {
    return { startDate: addDays(-29), endDate: todayKey };
  }
  return { startDate: `${todayKey.slice(0, 7)}-01`, endDate: todayKey };
}

export function validateAnomalyDateRange(
  startDate: string,
  endDate: string,
): { valid: boolean; error: string | null } {
  if (!startDate || !endDate) return { valid: true, error: null };
  const s = startDate.slice(0, 10);
  const e = endDate.slice(0, 10);
  if (s > e) {
    return { valid: false, error: 'From date cannot be after To date.' };
  }
  const sMs = Date.parse(`${s}T00:00:00Z`);
  const eMs = Date.parse(`${e}T00:00:00Z`);
  if (Number.isFinite(sMs) && Number.isFinite(eMs)) {
    const span = Math.floor((eMs - sMs) / 86_400_000) + 1;
    if (span > 366) {
      return { valid: false, error: 'Date range cannot exceed 366 days.' };
    }
  }
  return { valid: true, error: null };
}

export function doesTransitionRequireNotes(
  currentStatus: AnomalyStatus,
  nextStatus: AnomalyStatus,
): boolean {
  if (nextStatus === 'RESOLVED' || nextStatus === 'DISMISSED') return true;
  return nextStatus === 'OPEN' && (currentStatus === 'RESOLVED' || currentStatus === 'DISMISSED');
}

export function getAvailableStatusTransitions(currentStatus: AnomalyStatus): AnomalyStatus[] {
  switch (currentStatus) {
    case 'OPEN':
      return ['ACKNOWLEDGED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'];
    case 'ACKNOWLEDGED':
      return ['UNDER_REVIEW', 'RESOLVED', 'DISMISSED', 'OPEN'];
    case 'UNDER_REVIEW':
      return ['RESOLVED', 'DISMISSED', 'OPEN'];
    case 'RESOLVED':
    case 'DISMISSED':
      return ['OPEN'];
    default:
      return [];
  }
}

export function buildAnomalyKpiSummary(overview: AnomalyOverviewStats | undefined) {
  const total = overview?.totalAnomalies ?? 0;
  const highOpen = overview?.highSeverityOpenCount ?? 0;
  const highTotal = overview?.highSeverityCount ?? highOpen;
  const open = overview?.openCount ?? 0;
  const inReview = (overview?.acknowledgedCount ?? 0) + (overview?.underReviewCount ?? 0);
  const unresolved = open + inReview;
  const resolved = overview?.resolvedCount ?? 0;
  const dismissed = overview?.dismissedCount ?? 0;

  return {
    total,
    highTotal,
    highOpen,
    open,
    inReview,
    unresolved,
    resolved,
    dismissed,
  };
}

export function canRoleAccessAnomalyControls(role: SystemRole): {
  canView: boolean;
  canRunDetection: boolean;
  canEditRules: boolean;
  canFilterTeams: boolean;
  canFilterEmployees: boolean;
} {
  const isOrgAdmin = role === 'ORGANIZATION_ADMIN';
  const isTeamLeader = role === 'TEAM_LEADER';
  return {
    canView: isOrgAdmin || isTeamLeader,
    canRunDetection: isOrgAdmin,
    canEditRules: isOrgAdmin,
    canFilterTeams: isOrgAdmin || isTeamLeader,
    canFilterEmployees: isOrgAdmin || isTeamLeader,
  };
}
