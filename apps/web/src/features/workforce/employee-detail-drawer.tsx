'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Building2,
  Calendar,
  Mail,
  Phone,
  Shield,
  Users,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  formatRoleDisplayLabel,
  formatShortDate,
  getInitials,
  getRoleBadgeVariant,
} from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService, type WorkforceUserRecord } from '@/services/operations.service';

export function EmployeeDetailDrawer({
  userId,
  previewUser,
  onClose,
  onRequestStatusChange,
  onRequestReassign,
}: {
  userId: string | null;
  previewUser: WorkforceUserRecord | null;
  onClose: () => void;
  onRequestStatusChange?: (user: WorkforceUserRecord) => void;
  onRequestReassign?: (user: WorkforceUserRecord) => void;
}) {
  const { user: actor } = useAuth();
  const isOrgAdmin = actor?.role === SystemRole.ORGANIZATION_ADMIN;
  const open = Boolean(userId);

  const detailQuery = useQuery({
    queryKey: ['workforce', actor?.organizationId, 'user-detail', userId],
    queryFn: () => operationsService.getUserDetail(userId!),
    enabled: Boolean(actor && userId && actor.role !== SystemRole.SUPER_ADMIN),
    staleTime: 30_000,
  });

  const record = detailQuery.data ?? previewUser;
  const memberships = record?.teamMemberships ?? [];
  const canMutateAccount =
    Boolean(isOrgAdmin && record && actor?.id !== record.id) &&
    (record?.role.systemRole === SystemRole.TEAM_LEADER ||
      record?.role.systemRole === SystemRole.FIELD_AGENT);
  const canReassignTeam =
    Boolean(isOrgAdmin && record?.role.systemRole === SystemRole.FIELD_AGENT && onRequestReassign);

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      title={record ? `${record.firstName} ${record.lastName}` : 'Employee Details'}
      description="Administrative identity, role scope, and reporting memberships."
    >
      {detailQuery.isLoading && !record ? (
        <DetailDrawerSkeleton sections={3} />
      ) : detailQuery.isError && !record ? (
        <ErrorState
          description={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Unable to load administrative user profile.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : record ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary">
                {getInitials([record.firstName, record.lastName])}
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-foreground">
                  {record.firstName} {record.lastName}
                </p>
                {record.jobTitle ? (
                  <p className="truncate text-xs text-muted">{record.jobTitle}</p>
                ) : null}
                {record.employeeCode ? (
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {record.employeeCode}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <Badge variant={getRoleBadgeVariant(record.role.systemRole)}>
                {formatRoleDisplayLabel(record.role.systemRole)}
              </Badge>
              <StatusBadge status={record.status} />
            </div>
          </div>

          <section aria-label="Account identity" className="space-y-2.5 rounded-xl border border-border p-4 text-xs">
            <h3 className="font-semibold uppercase tracking-wider text-muted">Account Identity</h3>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                Work Email
              </span>
              <span className="truncate font-medium text-foreground">{record.email}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Organization
              </span>
              <span className="truncate font-medium text-foreground">
                {actor?.organization?.name ?? record.organization?.name ?? '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                Phone
              </span>
              <span className="font-medium text-foreground">{record.phone || 'Not provided'}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Account Created
              </span>
              <span className="font-medium text-foreground">
                {formatShortDate(record.createdAt, actor?.organization?.timezone)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Last Sign-In
              </span>
              <span className="font-medium text-foreground">
                {record.lastLoginAt
                  ? formatShortDate(record.lastLoginAt, actor?.organization?.timezone)
                  : 'Never signed in'}
              </span>
            </div>
          </section>

          <section aria-label="Team memberships and reporting" className="space-y-2.5 rounded-xl border border-border p-4 text-xs">
            <h3 className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Team Memberships &amp; Reporting
            </h3>
            {memberships.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-muted">
                Unassigned — no active team membership recorded.
              </p>
            ) : (
              <ul className="space-y-2">
                {memberships.map((m) => (
                  <li
                    key={m.team.id}
                    className="rounded-lg border border-border bg-surface-subtle/40 px-3 py-2.5"
                  >
                    <p className="font-semibold text-foreground">{m.team.name}</p>
                    <p className="mt-0.5 text-muted">
                      {m.team.leader
                        ? `Reports to ${m.team.leader.firstName} ${m.team.leader.lastName} (${m.team.leader.email})`
                        : 'No Team Leader currently assigned'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(canMutateAccount || canReassignTeam) ? (
            <section aria-label="Authorized administrative actions" className="flex flex-wrap gap-2 border-t border-border pt-3">
              {canReassignTeam && onRequestReassign ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onRequestReassign(record)}
                >
                  <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                  {memberships.length > 0 ? 'Reassign Team' : 'Assign to Team'}
                </Button>
              ) : null}
              {canMutateAccount && onRequestStatusChange ? (
                <Button
                  type="button"
                  variant={record.status === 'ACTIVE' ? 'danger' : 'success'}
                  onClick={() => onRequestStatusChange(record)}
                >
                  {record.status === 'ACTIVE' ? 'Deactivate Account' : 'Activate Account'}
                </Button>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
