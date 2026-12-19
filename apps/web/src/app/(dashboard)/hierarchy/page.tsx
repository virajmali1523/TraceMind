'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GitBranch,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { HierarchySkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { getInitials } from '@/features/platform/platform-helpers';
import {
  TeamReassignmentModal,
  type ReassignmentTarget,
} from '@/features/workforce/team-reassignment-modal';
import {
  computeHierarchyMetrics,
  filterHierarchyOrganizations,
  formatCountWithNoun,
} from '@/features/workforce/workforce-helpers';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  type OrganizationHierarchyNode,
  operationsService,
} from '@/services/operations.service';

const STATUS_FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Account Statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INVITED', label: 'Invited' },
  { value: 'SUSPENDED', label: 'Suspended' },
];

export default function HierarchyPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;

  const [selectedOrgId, setSelectedOrgId] = React.useState('');
  const [searchInput, setSearchInput] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [collapsedOrgs, setCollapsedOrgs] = React.useState<Set<string>>(new Set());
  const [collapsedTeams, setCollapsedTeams] = React.useState<Set<string>>(new Set());
  const [reassignTarget, setReassignTarget] = React.useState<ReassignmentTarget | null>(null);

  const platformQuery = useQuery({
    queryKey: ['platform', user?.id, 'hierarchy'],
    queryFn: () => operationsService.getPlatformHierarchy(),
    enabled: Boolean(user && isSuperAdmin),
  });

  const orgQuery = useQuery({
    queryKey: ['organization', 'hierarchy', user?.id, user?.organizationId],
    queryFn: () => operationsService.getOrganizationHierarchy(),
    enabled: Boolean(user && !isSuperAdmin),
  });

  const activeQuery = isSuperAdmin ? platformQuery : orgQuery;

  const rawOrganizations: OrganizationHierarchyNode[] = React.useMemo(() => {
    if (isSuperAdmin) return platformQuery.data ?? [];
    return orgQuery.data ? [orgQuery.data] : [];
  }, [isSuperAdmin, platformQuery.data, orgQuery.data]);

  const orgSelectOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: `All Organizations (${rawOrganizations.length})` },
      ...rawOrganizations.map((org) => ({
        value: org.id,
        label: org.name,
        description: `${org.industry} · ${formatCountWithNoun(org.teams.length, 'team')}`,
      })),
    ],
    [rawOrganizations],
  );

  const hasActiveFilters = Boolean(selectedOrgId || searchInput.trim() || statusFilter);

  const filteredOrganizations = React.useMemo(
    () =>
      filterHierarchyOrganizations(rawOrganizations, {
        organizationId: isSuperAdmin ? selectedOrgId || undefined : undefined,
        search: searchInput,
        status: statusFilter,
      }),
    [rawOrganizations, isSuperAdmin, selectedOrgId, searchInput, statusFilter],
  );

  // Compute aggregates from unfiltered scope (or selected org when SA picks an organization)
  const metricSource = React.useMemo(
    () =>
      isSuperAdmin && selectedOrgId
        ? rawOrganizations.filter((o) => o.id === selectedOrgId)
        : rawOrganizations,
    [isSuperAdmin, selectedOrgId, rawOrganizations],
  );

  const metrics = React.useMemo(() => computeHierarchyMetrics(metricSource), [metricSource]);

  const allTeamIds = React.useMemo(
    () => filteredOrganizations.flatMap((org) => org.teams.map((t) => t.id)),
    [filteredOrganizations],
  );

  const handleExpandAll = () => {
    setCollapsedOrgs(new Set());
    setCollapsedTeams(new Set());
  };

  const handleCollapseAll = () => {
    setCollapsedOrgs(isSuperAdmin ? new Set(filteredOrganizations.map((o) => o.id)) : new Set());
    setCollapsedTeams(new Set(allTeamIds));
  };

  const handleClearFilters = () => {
    setSelectedOrgId('');
    setSearchInput('');
    setStatusFilter('');
  };

  const toggleOrg = (orgId: string) => {
    setCollapsedOrgs((prev) => {
      const next = new Set(prev);
      if (next.has(orgId)) next.delete(orgId);
      else next.add(orgId);
      return next;
    });
  };

  const toggleTeam = (teamId: string) => {
    setCollapsedTeams((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) next.delete(teamId);
      else next.add(teamId);
      return next;
    });
  };

  if (activeQuery.isLoading && !activeQuery.data) {
    return <HierarchySkeleton groups={isSuperAdmin ? 2 : 1} />;
  }

  if (activeQuery.isError && !activeQuery.data) {
    const message =
      activeQuery.error instanceof ApiClientError
        ? activeQuery.error.message
        : 'Unable to load organization hierarchy.';
    return <ErrorState description={message} onRetry={() => void activeQuery.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {isSuperAdmin
              ? 'Platform Organization Hierarchy'
              : isTeamLeader
                ? 'Team Reporting Hierarchy'
                : 'Organization & Team Hierarchy'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isSuperAdmin
              ? 'Administrative structure across client organizations, Organization Admins, Team Leaders, and workforce accounts.'
              : isOrgAdmin
                ? 'Reporting structure for administrators, teams, Team Leaders, and Field Employees within your organization.'
                : 'Your assigned reporting structure and team Field Employees.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void activeQuery.refetch()}
            disabled={activeQuery.isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${activeQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExpandAll}
            data-testid="hierarchy-expand-all"
          >
            <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            Expand All
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCollapseAll}
            data-testid="hierarchy-collapse-all"
          >
            <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            Collapse All
          </Button>
        </div>
      </div>

      {activeQuery.isError && activeQuery.data ? (
        <InlineErrorBanner
          message="Hierarchy refresh failed. Displaying last loaded structure."
          onRetry={() => void activeQuery.refetch()}
        />
      ) : null}

      <section aria-label="Hierarchy summary metrics">
        {isSuperAdmin ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiStatCard
              label="Organizations"
              value={metrics.organizationCount}
              icon={Building2}
              hint={
                selectedOrgId
                  ? 'Selected organization scope'
                  : `${formatCount(rawOrganizations.filter((o) => o.isActive).length)} active overall`
              }
            />
            <KpiStatCard
              label="Active Teams"
              value={metrics.teamCount}
              icon={GitBranch}
              hint={`${formatCountWithNoun(metrics.teamLeaderCount, 'Team Leader')} assigned`}
            />
            <KpiStatCard
              label="Field Staff"
              value={metrics.fieldEmployeeCount}
              icon={Users}
              hint={`${formatCount(metrics.unassignedEmployeeCount)} unassigned`}
            />
            <KpiStatCard
              label="Total Accounts"
              value={metrics.registeredUserCount}
              icon={Shield}
              hint={`${formatCount(metrics.orgAdminCount)} Org Admins`}
            />
            <KpiStatCard
              label="Active Accounts"
              value={metrics.activeUserCount}
              icon={UserCheck}
              hint={`${formatCount(metrics.inactiveUserCount)} inactive / invited`}
            />
          </div>
        ) : isOrgAdmin ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiStatCard
              label="Active Teams"
              value={metrics.teamCount}
              icon={GitBranch}
              hint="Configured team units"
            />
            <KpiStatCard
              label="Team Leaders"
              value={metrics.teamLeaderCount}
              icon={UserCheck}
              hint="Unique assigned leaders"
            />
            <KpiStatCard
              label="Field Staff"
              value={metrics.fieldEmployeeCount}
              icon={Users}
              hint={`${formatCount(metrics.assignedEmployeeCount)} assigned to teams`}
            />
            <KpiStatCard
              label="Unassigned"
              value={metrics.unassignedEmployeeCount}
              icon={Users}
              hint="Available for assignment"
            />
            <KpiStatCard
              label="Active Accounts"
              value={metrics.activeUserCount}
              icon={Shield}
              hint={`Out of ${formatCount(metrics.registeredUserCount)} accounts`}
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiStatCard
              label="Assigned Teams"
              value={metrics.teamCount}
              icon={GitBranch}
              hint="Teams led by you"
            />
            <KpiStatCard
              label="Team Field Employees"
              value={metrics.fieldEmployeeCount}
              icon={Users}
              hint="Assigned to your team(s)"
            />
            <KpiStatCard
              label="Active Employees"
              value={metrics.activeUserCount}
              icon={UserCheck}
              hint={`${formatCount(metrics.inactiveUserCount)} suspended or invited`}
            />
            <KpiStatCard
              label="Organization"
              value={rawOrganizations[0]?.teams.length ?? 0}
              icon={Building2}
              hint={rawOrganizations[0]?.name ?? 'Assigned workspace'}
            />
          </div>
        )}
      </section>

      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className={isSuperAdmin ? 'lg:col-span-5' : 'lg:col-span-7'}>
              <Label htmlFor="hierarchy-search" className="mb-1.5 block text-xs font-medium text-muted">
                Search Hierarchy
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="hierarchy-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search hierarchy by organization, team, region, name, code, or email"
                  placeholder="Search organization, team, leader, or employee..."
                  className="pl-9"
                />
              </div>
            </div>

            {isSuperAdmin ? (
              <div className="lg:col-span-4">
                <Select
                  id="hierarchy-org-filter"
                  label="Organization Scope"
                  value={selectedOrgId}
                  onChange={setSelectedOrgId}
                  options={orgSelectOptions}
                  placeholder="All Organizations"
                />
              </div>
            ) : null}

            <div className={isSuperAdmin ? 'lg:col-span-3' : 'lg:col-span-3'}>
              <Select
                id="hierarchy-status-filter"
                label="Account Status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={STATUS_FILTER_OPTIONS}
              />
            </div>

            {hasActiveFilters && !isSuperAdmin ? (
              <div className="lg:col-span-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={handleClearFilters}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Clear Filters
                </Button>
              </div>
            ) : null}
          </div>

          {hasActiveFilters && isSuperAdmin ? (
            <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs text-muted">
              <span>
                Showing {formatCountWithNoun(filteredOrganizations.length, 'matching organization')}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={handleClearFilters}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Filters
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {rawOrganizations.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No hierarchy data found"
          description="No organizations or teams are currently configured for your scope."
        />
      ) : filteredOrganizations.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching hierarchy nodes"
          description="Adjust your organization filter, account status, or search text to reveal matching teams and employees."
          action={
            <Button type="button" variant="outline" onClick={handleClearFilters}>
              Clear Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {filteredOrganizations.map((org) => {
            const orgCollapsed =
              isSuperAdmin && !hasActiveFilters && collapsedOrgs.has(org.id);

            return (
              <Card key={org.id} className="overflow-hidden">
                <CardHeader className="border-b border-border bg-surface-subtle/40">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-sm font-semibold text-primary">
                        {getInitials(org.name)}
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="truncate text-base">{org.name}</CardTitle>
                        <CardDescription className="truncate">
                          {org.industry} · <span className="font-mono text-xs">{org.slug}</span>
                        </CardDescription>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <StatusBadge status={org.isActive ? 'ACTIVE' : 'SUSPENDED'} />
                      <Badge variant="outline">
                        {formatCountWithNoun(org.teams.length, 'team')}
                      </Badge>
                      {isSuperAdmin ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-expanded={!orgCollapsed}
                          aria-label={
                            orgCollapsed ? `Expand ${org.name}` : `Collapse ${org.name}`
                          }
                          onClick={() => toggleOrg(org.id)}
                        >
                          {orgCollapsed ? (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span>{orgCollapsed ? 'Expand' : 'Collapse'}</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>

                {!orgCollapsed ? (
                  <CardContent className="space-y-6 pt-5">
                    {org.orgAdmins.length > 0 ? (
                      <section aria-label={`Organization administrators for ${org.name}`}>
                        <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted">
                          Organization Administrators ({formatCount(org.orgAdmins.length)})
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {org.orgAdmins.map((admin) => (
                            <div
                              key={admin.id}
                              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-info-tint text-xs font-semibold text-info-text">
                                  {getInitials([admin.firstName, admin.lastName])}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-foreground">
                                    {admin.firstName} {admin.lastName}
                                  </p>
                                  <p className="truncate text-xs text-muted">{admin.email}</p>
                                </div>
                              </div>
                              <StatusBadge status={admin.status ?? 'ACTIVE'} />
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}

                    <section aria-label={`Teams in ${org.name}`}>
                      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
                        Teams &amp; Reporting Structure ({formatCountWithNoun(org.teams.length, 'team')})
                      </p>
                      {org.teams.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">
                          {hasActiveFilters
                            ? 'No teams matched the current search or status criteria.'
                            : 'No teams created in this organization yet.'}
                        </div>
                      ) : (
                        <div className="grid gap-4 xl:grid-cols-2">
                          {org.teams.map((team) => {
                            const teamCollapsed =
                              !hasActiveFilters && collapsedTeams.has(team.id);

                            return (
                              <div
                                key={team.id}
                                className="flex flex-col rounded-xl border border-border bg-surface-subtle/30 p-4"
                              >
                                <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                                  <div className="min-w-0">
                                    <h3 className="truncate text-sm font-semibold text-foreground">
                                      {team.name}
                                    </h3>
                                    <p className="mt-0.5 truncate text-xs text-muted">
                                      {team.region || 'Unassigned Region'} ·{' '}
                                      {formatCountWithNoun(team.employees.length, 'employee')}
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="shrink-0"
                                    aria-expanded={!teamCollapsed}
                                    aria-label={
                                      teamCollapsed ? `Expand ${team.name}` : `Collapse ${team.name}`
                                    }
                                    onClick={() => toggleTeam(team.id)}
                                  >
                                    {teamCollapsed ? (
                                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                    )}
                                    <span>{teamCollapsed ? 'Show' : 'Hide'}</span>
                                  </Button>
                                </div>

                                <div className="mt-3 rounded-lg border border-border bg-surface p-3">
                                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                                    Team Leader
                                  </p>
                                  {team.leader ? (
                                    <div className="mt-1.5 flex items-center justify-between gap-2">
                                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary/10 text-xs font-semibold text-secondary">
                                          {getInitials([team.leader.firstName, team.leader.lastName])}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <p className="truncate text-sm font-semibold text-foreground">
                                            {team.leader.firstName} {team.leader.lastName}
                                            {team.leader.employeeCode ? (
                                              <span className="ml-1.5 font-mono text-[11px] font-normal text-muted">
                                                ({team.leader.employeeCode})
                                              </span>
                                            ) : null}
                                          </p>
                                          <p className="truncate text-xs text-muted">
                                            {team.leader.email}
                                          </p>
                                        </div>
                                      </div>
                                      <StatusBadge status={team.leader.status ?? 'ACTIVE'} />
                                    </div>
                                  ) : (
                                    <p className="mt-1.5 text-xs text-muted">No Team Leader assigned</p>
                                  )}
                                </div>

                                {!teamCollapsed ? (
                                  <div className="mt-3 space-y-2">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                                      Assigned Field Employees ({formatCount(team.employees.length)})
                                    </p>
                                    {team.employees.length === 0 ? (
                                      <p className="rounded-lg border border-dashed border-border bg-surface/60 px-3 py-2 text-xs text-muted">
                                        No Field Employees assigned to this team.
                                      </p>
                                    ) : (
                                      <ul className="space-y-2">
                                        {team.employees.map((emp) => (
                                          <li
                                            key={emp.id}
                                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2.5 sm:flex-nowrap"
                                          >
                                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-[11px] font-semibold text-foreground">
                                                {getInitials([emp.firstName, emp.lastName])}
                                              </div>
                                              <div className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-semibold text-foreground">
                                                  {emp.firstName} {emp.lastName}
                                                  {emp.employeeCode ? (
                                                    <span className="ml-1.5 font-mono font-normal text-muted">
                                                      ({emp.employeeCode})
                                                    </span>
                                                  ) : null}
                                                </p>
                                                <p className="truncate text-[11px] text-muted">
                                                  {emp.email}
                                                </p>
                                              </div>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-2">
                                              <StatusBadge status={emp.status} />
                                              {isOrgAdmin && org.teams.length > 1 ? (
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  variant="outline"
                                                  className="h-9"
                                                  data-testid={`hierarchy-move-${emp.id}`}
                                                  onClick={() =>
                                                    setReassignTarget({
                                                      employee: emp,
                                                      currentTeam: team,
                                                      availableTeams: org.teams,
                                                    })
                                                  }
                                                >
                                                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                                                  Move
                                                </Button>
                                              ) : null}
                                            </div>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    {org.unassignedEmployees.length > 0 ? (
                      <section aria-label={`Unassigned employees in ${org.name}`}>
                        <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted">
                          Unassigned Employees ({formatCountWithNoun(org.unassignedEmployees.length, 'employee')})
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {org.unassignedEmployees.map((emp) => (
                            <div
                              key={emp.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-surface p-3 sm:flex-nowrap"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-tint text-xs font-semibold text-warning-text">
                                  {getInitials([emp.firstName, emp.lastName])}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold text-foreground">
                                    {emp.firstName} {emp.lastName}
                                  </p>
                                  <p className="truncate text-[11px] text-muted">{emp.email}</p>
                                  <div className="mt-1">
                                    <StatusBadge status={emp.status} />
                                  </div>
                                </div>
                              </div>
                              {isOrgAdmin && org.teams.length > 0 ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-9 shrink-0"
                                  data-testid={`hierarchy-assign-${emp.id}`}
                                  onClick={() =>
                                    setReassignTarget({
                                      employee: emp,
                                      currentTeam: null,
                                      availableTeams: org.teams,
                                    })
                                  }
                                >
                                  Assign
                                </Button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}
                  </CardContent>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      {isOrgAdmin ? (
        <TeamReassignmentModal
          target={reassignTarget}
          onClose={() => setReassignTarget(null)}
        />
      ) : null}
    </div>
  );
}
