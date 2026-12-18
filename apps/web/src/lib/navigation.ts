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

export interface NavItem {
  label: string;
  teamLeaderLabel?: string;
  href: string;
  icon: LucideIcon;
  section: 'Platform' | 'Operations' | 'Intelligence & Admin';
  roles: SystemRole[];
}

export const DASHBOARD_NAV_ITEMS: NavItem[] = [
  {
    label: 'Overview',
    href: '/dashboard',
    icon: LayoutDashboard,
    section: 'Operations',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Organizations',
    href: '/platform/organizations',
    icon: Globe,
    section: 'Platform',
    roles: [SystemRole.SUPER_ADMIN],
  },
  {
    label: 'Global Users',
    href: '/platform/users',
    icon: Shield,
    section: 'Platform',
    roles: [SystemRole.SUPER_ADMIN],
  },
  {
    label: 'Hierarchy',
    href: '/hierarchy',
    icon: GitBranch,
    section: 'Operations',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Workforce & Teams',
    teamLeaderLabel: 'My Employees',
    href: '/workforce',
    icon: Users,
    section: 'Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Live Tracking',
    href: '/live-tracking',
    icon: MapPin,
    section: 'Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Assignments',
    href: '/assignments',
    icon: Briefcase,
    section: 'Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Visits',
    href: '/visits',
    icon: ClipboardCheck,
    section: 'Operations',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Attendance',
    href: '/attendance',
    icon: CalendarClock,
    section: 'Operations',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Customers',
    href: '/customers',
    icon: Building2,
    section: 'Operations',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Analytics',
    href: '/analytics',
    icon: BarChart3,
    section: 'Intelligence & Admin',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Intelligence',
    href: '/intelligence',
    icon: Sparkles,
    section: 'Intelligence & Admin',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Activity',
    href: '/analytics#activity',
    icon: Activity,
    section: 'Intelligence & Admin',
    roles: [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER],
  },
  {
    label: 'Settings',
    href: '/settings',
    icon: Settings,
    section: 'Intelligence & Admin',
    roles: [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN],
  },
];

export const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/platform': 'Platform',
  '/platform/organizations': 'Organizations',
  '/platform/users': 'Global Users',
  '/hierarchy': 'Hierarchy',
  '/workforce': 'Workforce',
  '/customers': 'Customers',
  '/assignments': 'Assignments',
  '/attendance': 'Attendance',
  '/live-tracking': 'Live Tracking',
  '/visits': 'Visits',
  '/analytics': 'Analytics',
  '/intelligence': 'AI Intelligence',
  '/settings': 'Settings',
};
