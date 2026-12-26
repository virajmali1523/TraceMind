import type {
  AIBriefingGenerationMode,
  AIBriefingScopeType,
  IntelligenceReportFormat,
  IntelligenceReportOverviewStats,
  IntelligenceReportRecord,
  IntelligenceReportStatus,
  IntelligenceReportSummaryRecord,
  IntelligenceReportType,
} from '@tracemind/shared-types';
import { SystemRole } from '@tracemind/shared-types';
import { formatCount, formatDecimal } from '@/lib/format';

export type ReportDatePreset = 'all' | 'today' | 'last_7_days' | 'last_30_days' | 'custom';
export type ReportSortBy = 'generatedAt' | 'createdAt' | 'title' | 'reportType';

export interface ReportTemplateMeta {
  type: IntelligenceReportType;
  label: string;
  shortLabel: string;
  description: string;
  supportedScopes: string;
  dataSourcesNote: string;
}

export const REPORT_TEMPLATE_CATALOG: Record<IntelligenceReportType, ReportTemplateMeta> = {
  EXECUTIVE_PERFORMANCE: {
    type: 'EXECUTIVE_PERFORMANCE',
    label: 'Executive Performance',
    shortLabel: 'Executive',
    description:
      'Cross-domain operational summary combining workforce attendance, visit execution, assignment completion, anomalies, and management recommendations.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Attendance Logs, Customer Visits, Assignments, Anomalies & Recommendations',
  },
  ATTENDANCE: {
    type: 'ATTENDANCE',
    label: 'Attendance Operations',
    shortLabel: 'Attendance',
    description:
      'Employee and team check-in attendance breakdown, late arrivals, half-days, absences, and shift completion metrics.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Attendance Records, Shift Logs, Anomalies & Recommendations',
  },
  VISIT_PERFORMANCE: {
    type: 'VISIT_PERFORMANCE',
    label: 'Visit Performance',
    shortLabel: 'Visits',
    description:
      'Customer visit completion rates, verification outcomes, flagged visits, and employee/team execution breakdowns.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Visit Records, Verification Audits, Anomalies & Recommendations',
  },
  ASSIGNMENT_PERFORMANCE: {
    type: 'ASSIGNMENT_PERFORMANCE',
    label: 'Assignment Delivery',
    shortLabel: 'Assignments',
    description:
      'Task completion rates, overdue assignment volumes, priority distribution, and team delivery performance.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Assignments, Task Status History, Anomalies & Recommendations',
  },
  WORKFORCE_OPERATIONS: {
    type: 'WORKFORCE_OPERATIONS',
    label: 'Workforce Operations',
    shortLabel: 'Workforce',
    description:
      'Consolidated team leader and employee operational scorecards spanning attendance, visit verification, and task throughput.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Employee Scorecards, Attendance, Visits & Assignments',
  },
  CUSTOMER_ENGAGEMENT: {
    type: 'CUSTOMER_ENGAGEMENT',
    label: 'Customer Engagement',
    shortLabel: 'Customers',
    description:
      'Account-level customer visit frequency, verified interactions, assignment activity, and engagement coverage.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Customer Directory, Visits, Assignments & Related Signals',
  },
  ANOMALY_REVIEW: {
    type: 'ANOMALY_REVIEW',
    label: 'Anomaly Review',
    shortLabel: 'Anomalies',
    description:
      'Deterministic operational anomaly digest detailing rule triggers, severity spread, recurrence counts, and review advisories.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'Operational Anomalies, Rule Triggers & Follow-up Recommendations',
  },
  CUSTOM_INTELLIGENCE: {
    type: 'CUSTOM_INTELLIGENCE',
    label: 'Custom Multi-Domain',
    shortLabel: 'Custom',
    description:
      'Comprehensive multi-section operational intelligence snapshot spanning all authorized workforce, customer, anomaly, and recommendation datasets.',
    supportedScopes: 'Organization or Team',
    dataSourcesNote: 'All Authorized Operational Modules',
  },
};

export const REPORT_TYPE_VALUES: IntelligenceReportType[] = [
  'EXECUTIVE_PERFORMANCE',
  'ATTENDANCE',
  'VISIT_PERFORMANCE',
  'ASSIGNMENT_PERFORMANCE',
  'WORKFORCE_OPERATIONS',
  'CUSTOMER_ENGAGEMENT',
  'ANOMALY_REVIEW',
  'CUSTOM_INTELLIGENCE',
];

export const REPORT_TYPE_FILTER_OPTIONS: Array<{
  value: IntelligenceReportType | 'ALL';
  label: string;
}> = [
  { value: 'ALL', label: 'All Templates' },
  ...REPORT_TYPE_VALUES.map((type) => ({
    value: type,
    label: REPORT_TEMPLATE_CATALOG[type].label,
  })),
];

export const REPORT_TEMPLATE_OPTIONS: Array<{
  value: IntelligenceReportType;
  label: string;
  description: string;
}> = REPORT_TYPE_VALUES.map((type) => ({
  value: type,
  label: REPORT_TEMPLATE_CATALOG[type].label,
  description: REPORT_TEMPLATE_CATALOG[type].supportedScopes,
}));

export const REPORT_CADENCE_OPTIONS: Array<{
  value: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
  label: string;
}> = [
  { value: 'WEEKLY', label: 'Last Completed 7 Days' },
  { value: 'DAILY', label: 'Yesterday (Completed Day)' },
  { value: 'MONTHLY', label: 'Last Completed 30 Days' },
  { value: 'CUSTOM', label: 'Custom Date Range' },
];

export const SCHEDULE_FREQUENCY_OPTIONS: Array<{
  value: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  label: string;
}> = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
];

export const REPORT_STATUS_META: Record<
  IntelligenceReportStatus,
  {
    label: string;
    variant: 'success' | 'warning' | 'danger' | 'neutral' | 'secondary';
  }
> = {
  COMPLETED: { label: 'Completed', variant: 'success' },
  GENERATING: { label: 'Generating', variant: 'warning' },
  QUEUED: { label: 'Queued', variant: 'secondary' },
  FAILED: { label: 'Failed', variant: 'danger' },
  CANCELLED: { label: 'Cancelled', variant: 'neutral' },
};

export const REPORT_STATUS_FILTER_OPTIONS: Array<{
  value: IntelligenceReportStatus | 'ALL';
  label: string;
}> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'GENERATING', label: 'Generating' },
  { value: 'QUEUED', label: 'Queued' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const REPORT_SCOPE_FILTER_OPTIONS: Array<{
  value: AIBriefingScopeType | 'ALL';
  label: string;
}> = [
  { value: 'ALL', label: 'All Authorized Scopes' },
  { value: 'ORGANIZATION', label: 'Organization-Wide' },
  { value: 'TEAM', label: 'Team-Scoped' },
];

export const REPORT_MODE_FILTER_OPTIONS: Array<{
  value: AIBriefingGenerationMode | 'ALL';
  label: string;
}> = [
  { value: 'ALL', label: 'All Sources' },
  { value: 'ON_DEMAND', label: 'On-Demand' },
  { value: 'SCHEDULED', label: 'Scheduled' },
];

export const REPORT_SORT_OPTIONS: Array<{ value: ReportSortBy; label: string }> = [
  { value: 'generatedAt', label: 'Most Recently Generated' },
  { value: 'createdAt', label: 'Newest Requested First' },
  { value: 'title', label: 'Title (A–Z)' },
  { value: 'reportType', label: 'Template Type' },
];

export const REPORT_DATE_PRESET_OPTIONS: Array<{ value: ReportDatePreset; label: string }> = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'custom', label: 'Custom Range' },
];

export const REPORT_FORMATS: IntelligenceReportFormat[] = ['PDF', 'XLSX', 'CSV'];

export function canRoleAccessReportsControls(role: SystemRole): {
  canViewWorkspace: boolean;
  canSelectOrganizationScope: boolean;
  canGenerate: boolean;
  canManageSchedules: boolean;
  canDiscussWithAi: boolean;
  scopeLabel: string;
} {
  if (role === SystemRole.ORGANIZATION_ADMIN) {
    return {
      canViewWorkspace: true,
      canSelectOrganizationScope: true,
      canGenerate: true,
      canManageSchedules: true,
      canDiscussWithAi: true,
      scopeLabel: 'Organization Scope',
    };
  }
  if (role === SystemRole.TEAM_LEADER) {
    return {
      canViewWorkspace: true,
      canSelectOrganizationScope: false,
      canGenerate: true,
      canManageSchedules: true,
      canDiscussWithAi: true,
      scopeLabel: 'Team Scope',
    };
  }
  return {
    canViewWorkspace: false,
    canSelectOrganizationScope: false,
    canGenerate: false,
    canManageSchedules: false,
    canDiscussWithAi: false,
    scopeLabel: 'Restricted',
  };
}

export function canActorDeleteReport(
  report: Pick<IntelligenceReportSummaryRecord, 'requestedByUserId'>,
  actorId: string | undefined,
  role: SystemRole,
): boolean {
  if (role === SystemRole.ORGANIZATION_ADMIN) return true;
  if (role === SystemRole.TEAM_LEADER) {
    return Boolean(actorId) && report.requestedByUserId === actorId;
  }
  return false;
}

export function buildReportKpiSummary(
  overview: IntelligenceReportOverviewStats | null | undefined,
): {
  total: number;
  completed: number;
  processing: number;
  failed: number;
  cancelled: number;
} {
  if (!overview) {
    return { total: 0, completed: 0, processing: 0, failed: 0, cancelled: 0 };
  }
  return {
    total: overview.totalReports,
    completed: overview.completedCount,
    processing: overview.processingCount,
    failed: overview.failedCount,
    cancelled: overview.cancelledCount,
  };
}

export function formatReportDateKeyInTimezone(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = new Date(`${dateKey}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function computeReportDatePresetRange(
  preset: ReportDatePreset,
  timezone: string,
): { startDate: string; endDate: string } {
  if (preset === 'all' || preset === 'custom') {
    return { startDate: '', endDate: '' };
  }
  const today = formatReportDateKeyInTimezone(new Date(), timezone);
  if (preset === 'today') {
    return { startDate: today, endDate: today };
  }
  if (preset === 'last_7_days') {
    return { startDate: addDaysToDateKey(today, -6), endDate: today };
  }
  return { startDate: addDaysToDateKey(today, -29), endDate: today };
}

export function validateReportDateRange(
  startDate: string,
  endDate: string,
  maxDays = 366,
): { valid: boolean; error: string | null } {
  if (!startDate && !endDate) return { valid: true, error: null };
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (startDate && !dateRegex.test(startDate)) {
    return { valid: false, error: 'Start date must follow YYYY-MM-DD format.' };
  }
  if (endDate && !dateRegex.test(endDate)) {
    return { valid: false, error: 'End date must follow YYYY-MM-DD format.' };
  }
  if (startDate && endDate) {
    const startDt = new Date(`${startDate}T00:00:00.000Z`);
    const endDt = new Date(`${endDate}T00:00:00.000Z`);
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
      return { valid: false, error: 'Invalid calendar date supplied.' };
    }
    if (startDt > endDt) {
      return { valid: false, error: 'Start date cannot be later than end date.' };
    }
    const daySpan = Math.floor((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1;
    if (daySpan > maxDays) {
      return { valid: false, error: `Date range cannot exceed ${maxDays} days.` };
    }
  }
  return { valid: true, error: null };
}

export function previewReportCadencePeriod(
  cadence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM',
  startDate: string,
  endDate: string,
  timezone: string,
): string {
  const today = formatReportDateKeyInTimezone(new Date(), timezone);
  if (cadence === 'DAILY') {
    const d = addDaysToDateKey(today, -1);
    return `${d} (${timezone})`;
  }
  if (cadence === 'WEEKLY') {
    return `${addDaysToDateKey(today, -7)} to ${addDaysToDateKey(today, -1)} (${timezone})`;
  }
  if (cadence === 'MONTHLY') {
    return `${addDaysToDateKey(today, -30)} to ${addDaysToDateKey(today, -1)} (${timezone})`;
  }
  if (startDate && endDate) {
    return `${startDate} to ${endDate} (${timezone})`;
  }
  return `Select valid start and end dates (${timezone})`;
}

export function getReportProvenanceInfo(report: Pick<
  IntelligenceReportSummaryRecord,
  'isSystemFallback' | 'provider' | 'model'
>): { label: string; isAiGenerated: boolean } {
  if (report.isSystemFallback || !report.provider || report.provider === 'system-deterministic') {
    return { label: 'System-Generated Narrative', isAiGenerated: false };
  }
  return {
    label: `AI-Assisted (${report.model ?? report.provider})`,
    isAiGenerated: true,
  };
}

export function getReportScopeLabel(
  report: Pick<IntelligenceReportSummaryRecord, 'scopeType' | 'teamName' | 'organizationName'>,
): string {
  if (report.scopeType === 'TEAM') {
    return report.teamName ?? 'Authorized Team Scope';
  }
  if (report.scopeType === 'ORGANIZATION') {
    return report.organizationName ?? 'Organization-Wide';
  }
  return 'Platform Operations';
}

export function formatMetricRate(value: unknown): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable';
  return `${formatDecimal(value, 1)}%`;
}

export function formatMetricCount(value: unknown): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable';
  return formatCount(value);
}

export function formatReportFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function buildReportListConciseSummary(report: IntelligenceReportSummaryRecord): string {
  const scopeLabel = getReportScopeLabel(report);
  const completedCount = report.availableFormats.length;
  const formatText =
    completedCount > 0 ? report.availableFormats.join(', ') : 'No exported file yet';
  return `${scopeLabel} • ${formatText}`;
}

export interface ParsedReportSnapshot {
  kpis: Record<
    string,
    { current?: number | null; previous?: number | null; deltaPercent?: number | null }
  >;
  comparisons: Array<{
    metric: string;
    label: string;
    current: number | null;
    previous: number | null;
    deltaPercent: number | null;
  }>;
  attendanceRows: Array<{
    employeeId?: string;
    name: string;
    teamName: string;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    attendanceRate: number | null;
  }>;
  visitRows: Array<{
    employeeId?: string;
    name: string;
    teamName: string;
    totalVisits: number;
    completedVisits: number;
    verifiedVisits: number;
    flaggedVisits: number;
  }>;
  assignmentRows: Array<{
    employeeId?: string;
    name: string;
    teamName?: string;
    totalAssignments: number;
    completedAssignments: number;
    overdueAssignments?: number;
    completionRate?: number | null;
  }>;
  customerRows: Array<{
    customerId?: string;
    name: string;
    city: string | null;
    totalVisits: number;
    verifiedVisits: number;
    totalAssignments: number;
  }>;
  anomalies: Array<{
    id: string;
    ruleCode: string;
    category: string;
    severity: string;
    status: string;
    title: string;
    summary: string;
    occurrenceCount: number;
    lastDetectedAt: string;
  }>;
  recommendations: Array<{
    id: string;
    ruleCode: string;
    category: string;
    priority: string;
    status: string;
    title: string;
    summary: string;
    sourceAnomalyId?: string | null;
  }>;
  metricDefinitions: Array<{ key: string; label: string; formula: string }>;
}

export function parseReportSnapshot(
  snapshot: IntelligenceReportRecord['reportSnapshot'],
): ParsedReportSnapshot {
  const obj = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const kpis =
    obj.kpis && typeof obj.kpis === 'object'
      ? (obj.kpis as ParsedReportSnapshot['kpis'])
      : {};
  const comparisons = Array.isArray(obj.comparisons)
    ? (obj.comparisons as ParsedReportSnapshot['comparisons'])
    : [];
  const attendanceObj = obj.attendance as { employeeBreakdown?: ParsedReportSnapshot['attendanceRows'] } | undefined;
  const visitsObj = obj.visits as { employeeBreakdown?: ParsedReportSnapshot['visitRows'] } | undefined;
  const assignObj = obj.assignments as { employeeBreakdown?: ParsedReportSnapshot['assignmentRows'] } | undefined;
  const custObj = obj.customers as { customerBreakdown?: ParsedReportSnapshot['customerRows'] } | undefined;
  const anomaliesObj = obj.anomalies as { items?: ParsedReportSnapshot['anomalies'] } | undefined;
  const recsObj = obj.recommendations as { items?: ParsedReportSnapshot['recommendations'] } | undefined;
  const metricDefinitions = Array.isArray(obj.metricDefinitions)
    ? (obj.metricDefinitions as ParsedReportSnapshot['metricDefinitions'])
    : [];

  return {
    kpis,
    comparisons,
    attendanceRows: Array.isArray(attendanceObj?.employeeBreakdown) ? attendanceObj.employeeBreakdown : [],
    visitRows: Array.isArray(visitsObj?.employeeBreakdown) ? visitsObj.employeeBreakdown : [],
    assignmentRows: Array.isArray(assignObj?.employeeBreakdown) ? assignObj.employeeBreakdown : [],
    customerRows: Array.isArray(custObj?.customerBreakdown) ? custObj.customerBreakdown : [],
    anomalies: Array.isArray(anomaliesObj?.items) ? anomaliesObj.items : [],
    recommendations: Array.isArray(recsObj?.items) ? recsObj.items : [],
    metricDefinitions,
  };
}
