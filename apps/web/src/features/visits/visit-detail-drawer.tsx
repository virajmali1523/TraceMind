'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Flag,
  History,
  Image as ImageIcon,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { VisitVerificationStatus } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { getInitials } from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { useToast } from '@/components/ui/toast';
import { type VisitRecord, operationsService } from '@/services/operations.service';
import { VisitEvidencePanel } from './visit-evidence-panel';
import {
  canReviewVisit,
  evaluateVisitGeofence,
  formatVisitDate,
  formatVisitDuration,
  formatVisitLifecycleLabel,
  formatVisitTime,
  formatVisitVerificationLabel,
  getCustomerLocationText,
  hasValidCoordinatePair,
} from './visit-helpers';
import { VisitLocationMap } from './visit-location-map';
import { type ReviewTargetStatus, VisitReviewDialog } from './visit-review-dialog';

export function VisitDetailDrawer({
  visitId,
  summaryRow,
  canReview,
  onClose,
}: {
  visitId: string | null;
  summaryRow?: VisitRecord | null;
  canReview: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [reviewState, setReviewState] = React.useState<{
    visitId: string;
    target: ReviewTargetStatus;
  } | null>(null);
  const [reviewNotes, setReviewNotes] = React.useState('');
  const [reviewError, setReviewError] = React.useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);

  const detailQuery = useQuery({
    queryKey: ['visit-detail', user?.id, user?.organizationId, visitId],
    queryFn: () => operationsService.getVisitDetail(visitId!),
    enabled: Boolean(user && visitId),
  });

  const detail = detailQuery.data;
  const activeReviewTarget =
    reviewState && detail && reviewState.visitId === detail.id
      ? reviewState.target
      : null;
  const display = detail ?? summaryRow ?? null;
  const tz = detail?.organization?.timezone ?? user?.organization?.timezone ?? 'UTC';

  const reviewMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      verificationStatus: ReviewTargetStatus;
      reviewNotes?: string;
      expectedVerificationStatus?: VisitVerificationStatus;
    }) =>
      operationsService.reviewVisit(payload.id, {
        verificationStatus: payload.verificationStatus,
        reviewNotes: payload.reviewNotes,
        expectedVerificationStatus: payload.expectedVerificationStatus,
      }),
    onSuccess: (updated) => {
      setReviewState(null);
      setReviewNotes('');
      setReviewError(null);
      void queryClient.invalidateQueries({ queryKey: ['visits'] });
      void queryClient.invalidateQueries({
        queryKey: ['visit-detail', user?.id, user?.organizationId, updated.id],
      });
      void queryClient.invalidateQueries({ queryKey: ['analytics-visits'] });
      notify({
        tone: 'success',
        title: `Visit marked ${formatVisitVerificationLabel(updated.verificationStatus)}`,
        description: 'Verification status, notification, and audit trail recorded.',
      });
    },
    onError: (err) => {
      const status = err instanceof ApiClientError ? err.statusCode : 0;
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update visit verification status.';
      setReviewError({
        message: msg,
        isConflict: status === 409,
      });
    },
  });

  const openReviewModal = (target: ReviewTargetStatus) => {
    if (!detail) return;
    setReviewError(null);
    setReviewState({ visitId: detail.id, target });
    setReviewNotes(detail.reviewNotes ?? '');
  };

  const handleConfirmReview = () => {
    if (!detail || !activeReviewTarget || reviewMutation.isPending) return;
    reviewMutation.mutate({
      id: detail.id,
      verificationStatus: activeReviewTarget,
      reviewNotes: reviewNotes.trim() || undefined,
      expectedVerificationStatus: detail.verificationStatus,
    });
  };

  const geofence = detail ? evaluateVisitGeofence(detail) : null;
  const teamMembership = detail?.agent.teamMemberships?.[0]?.team ?? null;
  const allowActions = canReview && detail && canReviewVisit(detail);

  return (
    <>
      <Modal
        open={Boolean(visitId)}
        onClose={onClose}
        variant="drawer"
        panelClassName="sm:max-w-xl lg:max-w-2xl"
        title={display ? display.customer.name : 'Visit Details'}
        description={
          display
            ? `${display.agent.firstName} ${display.agent.lastName} · ${formatVisitDate(
                display.checkedInAt || display.scheduledAt || display.createdAt,
                tz,
              )}`
            : 'Customer visit telemetry, evidence, and verification audit'
        }
      >
        {detailQuery.isLoading ? (
          <DetailDrawerSkeleton showMap sections={4} />
        ) : detailQuery.isError ? (
          <InlineErrorBanner
            message={
              detailQuery.error instanceof ApiClientError
                ? detailQuery.error.message
                : 'Unable to load visit details.'
            }
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detail ? (
          <div className="space-y-5">
            {/* Employee & Dual Status Overview */}
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/40 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary">
                  {getInitials([detail.agent.firstName, detail.agent.lastName])}
                </div>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold text-foreground">
                    {detail.agent.firstName} {detail.agent.lastName}
                  </h3>
                  <p className="truncate text-xs text-muted">
                    {[detail.agent.employeeCode, detail.agent.email].filter(Boolean).join(' · ')}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                    <Users className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    <span>{teamMembership ? teamMembership.name : 'Unassigned Team'}</span>
                    {teamMembership?.leader ? (
                      <span className="text-muted">
                        · Lead: {teamMembership.leader.firstName} {teamMembership.leader.lastName}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge
                  status={detail.status}
                  label={formatVisitLifecycleLabel(detail.status)}
                />
                <StatusBadge
                  status={detail.verificationStatus}
                  label={formatVisitVerificationLabel(detail.verificationStatus)}
                />
              </div>
            </div>

            {/* Customer & Assignment Context */}
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Customer & Assignment Context
              </h4>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Customer Site</dt>
                  <dd className="mt-0.5 font-medium text-foreground">{detail.customer.name}</dd>
                  {detail.customer.companyName ? (
                    <dd className="text-xs text-muted">{detail.customer.companyName}</dd>
                  ) : null}
                </div>
                <div>
                  <dt className="text-xs text-muted">Site Address</dt>
                  <dd className="mt-0.5 text-secondary">
                    {getCustomerLocationText(detail.customer)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted">Linked Assignment</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                    {detail.assignment ? (
                      <>
                        <Briefcase className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        <span className="font-medium text-foreground">{detail.assignment.title}</span>
                        <StatusBadge status={detail.assignment.status} />
                        <StatusBadge status={detail.assignment.priority} />
                      </>
                    ) : (
                      <span className="text-xs text-muted">Ad-hoc visit (no assignment linked)</span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Visit Telemetry & Duration */}
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Visit Timing & Summary ({tz})
              </h4>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Scheduled</dt>
                  <dd className="mt-0.5 tabular-nums text-foreground">
                    {detail.scheduledAt
                      ? formatVisitTime(detail.scheduledAt, tz, true)
                      : 'Unscheduled'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Duration</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                    {formatVisitDuration(detail)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Check-In</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                    {detail.checkedInAt
                      ? formatVisitTime(detail.checkedInAt, tz, true)
                      : 'Not recorded'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Check-Out</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                    {detail.checkedOutAt
                      ? formatVisitTime(detail.checkedOutAt, tz, true)
                      : detail.status === 'CHECKED_IN'
                        ? 'Open / Missing check-out'
                        : 'Not recorded'}
                  </dd>
                </div>
                {detail.summary ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted">Field Summary</dt>
                    <dd className="mt-0.5 rounded-lg bg-surface-subtle/60 px-3 py-2 text-xs text-foreground">
                      {detail.summary}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>

            {/* Geofence & Location Map */}
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Geofence & Site Coordinates
                </h4>
                {geofence ? (
                  <Badge variant={geofence.badgeVariant}>{geofence.label}</Badge>
                ) : null}
              </div>

              {geofence ? (
                <p className="text-xs text-secondary">{geofence.detail}</p>
              ) : null}

              <dl className="grid gap-2 text-xs text-muted sm:grid-cols-2">
                <div>
                  <dt>Check-In Coordinates</dt>
                  <dd className="mt-0.5 font-mono text-foreground">
                    {hasValidCoordinatePair(detail.checkInLat, detail.checkInLng)
                      ? `${detail.checkInLat!.toFixed(5)}, ${detail.checkInLng!.toFixed(5)}`
                      : 'Not recorded'}
                  </dd>
                </div>
                <div>
                  <dt>Check-Out Coordinates</dt>
                  <dd className="mt-0.5 font-mono text-foreground">
                    {hasValidCoordinatePair(detail.checkOutLat, detail.checkOutLng)
                      ? `${detail.checkOutLat!.toFixed(5)}, ${detail.checkOutLng!.toFixed(5)}`
                      : 'Not recorded'}
                  </dd>
                </div>
              </dl>

              <VisitLocationMap
                customerSite={{
                  lat: detail.customer.latitude,
                  lng: detail.customer.longitude,
                  label: detail.customer.name,
                }}
                checkIn={{
                  lat: detail.checkInLat,
                  lng: detail.checkInLng,
                  label: 'Check-In',
                }}
                checkOut={{
                  lat: detail.checkOutLat,
                  lng: detail.checkOutLng,
                  label: 'Check-Out',
                }}
                geofenceRadiusM={detail.customer.geofenceRadiusM}
              />
            </section>

            {/* Evidence Attachments (Lazy Loaded per Item) */}
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  <ImageIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Evidence Attachments ({detail.evidences?.length ?? 0})
                </h4>
              </div>
              <VisitEvidencePanel
                visitId={detail.id}
                evidences={detail.evidences ?? []}
                timezone={tz}
              />
            </section>

            {/* Verification Outcome, Review Actions & Audit History */}
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Verification & Review Audit
                </h4>
                <StatusBadge
                  status={detail.verificationStatus}
                  label={formatVisitVerificationLabel(detail.verificationStatus)}
                />
              </div>

              {detail.verifiedBy ? (
                <div className="rounded-lg border border-border bg-surface-subtle/40 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                      <UserCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Last reviewed by {detail.verifiedBy.firstName} {detail.verifiedBy.lastName}
                    </span>
                    <span className="tabular-nums text-muted">
                      {formatVisitTime(detail.verifiedAt, tz, true)}
                    </span>
                  </div>
                  {detail.reviewNotes ? (
                    <p className="mt-1.5 text-secondary">{detail.reviewNotes}</p>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-muted">
                  This visit has not yet been reviewed by management.
                </p>
              )}

              {allowActions ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => openReviewModal(VisitVerificationStatus.VERIFIED)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Verify
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openReviewModal(VisitVerificationStatus.FLAGGED)}
                  >
                    <Flag className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    Flag
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => openReviewModal(VisitVerificationStatus.REJECTED)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              ) : canReview ? (
                <p className="text-xs text-muted">
                  Review actions are enabled once the employee checks in or checks out.
                </p>
              ) : null}

              {detail.reviewHistory && detail.reviewHistory.length > 0 ? (
                <div className="space-y-2 border-t border-border pt-3">
                  <h5 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                    Review History ({detail.reviewHistory.length})
                  </h5>
                  <ul className="space-y-1.5 text-xs">
                    {detail.reviewHistory.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-lg border border-border/70 bg-surface-subtle/30 px-2.5 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-foreground">
                            {item.actor
                              ? `${item.actor.firstName} ${item.actor.lastName}`
                              : 'System'}
                            {item.beforeState?.verificationStatus &&
                            item.afterState?.verificationStatus
                              ? ` · ${item.beforeState.verificationStatus} → ${item.afterState.verificationStatus}`
                              : ` · ${item.action}`}
                          </span>
                          <span className="tabular-nums text-[11px] text-muted">
                            {formatVisitTime(item.createdAt, tz, true)}
                          </span>
                        </div>
                        {item.afterState?.reviewNotes ? (
                          <p className="mt-0.5 text-secondary">{item.afterState.reviewNotes}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </Modal>

      <VisitReviewDialog
        open={Boolean(activeReviewTarget)}
        visit={detail ?? null}
        targetStatus={activeReviewTarget}
        notes={reviewNotes}
        onNotesChange={setReviewNotes}
        onConfirm={handleConfirmReview}
        onClose={() => {
          setReviewState(null);
          setReviewError(null);
        }}
        onRefreshVisit={() => {
          setReviewState(null);
          setReviewError(null);
          void detailQuery.refetch();
        }}
        isSubmitting={reviewMutation.isPending}
        errorMessage={reviewError?.message ?? null}
        isConflict={reviewError?.isConflict}
      />
    </>
  );
}
