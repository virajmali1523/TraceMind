'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, Clock, Shield, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  operationsService,
  type PlatformOrganizationRecord,
} from '@/services/operations.service';
import {
  formatShortDate,
  formatWorkHours,
  getInitials,
  pluralize,
} from './platform-helpers';

export function OrganizationDetailDrawer({
  organization,
  onClose,
  onRequestStatusChange,
}: {
  organization: PlatformOrganizationRecord | null;
  onClose: () => void;
  onRequestStatusChange: (organization: PlatformOrganizationRecord) => void;
}) {
  const { user } = useAuth();
  const open = Boolean(organization);

  const hierarchyQuery = useQuery({
    queryKey: ['platform', user?.id, 'hierarchy'],
    queryFn: () => operationsService.getPlatformHierarchy(),
    enabled: Boolean(user) && open,
    staleTime: 60_000,
  });

  const orgHierarchy = hierarchyQuery.data?.find((item) => item.id === organization?.id) ?? null;

  const assignedEmployees = orgHierarchy
    ? orgHierarchy.teams.flatMap((team) =>
        team.employees.map((emp) => ({
          ...emp,
          teamName: team.name,
        })),
      )
    : [];
  const allEmployees = orgHierarchy
    ? [
        ...assignedEmployees,
        ...orgHierarchy.unassignedEmployees.map((emp) => ({
          ...emp,
          teamName: 'Unassigned',
        })),
      ]
    : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      title={organization ? `${organization.name} — Administrative Details` : 'Organization Details'}
      description="Governance identity, administrators, team structure, and account directory."
    >
      {organization ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-tint font-semibold text-primary">
                {getInitials(organization.name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-foreground">
                  {organization.name}
                </p>
                <p className="truncate text-xs text-muted">{organization.industry}</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                  {organization.slug}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <Badge variant="outline">{organization.subscriptionTier}</Badge>
              <StatusBadge status={organization.isActive ? 'ACTIVE' : 'SUSPENDED'} />
            </div>
          </div>

          <section aria-label="Organization workspace metadata" className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Timezone
              </p>
              <p className="mt-1 font-mono text-xs font-medium text-foreground">
                {organization.timezone}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Created
              </p>
              <p className="mt-1 text-xs font-medium tabular-nums text-foreground">
                {formatShortDate(organization.createdAt)}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Configured Scale
              </p>
              <p className="mt-1 text-xs font-medium tabular-nums text-foreground">
                {formatCount(organization._count.users)}{' '}
                {pluralize(organization._count.users, 'user')} ·{' '}
                {formatCount(organization._count.teams)}{' '}
                {pluralize(organization._count.teams, 'team')}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Workday Window
              </p>
              <p className="mt-1 text-xs font-medium tabular-nums text-foreground">
                {formatWorkHours(organization.workdayStartHour, organization.workdayEndHour)}
              </p>
            </div>
          </section>

          {hierarchyQuery.isLoading && !hierarchyQuery.data ? (
            <DetailDrawerSkeleton />
          ) : hierarchyQuery.isError ? (
            <ErrorState
              title="Unable to load organization directory"
              description={
                hierarchyQuery.error instanceof ApiClientError
                  ? hierarchyQuery.error.message
                  : 'Hierarchy endpoint could not be reached.'
              }
              onRetry={() => void hierarchyQuery.refetch()}
            />
          ) : orgHierarchy ? (
            <div className="space-y-5">
              <section aria-label="Organization role counts" className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-border bg-surface-subtle/40 p-2.5 text-center">
                  <p className="text-lg font-bold tabular-nums text-foreground">
                    {formatCount(orgHierarchy.orgAdmins.length)}
                  </p>
                  <p className="text-[11px] text-muted">
                    {pluralize(orgHierarchy.orgAdmins.length, 'Org Admin')}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface-subtle/40 p-2.5 text-center">
                  <p className="text-lg font-bold tabular-nums text-foreground">
                    {formatCount(orgHierarchy.teams.length)}
                  </p>
                  <p className="text-[11px] text-muted">
                    {pluralize(orgHierarchy.teams.length, 'Team')}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface-subtle/40 p-2.5 text-center">
                  <p className="text-lg font-bold tabular-nums text-foreground">
                    {formatCount(allEmployees.length)}
                  </p>
                  <p className="text-[11px] text-muted">
                    {pluralize(allEmployees.length, 'Field Agent')}
                  </p>
                </div>
              </section>

              <section aria-label="Organization Administrators" className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  <Shield className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Organization Administrators ({formatCount(orgHierarchy.orgAdmins.length)})
                </h3>
                {orgHierarchy.orgAdmins.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                    No active Organization Admin accounts listed.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {orgHierarchy.orgAdmins.map((admin) => (
                      <li
                        key={admin.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-info-tint text-xs font-semibold text-info-text">
                            {getInitials([admin.firstName, admin.lastName])}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {admin.firstName} {admin.lastName}
                            </p>
                            <p className="truncate text-xs text-muted">{admin.email}</p>
                          </div>
                        </div>
                        <StatusBadge status={admin.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Teams and Team Leaders" className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Team Structure &amp; Leaders ({formatCount(orgHierarchy.teams.length)})
                </h3>
                {orgHierarchy.teams.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                    No teams configured in this organization yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {orgHierarchy.teams.map((team) => (
                      <li key={team.id} className="rounded-lg border border-border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {team.name}
                            </p>
                            {team.region ? (
                              <p className="text-xs text-muted">Region: {team.region}</p>
                            ) : null}
                          </div>
                          <Badge variant="neutral">
                            {formatCount(team.employees.length)}{' '}
                            {pluralize(team.employees.length, 'employee')}
                          </Badge>
                        </div>
                        <div className="mt-2 border-t border-border/70 pt-2 text-xs text-muted">
                          {team.leader ? (
                            <span>
                              Team Leader:{' '}
                              <span className="font-medium text-foreground">
                                {team.leader.firstName} {team.leader.lastName}
                              </span>{' '}
                              ({team.leader.email})
                            </span>
                          ) : (
                            <span>Team Leader: Unassigned</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Registered Mobile Field Employees" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Mobile Field Accounts ({formatCount(allEmployees.length)})
                  </h3>
                  <span className="text-[11px] text-muted">Identity only</span>
                </div>
                {allEmployees.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                    No mobile field accounts registered in this organization yet.
                  </p>
                ) : (
                  <ul className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {allEmployees.map((emp) => (
                      <li
                        key={emp.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {emp.firstName} {emp.lastName}
                            {emp.employeeCode ? (
                              <span className="ml-1.5 font-mono text-[11px] font-normal text-muted">
                                {emp.employeeCode}
                              </span>
                            ) : null}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {emp.teamName} · {emp.email}
                          </p>
                        </div>
                        <StatusBadge status={emp.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : null}

          <p className="rounded-lg border border-border bg-surface-subtle/50 px-3 py-2 text-[11px] text-muted">
            Platform governance view displays administrative identities and organizational hierarchy only. Client operational attendance, visits, assignments, and telemetry stay private to the organization.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <Link
              href="/hierarchy"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Inspect Hierarchy</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Button
              type="button"
              variant={organization.isActive ? 'outline' : 'success'}
              onClick={() => onRequestStatusChange(organization)}
            >
              {organization.isActive ? 'Suspend Organization' : 'Activate Organization'}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
