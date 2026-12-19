import { SystemRole } from '@tracemind/shared-types';
import { formatCount } from '@/lib/format';
import type { BadgeProps } from '@/components/ui/badge';

export function getInitials(nameOrParts: string | Array<string | null | undefined>): string {
  const tokens = (
    Array.isArray(nameOrParts)
      ? nameOrParts.filter((part): part is string => Boolean(part?.trim())).flatMap((p) => p.trim().split(/\s+/))
      : nameOrParts.trim().split(/\s+/)
  ).filter(Boolean);

  if (tokens.length === 0) return 'TM';
  if (tokens.length === 1) return tokens[0]!.slice(0, 2).toUpperCase();
  return `${tokens[0]![0] ?? ''}${tokens[tokens.length - 1]![0] ?? ''}`.toUpperCase();
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}

export function formatOrganizationScale(usersCount: number, teamsCount: number): string {
  return `${formatCount(usersCount)} ${pluralize(usersCount, 'user')} · ${formatCount(teamsCount)} ${pluralize(teamsCount, 'team')}`;
}

export function formatShortDate(iso: string | null | undefined, timezone?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  }
}

export function formatRoleDisplayLabel(role: SystemRole): string {
  switch (role) {
    case SystemRole.SUPER_ADMIN:
      return 'Super Admin';
    case SystemRole.ORGANIZATION_ADMIN:
      return 'Organization Admin';
    case SystemRole.TEAM_LEADER:
      return 'Team Leader';
    case SystemRole.FIELD_AGENT:
      return 'Field Employee (Mobile)';
    default:
      return role;
  }
}

export function getRoleBadgeVariant(role: SystemRole): NonNullable<BadgeProps['variant']> {
  switch (role) {
    case SystemRole.SUPER_ADMIN:
      return 'default';
    case SystemRole.ORGANIZATION_ADMIN:
      return 'info';
    case SystemRole.TEAM_LEADER:
      return 'secondary';
    case SystemRole.FIELD_AGENT:
      return 'neutral';
    default:
      return 'outline';
  }
}

export function formatWorkHours(startHour?: number, endHour?: number): string {
  if (typeof startHour !== 'number' || typeof endHour !== 'number') return 'Standard hours';
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return `${pad(startHour)} – ${pad(endHour)}`;
}
