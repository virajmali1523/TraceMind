import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  GitBranch,
  Globe,
  LayoutDashboard,
  MapPin,
  Settings,
  Shield,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';

export type NavSection =
  | 'Workspace'
  | 'Platform Management'
  | 'Workforce Management'
  | 'Field Operations'
  | 'Intelligence'
  | 'Administration';

export const NAV_SECTIONS: NavSection[] = [
  'Workspace',
  'Platform Management',
  'Workforce Management',
  'Field Operations',
  'Intelligence',
  'Administration',
];

export interface NavItem {
  label: string;
  teamLeaderLabel?: string;
  href: string;
  icon: LucideIcon;
  section: NavSection;
  roles: SystemRole[];
  badgeText?: string;
}

export const DASHBOARD_NAV_ITEMS: NavItem[] = [
  {
    label: 'Overview',
    href: '/dashboard',
    icon: LayoutDashboard,
    section: 'Workspace',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Organizations',
    href: '/platform/organizations',
    icon: Globe,
    section: 'Platform Management',
    roles: [SystemRole.SUPER_ADMIN],
  },
  {
    label: 'Global Users',
    href: '/platform/users',
    icon: Shield,
    section: 'Platform Management',
    roles: [SystemRole.SUPER_ADMIN],
  },
  {
    label: 'Hierarchy',
    href: '/hierarchy',
    icon: GitBranch,
    section: 'Workforce Management',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Workforce & Teams',
    teamLeaderLabel: 'My Employees',
    href: '/workforce',
    icon: Users,
    section: 'Workforce Management',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Customers',
    href: '/customers',
    icon: Building2,
    section: 'Field Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Assignments',
    href: '/assignments',
    icon: Briefcase,
    section: 'Field Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Attendance',
    href: '/attendance',
    icon: CalendarClock,
    section: 'Field Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Visits',
    href: '/visits',
    icon: ClipboardCheck,
    section: 'Field Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Live Tracking',
    href: '/live-tracking',
    icon: MapPin,
    section: 'Field Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
    badgeText: 'Preview',
  },
  {
    label: 'Analytics',
    href: '/analytics',
    icon: BarChart3,
    section: 'Intelligence',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Activity',
    href: '/analytics#activity',
    icon: Activity,
    section: 'Intelligence',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Intelligence',
    href: '/intelligence',
    icon: Sparkles,
    section: 'Intelligence',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Platform Analytics',
    href: '/analytics',
    icon: BarChart3,
    section: 'Administration',
    roles: [SystemRole.SUPER_ADMIN],
  },
  {
    label: 'Settings',
    href: '/settings',
    icon: Settings,
    section: 'Administration',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
];

export const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/platform': 'Platform Management',
  '/platform/organizations': 'Organizations',
  '/platform/users': 'Global Users',
  '/hierarchy': 'Hierarchy',
  '/workforce': 'Workforce',
  '/customers': 'Customers',
  '/assignments': 'Assignments',
  '/attendance': 'Attendance',
  '/live-tracking': 'Live Tracking (Preview)',
  '/visits': 'Visits',
  '/analytics': 'Analytics',
  '/intelligence': 'AI Intelligence',
  '/settings': 'Settings',
};

export interface NavGroup {
  section: NavSection;
  items: NavItem[];
}

export function getAuthorizedNavItems(role: SystemRole): NavItem[] {
  return DASHBOARD_NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function getAuthorizedNavGroups(role: SystemRole): NavGroup[] {
  const authorized = getAuthorizedNavItems(role);
  return NAV_SECTIONS.map((section) => ({
    section,
    items: authorized.filter((item) => item.section === section),
  })).filter((group) => group.items.length > 0);
}

export function normalizeHash(hash: string | null | undefined): string {
  if (!hash) return '';
  return hash.startsWith('#') ? hash.slice(1) : hash;
}

/**
 * Resolves exact active navigation state across pathname and hash routes (e.g., /analytics vs /analytics#activity).
 */
export function isNavItemActive(
  itemHref: string,
  pathname: string | null | undefined,
  currentHash: string | null | undefined,
  role?: SystemRole,
): boolean {
  if (!pathname) return false;
  const [itemPath, rawItemHash] = itemHref.split('#');
  if (!itemPath) return false;

  const activeHash = normalizeHash(currentHash);
  const itemHash = normalizeHash(rawItemHash);

  const matchesPath =
    itemPath === '/dashboard'
      ? pathname === '/dashboard'
      : pathname === itemPath || pathname.startsWith(`${itemPath}/`);

  if (!matchesPath) return false;

  if (itemHash) {
    return pathname === itemPath && activeHash === itemHash;
  }

  // Defer base path activation when an authorized hash route on the same path matches currentHash
  if (activeHash) {
    const visibleItems = role ? getAuthorizedNavItems(role) : DASHBOARD_NAV_ITEMS;
    const siblingHashMatches = visibleItems.some((candidate) => {
      const [candPath, candHash] = candidate.href.split('#');
      return candPath === itemPath && Boolean(candHash) && candHash === activeHash;
    });
    if (siblingHashMatches && pathname === itemPath) {
      return false;
    }
  }

  return true;
}

export function getContentWidthClass(pathname: string | null | undefined): string {
  if (!pathname || pathname === '/dashboard' || pathname === '/settings' || pathname === '/live-tracking') {
    return 'mx-auto w-full max-w-[1440px]';
  }
  return 'mx-auto w-full max-w-[1600px]';
}

export interface BreadcrumbSegment {
  label: string;
  href?: string;
  isCurrent: boolean;
}

export function getBreadcrumbsForRoute(
  pathname: string | null | undefined,
  hash?: string | null,
  role?: SystemRole,
): BreadcrumbSegment[] {
  const cleanPath = pathname || '/dashboard';
  const normalizedHash = normalizeHash(hash);
  const visibleItems = role ? getAuthorizedNavItems(role) : DASHBOARD_NAV_ITEMS;

  // Match deepest authorized nav item first
  const exactHashMatch =
    normalizedHash &&
    visibleItems.find((item) => {
      const [itemPath, itemHash] = item.href.split('#');
      return itemPath === cleanPath && itemHash === normalizedHash;
    });

  if (exactHashMatch) {
    const parentLabel = ROUTE_TITLES[cleanPath] ?? 'Analytics';
    return [
      { label: exactHashMatch.section },
      { label: parentLabel, href: cleanPath, isCurrent: false },
      { label: exactHashMatch.label, href: exactHashMatch.href, isCurrent: true },
    ].map((seg) => ({
      isCurrent: Boolean(seg.isCurrent),
      label: seg.label,
      href: seg.href,
    }));
  }

  const matchedItem = visibleItems
    .filter((item) => !item.href.includes('#'))
    .sort((a, b) => b.href.length - a.href.length)
    .find(
      (item) => cleanPath === item.href || cleanPath.startsWith(`${item.href}/`),
    );

  if (matchedItem) {
    const displayLabel =
      role === SystemRole.TEAM_LEADER && matchedItem.teamLeaderLabel
        ? matchedItem.teamLeaderLabel
        : matchedItem.label;
    const segments: BreadcrumbSegment[] = [];
    if (matchedItem.section !== 'Workspace') {
      segments.push({ label: matchedItem.section, isCurrent: false });
    }
    const isExact = cleanPath === matchedItem.href;
    segments.push({
      label: displayLabel,
      href: matchedItem.href,
      isCurrent: isExact,
    });
    if (!isExact) {
      const remainder = cleanPath.slice(matchedItem.href.length).split('/').filter(Boolean);
      const lastPart = remainder[remainder.length - 1];
      if (lastPart) {
        segments.push({
          label: ROUTE_TITLES[cleanPath] ?? 'Details',
          href: cleanPath,
          isCurrent: true,
        });
      }
    }
    return segments;
  }

  const parts = cleanPath.split('/').filter(Boolean);
  if (parts.length === 0) {
    return [{ label: 'Overview', href: '/dashboard', isCurrent: true }];
  }

  return parts.map((part, index) => {
    const href = `/${parts.slice(0, index + 1).join('/')}`;
    const isCurrent = index === parts.length - 1;
    const mapped = ROUTE_TITLES[href];
    const label =
      mapped ??
      part
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    // Never make unrouted intermediate segments like /platform clickable
    const isKnownDestination = href !== '/platform' && Boolean(ROUTE_TITLES[href]);
    return {
      label,
      href: isKnownDestination ? href : undefined,
      isCurrent,
    };
  });
}
