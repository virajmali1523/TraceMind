'use client';

import * as React from 'react';
import { VisitVerificationStatus } from '@tracemind/shared-types';
import { AlertTriangle, CheckCircle2, Flag, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import type { VisitRecord } from '@/services/operations.service';
import { formatVisitVerificationLabel } from './visit-helpers';

export type ReviewTargetStatus =
  | VisitVerificationStatus.VERIFIED
  | VisitVerificationStatus.FLAGGED
  | VisitVerificationStatus.REJECTED;

export function VisitReviewDialog({
  open,
  visit,
  targetStatus,
  notes,
  onNotesChange,
  onConfirm,
  onClose,
  onRefreshVisit,
  isSubmitting,
  errorMessage,
  isConflict,
}: {
  open: boolean;
  visit: VisitRecord | null;
  targetStatus: ReviewTargetStatus | null;
  notes: string;
  onNotesChange: (next: string) => void;
  onConfirm: () => void;
  onClose: () => void;
  onRefreshVisit?: () => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  isConflict?: boolean;
}) {
  const validationKey = `${visit?.id ?? ''}:${targetStatus ?? ''}:${String(open)}`;
  const [validationState, setValidationState] = React.useState<{
    key: string;
    message: string;
  } | null>(null);
  const validationError =
    validationState && validationState.key === validationKey
      ? validationState.message
      : null;

  if (!visit || !targetStatus) return null;

  const requiresNotes =
    targetStatus === VisitVerificationStatus.FLAGGED ||
    targetStatus === VisitVerificationStatus.REJECTED;

  const actionMeta: Record<
    ReviewTargetStatus,
    { title: string; cta: string; variant: 'primary' | 'outline' | 'danger'; icon: React.ReactNode }
  > = {
    [VisitVerificationStatus.VERIFIED]: {
      title: 'Confirm Visit Verification',
      cta: 'Verify Visit',
      variant: 'primary',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />,
    },
    [VisitVerificationStatus.FLAGGED]: {
      title: 'Flag Visit for Follow-Up',
      cta: 'Flag Visit',
      variant: 'outline',
      icon: <Flag className="h-4 w-4 text-amber-700" aria-hidden="true" />,
    },
    [VisitVerificationStatus.REJECTED]: {
      title: 'Reject Visit Verification',
      cta: 'Reject Visit',
      variant: 'danger',
      icon: <ShieldAlert className="h-4 w-4 text-red-700" aria-hidden="true" />,
    },
  };

  const meta = actionMeta[targetStatus];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (requiresNotes && !notes.trim()) {
      setValidationState({
        key: validationKey,
        message: `Review notes are required when marking a visit as ${formatVisitVerificationLabel(targetStatus)}.`,
      });
      return;
    }
    setValidationState(null);
    onConfirm();
  };

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? () => undefined : onClose}
      title={meta.title}
      description={`${visit.customer.name} · ${visit.agent.firstName} ${visit.agent.lastName}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle/50 p-3 text-xs">
          <div className="flex items-center gap-2">
            {meta.icon}
            <span className="font-medium text-foreground">Status Transition</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              status={visit.verificationStatus}
              label={formatVisitVerificationLabel(visit.verificationStatus)}
            />
            <span className="text-muted" aria-hidden="true">
              →
            </span>
            <StatusBadge
              status={targetStatus}
              label={formatVisitVerificationLabel(targetStatus)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="visit-review-notes">
            Review Notes {requiresNotes ? '(Required)' : '(Optional)'}
          </Label>
          <textarea
            id="visit-review-notes"
            value={notes}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
              onNotesChange(e.target.value);
              if (validationState) setValidationState(null);
            }}
            rows={4}
            maxLength={2000}
            disabled={isSubmitting}
            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-muted disabled:opacity-75"
            placeholder={
              requiresNotes
                ? 'Explain the discrepancy, missing evidence, or reason for escalation...'
                : 'Add optional verification remarks...'
            }
          />
          <p className="text-[11px] text-muted">
            Recorded permanently in the visit audit trail and notified to the field employee.
          </p>
        </div>

        {validationError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        ) : null}

        {errorMessage ? (
          <InlineErrorBanner
            message={errorMessage}
            onRetry={isConflict && onRefreshVisit ? onRefreshVisit : undefined}
          />
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant={meta.variant}
            isLoading={isSubmitting}
          >
            {meta.cta}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
