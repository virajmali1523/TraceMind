export enum SystemRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ORGANIZATION_ADMIN = 'ORGANIZATION_ADMIN',
  TEAM_LEADER = 'TEAM_LEADER',
  FIELD_AGENT = 'FIELD_AGENT',
}

export type ClientPlatform = 'web' | 'mobile';

export const WEB_ALLOWED_ROLES: readonly SystemRole[] = [
  SystemRole.SUPER_ADMIN,
  SystemRole.ORGANIZATION_ADMIN,
  SystemRole.TEAM_LEADER,
];

export const PERMISSIONS = {
  PLATFORM_ORGANIZATIONS_READ: 'platform:organizations:read',
  PLATFORM_ORGANIZATIONS_WRITE: 'platform:organizations:write',
  PLATFORM_USERS_READ: 'platform:users:read',
  PLATFORM_ANALYTICS_READ: 'platform:analytics:read',
  PLATFORM_SETTINGS_READ: 'platform:settings:read',
  PLATFORM_SETTINGS_WRITE: 'platform:settings:write',
  PLATFORM_AUDIT_READ: 'platform:audit:read',
  PLATFORM_AI_ADMIN_READ: 'platform:ai-admin:read',
  ORGANIZATIONS_READ: 'organizations:read',
  ORGANIZATIONS_UPDATE: 'organizations:update',
  USERS_READ: 'users:read',
  USERS_WRITE: 'users:write',
  TEAMS_READ: 'teams:read',
  TEAMS_WRITE: 'teams:write',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_WRITE: 'customers:write',
  ASSIGNMENTS_READ: 'assignments:read',
  ASSIGNMENTS_WRITE: 'assignments:write',
  ATTENDANCE_READ: 'attendance:read',
  ATTENDANCE_WRITE: 'attendance:write',
  GPS_READ: 'gps:read',
  GPS_WRITE: 'gps:write',
  VISITS_READ: 'visits:read',
  VISITS_WRITE: 'visits:write',
  VISITS_VERIFY: 'visits:verify',
  ANALYTICS_READ: 'analytics:read',
  INTELLIGENCE_READ: 'intelligence:read',
  AUDIT_READ: 'audit:read',
  SETTINGS_WRITE: 'settings:write',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  industry: string;
  timezone: string;
  subscriptionTier: string;
  isActive?: boolean;
}

export interface AuthenticatedUser {
  id: string;
  organizationId: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  role: SystemRole;
  platform: ClientPlatform;
  permissions: PermissionCode[];
  organization: OrganizationSummary | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
}

export interface AuthSessionResponse {
  user: AuthenticatedUser;
  tokens: AuthTokens;
}
