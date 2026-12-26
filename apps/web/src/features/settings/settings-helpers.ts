import { SystemRole } from '@tracemind/shared-types';

export type SettingsTabId =
  | 'profile'
  | 'security'
  | 'notifications'
  | 'organization'
  | 'ai'
  | 'audit';

export interface SettingsNavItem {
  id: SettingsTabId;
  label: string;
  group: 'personal' | 'workspace';
  description: string;
}

export const COMMON_IANA_TIMEZONES: Array<{ value: string; label: string }> = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+5:30)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Chicago', label: 'America/Chicago (CST/CDT)' },
  { value: 'America/Denver', label: 'America/Denver (MST/MDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT, UTC+8)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
];

export function getSettingsNavItemsForRole(role: SystemRole): SettingsNavItem[] {
  const personal: SettingsNavItem[] = [
    {
      id: 'profile',
      label: 'My Profile',
      group: 'personal',
      description: 'Personal contact details, role, and organization assignment.',
    },
    {
      id: 'security',
      label: 'Account Security',
      group: 'personal',
      description: 'Password management and active session controls.',
    },
    {
      id: 'notifications',
      label: 'Notifications',
      group: 'personal',
      description: 'In-app notification center, read status, and delivery overview.',
    },
  ];

  if (role === SystemRole.ORGANIZATION_ADMIN) {
    return [
      ...personal,
      {
        id: 'organization',
        label: 'Organization Settings',
        group: 'workspace',
        description: 'Organization identity, reporting timezone, and workday hours.',
      },
      {
        id: 'ai',
        label: 'AI Configuration & Quotas',
        group: 'workspace',
        description: 'AI availability, token quotas, and intelligence schedules.',
      },
      {
        id: 'audit',
        label: 'Audit Trail',
        group: 'workspace',
        description: 'Organization security and configuration audit events.',
      },
    ];
  }

  if (role === SystemRole.SUPER_ADMIN) {
    return [
      ...personal,
      {
        id: 'ai',
        label: 'Platform AI Administration',
        group: 'workspace',
        description: 'Platform-wide AI telemetry, provider status, and token quotas.',
      },
      {
        id: 'audit',
        label: 'Platform Audit Trail',
        group: 'workspace',
        description: 'Platform authentication and governance audit events.',
      },
    ];
  }

  return personal;
}

export function resolveActiveSettingsTab(
  requestedTab: string | null | undefined,
  role: SystemRole,
): SettingsTabId {
  const allowed = getSettingsNavItemsForRole(role);
  if (requestedTab && allowed.some((item) => item.id === requestedTab)) {
    return requestedTab as SettingsTabId;
  }
  return role === SystemRole.ORGANIZATION_ADMIN ? 'organization' : 'profile';
}

export function validatePasswordChangeForm(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): { valid: boolean; error: string | null } {
  if (!input.currentPassword) {
    return { valid: false, error: 'Current password is required.' };
  }
  if (input.newPassword.length < 10) {
    return { valid: false, error: 'New password must be at least 10 characters.' };
  }
  if (!/[A-Z]/.test(input.newPassword)) {
    return { valid: false, error: 'New password must include an uppercase letter.' };
  }
  if (!/[a-z]/.test(input.newPassword)) {
    return { valid: false, error: 'New password must include a lowercase letter.' };
  }
  if (!/[0-9]/.test(input.newPassword)) {
    return { valid: false, error: 'New password must include a number.' };
  }
  if (input.newPassword === input.currentPassword) {
    return { valid: false, error: 'New password must differ from current password.' };
  }
  if (input.newPassword !== input.confirmPassword) {
    return { valid: false, error: 'New password and confirmation do not match.' };
  }
  return { valid: true, error: null };
}

export function validateOrganizationSettingsForm(input: {
  name: string;
  industry: string;
  timezone: string;
  workdayStartHour: number;
  workdayEndHour: number;
}): { valid: boolean; error: string | null } {
  if (input.name.trim().length < 2) {
    return { valid: false, error: 'Organization name must be at least 2 characters.' };
  }
  if (!input.industry.trim()) {
    return { valid: false, error: 'Industry is required.' };
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: input.timezone });
  } catch {
    return { valid: false, error: `Invalid IANA timezone "${input.timezone}".` };
  }
  if (input.workdayStartHour < 0 || input.workdayStartHour > 23) {
    return { valid: false, error: 'Workday start hour must be between 0 and 23.' };
  }
  if (input.workdayEndHour < 0 || input.workdayEndHour > 23) {
    return { valid: false, error: 'Workday end hour must be between 0 and 23.' };
  }
  if (input.workdayStartHour >= input.workdayEndHour) {
    return { valid: false, error: 'Workday start hour must be earlier than workday end hour.' };
  }
  return { valid: true, error: null };
}

const SUPER_ADMIN_RESTRICTED_PATH_PREFIXES = [
  '/intelligence',
  '/visits',
  '/attendance',
  '/assignments',
  '/customers',
  '/workforce',
  '/live-tracking',
] as const;

function hasUnsafeActionUrlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127 || value[i] === '\\') return true;
  }
  return false;
}

export function isSafeNotificationActionUrl(
  url: string | null | undefined,
  role?: SystemRole,
): url is string {
  if (!url || typeof url !== 'string') return false;
  if (url !== url.trim() || hasUnsafeActionUrlChars(url)) return false;
  if (!url.startsWith('/') || url.startsWith('//') || /^\/%(?:2f|5c)/i.test(url)) return false;

  try {
    const parsed = new URL(url, 'https://tracemind.local');
    if (parsed.origin !== 'https://tracemind.local') return false;
    const normalizedPath = parsed.pathname.toLowerCase();
    if (
      role === SystemRole.SUPER_ADMIN &&
      SUPER_ADMIN_RESTRICTED_PATH_PREFIXES.some(
        (prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`),
      )
    ) {
      return false;
    }
    if (
      role &&
      role !== SystemRole.SUPER_ADMIN &&
      (normalizedPath === '/platform' || normalizedPath.startsWith('/platform/'))
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function formatAuditIpAddress(ip: string | null | undefined): string {
  if (!ip || !ip.trim()) return '—';
  const trimmed = ip.trim();
  const normalized = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  if (normalized === '::1' || normalized === '127.0.0.1') {
    return `Localhost (${normalized})`;
  }
  return normalized;
}
