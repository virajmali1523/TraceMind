'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import type { PlatformOrganizationRecord } from '@/services/operations.service';
import { formatOrganizationScale } from './platform-helpers';

export function OrganizationStatusDialog({
  organization,
  isPending,
  onClose,
  onConfirm,
}: {
  organization: PlatformOrganizationRecord | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: (organization: PlatformOrganizationRecord, nextIsActive: boolean) => void;
}) {
  const open = Boolean(organization);
  const nextIsActive = organization ? !organization.isActive : false;
  const isSuspending = Boolean(organization?.isActive);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isPending) onClose();
      }}
      title={isSuspending ? 'Suspend Client Organization' : 'Activate Client Organization'}
      description="Confirm administrative status transition for this tenant workspace."
    >
      {organization ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface-subtle/50 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-foreground">{organization.name}</p>
                <p className="mt-0.5 font-mono text-xs text-muted">{organization.slug}</p>
                <p className="mt-1 text-xs text-muted">
                  {formatOrganizationScale(organization._count.users, organization._count.teams)}
                </p>
              </div>
              <StatusBadge status={organization.isActive ? 'ACTIVE' : 'SUSPENDED'} />
            </div>
          </div>

          <div
            className={
              isSuspending
                ? 'flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-tint px-3.5 py-3 text-sm text-danger-text'
                : 'flex items-start gap-2.5 rounded-lg border border-success/30 bg-success-tint px-3.5 py-3 text-sm text-success-text'
            }
          >
            {isSuspending ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0 space-y-1 text-xs leading-relaxed">
              <p className="font-semibold">
                {isSuspending
                  ? 'Requested action: Suspend workspace access'
                  : 'Requested action: Restore active workspace access'}
              </p>
              <p>
                {isSuspending
                  ? 'Suspending immediately marks this organization inactive, prevents user sign-ins, revokes all active organization refresh tokens, and records a platform audit log. Existing tenant records are preserved.'
                  : 'Activating restores workspace status, allows authorized Organization Admins, Team Leaders, and mobile Field Employees to authenticate again, and records a platform audit event.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={isSuspending ? 'danger' : 'success'}
              isLoading={isPending}
              onClick={() => onConfirm(organization, nextIsActive)}
            >
              {isSuspending ? 'Confirm Suspension' : 'Confirm Activation'}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
