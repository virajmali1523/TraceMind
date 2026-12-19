'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Building2,
  Eye,
  GitBranch,
  Info,
  Search,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { WorkforceDirectorySkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import {
  formatRoleDisplayLabel,
  formatShortDate,
  getInitials,
  getRoleBadgeVariant,
} from '@/features/platform/platform-helpers';
import { EmployeeDetailDrawer } from '@/features/workforce/employee-detail-drawer';
import { EmployeeProvisioningModal } from '@/features/workforce/employee-provisioning-modal';
import { EmployeeStatusDialog } from '@/features/workforce/employee-status-dialog';
import { TeamCreateModal } from '@/features/workforce/team-create-modal';
import {
  TeamReassignmentModal,
  type ReassignmentTarget,
} from '@/features/workforce/team-reassignment-modal';
import {
  computeHierarchyMetrics,
  formatCountWithNoun,
} from '@/features/workforce/workforce-helpers';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  type HierarchyTeamNode,
  operationsService,
  type TeamRecord,
  type WorkforceUserRecord,
} from '@/services/operations.service';

const PAGE_LIMIT = 20;

const ROLE_FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Organization Roles' },
  { value: SystemRole.ORGANIZATION_ADMIN, label: 'Organization Admins' },
  { value: SystemRole.TEAM_LEADER, label: 'Team Leaders' },
  { value: SystemRole.FIELD_AGENT, label: 'Field Employees (Mobile)' },
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'desc', label: 'Created: Newest first' },
  { value: 'asc', label: 'Created: Oldest first' },
];

export default function WorkforcePage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;
  const isAuthorizedWebRole = isOrgAdmin || isTeamLeader;

  const [activeTab, setActiveTab] = React.useState<'directory' | 'teams'>('directory');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<SystemRole | ''>('');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [page, setPage] = React.useState(1);

  const [teamSearchInput, setTeamSearchInput] = React.useState('');

  const [createUserOpen, setCreateUserOpen] = React.useState(false);
  const [createTeamOpen, setCreateTeamOpen] = React.useState(false);
  const [statusTarget, setStatusTarget] = React.useState<WorkforceUserRecord | null>(null);
  const [detailTarget, setDetailTarget] = React.useState<WorkforceUserRecord | null>(null);
  const [reassignTarget, setReassignTarget] = React.useState<ReassignmentTarget | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) setPage(1);
        return trimmed;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset pagination when role or sort changes
  const handleRoleChange = (next: string) => {
    setPage(1);
    setRoleFilter(next as SystemRole | '');
  };

  const handleSortChange = (next: string) => {
    setPage(1);
    setSortOrder(next === 'asc' ? 'asc' : 'desc');
  };

  const usersQuery = useQuery({
    queryKey: [
      'workforce',
      user?.organizationId,
      user?.id,
      user?.role,
      page,
      PAGE_LIMIT,
      debouncedSearch,
      roleFilter,
      sortOrder,
    ],
    queryFn: () =>
      operationsService.getUsers({
        page,
        limit: PAGE_LIMIT,
        search: debouncedSearch || undefined,
        role: isOrgAdmin ? roleFilter || undefined : undefined,
        sortOrder,
      }),
    enabled: Boolean(user && isAuthorizedWebRole),
  });

  // Authoritative hierarchy & teams metadata without pagination truncation
  const hierarchyQuery = useQuery({
    queryKey: ['organization', 'hierarchy', user?.id, user?.organizationId],
    queryFn: () => operationsService.getOrganizationHierarchy(),
    enabled: Boolean(user && isAuthorizedWebRole),
    staleTime: 60_000,
  });

  const teamsQuery = useQuery({
    queryKey: ['teams', user?.organizationId, user?.id],
    queryFn: () => operationsService.getTeams(100),
    enabled: Boolean(user && isOrgAdmin),
    staleTime: 60_000,
  });

  // Dedicated non-truncated Team Leader query loaded only for Team creation
  const teamLeadersQuery = useQuery({
    queryKey: ['workforce', user?.organizationId, 'team-leader-options'],
    queryFn: () => operationsService.getUsers({ role: SystemRole.TEAM_LEADER, limit: 100 }),
    enabled: Boolean(user && isOrgAdmin && createTeamOpen),
    staleTime: 60_000,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      operationsService.updateUserStatus(id, isActive),
    onSuccess: (updated) => {
      notify({
        tone: 'success',
        title: updated.status === 'ACTIVE' ? 'Account activated' : 'Account deactivated',
        description: `${statusTarget?.firstName ?? ''} ${statusTarget?.lastName ?? ''} is now ${updated.status}.`,
      });
      setStatusTarget(null);
      if (detailTarget?.id === updated.id) {
        setDetailTarget((prev) => (prev ? { ...prev, status: updated.status } : prev));
      }
      void queryClient.invalidateQueries({ queryKey: ['workforce', user?.organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Status update failed',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to update employee status.',
      });
    },
  });

  const orgTeamsForReassign: HierarchyTeamNode[] = React.useMemo(
    () => hierarchyQuery.data?.teams ?? [],
    [hierarchyQuery.data?.teams],
  );

  const openReassignForUser = React.useCallback(
    (record: WorkforceUserRecord) => {
      const currentMembership = record.teamMemberships?.[0]?.team;
      const matchedTeam = currentMembership
        ? orgTeamsForReassign.find((t) => t.id === currentMembership.id) ?? null
        : null;
      setReassignTarget({
        employee: {
          id: record.id,
          email: record.email,
          firstName: record.firstName,
          lastName: record.lastName,
          employeeCode: record.employeeCode,
          jobTitle: record.jobTitle,
          status: record.status,
        },
        currentTeam: matchedTeam,
        availableTeams: orgTeamsForReassign,
      });
    },
    [orgTeamsForReassign],
  );

  const teams = React.useMemo(() => teamsQuery.data?.items ?? [], [teamsQuery.data?.items]);

  const filteredTeams = React.useMemo(() => {
    const q = teamSearchInput.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.region ?? '').toLowerCase().includes(q) ||
        (t.leader
          ? `${t.leader.firstName} ${t.leader.lastName} ${t.leader.email}`
              .toLowerCase()
              .includes(q)
          : false),
    );
  }, [teams, teamSearchInput]);

  if (!isAuthorizedWebRole) {
    return <WorkforceDirectorySkeleton rows={6} showActions={false} />;
  }

  if (usersQuery.isLoading && !usersQuery.data) {
    return <WorkforceDirectorySkeleton rows={8} showActions={isOrgAdmin} />;
  }

  if (usersQuery.isError && !usersQuery.data) {
    const message =
      usersQuery.error instanceof ApiClientError
        ? usersQuery.error.message
        : 'Unable to load workforce directory.';
    return <ErrorState description={message} onRetry={() => void usersQuery.refetch()} />;
  }

  const users = usersQuery.data?.items ?? [];
  const meta = usersQuery.data?.meta;
  const hierarchyMetrics = hierarchyQuery.data
    ? computeHierarchyMetrics([hierarchyQuery.data])
    : null;

  const clearDirectoryFilters = () => {
    setPage(1);
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('');
    setSortOrder('desc');
  };

  const hasDirectoryFilters = Boolean(
    searchInput.trim() || roleFilter || sortOrder !== 'desc',
  );

  const userColumns: DataTableColumn<WorkforceUserRecord>[] = [
    {
      key: 'member',
      header: 'Member',
      render: (row) => (
        <div className="flex max-w-[230px] min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
            {getInitials([row.firstName, row.lastName])}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">
              {row.firstName} {row.lastName}
              {row.employeeCode ? (
                <span className="ml-1 font-mono text-[11px] font-normal text-muted">
                  ({row.employeeCode})
                </span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <Badge
          variant={getRoleBadgeVariant(row.role.systemRole)}
          className="whitespace-nowrap"
        >
          {formatRoleDisplayLabel(row.role.systemRole)}
        </Badge>
      ),
    },
    {
      key: 'team',
      header: 'Assigned Team & Leader',
      render: (row) => {
        const team = row.teamMemberships?.[0]?.team;
        if (!team) {
          return (
            <Badge variant="outline" className="whitespace-nowrap text-muted">
              Unassigned
            </Badge>
          );
        }
        return (
          <div className="max-w-[190px] min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">{team.name}</p>
            <p className="truncate text-[11px] text-muted">
              {team.leader
                ? `TL: ${team.leader.firstName} ${team.leader.lastName}`
                : 'No Team Leader assigned'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'createdAt',
      header: 'Joined',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-muted">
          {formatShortDate(row.createdAt, user?.organization?.timezone)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => {
        const isSelf = row.id === user?.id;
        const canToggle =
          isOrgAdmin &&
          !isSelf &&
          (row.role.systemRole === SystemRole.TEAM_LEADER ||
            row.role.systemRole === SystemRole.FIELD_AGENT);
        const canReassign =
          isOrgAdmin &&
          row.role.systemRole === SystemRole.FIELD_AGENT &&
          orgTeamsForReassign.length > 0;
        const isActive = row.status === 'ACTIVE';

        return (
          <div
            className="flex items-center justify-end gap-1 whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="px-2"
              title="Inspect employee profile"
              aria-label={`Inspect ${row.firstName} ${row.lastName}`}
              onClick={() => setDetailTarget(row)}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Inspect</span>
            </Button>
            {canReassign ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openReassignForUser(row)}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                {row.teamMemberships?.length ? 'Move' : 'Assign'}
              </Button>
            ) : null}
            {canToggle ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid={`workforce-status-${row.id}`}
                onClick={() => setStatusTarget(row)}
              >
                {isActive ? 'Deactivate' : 'Activate'}
              </Button>
            ) : isOrgAdmin ? (
              <span className="px-1.5 text-xs text-muted">Protected</span>
            ) : null}
          </div>
        );
      },
    },
  ];

  const teamColumns: DataTableColumn<TeamRecord>[] = [
    {
      key: 'team',
      header: 'Team Name',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-xs font-semibold text-primary">
            {getInitials(row.name)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{row.name}</p>
            <p className="truncate text-xs text-muted">
              {row.description || user?.organization?.name || 'Organization unit'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'region',
      header: 'Region',
      render: (row) => (
        <span className="text-xs font-medium text-foreground">
          {row.region || 'Unassigned Region'}
        </span>
      ),
    },
    {
      key: 'leader',
      header: 'Assigned Team Leader',
      render: (row) =>
        row.leader ? (
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">
              {row.leader.firstName} {row.leader.lastName}
            </p>
            <p className="truncate text-[11px] text-muted">{row.leader.email}</p>
          </div>
        ) : (
          <Badge variant="warning">Unassigned Leader</Badge>
        ),
    },
    {
      key: 'members',
      header: 'Memberships',
      align: 'right',
      render: (row) => (
        <Badge variant="outline">
          {formatCountWithNoun(row._count?.members ?? 0, 'member')}
        </Badge>
      ),
    },
    {
      key: 'org',
      header: 'Organization Context',
      render: () => (
        <span className="text-xs text-muted">{user?.organization?.name ?? '—'}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {isTeamLeader ? 'My Employees' : 'Workforce & Teams'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isTeamLeader
              ? `Read-only directory of Field Employees assigned to your led team(s) in ${user?.organization?.name ?? 'your organization'}.`
              : `Manage Team Leaders, Field Employees, team structures, and account access within ${user?.organization?.name ?? 'your organization'}.`}
          </p>
        </div>

        {isOrgAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateTeamOpen(true)}
              data-testid="workforce-new-team-btn"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              New Team
            </Button>
            <Button
              type="button"
              onClick={() => setCreateUserOpen(true)}
              data-testid="workforce-add-user-btn"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Team Leader / Employee
            </Button>
          </div>
        ) : null}
      </div>

      {usersQuery.isError && usersQuery.data ? (
        <InlineErrorBanner
          message="Unable to refresh workforce directory. Showing last loaded entries."
          onRetry={() => void usersQuery.refetch()}
        />
      ) : null}

      <section aria-label="Workforce summary metrics">
        {isOrgAdmin ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiStatCard
              label="Total Workforce"
              value={hierarchyMetrics?.registeredUserCount ?? meta?.total ?? null}
              icon={Shield}
              hint={
                hierarchyMetrics
                  ? `${formatCount(hierarchyMetrics.activeUserCount)} active · ${formatCount(hierarchyMetrics.inactiveUserCount)} inactive/invited`
                  : 'Organization directory'
              }
              isLoading={hierarchyQuery.isLoading && !hierarchyMetrics}
            />
            <KpiStatCard
              label="Team Leaders"
              value={hierarchyMetrics?.teamLeaderCount ?? null}
              icon={UserCheck}
              hint={`${formatCountWithNoun(teams.length, 'configured team')}`}
              isLoading={hierarchyQuery.isLoading && !hierarchyMetrics}
            />
            <KpiStatCard
              label="Field Employees"
              value={hierarchyMetrics?.fieldEmployeeCount ?? null}
              icon={Users}
              hint={
                hierarchyMetrics
                  ? `${formatCount(hierarchyMetrics.assignedEmployeeCount)} assigned to teams`
                  : 'Mobile field workforce'
              }
              isLoading={hierarchyQuery.isLoading && !hierarchyMetrics}
            />
            <KpiStatCard
              label="Unassigned Pool"
              value={hierarchyMetrics?.unassignedEmployeeCount ?? null}
              icon={Building2}
              hint="Field employees awaiting team assignment"
              isLoading={hierarchyQuery.isLoading && !hierarchyMetrics}
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <KpiStatCard
              label="Assigned Team Employees"
              value={meta?.total ?? hierarchyMetrics?.fieldEmployeeCount ?? null}
              icon={Users}
              hint="Scoped to your led team(s)"
            />
            <KpiStatCard
              label="Led Teams"
              value={hierarchyMetrics?.teamCount ?? null}
              icon={GitBranch}
              hint="Teams under your supervision"
              isLoading={hierarchyQuery.isLoading && !hierarchyMetrics}
            />
            <KpiStatCard
              label="Active Employees"
              value={hierarchyMetrics?.activeUserCount ?? null}
              icon={UserCheck}
              hint={
                hierarchyMetrics
                  ? `${formatCount(hierarchyMetrics.inactiveUserCount)} suspended or invited`
                  : 'Account readiness'
              }
              isLoading={hierarchyQuery.isLoading && !hierarchyMetrics}
            />
          </div>
        )}
      </section>

      {isOrgAdmin ? (
        <div
          role="tablist"
          aria-label="Workforce administration views"
          className="inline-flex rounded-xl border border-border bg-surface-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'directory'}
            onClick={() => setActiveTab('directory')}
            data-testid="workforce-tab-directory"
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === 'directory'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-muted hover:text-foreground'
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            Employee Directory ({formatCount(meta?.total ?? 0)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'teams'}
            onClick={() => setActiveTab('teams')}
            data-testid="workforce-tab-teams"
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === 'teams'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-muted hover:text-foreground'
            }`}
          >
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            Teams ({formatCount(teams.length)})
          </button>
        </div>
      ) : null}

      {activeTab === 'directory' || isTeamLeader ? (
        <>
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
                <div className={isOrgAdmin ? 'lg:col-span-5' : 'lg:col-span-8'}>
                  <Label
                    htmlFor="workforce-search"
                    className="mb-1.5 block text-xs font-medium text-muted"
                  >
                    Search Workforce
                  </Label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      id="workforce-search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      aria-label="Search workforce by name, email, or employee code"
                      placeholder="Search by name, email, or employee code..."
                      className="pl-9"
                    />
                  </div>
                </div>

                {isOrgAdmin ? (
                  <div className="lg:col-span-3">
                    <Select
                      id="workforce-role-filter"
                      label="Role"
                      value={roleFilter}
                      onChange={handleRoleChange}
                      options={ROLE_FILTER_OPTIONS}
                    />
                  </div>
                ) : null}

                <div className={isOrgAdmin ? 'lg:col-span-3' : 'lg:col-span-3'}>
                  <Select
                    id="workforce-sort-order"
                    label="Sort Order"
                    value={sortOrder}
                    onChange={handleSortChange}
                    options={SORT_OPTIONS}
                  />
                </div>

                {hasDirectoryFilters ? (
                  <div className="lg:col-span-1">
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full"
                      aria-label="Clear filters"
                      onClick={clearDirectoryFilters}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      <span className="lg:sr-only">Clear Filters</span>
                    </Button>
                  </div>
                ) : null}
              </div>

              {isOrgAdmin ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted">
                  <span className="flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Server-side directory filters support search, role, and join date. Use{' '}
                    <Link href="/hierarchy" className="font-semibold text-primary hover:underline">
                      Organization Hierarchy
                    </Link>{' '}
                    to filter by account status, team, leader, or unassigned pool.
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <DataTable
            columns={userColumns}
            data={users}
            rowKey={(row) => row.id}
            isLoading={usersQuery.isLoading}
            isFetching={usersQuery.isFetching}
            onRowClick={(row) => setDetailTarget(row)}
            emptyTitle={
              isTeamLeader
                ? 'No employees assigned to your team'
                : 'No matching workforce records'
            }
            emptyDescription={
              isTeamLeader
                ? 'Field Employees assigned to your team by an Organization Admin will appear here.'
                : 'Adjust your search or role filter, or provision a new Team Leader or Field Employee.'
            }
            pagination={
              meta
                ? {
                    page: meta.page,
                    limit: meta.limit,
                    total: meta.total,
                    onPageChange: setPage,
                  }
                : undefined
            }
          />
        </>
      ) : (
        <>
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Label
                    htmlFor="teams-search"
                    className="mb-1.5 block text-xs font-medium text-muted"
                  >
                    Filter Organization Teams
                  </Label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      id="teams-search"
                      value={teamSearchInput}
                      onChange={(e) => setTeamSearchInput(e.target.value)}
                      aria-label="Filter teams by name, region, or Team Leader"
                      placeholder="Filter teams by name, region, or Team Leader..."
                      className="pl-9"
                    />
                  </div>
                </div>
                {teamSearchInput ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setTeamSearchInput('')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Clear
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <DataTable
            columns={teamColumns}
            data={filteredTeams}
            rowKey={(row) => row.id}
            isLoading={teamsQuery.isLoading}
            isFetching={teamsQuery.isFetching}
            emptyTitle="No teams configured"
            emptyDescription="Create an organization team to organize Team Leaders and Field Employees."
          />
        </>
      )}

      {isOrgAdmin ? (
        <>
          <EmployeeProvisioningModal
            open={createUserOpen}
            teams={teams}
            onClose={() => setCreateUserOpen(false)}
          />
          <TeamCreateModal
            open={createTeamOpen}
            teamLeaders={teamLeadersQuery.data?.items ?? []}
            isLeadersLoading={teamLeadersQuery.isLoading}
            onClose={() => setCreateTeamOpen(false)}
          />
          <EmployeeStatusDialog
            targetUser={statusTarget}
            isPending={statusMutation.isPending}
            onClose={() => setStatusTarget(null)}
            onConfirm={(target, nextIsActive) =>
              statusMutation.mutate({ id: target.id, isActive: nextIsActive })
            }
          />
          <TeamReassignmentModal
            target={reassignTarget}
            onClose={() => setReassignTarget(null)}
          />
        </>
      ) : null}

      <EmployeeDetailDrawer
        userId={detailTarget?.id ?? null}
        previewUser={detailTarget}
        onClose={() => setDetailTarget(null)}
        onRequestStatusChange={isOrgAdmin ? (record) => setStatusTarget(record) : undefined}
        onRequestReassign={isOrgAdmin ? (record) => openReassignForUser(record) : undefined}
      />
    </div>
  );
}
