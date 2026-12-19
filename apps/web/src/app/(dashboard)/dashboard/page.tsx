'use client';

import { SystemRole } from '@tracemind/shared-types';
import { DashboardSkeleton } from '@/components/ui/skeleton-presets';
import { OrganizationAdminDashboard } from '@/features/dashboard/organization-admin-dashboard';
import { SuperAdminDashboard } from '@/features/dashboard/super-admin-dashboard';
import { TeamLeaderDashboard } from '@/features/dashboard/team-leader-dashboard';
import { useAuth } from '@/providers/auth-provider';

export default function DashboardOverviewPage() {
  const { user, isLoading } = useAuth();

  if (isLoading || !user) {
    return <DashboardSkeleton />;
  }

  if (user.role === SystemRole.SUPER_ADMIN) {
    return <SuperAdminDashboard />;
  }

  if (user.role === SystemRole.TEAM_LEADER) {
    return <TeamLeaderDashboard />;
  }

  return <OrganizationAdminDashboard />;
}
