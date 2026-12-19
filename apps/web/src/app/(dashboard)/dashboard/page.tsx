'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  GitBranch,
  Globe,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { operationsService } from '@/services/operations.service';

export default function DashboardOverviewPage() {
  const { user } = useAuth();

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview', user?.role, user?.organizationId],
    queryFn: () => operationsService.getOverviewMetrics(),
    enabled: Boolean(user),
  });

  if (overviewQuery.isLoading && !overviewQuery.data) {
    return <DashboardSkeleton />;
  }

  if (overviewQuery.isError) {
    const message =
      overviewQuery.error instanceof ApiClientError
        ? overviewQuery.error.message
        : 'Unable to load dashboard metrics from the API.';
    return <ErrorState description={message} onRetry={() => void overviewQuery.refetch()} />;
  }

  const metrics = overviewQuery.data;
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;

  const kpis = isSuperAdmin
    ? [
        {
          label: 'Client Organizations',
          value: metrics?.totalOrganizations ?? 0,
          hint: `${metrics?.activeOrganizations ?? 0} active workspaces`,
          icon: Globe,
        },
        {
          label: 'Team Leaders',
          value: metrics?.totalTeamLeaders ?? 0,
          hint: 'Across all organizations',
          icon: Users,
        },
        {
          label: 'Field Employees',
          value: metrics?.totalEmployees ?? 0,
          hint: 'Mobile field workforce',
          icon: Users,
        },
        {
          label: "Today's Visits",
          value: metrics?.todaysVisits ?? 0,
          hint: 'Platform-wide field check-ins',
          icon: MapPin,
        },
        {
          label: 'Verified Visits',
          value: metrics?.verifiedVisits ?? 0,
          hint: 'Geofence verified across orgs',
          icon: CheckCircle2,
        },
        {
          label: 'Active Assignments',
          value: metrics?.activeAssignments ?? 0,
          hint: 'Pending, assigned, or in progress',
          icon: Briefcase,
        },
      ]
    : isTeamLeader
      ? [
          {
            label: 'Assigned Teams',
            value: metrics?.assignedTeamsCount ?? 0,
            hint: 'Teams under your leadership',
            icon: GitBranch,
          },
          {
            label: 'My Team Employees',
            value: metrics?.totalEmployees ?? 0,
            hint: 'Field agents reporting to you',
            icon: Users,
          },
          {
            label: "Team Today's Visits",
            value: metrics?.todaysVisits ?? 0,
            hint: 'Visits by your assigned employees',
            icon: MapPin,
          },
          {
            label: 'Verified Visits',
            value: metrics?.verifiedVisits ?? 0,
            hint: 'Geofence verified in your team',
            icon: CheckCircle2,
          },
          {
            label: 'Pending Review',
            value: metrics?.pendingVisits ?? 0,
            hint: 'Team visits awaiting verification',
            icon: Clock,
          },
          {
            label: 'Team Assignments',
            value: metrics?.activeAssignments ?? 0,
            hint: 'Active assignments in your team',
            icon: Briefcase,
          },
        ]
      : [
          {
            label: 'Organization Teams',
            value: metrics?.totalTeams ?? 0,
            hint: 'Active operational teams',
            icon: GitBranch,
          },
          {
            label: 'Team Leaders',
            value: metrics?.totalTeamLeaders ?? 0,
            hint: 'Managers in your organization',
            icon: Users,
          },
          {
            label: 'Field Employees',
            value: metrics?.totalEmployees ?? 0,
            hint: 'Mobile field workforce in org',
            icon: Users,
          },
          {
            label: 'Customers & Sites',
            value: metrics?.totalCustomers ?? 0,
            hint: 'Geofenced customer sites',
            icon: Building2,
          },
          {
            label: "Today's Visits",
            value: metrics?.todaysVisits ?? 0,
            hint: 'Organization field visits today',
            icon: MapPin,
          },
          {
            label: 'Active Assignments',
            value: metrics?.activeAssignments ?? 0,
            hint: 'Pending, assigned, or in progress',
            icon: Briefcase,
          },
        ];

  const headingTitle = isSuperAdmin
    ? 'Platform Control Dashboard'
    : isTeamLeader
      ? 'Team Operations Dashboard'
      : 'Organization Operations Dashboard';

  const headingSubtitle = isSuperAdmin
    ? 'Cross-organization governance, tenant activation, and platform analytics'
    : isTeamLeader
      ? `Team-scoped operations for ${user?.firstName} ${user?.lastName} (${user?.organization?.name ?? ''})`
      : `Live multi-tenant operations for ${user?.organization?.name ?? ''} (${user?.organization?.industry ?? ''})`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">{headingTitle}</h1>
          <p className="mt-1 text-sm text-muted">{headingSubtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success" className="gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            {user?.role.replaceAll('_', ' ')}
          </Badge>
          {user?.organization?.timezone ? (
            <Badge variant="outline">{user.organization.timezone}</Badge>
          ) : (
            <Badge variant="outline">Platform Scope</Badge>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                  {item.label}
                </CardDescription>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold tabular-nums text-primary">
                  {formatCount(item.value)}
                </div>
                <p className="mt-1 text-xs text-muted">{item.hint}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Access & Isolation Context</CardTitle>
            <CardDescription>
              Enforced server-side via JWT claims, RBAC permissions, and tenant/team guards
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
              <span className="shrink-0 text-muted">Signed in as</span>
              <span className="min-w-0 break-all text-right font-medium text-foreground">
                {user?.firstName} {user?.lastName} ({user?.email})
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
              <span className="shrink-0 text-muted">Data Scope</span>
              <span className="font-medium text-foreground">
                {metrics?.scope ?? (isSuperAdmin ? 'PLATFORM' : 'ORGANIZATION')}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
              <span className="shrink-0 text-muted">Client Platform</span>
              <span className="font-medium uppercase text-foreground">{user?.platform}</span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="shrink-0 text-muted">Granted Permissions</span>
              <span className="font-medium tabular-nums text-foreground">
                {formatCount(user?.permissions.length ?? 0)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick Workspace Actions</CardTitle>
            <CardDescription>Navigate directly to your role-permitted tools</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Link
              href="/hierarchy"
              className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle"
            >
              <span>View Dynamic Organization & Team Hierarchy</span>
              <ArrowRight className="h-4 w-4 text-muted" />
            </Link>

            {isSuperAdmin ? (
              <>
                <Link
                  href="/platform/organizations"
                  className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle"
                >
                  <span>Manage Client Organizations</span>
                  <ArrowRight className="h-4 w-4 text-muted" />
                </Link>
                <Link
                  href="/platform/users"
                  className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle"
                >
                  <span>View Global Users Across Organizations</span>
                  <ArrowRight className="h-4 w-4 text-muted" />
                </Link>
              </>
            ) : (
              <Link
                href="/workforce"
                className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle"
              >
                <span>
                  {isTeamLeader
                    ? 'View My Assigned Team Employees'
                    : 'Manage Team Leaders, Employees & Teams'}
                </span>
                <ArrowRight className="h-4 w-4 text-muted" />
              </Link>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
