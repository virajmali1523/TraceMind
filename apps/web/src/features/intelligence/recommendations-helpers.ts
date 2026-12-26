import type {
  OperationalRecommendationRecord,
  RecommendationCategory,
  RecommendationGenerationSource,
  RecommendationOverviewStats,
  RecommendationPriority,
  RecommendationStatus,
} from '@tracemind/shared-types';
import { SystemRole } from '@tracemind/shared-types';
import { formatCount, formatDecimal } from '@/lib/format';

export type RecommendationDatePreset = 'all' | 'today' | 'last_7_days' | 'last_30_days' | 'custom';
export type RecommendationSortBy = 'lastEvaluatedAt' | 'priority' | 'firstGeneratedAt';

export const RECOMMENDATION_CATEGORY_OPTIONS: Array<{ value: RecommendationCategory | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'ATTENDANCE', label: 'Attendance' },
  { value: 'VISITS', label: 'Visits' },
  { value: 'ASSIGNMENTS', label: 'Assignments' },
  { value: 'CUSTOMERS', label: 'Customers' },
  { value: 'WORKFORCE', label: 'Workforce' },
];

export const RECOMMENDATION_PRIORITY_OPTIONS: Array<{ value: RecommendationPriority | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Priorities' },
  { value: 'HIGH', label: 'High Priority' },
  { value: 'MEDIUM', label: 'Medium Priority' },
  { value: 'LOW', label: 'Low Priority' },
];

export const RECOMMENDATION_STATUS_OPTIONS: Array<{ value: RecommendationStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'IMPLEMENTED', label: 'Implemented' },
  { value: 'DISMISSED', label: 'Dismissed' },
  { value: 'EXPIRED', label: 'Expired' },
];

export const RECOMMENDATION_SOURCE_OPTIONS: Array<{
  value: RecommendationGenerationSource | 'ALL';
  label: string;
}> = [
  { value: 'ALL', label: 'All Sources' },
  { value: 'ANOMALY_LINKED', label: 'Anomaly-Linked' },
  { value: 'DIRECT_OPERATIONAL', label: 'Direct Operational' },
];

export const RECOMMENDATION_RULE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All Rules' },
  { value: 'REVIEW_REPEATED_LATE_ATTENDANCE', label: 'Review Repeated Late Attendance' },
  { value: 'REVIEW_INCOMPLETE_ATTENDANCE', label: 'Review Incomplete Attendance' },
  { value: 'REVIEW_ATTENDANCE_RECORD_GAPS', label: 'Review Unlogged Attendance Days' },
  { value: 'REVIEW_ATTENDANCE_TRENDS', label: 'Review Team Attendance Decline' },
  { value: 'REVIEW_REPEATED_VISIT_REJECTIONS', label: 'Review Repeated Visit Rejections' },
  { value: 'REVIEW_MISSED_VISITS', label: 'Review Missed Visits' },
  { value: 'REVIEW_VISIT_VERIFICATION_ISSUES', label: 'Review Visit Verification Issues' },
  { value: 'REVIEW_INCOMPLETE_VISITS', label: 'Review Incomplete Visit Checkouts' },
  { value: 'REVIEW_VISIT_COMPLETION_DECLINE', label: 'Review Visit Completion Decline' },
  { value: 'REVIEW_OVERDUE_ASSIGNMENTS', label: 'Review Overdue Assignments' },
  { value: 'REVIEW_HIGH_PRIORITY_OVERDUE_ASSIGNMENTS', label: 'Prioritize Overdue High Assignments' },
  { value: 'REVIEW_ASSIGNMENT_COMPLETION_DECLINE', label: 'Review Assignment Completion Decline' },
  { value: 'REVIEW_ASSIGNMENT_WORKLOAD_DISTRIBUTION', label: 'Review Assignment Workload Balance' },
  { value: 'REVIEW_CUSTOMER_ENGAGEMENT_DECLINE', label: 'Review Customer Engagement Decline' },
  { value: 'REVIEW_MISSED_CUSTOMER_ENGAGEMENTS', label: 'Review Missed Customer Engagements' },
  { value: 'REVIEW_TEAM_OPERATIONAL_TRENDS', label: 'Review Compound Team Signals' },
  { value: 'REVIEW_OPERATIONAL_DATA_QUALITY', label: 'Review Operational Data Quality' },
];

export const RECOMMENDATION_SORT_OPTIONS: Array<{ value: RecommendationSortBy; label: string }> = [
  { value: 'lastEvaluatedAt', label: 'Most Recently Evaluated' },
  { value: 'priority', label: 'Highest Priority First' },
  { value: 'firstGeneratedAt', label: 'Newest First Generated' },
];

export const PRIORITY_META: Record<
  RecommendationPriority,
  { label: string; shortLabel: string; variant: 'danger' | 'warning' | 'neutral' }
> = {
  HIGH: { label: 'High Priority', shortLabel: 'HIGH', variant: 'danger' },
  MEDIUM: { label: 'Medium Priority', shortLabel: 'MEDIUM', variant: 'warning' },
  LOW: { label: 'Low Priority', shortLabel: 'LOW', variant: 'neutral' },
};

export const RECOMMENDATION_STATUS_META: Record<
  RecommendationStatus,
  { label: string; variant: 'danger' | 'warning' | 'secondary' | 'success' | 'neutral' }
> = {
  OPEN: { label: 'Open', variant: 'danger' },
  ACKNOWLEDGED: { label: 'Acknowledged', variant: 'warning' },
  IN_PROGRESS: { label: 'In Progress', variant: 'secondary' },
  IMPLEMENTED: { label: 'Implemented', variant: 'success' },
  DISMISSED: { label: 'Dismissed', variant: 'neutral' },
  EXPIRED: { label: 'Expired', variant: 'neutral' },
};

export const RECOMMENDATION_CATEGORY_LABELS: Record<
  RecommendationCategory,
  { full: string; short: string }
> = {
  ATTENDANCE: { full: 'Attendance', short: 'Attend.' },
  VISITS: { full: 'Visits', short: 'Visits' },
  ASSIGNMENTS: { full: 'Assignments', short: 'Assign.' },
  CUSTOMERS: { full: 'Customers', short: 'Cust.' },
  WORKFORCE: { full: 'Workforce & Ops', short: 'Workforce' },
};

const ACTION_TYPE_LABELS: Record<string, string> = {
  SCHEDULE_AND_SHIFT_REVIEW: 'Schedule & Shift Review',
  ATTENDANCE_LOG_RECONCILIATION: 'Attendance Log Reconciliation',
  LEAVE_AND_ROSTER_CHECK: 'Leave & Roster Verification',
  TEAM_ATTENDANCE_CADENCE_REVIEW: 'Team Attendance Cadence Review',
  VISIT_VERIFICATION_COACHING: 'Visit Verification Alignment',
  VISIT_COVERAGE_REBALANCING: 'Visit Coverage Rebalancing',
  VISIT_CHECKIN_STANDARDS_REVIEW: 'Visit Check-In Standards Review',
  VISIT_COMPLETION_FOLLOWUP: 'Visit Completion Follow-Up',
  ASSIGNMENT_DEADLINE_TRIAGE: 'Assignment Deadline Triage',
  PRIORITY_ASSIGNMENT_ESCALATION: 'High-Priority Task Escalation',
  ASSIGNMENT_WORKFLOW_REVIEW: 'Assignment Workflow Review',
  TEAM_WORKLOAD_REBALANCING: 'Team Workload Rebalancing',
  CUSTOMER_COVERAGE_REVIEW: 'Customer Coverage Review',
  CUSTOMER_FOLLOWUP_SCHEDULING: 'Customer Follow-Up Scheduling',
  CROSS_FUNCTIONAL_TEAM_CHECKIN: 'Cross-Functional Team Check-In',
  DATA_COMPLETENESS_HYGIENE: 'Operational Data Completeness Review',
  OPERATIONAL_REVIEW: 'Operational Management Review',
};

export function humanizeActionType(actionType: string | null | undefined): string {
  if (!actionType) return 'Operational Management Review';
  return (
    ACTION_TYPE_LABELS[actionType] ??
    actionType
      .toLowerCase()
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
  );
}

export function getRecommendationSource(
  rec: Pick<OperationalRecommendationRecord, 'source' | 'sourceAnomalyId'>,
): RecommendationGenerationSource {
  if (rec.source) return rec.source;
  return rec.sourceAnomalyId ? 'ANOMALY_LINKED' : 'DIRECT_OPERATIONAL';
}

export function getRecommendationSourceLabel(
  source: RecommendationGenerationSource,
): string {
  return source === 'ANOMALY_LINKED'
    ? 'Anomaly-Linked Deterministic'
    : 'Direct Operational Rule';
}

export function formatRecMetricValue(raw: number | null | undefined, unit: string): {
  value: string;
  isUnavailable: boolean;
} {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) {
    return { value: 'Unavailable', isUnavailable: true };
  }
  const normalizedUnit = unit.toLowerCase();
  if (normalizedUnit.includes('percent') || normalizedUnit === '%') {
    return { value: `${formatDecimal(raw, 1)}%`, isUnavailable: false };
  }
  if (Number.isInteger(raw)) {
    return {
      value: `${formatCount(raw)}${unit && normalizedUnit !== 'count' ? ` ${unit}` : ''}`,
      isUnavailable: false,
    };
  }
  return {
    value: `${formatDecimal(raw, 2)}${unit ? ` ${unit}` : ''}`,
    isUnavailable: false,
  };
}

export interface SupportingEvidenceItem {
  label: string;
  value: string;
  hint?: string;
}

export interface RecommendationEvidenceView {
  items: SupportingEvidenceItem[];
  sourceAnomalyIds: string[];
  hasRawMetadata: boolean;
}

export function formatRecommendationEvidence(
  rec: OperationalRecommendationRecord,
): RecommendationEvidenceView {
  const ev =
    rec.evidence && typeof rec.evidence === 'object' && !Array.isArray(rec.evidence)
      ? rec.evidence
      : {};
  const items: SupportingEvidenceItem[] = [];
  const sourceAnomalyIds: string[] = [];

  if (typeof ev.sampleSize === 'number') {
    items.push({ label: 'Evaluated Sample Size', value: `${formatCount(ev.sampleSize)} item(s)` });
  }
  if (typeof ev.occurrenceCount === 'number') {
    items.push({ label: 'Recurring Observations', value: `${formatCount(ev.occurrenceCount)}x` });
  }
  if (Array.isArray(ev.categories) && ev.categories.length > 0) {
    items.push({
      label: 'Affected Signal Domains',
      value: ev.categories.map((c) => String(c)).join(', '),
    });
  }
  if (Array.isArray(ev.ruleBreakdown) && ev.ruleBreakdown.length > 0) {
    items.push({
      label: 'Contributing Hygiene Rules',
      value: ev.ruleBreakdown.map((r) => String(r)).join(', '),
    });
  }
  if (Array.isArray(ev.missedVisitIds) && ev.missedVisitIds.length > 0) {
    items.push({
      label: 'Missed / Overdue Visits Referenced',
      value: formatCount(ev.missedVisitIds.length),
    });
  }
  if (Array.isArray(ev.overdueAssignmentIds) && ev.overdueAssignmentIds.length > 0) {
    items.push({
      label: 'Overdue Assignments Referenced',
      value: formatCount(ev.overdueAssignmentIds.length),
    });
  }
  if (Array.isArray(ev.anomalyIds)) {
    for (const id of ev.anomalyIds) {
      if (typeof id === 'string') sourceAnomalyIds.push(id);
    }
  }
  if (Array.isArray(ev.hygieneAnomalyIds)) {
    for (const id of ev.hygieneAnomalyIds) {
      if (typeof id === 'string') sourceAnomalyIds.push(id);
    }
  }
  if (sourceAnomalyIds.length > 0) {
    items.push({
      label: 'Synthesized Active Anomalies',
      value: `${formatCount(sourceAnomalyIds.length)} signal(s)`,
    });
  }

  const srcEv =
    ev.sourceEvidence && typeof ev.sourceEvidence === 'object' && !Array.isArray(ev.sourceEvidence)
      ? (ev.sourceEvidence as Record<string, unknown>)
      : {};
  if (typeof srcEv.sampleSize === 'number' && !items.some((i) => i.label === 'Evaluated Sample Size')) {
    items.push({ label: 'Anomaly Sample Size', value: `${formatCount(srcEv.sampleSize)} record(s)` });
  }
  if (Array.isArray(srcEv.dates) && srcEv.dates.length > 0) {
    items.push({
      label: 'Observed Incident Dates',
      value: srcEv.dates.slice(0, 6).map(String).join(', '),
    });
  }

  items.push({ label: 'Evidence Version', value: `v${rec.evidenceVersion}` });

  return {
    items,
    sourceAnomalyIds: Array.from(new Set(sourceAnomalyIds)),
    hasRawMetadata: Object.keys(ev).length > 0,
  };
}

export interface OutcomeEvaluationSummary {
  baselineSummary: string;
  actionSummary: string;
  implementedLabel: string;
  lastEvaluatedLabel: string;
  evaluationStatusLabel: string;
  limitationNote: string;
}

export function buildOutcomeEvaluationSummary(
  rec: OperationalRecommendationRecord,
): OutcomeEvaluationSummary {
  const firstRef = rec.metricReferences[0];
  const baselineSummary = firstRef
    ? `${firstRef.label}: ${formatRecMetricValue(firstRef.observedValue, firstRef.unit).value}${
        firstRef.baselineOrThreshold !== null
          ? ` (threshold/baseline ${formatRecMetricValue(firstRef.baselineOrThreshold, firstRef.unit).value})`
          : ''
      }`
    : 'Baseline metric snapshot unavailable for this record.';

  const actionSummary =
    rec.suggestedActions[0] ?? humanizeActionType(rec.suggestedActionType);

  const implementedLabel = rec.implementedAt
    ? rec.implementedAt.slice(0, 16).replace('T', ' ') + ' UTC'
    : 'Not recorded as implemented yet';

  const lastEvaluatedLabel = `${rec.lastEvaluatedAt.slice(0, 16).replace('T', ' ')} UTC (Period ${rec.reportingPeriodStart.slice(0, 10)} to ${rec.reportingPeriodEnd.slice(0, 10)})`;

  let evaluationStatusLabel = 'Pending Management Review';
  if (rec.status === 'IMPLEMENTED') {
    evaluationStatusLabel = 'Implemented — Manual Follow-Up Only (No Automated Causal Attribution)';
  } else if (rec.status === 'EXPIRED') {
    evaluationStatusLabel = 'Condition Superseded / Window Expired';
  } else if (rec.status === 'DISMISSED') {
    evaluationStatusLabel = 'Dismissed as Operational Exception';
  } else if (rec.status === 'IN_PROGRESS' || rec.status === 'ACKNOWLEDGED') {
    evaluationStatusLabel = 'Under Active Management Review';
  }

  return {
    baselineSummary,
    actionSummary,
    implementedLabel,
    lastEvaluatedLabel,
    evaluationStatusLabel,
    limitationNote:
      'TraceMind records trigger baselines, review timestamps, and subsequent re-evaluations, but does not perform automated counterfactual causal outcome attribution.',
  };
}

export function buildRecommendationEntityLabel(rec: OperationalRecommendationRecord): string {
  const parts: string[] = [];
  if (rec.employeeName) parts.push(rec.employeeName);
  if (rec.customerName) parts.push(rec.customerName);
  if (rec.teamName) parts.push(rec.teamName);
  if (parts.length === 0 && rec.organizationName) parts.push(rec.organizationName);
  return parts.join(' · ') || 'Organization Scope';
}

export function buildRecommendationModuleLink(rec: OperationalRecommendationRecord): string {
  const params = new URLSearchParams();
  if (rec.employeeId) params.set('employeeId', rec.employeeId);
  if (rec.teamId) params.set('teamId', rec.teamId);
  if (rec.customerId) params.set('customerId', rec.customerId);
  const qs = params.toString();

  switch (rec.category) {
    case 'ATTENDANCE':
      return `/attendance${qs ? `?${qs}` : ''}`;
    case 'VISITS':
      return `/visits${qs ? `?${qs}` : ''}`;
    case 'ASSIGNMENTS':
      return `/assignments${qs ? `?${qs}` : ''}`;
    case 'CUSTOMERS':
      return `/customers${qs ? `?${qs}` : ''}`;
    default:
      return `/workforce${qs ? `?${qs}` : ''}`;
  }
}

export function formatDateKeyInTimezone(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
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

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function computeRecommendationDatePresetRange(
  preset: RecommendationDatePreset,
  timezone: string,
  now = new Date(),
): { startDate: string; endDate: string } {
  if (preset === 'all' || preset === 'custom') {
    return { startDate: '', endDate: '' };
  }
  const todayKey = formatDateKeyInTimezone(now, timezone);
  if (preset === 'today') {
    return { startDate: todayKey, endDate: todayKey };
  }
  if (preset === 'last_7_days') {
    return { startDate: addDaysToKey(todayKey, -6), endDate: todayKey };
  }
  return { startDate: addDaysToKey(todayKey, -29), endDate: todayKey };
}

export function validateRecommendationDateRange(
  startDate: string,
  endDate: string,
): { valid: boolean; error: string | null } {
  if (!startDate && !endDate) return { valid: true, error: null };
  if (startDate && endDate) {
    if (startDate > endDate) {
      return { valid: false, error: 'From date cannot be after To date.' };
    }
    const startMs = Date.parse(`${startDate}T00:00:00Z`);
    const endMs = Date.parse(`${endDate}T00:00:00Z`);
    const diffDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
    if (diffDays > 366) {
      return { valid: false, error: 'Date range cannot exceed 366 days.' };
    }
  }
  return { valid: true, error: null };
}

export function buildRecommendationKpiSummary(
  overview: RecommendationOverviewStats | undefined,
): {
  total: number;
  highPriorityOpen: number;
  highPriorityTotal: number;
  pendingActionable: number;
  openCount: number;
  acknowledgedAndInProgress: number;
  implementedCount: number;
  dismissedAndExpiredCount: number;
} {
  if (!overview) {
    return {
      total: 0,
      highPriorityOpen: 0,
      highPriorityTotal: 0,
      pendingActionable: 0,
      openCount: 0,
      acknowledgedAndInProgress: 0,
      implementedCount: 0,
      dismissedAndExpiredCount: 0,
    };
  }
  const highPriorityTotal =
    overview.highPriorityCount ??
    overview.byPriority.find((p) => p.priority === 'HIGH')?.count ??
    0;
  const acknowledgedAndInProgress = overview.acknowledgedCount + overview.inProgressCount;
  return {
    total: overview.totalRecommendations,
    highPriorityOpen: overview.highPriorityOpenCount,
    highPriorityTotal,
    pendingActionable: overview.openCount + acknowledgedAndInProgress,
    openCount: overview.openCount,
    acknowledgedAndInProgress,
    implementedCount: overview.implementedCount,
    dismissedAndExpiredCount: overview.dismissedCount + overview.expiredCount,
  };
}

export function getAvailableRecommendationTransitions(
  status: RecommendationStatus,
): RecommendationStatus[] {
  switch (status) {
    case 'OPEN':
      return ['ACKNOWLEDGED', 'IN_PROGRESS', 'IMPLEMENTED', 'DISMISSED'];
    case 'ACKNOWLEDGED':
      return ['IN_PROGRESS', 'IMPLEMENTED', 'DISMISSED', 'OPEN'];
    case 'IN_PROGRESS':
      return ['IMPLEMENTED', 'DISMISSED', 'OPEN'];
    case 'IMPLEMENTED':
    case 'DISMISSED':
    case 'EXPIRED':
      return ['OPEN'];
    default:
      return [];
  }
}

export function doesRecTransitionRequireNotes(
  fromStatus: RecommendationStatus,
  toStatus: RecommendationStatus,
): boolean {
  if (toStatus === 'IMPLEMENTED' || toStatus === 'DISMISSED') return true;
  if (
    toStatus === 'OPEN' &&
    (fromStatus === 'IMPLEMENTED' || fromStatus === 'DISMISSED' || fromStatus === 'EXPIRED')
  ) {
    return true;
  }
  return false;
}

export function canRoleAccessRecommendationControls(role: SystemRole): {
  canViewWorkspace: boolean;
  canEvaluateNow: boolean;
  canViewRules: boolean;
  canReviewLifecycle: boolean;
  canDiscussWithAi: boolean;
  scopeLabel: string;
} {
  if (role === SystemRole.ORGANIZATION_ADMIN) {
    return {
      canViewWorkspace: true,
      canEvaluateNow: true,
      canViewRules: true,
      canReviewLifecycle: true,
      canDiscussWithAi: true,
      scopeLabel: 'Organization Scope',
    };
  }
  if (role === SystemRole.TEAM_LEADER) {
    return {
      canViewWorkspace: true,
      canEvaluateNow: false,
      canViewRules: true,
      canReviewLifecycle: true,
      canDiscussWithAi: true,
      scopeLabel: 'Team Leader Scope',
    };
  }
  return {
    canViewWorkspace: false,
    canEvaluateNow: false,
    canViewRules: false,
    canReviewLifecycle: false,
    canDiscussWithAi: false,
    scopeLabel: 'Restricted',
  };
}
