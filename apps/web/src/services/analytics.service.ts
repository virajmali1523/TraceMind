import { WEB_ENV } from '@/config/env';
import { apiRequest, getAccessToken } from '@/lib/api-client';
import { PaginatedResult } from '@tracemind/shared-types';

export type AnalyticsPreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export type AnalyticsTabKey =
  | 'overview'
  | 'attendance'
  | 'visits'
  | 'assignments'
  | 'workforce'
  | 'customers'
  | 'platform';

export interface AnalyticsFilterState {
  preset: AnalyticsPreset;
  startDate: string;
  endDate: string;
  organizationId: string;
  teamId: string;
  employeeId: string;
  customerId: string;
}

export interface KpiComparison {
  current: number;
  previous: number | null;
  delta: number | null;
  deltaPercent: number | null;
  direction: 'up' | 'down' | 'flat' | 'na';
}

export interface AnalyticsFilterOptions {
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    timezone: string;
  }>;
  teams: Array<{
    id: string;
    organizationId: string;
    name: string;
    leader: { id: string; firstName: string; lastName: string } | null;
  }>;
  employees: Array<{
    id: string;
    organizationId: string;
    firstName: string;
    lastName: string;
    employeeCode: string | null;
  }>;
  customers: Array<{
    id: string;
    organizationId: string;
    name: string;
    city: string | null;
  }>;
}

export interface ExecutiveOverviewResponse {
  period: {
    preset: AnalyticsPreset;
    startDate: string;
    endDate: string;
    prevStartDate: string;
    prevEndDate: string;
    timezone: string;
    timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
    dayCount: number;
  };
  attendanceScope?: 'FIELD_AGENT';
  denominators?: {
    attendanceRecorded: number;
    visitTotal: number;
    visitEligibleForVerification: number;
    assignmentTotal: number;
    assignmentEligible: number;
  };
  kpis: {
    totalEmployees: KpiComparison;
    activeEmployees: KpiComparison;
    attendanceRate: KpiComparison;
    completedVisits: KpiComparison;
    visitVerificationRate: KpiComparison;
    assignmentCompletionRate: KpiComparison;
    pendingAssignments: KpiComparison;
    overdueAssignments: KpiComparison;
  };
  trends: Array<{
    date: string;
    present: number;
    late: number;
    absent: number;
    halfDay: number;
    completedVisits: number;
    verifiedVisits: number;
    completedAssignments: number;
    activityEvents: number;
  }>;
  verificationDistribution: Array<{ status: string; count: number }>;
  comparisons: Array<{
    id: string;
    name: string;
    employeesCount: number;
    attendanceRate: number;
    completedVisits: number;
    visitVerificationRate: number;
    assignmentCompletionRate: number;
    leaderName?: string;
    isActive?: boolean;
  }>;
}

export interface AttendanceAnalyticsResponse {
  period: { startDate: string; endDate: string; timezone: string; dayCount: number };
  attendanceScope?: 'FIELD_AGENT';
  semanticsNote: string;
  metrics: {
    totalRecorded: number;
    presentRecords: number;
    absentRecords: number;
    lateRecords: number;
    halfDayRecords: number;
    incompleteRecords: number;
    attendanceRate: number;
    punctualityRate: number;
    avgWorkingMinutes: number;
  };
  dailyTrend: Array<{
    date: string;
    present: number;
    late: number;
    absent: number;
    halfDay: number;
    totalRecorded: number;
  }>;
  statusDistribution: Array<{ status: string; count: number }>;
  teamComparison: Array<{
    id: string;
    name: string;
    leaderName: string;
    employeesCount: number;
    attendanceRate: number;
  }>;
  employeeBreakdown: Array<{
    employeeId: string;
    name: string;
    employeeCode: string;
    teamName: string;
    calendarDaysInRange: number;
    recordedDays: number;
    missingDays: number;
    presentDays: number;
    absentDays: number;
    lateDays: number;
    halfDays: number;
    incompleteRecords: number;
    avgWorkingMinutes: number;
    attendanceRate: number;
  }>;
}

export interface VisitAnalyticsResponse {
  period: { startDate: string; endDate: string; timezone: string };
  metrics: {
    totalVisits: number;
    scheduledVisits: number;
    checkedInVisits: number;
    completedVisits: number;
    missedVisits: number;
    cancelledVisits: number;
    verifiedVisits: number;
    flaggedVisits: number;
    rejectedVisits: number;
    pendingVerification: number;
    withinGeofenceCount: number;
    geofenceOutsideCount?: number;
    geofenceEvaluatedCount?: number;
    geofenceNotEvaluatedCount?: number;
    geofenceNoCustomerCoordsCount?: number;
    geofenceNoCheckInCoordsCount?: number;
    geofenceComplianceRate: number;
    avgCompletedDurationMinutes: number;
    visitCompletionRate: number;
    visitVerificationRate: number;
    activeOutcomeDenominator?: number;
    verificationEligibleDenominator?: number;
  };
  dailyTrend: Array<{
    date: string;
    total: number;
    completed: number;
    verified: number;
    flagged: number;
  }>;
  statusDistribution: Array<{ status: string; count: number }>;
  verificationDistribution: Array<{ status: string; count: number }>;
  teamComparison: Array<{
    id: string;
    name: string;
    completedVisits: number;
    visitVerificationRate: number;
  }>;
  employeeBreakdown: Array<{
    employeeId: string;
    name: string;
    employeeCode: string;
    teamName: string;
    totalVisits: number;
    completedVisits: number;
    verifiedVisits: number;
    flaggedVisits: number;
    withinGeofence: number;
  }>;
}

export interface AssignmentAnalyticsResponse {
  period: { startDate: string; endDate: string; timezone: string };
  metrics: {
    totalAssignments: number;
    pendingCount: number;
    assignedCount: number;
    inProgressCount: number;
    completedCount: number;
    cancelledCount: number;
    overdueCount: number;
    completionRate: number;
    avgCompletionHours: number;
  };
  dailyTrend: Array<{ date: string; created: number; completed: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
  priorityDistribution: Array<{ priority: string; count: number }>;
  teamComparison: Array<{
    id: string;
    name: string;
    assignmentCompletionRate: number;
  }>;
  employeeBreakdown: Array<{
    employeeId: string;
    name: string;
    employeeCode: string;
    teamName: string;
    total: number;
    completed: number;
    inProgress: number;
    overdue: number;
  }>;
}

export interface WorkforceAnalyticsResponse {
  period: { startDate: string; endDate: string; timezone: string };
  employeeScorecards: Array<{
    employeeId: string;
    name: string;
    employeeCode: string;
    status: string;
    teamName: string;
    teamLeaderName: string;
    attendanceRate: number;
    totalVisits: number;
    completedVisits: number;
    verifiedVisits: number;
    verificationRate: number;
    avgVisitMinutes: number;
    totalAssignments: number;
    completedAssignments: number;
    assignmentCompletionRate: number;
  }>;
  teamLeaderPerformance: Array<{
    id: string;
    name: string;
    region: string;
    leaderName: string;
    employeesCount: number;
    attendanceRate: number;
    completedVisits: number;
    visitVerificationRate: number;
    assignmentCompletionRate: number;
  }>;
}

export interface CustomerAnalyticsResponse {
  period: { startDate: string; endDate: string; timezone: string };
  metrics: {
    totalCustomers: number;
    engagedCustomers: number;
    totalVisitsInPeriod: number;
    totalAssignmentsInPeriod: number;
  };
  topCustomers: Array<{
    customerId: string;
    name: string;
    totalVisits: number;
    completedVisits: number;
    verifiedVisits: number;
  }>;
  customerBreakdown: Array<{
    customerId: string;
    name: string;
    companyName: string;
    city: string;
    geofenceRadiusM: number;
    totalVisits: number;
    completedVisits: number;
    verifiedVisits: number;
    totalAssignments: number;
    completedAssignments: number;
    lastVisitAt: string | null;
  }>;
}

export interface PlatformAnalyticsResponse {
  period: {
    startDate: string;
    endDate: string;
    timezone: string;
    timezoneScope: string;
  };
  summary: {
    totalOrganizations: number;
    activeOrganizations: number;
    suspendedOrganizations: number;
    totalUsers: number;
    totalSuperAdmins?: number;
    totalOrgAdmins: number;
    totalTeamLeaders: number;
    totalEmployees: number;
    totalTeams: number;
  };
  organizationGrowth: Array<{ month: string; added: number; cumulative: number }>;
  userGrowth: Array<{ month: string; added: number; cumulative: number }>;
  roleDistribution: Array<{ role: string; count: number }>;
  organizationSummaries: Array<{
    id: string;
    name: string;
    slug: string;
    industry: string;
    timezone: string;
    isActive: boolean;
    createdAt: string;
    orgAdminsCount: number;
    teamLeadersCount: number;
    employeesCount: number;
    teamsCount: number;
  }>;
}

export interface ActivityEventRecord {
  id: string;
  eventType: string;
  entityType: string;
  summary: string;
  occurredAt: string;
  actor: { id: string; firstName: string; lastName: string } | null;
}

function toQueryString(filters: AnalyticsFilterState, extra?: Record<string, string>): string {
  const sp = new URLSearchParams();
  sp.set('preset', filters.preset);
  if (filters.preset === 'custom') {
    if (filters.startDate) sp.set('startDate', filters.startDate);
    if (filters.endDate) sp.set('endDate', filters.endDate);
  }
  if (filters.organizationId) sp.set('organizationId', filters.organizationId);
  if (filters.teamId) sp.set('teamId', filters.teamId);
  if (filters.employeeId) sp.set('employeeId', filters.employeeId);
  if (filters.customerId) sp.set('customerId', filters.customerId);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) sp.set(k, v);
    }
  }
  return sp.toString();
}

export const analyticsService = {
  getFilterOptions(filters: AnalyticsFilterState) {
    return apiRequest<AnalyticsFilterOptions>(`/analytics/filters?${toQueryString(filters)}`);
  },
  getExecutiveOverview(filters: AnalyticsFilterState) {
    return apiRequest<ExecutiveOverviewResponse>(
      `/analytics/executive-overview?${toQueryString(filters)}`,
    );
  },
  getAttendanceAnalytics(filters: AnalyticsFilterState) {
    return apiRequest<AttendanceAnalyticsResponse>(
      `/analytics/attendance?${toQueryString(filters)}`,
    );
  },
  getVisitAnalytics(filters: AnalyticsFilterState) {
    return apiRequest<VisitAnalyticsResponse>(`/analytics/visits?${toQueryString(filters)}`);
  },
  getAssignmentAnalytics(filters: AnalyticsFilterState) {
    return apiRequest<AssignmentAnalyticsResponse>(
      `/analytics/assignments?${toQueryString(filters)}`,
    );
  },
  getWorkforcePerformance(filters: AnalyticsFilterState) {
    return apiRequest<WorkforceAnalyticsResponse>(
      `/analytics/workforce?${toQueryString(filters)}`,
    );
  },
  getCustomerAnalytics(filters: AnalyticsFilterState) {
    return apiRequest<CustomerAnalyticsResponse>(
      `/analytics/customers?${toQueryString(filters)}`,
    );
  },
  getPlatformAnalytics(filters: AnalyticsFilterState) {
    return apiRequest<PlatformAnalyticsResponse>(
      `/analytics/platform?${toQueryString(filters)}`,
    );
  },
  getRecentActivity(limit = 15) {
    return apiRequest<PaginatedResult<ActivityEventRecord>>(`/activity?limit=${limit}`);
  },
  async downloadCsvExport(section: string, filters: AnalyticsFilterState) {
    const token = getAccessToken();
    const qs = toQueryString(filters, { section });
    const res = await fetch(`${WEB_ENV.apiUrl}/analytics/export?${qs}`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = 'Failed to export CSV report';
      try {
        const errBody = (await res.json()) as { error?: { message?: string }; message?: string };
        msg = errBody?.error?.message ?? errBody?.message ?? msg;
      } catch {
        // Fallback default
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tracemind-${section}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
