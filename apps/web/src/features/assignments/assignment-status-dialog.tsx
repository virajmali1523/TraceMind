'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AssignmentStatus } from '@tracemind/shared-types';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Select, type SelectOption } from '@/components/ui/select';
import { InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type AssignmentRecord, operationsService } from '@/services/operations.service';
import { formatStatusLabel, isConfirmationRequiredForStatus } from './assignment-helpers';

const ALL_STATUS_OPTIONS: SelectOption[] = [
  {
    value: AssignmentStatus.PENDING,
    label: 'Pending',
    description: 'Queued and awaiting dispatch',
  },
  {
    value: AssignmentStatus.ASSIGNED,
    label: 'Assigned',
    description: 'Dispatched to field assignee or team',
  },
  {
    value: AssignmentStatus.IN_PROGRESS,
    label: 'In Progress',
    description: 'Active field execution underway',
  },
  {
    value: AssignmentStatus.COMPLETED,
    label: 'Completed',
    description: 'Marks assignment fulfilled and records completion time',
  },
  {
    value: AssignmentStatus.CANCELLED,
    label: 'Cancelled',
    description: 'Closes assignment and prevents field execution',
  },
];

export function AssignmentStatusDialog({
  assignment,
  presetStatus,
  onClose,
  onUpdated,
}: {
  assignment: AssignmentRecord | null;
  presetStatus?: AssignmentStatus | null;
  onClose: () => void;
  onUpdated?: (updated: AssignmentRecord) => void;
}) {
  const { user } = useAuth();
  const key = `${user?.id ?? 'anon'}-${user?.organizationId ?? 'none'}-${assignment?.id ?? 'none'}-${presetStatus ?? 'pick'}`;
  return (
    <AssignmentStatusDialogInner
      key={key}
      assignment={assignment}
      presetStatus={presetStatus ?? null}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

function AssignmentStatusDialogInner({
  assignment,
  presetStatus,
  onClose,
  onUpdated,
}: {
  assignment: AssignmentRecord | null;
  presetStatus: AssignmentStatus | null;
  onClose: () => void;
  onUpdated?: (updated: AssignmentRecord) => void;
}) {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [nextStatus, setNextStatus] = React.useState<AssignmentStatus>(
    presetStatus ?? assignment?.status ?? AssignmentStatus.ASSIGNED,
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const isSameStatus = Boolean(assignment && nextStatus === assignment.status);
  const needsCaution = Boolean(
    assignment && isConfirmationRequiredForStatus(assignment.status, nextStatus),
  );

  const statusMutation = useMutation({
    mutationFn: () => operationsService.updateAssignmentStatus(assignment!.id, nextStatus),
    onSuccess: (updated) => {
      notify({
        tone: 'success',
        title: `Assignment marked ${formatStatusLabel(nextStatus)}`,
        description: assignment?.title,
      });
      void queryClient.invalidateQueries({ queryKey: ['assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['assignment-detail', undefined] });
      void queryClient.invalidateQueries({
        predicate: (query) =>
          Array.isArray(query.queryKey) &&
          (query.queryKey[0] === 'assignments' ||
            query.queryKey[0] === 'assignment-detail' ||
            query.queryKey[0] === 'analytics'),
      });
      onUpdated?.(updated);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to update assignment status.',
      );
    },
  });

  if (!assignment) {
    return null;
  }

  return (
    <Modal
      open={Boolean(assignment)}
      onClose={() => {
        if (!statusMutation.isPending) onClose();
      }}
      title={presetStatus === AssignmentStatus.CANCELLED ? 'Cancel Assignment' : 'Update Assignment Status'}
      description="Confirm lifecycle status transition with audit trail logging."
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-surface-subtle/50 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{assignment.title}</p>
              <p className="mt-0.5 text-xs text-muted">
                {assignment.customer.name}
                {assignment.assignee
                  ? ` · ${assignment.assignee.firstName} ${assignment.assignee.lastName}`
                  : ' · Unassigned Employee'}
              </p>
            </div>
            <StatusBadge status={assignment.status} />
          </div>
        </div>

        {errorMessage ? <InlineErrorBanner message={errorMessage} /> : null}

        <Select
          id="assignment-status-select"
          label="Target Status"
          value={nextStatus}
          onChange={(val) => {
            setErrorMessage(null);
            setNextStatus(val as AssignmentStatus);
          }}
          options={ALL_STATUS_OPTIONS}
        />

        {needsCaution ? (
          <div
            role="note"
            className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
              nextStatus === AssignmentStatus.CANCELLED
                ? 'border-danger/30 bg-danger-soft text-danger-text'
                : 'border-warning/30 bg-warning-soft text-warning-text'
            }`}
          >
            {nextStatus === AssignmentStatus.CANCELLED ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div>
              {nextStatus === AssignmentStatus.CANCELLED ? (
                <p>
                  Cancelling closes this task and prevents assigned field employees from transitioning
                  it on mobile. This state change is recorded in the organization audit log.
                </p>
              ) : nextStatus === AssignmentStatus.COMPLETED ? (
                <p>
                  Completing records a completion timestamp immediately and updates assignment KPIs.
                </p>
              ) : (
                <p>
                  Reopening a closed assignment clears its completion timestamp and places it back
                  into the active queue.
                </p>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            disabled={statusMutation.isPending}
            onClick={onClose}
          >
            Close
          </Button>
          <Button
            type="button"
            variant={nextStatus === AssignmentStatus.CANCELLED ? 'danger' : 'primary'}
            disabled={isSameStatus}
            isLoading={statusMutation.isPending}
            data-testid="confirm-status-update-button"
            onClick={() => statusMutation.mutate()}
          >
            {nextStatus === AssignmentStatus.CANCELLED
              ? 'Confirm Cancellation'
              : `Update to ${formatStatusLabel(nextStatus)}`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
