'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { getInitials } from '@/features/platform/platform-helpers';
import { type CustomerRecord, operationsService } from '@/services/operations.service';
import { formatCustomerLocality } from './customer-helpers';

export function CustomerArchiveDialog({
  customer,
  onClose,
  onArchived,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
  onArchived?: (archivedId: string) => void;
}) {
  if (!customer) return null;

  return (
    <CustomerArchiveDialogInner
      key={customer.id}
      customer={customer}
      onClose={onClose}
      onArchived={onArchived}
    />
  );
}

function CustomerArchiveDialogInner({
  customer,
  onClose,
  onArchived,
}: {
  customer: CustomerRecord;
  onClose: () => void;
  onArchived?: (archivedId: string) => void;
}) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const archiveMutation = useMutation({
    mutationFn: (id: string) => operationsService.archiveCustomer(id),
    onSuccess: (res) => {
      notify({
        tone: 'success',
        title: 'Customer archived',
        description: `${customer?.name ?? 'Customer site'} has been removed from the active directory.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      onArchived?.(res.id);
      onClose();
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to archive this customer site.';
      setErrorMessage(msg);
      notify({ tone: 'error', title: 'Archive failed', description: msg });
    },
  });

  if (!customer) return null;

  return (
    <Modal
      open={Boolean(customer)}
      onClose={() => {
        if (!archiveMutation.isPending) onClose();
      }}
      title="Archive Customer Site"
      description="Confirm soft-archival for this organization customer record."
    >
      <div className="space-y-4">
        {errorMessage ? <InlineErrorBanner message={errorMessage} /> : null}

        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle/40 p-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
              {getInitials([customer.name])}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{customer.name}</p>
              <p className="truncate text-xs text-muted">
                {customer.companyName || formatCustomerLocality(customer)}
              </p>
            </div>
          </div>
          <Badge variant="success">Active</Badge>
        </div>

        <div className="rounded-xl border border-danger/30 bg-danger-tint p-3.5 text-xs text-danger-text">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Requested action: Archive (Soft Delete)
          </p>
          <p className="mt-1.5 leading-relaxed">
            Archiving records a <span className="font-mono">deletedAt</span> timestamp, removes this customer from active directories, and records an audit event. Historical assignments, visits, analytics snapshots, and audit logs remain preserved. Restore is not available once archived.
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={archiveMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            isLoading={archiveMutation.isPending}
            data-testid="confirm-archive-customer"
            onClick={() => archiveMutation.mutate(customer.id)}
          >
            Confirm Archive
          </Button>
        </div>
      </div>
    </Modal>
  );
}
