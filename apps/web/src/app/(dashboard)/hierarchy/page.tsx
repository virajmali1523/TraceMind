'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Building2,
  GitBranch,
  Shield,
  UserCheck,
  Users,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { HierarchySkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import {
  type HierarchyUserNode,
  type OrganizationHierarchyNode,
  operationsService,
} from '@/services/operations.service';

export default function HierarchyPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;

  const [reassignTarget, setReassignTarget] = React.useState<{
    employee: HierarchyUserNode;
    currentTeamId: string;
  } | null>(null);
  const [selectedTeamId, setSelectedTeamId] = React.useState('');

  const platformQuery = useQuery({
    queryKey: ['platform', 'hierarchy'],
    queryFn: () => operationsService.getPlatformHierarchy(),
    enabled: isSuperAdmin,
  });

  const orgQuery = useQuery({
    queryKey: ['organization', 'hierarchy', user?.organizationId],
    queryFn: () => operationsService.getOrganizationHierarchy(),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const reassignMutation = useMutation({
    mutationFn: (input: { userId: string; targetTeamId: string }) =>
      operationsService.reassignTeamMember(input),
    onSuccess: (res) => {
      notify({
        tone: 'success',
        title: 'Employee reassigned',
        description: `Moved employee to ${res.teamName}.`,
      });
      setReassignTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Reassignment failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to reassign employee',
      });
    },
  });

  const activeQuery = isSuperAdmin ? platformQuery : orgQuery;

  if (activeQuery.isLoading && !activeQuery.data) {
    return <HierarchySkeleton />;
  }

  if (activeQuery.isError) {
    const message =
      activeQuery.error instanceof ApiClientError
        ? activeQuery.error.message
        : 'Unable to load organization hierarchy.';
    return <ErrorState description={message} onRetry={() => void activeQuery.refetch()} />;
  }

  const organizations: OrganizationHierarchyNode[] = isSuperAdmin
    ? (platformQuery.data ?? [])
    : orgQuery.data
      ? [orgQuery.data]
      : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">
            Organization & Team Hierarchy
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isSuperAdmin
              ? 'Platform-wide view across all client organizations, Organization Admins, Team Leaders, and Employees.'
              : isOrgAdmin
                ? 'Database-driven view of your Organization Admins, Teams, Team Leaders, and assigned Employees.'
                : 'Your assigned team(s) and reporting Field Employees.'}
          </p>
        </div>
        <Badge variant="outline" className="gap-1.5">
          <GitBranch className="h-3.5 w-3.5" />
          Dynamic DB Hierarchy
        </Badge>
      </div>

      {organizations.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No hierarchy data found"
          description="No organizations or teams are currently configured for your scope."
        />
      ) : (
        <div className="space-y-6">
          {organizations.map((org) => (
            <Card key={org.id}>
              <CardHeader className="border-b border-border bg-surface-subtle/40">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-white">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle>{org.name}</CardTitle>
                      <CardDescription>
                        {org.industry} • {org.slug}
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={org.isActive ? 'success' : 'danger'}>
                      {org.isActive ? 'Active' : 'Suspended'}
                    </Badge>
                    <Badge variant="outline">{org.teams.length} Teams</Badge>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                {org.orgAdmins.length > 0 ? (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                      Organization Administrators
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {org.orgAdmins.map((admin) => (
                        <div
                          key={admin.id}
                          className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3"
                        >
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary/15 text-secondary">
                            <Shield className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {admin.firstName} {admin.lastName}
                            </p>
                            <p className="truncate text-xs text-muted">{admin.email}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
                    Teams & Reporting Structure
                  </p>
                  {org.teams.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">
                      No teams created in this organization yet.
                    </p>
                  ) : (
                    <div className="grid gap-4 lg:grid-cols-2">
                      {org.teams.map((team) => (
                        <div
                          key={team.id}
                          className="rounded-xl border border-border bg-surface-subtle/30 p-4"
                        >
                          <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                            <div>
                              <h4 className="text-sm font-bold text-primary">{team.name}</h4>
                              <p className="text-xs text-muted">
                                {team.region || 'Unassigned Region'} • {team.employees.length}{' '}
                                Employees
                              </p>
                            </div>
                            <Badge variant="secondary">Team</Badge>
                          </div>

                          <div className="mt-3 rounded-lg border border-border bg-surface p-2.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Team Leader
                            </p>
                            {team.leader ? (
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <UserCheck className="h-4 w-4 shrink-0 text-secondary" />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-foreground">
                                      {team.leader.firstName} {team.leader.lastName}
                                    </p>
                                    <p className="truncate text-xs text-muted">
                                      {team.leader.email}
                                    </p>
                                  </div>
                                </div>
                                <Badge variant="outline">
                                  {team.leader.employeeCode || 'TL'}
                                </Badge>
                              </div>
                            ) : (
                              <p className="mt-1 text-xs text-muted">No Team Leader assigned</p>
                            )}
                          </div>

                          <div className="mt-3 space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Assigned Field Employees (Mobile App Users)
                            </p>
                            {team.employees.length === 0 ? (
                              <p className="text-xs text-muted">
                                No employees assigned to this team.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {team.employees.map((emp) => (
                                  <li
                                    key={emp.id}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <Users className="h-3.5 w-3.5 shrink-0 text-muted" />
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-semibold text-foreground">
                                          {emp.firstName} {emp.lastName}{' '}
                                          {emp.employeeCode ? (
                                            <span className="font-normal text-muted">
                                              ({emp.employeeCode})
                                            </span>
                                          ) : null}
                                        </p>
                                        <p className="truncate text-[11px] text-muted">
                                          {emp.email}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <Badge
                                        variant={emp.status === 'ACTIVE' ? 'success' : 'warning'}
                                      >
                                        {emp.status}
                                      </Badge>
                                      {isOrgAdmin && org.teams.length > 1 ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReassignTarget({
                                              employee: emp,
                                              currentTeamId: team.id,
                                            });
                                            const other = org.teams.find((t) => t.id !== team.id);
                                            setSelectedTeamId(other?.id ?? team.id);
                                          }}
                                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-secondary hover:bg-surface-subtle"
                                          title="Reassign employee to another team"
                                        >
                                          <ArrowLeftRight className="h-3 w-3" />
                                          Move
                                        </button>
                                      ) : null}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {org.unassignedEmployees.length > 0 ? (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                      Unassigned Employees
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {org.unassignedEmployees.map((emp) => (
                        <div
                          key={emp.id}
                          className="flex items-center justify-between rounded-lg border border-dashed border-border bg-surface p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {emp.firstName} {emp.lastName}
                            </p>
                            <p className="truncate text-[11px] text-muted">{emp.email}</p>
                          </div>
                          {isOrgAdmin && org.teams.length > 0 ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReassignTarget({ employee: emp, currentTeamId: '' });
                                setSelectedTeamId(org.teams[0]?.id ?? '');
                              }}
                            >
                              Assign
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title="Assign / Reassign Employee Team"
        description={
          reassignTarget
            ? `Select a target team within your organization for ${reassignTarget.employee.firstName} ${reassignTarget.employee.lastName}.`
            : undefined
        }
      >
        {reassignTarget ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="targetTeam">Target Team</Label>
              <select
                id="targetTeam"
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
              >
                {(organizations[0]?.teams ?? []).map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name} ({team.leader ? `${team.leader.firstName} ${team.leader.lastName}` : 'No Leader'})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReassignTarget(null)}>
                Cancel
              </Button>
              <Button
                isLoading={reassignMutation.isPending}
                disabled={!selectedTeamId}
                onClick={() =>
                  reassignMutation.mutate({
                    userId: reassignTarget.employee.id,
                    targetTeamId: selectedTeamId,
                  })
                }
              >
                Confirm Assignment
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
