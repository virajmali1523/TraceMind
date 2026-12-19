'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Plus, Search, UserPlus, Users } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService, type WorkforceUserRecord } from '@/services/operations.service';

export default function WorkforcePage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;

  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<SystemRole | ''>('');
  const [createUserOpen, setCreateUserOpen] = React.useState(false);
  const [createTeamOpen, setCreateTeamOpen] = React.useState(false);

  const [userForm, setUserForm] = React.useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    role: 'FIELD_AGENT' as 'TEAM_LEADER' | 'FIELD_AGENT',
    employeeCode: '',
    teamId: '',
  });

  const [teamForm, setTeamForm] = React.useState({
    name: '',
    region: '',
    leaderId: '',
  });

  const usersQuery = useQuery({
    queryKey: ['users', user?.organizationId, search, roleFilter],
    queryFn: () =>
      operationsService.getUsers({
        limit: 50,
        search: search.trim() || undefined,
        role: roleFilter || undefined,
      }),
    enabled: Boolean(user),
  });

  const teamsQuery = useQuery({
    queryKey: ['teams', user?.organizationId],
    queryFn: () => operationsService.getTeams(50),
    enabled: Boolean(user) && isOrgAdmin,
  });

  const createUserMutation = useMutation({
    mutationFn: operationsService.createUser,
    onSuccess: () => {
      notify({
        tone: 'success',
        title: 'User created',
        description: 'New workforce account has been provisioned.',
      });
      setCreateUserOpen(false);
      setUserForm({
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        role: 'FIELD_AGENT',
        employeeCode: '',
        teamId: '',
      });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Failed to create user',
        description: err instanceof ApiClientError ? err.message : 'Check input and try again',
      });
    },
  });

  const createTeamMutation = useMutation({
    mutationFn: operationsService.createTeam,
    onSuccess: () => {
      notify({
        tone: 'success',
        title: 'Team created',
        description: 'Team added to organization hierarchy.',
      });
      setCreateTeamOpen(false);
      setTeamForm({ name: '', region: '', leaderId: '' });
      void queryClient.invalidateQueries({ queryKey: ['teams'] });
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Failed to create team',
        description: err instanceof ApiClientError ? err.message : 'Unable to create team',
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      operationsService.updateUserStatus(id, isActive),
    onSuccess: () => {
      notify({ tone: 'success', title: 'Account status updated' });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to update status',
      });
    },
  });

  if (usersQuery.isError) {
    const message =
      usersQuery.error instanceof ApiClientError
        ? usersQuery.error.message
        : 'Unable to load workforce records.';
    return <ErrorState description={message} onRetry={() => void usersQuery.refetch()} />;
  }

  const users = usersQuery.data?.items ?? [];
  const teams = teamsQuery.data?.items ?? [];
  const teamLeaders = users.filter((u) => u.role.systemRole === SystemRole.TEAM_LEADER);

  const columns: DataTableColumn<WorkforceUserRecord>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-muted">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <Badge
          variant={
            row.role.systemRole === SystemRole.TEAM_LEADER
              ? 'secondary'
              : row.role.systemRole === SystemRole.ORGANIZATION_ADMIN
                ? 'default'
                : 'outline'
          }
        >
          {row.role.systemRole === SystemRole.FIELD_AGENT
            ? 'FIELD EMPLOYEE (Mobile)'
            : row.role.systemRole.replaceAll('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'team',
      header: 'Assigned Team & Leader',
      render: (row) => {
        const team = row.teamMemberships?.[0]?.team;
        if (!team) return <span className="text-xs text-muted">Unassigned</span>;
        return (
          <div>
            <p className="text-xs font-medium text-foreground">{team.name}</p>
            {team.leader ? (
              <p className="text-[11px] text-muted">
                TL: {team.leader.firstName} {team.leader.lastName}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === 'ACTIVE' ? 'success' : 'danger'}>{row.status}</Badge>
      ),
    },
    ...(isOrgAdmin
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (row: WorkforceUserRecord) => {
              const canToggle =
                row.role.systemRole === SystemRole.TEAM_LEADER ||
                row.role.systemRole === SystemRole.FIELD_AGENT;
              if (!canToggle) return <span className="text-xs text-muted">Protected</span>;
              const isActive = row.status === 'ACTIVE';
              return (
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={statusMutation.isPending}
                  onClick={() => statusMutation.mutate({ id: row.id, isActive: !isActive })}
                >
                  {isActive ? 'Deactivate' : 'Activate'}
                </Button>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">
            {isTeamLeader ? 'My Team Employees' : 'Workforce & Teams'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isTeamLeader
              ? 'Employees assigned to your team(s). Cross-team and organization-wide records are isolated.'
              : 'Manage Team Leaders, Field Employees, and team assignments within your organization.'}
          </p>
        </div>

        {isOrgAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setCreateTeamOpen(true)}>
              <GitBranch className="h-4 w-4" />
              New Team
            </Button>
            <Button onClick={() => setCreateUserOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Add Team Leader / Employee
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search workforce by name, email, or employee code"
            placeholder="Search by name, email, or employee code..."
            className="pl-9"
          />
        </div>
        {isOrgAdmin ? (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as SystemRole | '')}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
            aria-label="Filter by role"
          >
            <option value="">All Roles</option>
            <option value={SystemRole.ORGANIZATION_ADMIN}>Organization Admins</option>
            <option value={SystemRole.TEAM_LEADER}>Team Leaders</option>
            <option value={SystemRole.FIELD_AGENT}>Field Employees</option>
          </select>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={users}
        rowKey={(row) => row.id}
        isLoading={usersQuery.isLoading}
        isFetching={usersQuery.isFetching}
        emptyTitle={isTeamLeader ? 'No employees assigned to your team' : 'No workforce records'}
        emptyDescription={
          isTeamLeader
            ? 'Ask your Organization Admin to assign Field Employees to your team.'
            : 'Create Team Leaders and Field Employees using the button above.'
        }
      />

      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="Provision Team Leader or Field Employee"
        description="Accounts are scoped strictly to your organization. Employees sign in via mobile only."
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            createUserMutation.mutate({
              ...userForm,
              employeeCode: userForm.employeeCode || undefined,
              teamId: userForm.teamId || undefined,
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="firstName">First Name</Label>
              <Input
                id="firstName"
                required
                value={userForm.firstName}
                onChange={(e) => setUserForm((p) => ({ ...p, firstName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lastName">Last Name</Label>
              <Input
                id="lastName"
                required
                value={userForm.lastName}
                onChange={(e) => setUserForm((p) => ({ ...p, lastName: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="userEmail">Work Email</Label>
            <Input
              id="userEmail"
              type="email"
              required
              value={userForm.email}
              onChange={(e) => setUserForm((p) => ({ ...p, email: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="userRole">Role</Label>
              <select
                id="userRole"
                value={userForm.role}
                onChange={(e) =>
                  setUserForm((p) => ({
                    ...p,
                    role: e.target.value as 'TEAM_LEADER' | 'FIELD_AGENT',
                  }))
                }
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
              >
                <option value="FIELD_AGENT">Field Employee (Mobile Only)</option>
                <option value="TEAM_LEADER">Team Leader (Web Portal)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="empCode">Employee Code</Label>
              <Input
                id="empCode"
                placeholder="TM-EMP-010"
                value={userForm.employeeCode}
                onChange={(e) => setUserForm((p) => ({ ...p, employeeCode: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="assignTeam">Assign to Team (Optional)</Label>
            <select
              id="assignTeam"
              value={userForm.teamId}
              onChange={(e) => setUserForm((p) => ({ ...p, teamId: e.target.value }))}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
            >
              <option value="">Unassigned</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="userPassword">Initial Password</Label>
            <Input
              id="userPassword"
              type="password"
              required
              placeholder="Min 10 chars, upper, lower, number"
              value={userForm.password}
              onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateUserOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createUserMutation.isPending}>
              <Plus className="h-4 w-4" />
              Create User
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={createTeamOpen}
        onClose={() => setCreateTeamOpen(false)}
        title="Create Organization Team"
        description="Group Field Employees under a Team Leader within your organization."
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            createTeamMutation.mutate({
              name: teamForm.name,
              region: teamForm.region || undefined,
              leaderId: teamForm.leaderId || undefined,
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="teamName">Team Name</Label>
            <Input
              id="teamName"
              required
              placeholder="South Metro Sales Team"
              value={teamForm.name}
              onChange={(e) => setTeamForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="teamRegion">Region</Label>
            <Input
              id="teamRegion"
              placeholder="South Zone"
              value={teamForm.region}
              onChange={(e) => setTeamForm((p) => ({ ...p, region: e.target.value }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="teamLeader">Team Leader</Label>
            <select
              id="teamLeader"
              value={teamForm.leaderId}
              onChange={(e) => setTeamForm((p) => ({ ...p, leaderId: e.target.value }))}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
            >
              <option value="">Assign later</option>
              {teamLeaders.map((tl) => (
                <option key={tl.id} value={tl.id}>
                  {tl.firstName} {tl.lastName} ({tl.email})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateTeamOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createTeamMutation.isPending}>
              <Users className="h-4 w-4" />
              Create Team
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
