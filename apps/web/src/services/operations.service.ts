import {
  AIGenerationResponse,
  AIQueryRequest,
  AIQueryResponse,
  AssignmentPriority,
  AssignmentStatus,
  AttendanceStatus,
  IntelligenceStatusResponse,
  PaginatedResult,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import {
  CreateAssignmentInput,
  CreateCustomerInput,
  CreateTeamInput,
  CreateWorkforceUserInput,
  ReassignTeamMemberInput,
  UpdateCustomerInput,
} from '@tracemind/validation';
import { apiRequest, getAccessToken } from '@/lib/api-client';
import { WEB_ENV } from '@/config/env';

export interface OverviewMetrics {
  scope: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';
  totalOrganizations?: number;
  activeOrganizations?: number;
  totalTeams?: number;
  assignedTeamsCount?: number;
  totalTeamLeaders?: number;
  totalEmployees: number;
  totalCustomers: number;
  todaysVisits: number;
  verifiedVisits: number;
  pendingVisits: number;
  activeAssignments: number;
}

export interface OrganizationProfile {
  id: string;
  name: string;
  slug: string;
  industry: string;
  timezone: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  workdayStartHour: number;
  workdayEndHour: number;
  defaultGeofenceM: number;
  isActive: boolean;
}

export interface HierarchyUserNode {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  employeeCode?: string | null;
  jobTitle?: string | null;
  status: string;
}

export interface HierarchyTeamNode {
  id: string;
  name: string;
  region?: string | null;
  leader: HierarchyUserNode | null;
  employees: HierarchyUserNode[];
}

export interface OrganizationHierarchyNode {
  id: string;
  name: string;
  slug: string;
  industry: string;
  isActive: boolean;
  orgAdmins: HierarchyUserNode[];
  teams: HierarchyTeamNode[];
  unassignedEmployees: HierarchyUserNode[];
}

export interface WorkforceUserRecord {
  id: string;
  organizationId: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  employeeCode?: string | null;
  jobTitle?: string | null;
  status: string;
  lastLoginAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  role: { id: string; name: string; systemRole: SystemRole };
  organization?: { id: string; name: string; slug: string; isActive: boolean } | null;
  teamMemberships?: Array<{
    team: {
      id: string;
      name: string;
      leader?: { id: string; firstName: string; lastName: string; email: string } | null;
    };
  }>;
}

export interface TeamRecord {
  id: string;
  name: string;
  region?: string | null;
  description?: string | null;
  leader?: { id: string; firstName: string; lastName: string; email: string } | null;
  _count?: { members: number };
}

export interface PlatformOrganizationRecord {
  id: string;
  name: string;
  slug: string;
  industry: string;
  timezone: string;
  subscriptionTier: string;
  subscriptionStatus?: string;
  workdayStartHour?: number;
  workdayEndHour?: number;
  defaultGeofenceM?: number;
  isActive: boolean;
  createdAt: string;
  _count: { users: number; teams: number };
}

export interface PlatformGovernanceSummary {
  totalOrganizations: number;
  activeOrganizations: number;
  suspendedOrganizations: number;
  totalUsers: number;
  totalOrgAdmins: number;
  totalTeamLeaders: number;
  totalEmployees: number;
  totalTeams: number;
}

export interface CustomerRecord {
  id: string;
  organizationId: string;
  name: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofenceRadiusM: number;
  notes?: string | null;
  createdAt: string;
  _count?: { assignments: number; visits: number };
}

export interface CustomerDetailRecord extends CustomerRecord {
  visits: Array<{
    id: string;
    status: string;
    verificationStatus: string;
    checkedInAt?: string | null;
    isWithinGeofence: boolean;
    agent: { id: string; firstName: string; lastName: string };
  }>;
  assignments: Array<{
    id: string;
    title: string;
    status: AssignmentStatus;
    priority: AssignmentPriority;
    dueAt?: string | null;
    assignee?: { id: string; firstName: string; lastName: string } | null;
  }>;
}

export interface AssignmentRecord {
  id: string;
  title: string;
  description?: string | null;
  status: AssignmentStatus;
  priority: AssignmentPriority;
  dueAt?: string | null;
  scheduledStart?: string | null;
  completedAt?: string | null;
  createdAt: string;
  customer: { id: string; name: string; city?: string | null; addressLine1?: string | null };
  assignee?: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
    employeeCode?: string | null;
  } | null;
  team?: { id: string; name: string } | null;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  actor?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  } | null;
}

export interface AttendanceRecord {
  id: string;
  organizationId: string;
  userId: string;
  attendanceDate: string;
  status: AttendanceStatus;
  punchInAt?: string | null;
  punchOutAt?: string | null;
  punchInLat?: number | null;
  punchInLng?: number | null;
  punchInAccuracyM?: number | null;
  punchOutLat?: number | null;
  punchOutLng?: number | null;
  punchOutAccuracyM?: number | null;
  totalMinutes?: number | null;
  notes?: string | null;
  organization?: { id: string; name: string; slug: string; timezone?: string } | null;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    employeeCode?: string | null;
    jobTitle?: string | null;
    role?: { systemRole: SystemRole } | null;
    teamMemberships?: Array<{
      team: {
        id: string;
        name: string;
        region?: string | null;
        leader?: { id: string; firstName: string; lastName: string } | null;
      };
    }>;
    ledTeams?: Array<{
      id: string;
      name: string;
      region?: string | null;
    }>;
  };
}

export interface MyTodayAttendanceResponse {
  dateKey: string;
  timezone: string;
  workdayStartHour: number;
  workdayEndHour: number;
  record: AttendanceRecord | null;
}

export interface AttendancePunchPayload {
  latitude: number;
  longitude: number;
  accuracy: number;
  locationTimestamp?: string;
  notes?: string;
}

export interface VisitEvidenceMetadata {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  caption?: string | null;
  capturedAt: string;
  createdAt: string;
}

export interface VisitRecord {
  id: string;
  organizationId: string;
  status: VisitStatus;
  verificationStatus: VisitVerificationStatus;
  scheduledAt?: string | null;
  checkedInAt?: string | null;
  checkedOutAt?: string | null;
  checkInLat?: number | null;
  checkInLng?: number | null;
  checkOutLat?: number | null;
  checkOutLng?: number | null;
  distanceFromSiteM?: number | null;
  isWithinGeofence: boolean;
  summary?: string | null;
  reviewNotes?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  organization?: { id: string; name: string; slug: string } | null;
  customer: {
    id: string;
    name: string;
    companyName?: string | null;
    addressLine1?: string | null;
    city?: string | null;
    state?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    geofenceRadiusM: number;
  };
  assignment?: {
    id: string;
    title: string;
    status: AssignmentStatus;
    priority: AssignmentPriority;
  } | null;
  agent: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    employeeCode?: string | null;
    teamMemberships?: Array<{
      team: {
        id: string;
        name: string;
        leader?: { id: string; firstName: string; lastName: string } | null;
      };
    }>;
  };
  verifiedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  _count?: { evidences: number };
  evidences?: VisitEvidenceMetadata[];
}

export const operationsService = {
  getOverviewMetrics() {
    return apiRequest<OverviewMetrics>('/analytics/overview');
  },
  getCurrentOrganization() {
    return apiRequest<OrganizationProfile>('/organizations/current');
  },
  getOrganizationHierarchy(organizationId?: string) {
    const qs = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
    return apiRequest<OrganizationHierarchyNode>(`/organizations/hierarchy${qs}`);
  },
  getUsers(params?: {
    page?: number;
    limit?: number;
    search?: string;
    role?: SystemRole;
    sortOrder?: 'asc' | 'desc';
  }) {
    const sp = new URLSearchParams();
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    if (params?.search) sp.set('search', params.search);
    if (params?.role) sp.set('role', params.role);
    if (params?.sortOrder) sp.set('sortOrder', params.sortOrder);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return apiRequest<PaginatedResult<WorkforceUserRecord>>(`/users${qs}`);
  },
  getUserDetail(userId: string) {
    return apiRequest<WorkforceUserRecord>(`/users/${userId}`);
  },
  createUser(input: CreateWorkforceUserInput) {
    return apiRequest<WorkforceUserRecord>('/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateUserStatus(userId: string, isActive: boolean) {
    return apiRequest<{ id: string; status: string }>(`/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },
  getTeams(limit = 50) {
    return apiRequest<PaginatedResult<TeamRecord>>(`/teams?limit=${limit}`);
  },
  createTeam(input: CreateTeamInput) {
    return apiRequest<TeamRecord>('/teams', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  reassignTeamMember(input: ReassignTeamMemberInput) {
    return apiRequest<{ userId: string; teamId: string; teamName: string }>(
      '/teams/reassign-member',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  getPlatformGovernanceSummary() {
    return apiRequest<PlatformGovernanceSummary>('/platform/analytics');
  },
  getPlatformOrganizations(
    searchOrParams?:
      | string
      | { page?: number; limit?: number; search?: string; sortOrder?: 'asc' | 'desc' },
  ) {
    const params =
      typeof searchOrParams === 'string'
        ? { search: searchOrParams }
        : (searchOrParams ?? {});
    const sp = new URLSearchParams({
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 50),
      sortOrder: params.sortOrder ?? 'desc',
    });
    if (params.search?.trim()) {
      sp.set('search', params.search.trim());
    }
    return apiRequest<PaginatedResult<PlatformOrganizationRecord>>(
      `/platform/organizations?${sp.toString()}`,
    );
  },
  createPlatformOrganization(input: {
    organizationName: string;
    industry: string;
    timezone: string;
    adminFirstName: string;
    adminLastName: string;
    adminEmail: string;
    adminPassword: string;
  }) {
    return apiRequest<{
      organization: PlatformOrganizationRecord;
      adminUser: { id: string; email: string; firstName: string; lastName: string };
    }>('/platform/organizations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateOrganizationStatus(organizationId: string, isActive: boolean) {
    return apiRequest<{ id: string; name?: string; slug?: string; isActive: boolean }>(
      `/platform/organizations/${organizationId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      },
    );
  },
  getPlatformUsers(params?: {
    page?: number;
    limit?: number;
    organizationId?: string;
    role?: SystemRole;
    search?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const sp = new URLSearchParams({
      page: String(params?.page ?? 1),
      limit: String(params?.limit ?? 50),
      sortOrder: params?.sortOrder ?? 'desc',
    });
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.role) sp.set('role', params.role);
    if (params?.search?.trim()) sp.set('search', params.search.trim());
    return apiRequest<PaginatedResult<WorkforceUserRecord>>(`/platform/users?${sp.toString()}`);
  },
  getPlatformHierarchy() {
    return apiRequest<OrganizationHierarchyNode[]>('/platform/hierarchy');
  },
  updateCurrentOrganization(input: Partial<OrganizationProfile>) {
    return apiRequest<OrganizationProfile>('/organizations/current', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  getCustomers(search?: string) {
    const qs = search ? `?limit=50&search=${encodeURIComponent(search)}` : '?limit=50';
    return apiRequest<PaginatedResult<CustomerRecord>>(`/customers${qs}`);
  },
  getCustomer(id: string) {
    return apiRequest<CustomerDetailRecord>(`/customers/${id}`);
  },
  createCustomer(input: CreateCustomerInput) {
    return apiRequest<CustomerRecord>('/customers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateCustomer(id: string, input: UpdateCustomerInput) {
    return apiRequest<CustomerRecord>(`/customers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  archiveCustomer(id: string) {
    return apiRequest<{ archived: true; id: string }>(`/customers/${id}`, {
      method: 'DELETE',
    });
  },
  getAssignments(params?: {
    search?: string;
    status?: AssignmentStatus | '';
    priority?: AssignmentPriority | '';
  }) {
    const sp = new URLSearchParams({ limit: '50' });
    if (params?.search) sp.set('search', params.search);
    if (params?.status) sp.set('status', params.status);
    if (params?.priority) sp.set('priority', params.priority);
    return apiRequest<PaginatedResult<AssignmentRecord>>(`/assignments?${sp.toString()}`);
  },
  createAssignment(input: CreateAssignmentInput) {
    return apiRequest<AssignmentRecord>('/assignments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateAssignmentStatus(id: string, status: AssignmentStatus) {
    return apiRequest<AssignmentRecord>(`/assignments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  getAuditLogs(search?: string) {
    const qs = search ? `?limit=50&search=${encodeURIComponent(search)}` : '?limit=50';
    return apiRequest<PaginatedResult<AuditLogRecord>>(`/audit${qs}`);
  },
  getAttendance(params?: {
    page?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
    status?: AttendanceStatus | '';
    teamId?: string;
    userId?: string;
    organizationId?: string;
    scope?: 'team' | 'self' | 'all';
    role?: SystemRole | '';
    search?: string;
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 20));
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.status) sp.set('status', params.status);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.userId) sp.set('userId', params.userId);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.scope) sp.set('scope', params.scope);
    if (params?.role) sp.set('role', params.role);
    if (params?.search) sp.set('search', params.search);
    return apiRequest<PaginatedResult<AttendanceRecord>>(`/attendance?${sp.toString()}`);
  },
  getMyTodayAttendance() {
    return apiRequest<MyTodayAttendanceResponse>('/attendance/me/today');
  },
  getAttendanceDetail(id: string) {
    return apiRequest<AttendanceRecord>(`/attendance/${id}`);
  },
  punchIn(payload: AttendancePunchPayload) {
    return apiRequest<AttendanceRecord>('/attendance/punch-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  punchOut(payload: AttendancePunchPayload) {
    return apiRequest<AttendanceRecord>('/attendance/punch-out', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getVisits(params?: {
    page?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
    status?: VisitStatus | '';
    verificationStatus?: VisitVerificationStatus | '';
    agentId?: string;
    teamId?: string;
    customerId?: string;
    organizationId?: string;
    search?: string;
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 20));
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.status) sp.set('status', params.status);
    if (params?.verificationStatus) sp.set('verificationStatus', params.verificationStatus);
    if (params?.agentId) sp.set('agentId', params.agentId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.customerId) sp.set('customerId', params.customerId);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.search) sp.set('search', params.search);
    return apiRequest<PaginatedResult<VisitRecord>>(`/visits?${sp.toString()}`);
  },
  getVisitDetail(id: string) {
    return apiRequest<VisitRecord>(`/visits/${id}`);
  },
  reviewVisit(
    id: string,
    input: {
      verificationStatus:
        | VisitVerificationStatus.VERIFIED
        | VisitVerificationStatus.FLAGGED
        | VisitVerificationStatus.REJECTED;
      reviewNotes?: string;
    },
  ) {
    return apiRequest<VisitRecord>(`/visits/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  async fetchVisitEvidenceBlobUrl(visitId: string, evidenceId: string): Promise<string> {
    const token = getAccessToken();
    const res = await fetch(
      `${WEB_ENV.apiUrl}/visits/${visitId}/evidences/${evidenceId}/file`,
      {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!res.ok) {
      throw new Error('Unable to load visit evidence file');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
  getIntelligenceStatus() {
    return apiRequest<IntelligenceStatusResponse>('/intelligence/status');
  },
  runIntelligenceSmokeTest() {
    return apiRequest<AIGenerationResponse>('/intelligence/smoke-test', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  queryIntelligenceTools(input: AIQueryRequest) {
    return apiRequest<AIQueryResponse>('/intelligence/query', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
};
