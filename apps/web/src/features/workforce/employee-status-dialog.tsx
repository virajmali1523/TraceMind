'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  formatRoleDisplayLabel,
  getInitials,
  getRoleBadgeVariant,
} from '@/features/platform/platform-helpers';
import type { WorkforceUserRecord } from '@/services/operations.service';

export function EmployeeStatusDialog({
  targetUser,
  isPending,
  onClose,
  onConfirm,
}: {
  targetUser: WorkforceUserRecord | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: (user: WorkforceUserRecord, nextIsActive: boolean) => void;
}) {
  const open = Boolean(targetUser);
  const currentlyActive = targetUser?.status === 'ACTIVE';
  const nextIsActive = !currentlyActive;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isPending) onClose();
      }}
      title={currentlyActive ? 'Deactivate Workforce Account' : 'Activate Workforce Account'}
      description="Review the administrative impact before updating account status."
    >
      {targetUser ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/50 p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
                {getInitials([targetUser.firstName, targetUser.lastName])}
              </div>
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">
                  {targetUser.firstName} {targetUser.lastName}
                </p>
                <p className="truncate text-xs text-muted">{targetUser.email}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant={getRoleBadgeVariant(targetUser.role.systemRole)}>
                    {formatRoleDisplayLabel(targetUser.role.systemRole)}
                  </Badge>
                </div>
              </div>
            </div>
            <StatusBadge status={targetUser.status} />
          </div>

          <div
            className={
              currentlyActive
                ? 'flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-tint px-3.5 py-3 text-xs text-danger-text'
                : 'flex items-start gap-2.5 rounded-lg border border-success/30 bg-success-tint px-3.5 py-3 text-xs text-success-text'
            }
          >
            {currentlyActive ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div className="space-y-1 leading-relaxed">
              <p className="font-semibold">
                {currentlyActive
                  ? `Requested status: SUSPENDED (was ${targetUser.status})`
                  : `Requested status: ACTIVE (was ${targetUser.status})`}
              </p>
              <p>
                {currentlyActive
                  ? 'Deactivating immediately blocks web and mobile authentication, revokes all active refresh tokens for this user, and logs an audit event. Historical attendance, assignments, visits, and AI intelligence snapshots remain preserved.'
                  : 'Activating restores account status to ACTIVE, permits authorized authentication, and writes a tenant audit event without altering historical records.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={currentlyActive ? 'danger' : 'success'}
              isLoading={isPending}
              data-testid="confirm-employee-status-button"
              onClick={() => onConfirm(targetUser, nextIsActive)}
            >
              {currentlyActive ? 'Confirm Deactivation' : 'Confirm Activation'}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
