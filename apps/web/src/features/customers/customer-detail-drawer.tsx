'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Trash2,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { SiteMapPreview } from '@/components/maps/site-map-preview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  formatCustomerAddress,
  hasCustomerCoordinates,
  summarizeCustomerRelationships,
} from './customer-helpers';
import { formatCount } from '@/lib/format';
import { ApiClientError } from '@/lib/api-client';
import { formatShortDate, getInitials } from '@/features/platform/platform-helpers';
import { useAuth } from '@/providers/auth-provider';
import { type CustomerRecord, operationsService } from '@/services/operations.service';

export function CustomerDetailDrawer({
  customerId,
  summaryRow,
  onClose,
  onEdit,
  onArchive,
}: {
  customerId: string | null;
  summaryRow?: CustomerRecord | null;
  onClose: () => void;
  onEdit: (customer: CustomerRecord) => void;
  onArchive: (customer: CustomerRecord) => void;
}) {
  const { user } = useAuth();
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const canEdit =
    user?.role === SystemRole.ORGANIZATION_ADMIN || user?.role === SystemRole.TEAM_LEADER;

  const detailQuery = useQuery({
    queryKey: ['customer-detail', user?.id, user?.organizationId, customerId],
    queryFn: () => operationsService.getCustomer(customerId!),
    enabled: Boolean(user && customerId),
  });

  const detail = detailQuery.data;
  const displayRecord = detail ?? summaryRow ?? null;
  const timezone = user?.organization?.timezone;
  const configuredCoords = hasCustomerCoordinates(detail);
  const fullAddress = formatCustomerAddress(detail);
  const relationshipSummary = detail ? summarizeCustomerRelationships(detail) : null;

  return (
    <Modal
      open={Boolean(customerId)}
      onClose={onClose}
      variant="drawer"
      title={displayRecord?.name ?? 'Customer Site Details'}
      description={
        displayRecord?.companyName || 'Organization customer site profile & operational records'
      }
    >
      {detailQuery.isLoading ? (
        <DetailDrawerSkeleton showMap sections={3} />
      ) : detailQuery.isError ? (
        <InlineErrorBanner
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Unable to load customer details.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : detail ? (
        <div className="space-y-5">
          {/* Customer Overview */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/40 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-tint text-sm font-semibold text-primary">
                {getInitials([detail.name])}
              </div>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">{detail.name}</p>
                <p className="truncate text-xs text-muted">
                  {detail.companyName || 'Individual customer / direct property site'}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <StatusBadge status="ACTIVE" />
                  <Badge variant={configuredCoords ? 'success' : 'neutral'}>
                    {configuredCoords ? 'Location Configured' : 'Location Not Configured'}
                  </Badge>
                </div>
              </div>
            </div>

            {canEdit || isOrgAdmin ? (
              <div className="flex items-center gap-2">
                {canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="drawer-edit-customer"
                    onClick={() => onEdit(detail)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                ) : null}
                {isOrgAdmin ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="drawer-archive-customer"
                    onClick={() => onArchive(detail)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" />
                    Archive
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Location & Geofence */}
          <section aria-labelledby="drawer-location-heading" className="space-y-2">
            <h3
              id="drawer-location-heading"
              className="text-xs font-semibold uppercase tracking-wider text-muted"
            >
              Location & Geofence
            </h3>
            {hasCustomerCoordinates(detail) ? (
              <SiteMapPreview
                latitude={detail.latitude}
                longitude={detail.longitude}
                label={detail.name}
                geofenceRadiusM={detail.geofenceRadiusM}
              />
            ) : (
              <div
                data-testid="customer-missing-location-state"
                className="rounded-xl border border-dashed border-border bg-surface-subtle/30 p-4 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">Location Not Configured</p>
                    <p className="text-muted">
                      No coordinates are currently stored for this customer site. Configured geofence radius is{' '}
                      <span className="font-mono font-medium text-foreground">
                        {formatCount(detail.geofenceRadiusM)}m
                      </span>
                      ; visit geofence checks mark missing coordinates as Not Evaluated rather than failing.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Contact & Address Information */}
          <div className="grid gap-3 sm:grid-cols-2">
            <section
              aria-labelledby="drawer-contact-heading"
              className="space-y-2 rounded-xl border border-border p-3.5 text-xs"
            >
              <h3
                id="drawer-contact-heading"
                className="font-semibold uppercase tracking-wider text-muted"
              >
                Contact Information
              </h3>
              <dl className="space-y-2">
                <div className="flex items-start gap-2">
                  <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-muted">Email</dt>
                    <dd className="break-all font-medium text-foreground">
                      {detail.email || 'Not provided'}
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-muted">Phone</dt>
                    <dd className="font-medium text-foreground">{detail.phone || 'Not provided'}</dd>
                  </div>
                </div>
              </dl>
            </section>

            <section
              aria-labelledby="drawer-address-heading"
              className="space-y-2 rounded-xl border border-border p-3.5 text-xs"
            >
              <h3
                id="drawer-address-heading"
                className="font-semibold uppercase tracking-wider text-muted"
              >
                Address Information
              </h3>
              <div className="flex items-start gap-2">
                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                <p className="break-words text-foreground">
                  {fullAddress || 'No street or locality address recorded.'}
                </p>
              </div>
            </section>
          </div>

          {/* Relationship Totals (from detail + summary count) */}
          {relationshipSummary ? (
            <section aria-labelledby="drawer-rel-heading" className="space-y-2">
              <div className="flex items-center justify-between">
                <h3
                  id="drawer-rel-heading"
                  className="text-xs font-semibold uppercase tracking-wider text-muted"
                >
                  Recent Operational Activity
                </h3>
                {summaryRow?._count ? (
                  <span className="text-[11px] text-muted">
                    Total recorded: {formatCount(summaryRow._count.assignments)} tasks ·{' '}
                    {formatCount(summaryRow._count.visits)} visits
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
                  <p className="text-[11px] text-muted">Recent Tasks</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                    {formatCount(relationshipSummary.recentAssignmentCount)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
                  <p className="text-[11px] text-muted">Open Tasks</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                    {formatCount(relationshipSummary.activeAssignmentCount)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
                  <p className="text-[11px] text-muted">Recent Visits</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                    {formatCount(relationshipSummary.recentVisitCount)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
                  <p className="text-[11px] text-muted">Last Visit</p>
                  <p className="mt-1 truncate text-xs font-semibold text-foreground">
                    {relationshipSummary.lastVisitAt
                      ? formatShortDate(relationshipSummary.lastVisitAt, timezone)
                      : 'No visits'}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* Related Assignments */}
          <section
            aria-labelledby="drawer-assignments-heading"
            className="space-y-2.5 rounded-xl border border-border p-3.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3
                id="drawer-assignments-heading"
                className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted"
              >
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                Recent Assignments (Up to 10)
              </h3>
              <Badge variant="outline">{formatCount(detail.assignments.length)} shown</Badge>
            </div>
            {detail.assignments.length === 0 ? (
              <p className="text-muted">No active assignments linked to this customer site.</p>
            ) : (
              <ul className="divide-y divide-border">
                {detail.assignments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">{a.title}</p>
                      <p className="text-[11px] text-muted">
                        {a.assignee
                          ? `${a.assignee.firstName} ${a.assignee.lastName}`
                          : 'Unassigned'}
                        {a.dueAt ? ` · Due ${formatShortDate(a.dueAt, timezone)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="neutral">{a.priority}</Badge>
                      <StatusBadge status={a.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Related Visits */}
          <section
            aria-labelledby="drawer-visits-heading"
            className="space-y-2.5 rounded-xl border border-border p-3.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3
                id="drawer-visits-heading"
                className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted"
              >
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Recent Visit History (Up to 10)
              </h3>
              <Badge variant="outline">{formatCount(detail.visits.length)} shown</Badge>
            </div>
            {detail.visits.length === 0 ? (
              <p className="text-muted">No customer visits recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {detail.visits.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {v.agent.firstName} {v.agent.lastName}
                      </p>
                      <p className="text-[11px] text-muted">
                        {v.checkedInAt
                          ? `Checked in ${formatShortDate(v.checkedInAt, timezone)}`
                          : 'Check-in time unavailable'}
                        {' · '}
                        {!configuredCoords
                          ? 'Geofence: Not Evaluated'
                          : v.isWithinGeofence
                            ? 'Within Geofence'
                            : 'Outside Geofence'}
                      </p>
                    </div>
                    <StatusBadge status={v.verificationStatus} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Notes & Record Metadata */}
          <section
            aria-labelledby="drawer-meta-heading"
            className="space-y-2 rounded-xl border border-border bg-surface-subtle/30 p-3.5 text-xs"
          >
            <h3
              id="drawer-meta-heading"
              className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted"
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Notes & Record Metadata
            </h3>
            {detail.notes ? (
              <p className="whitespace-pre-line rounded-lg border border-border bg-surface p-2.5 text-foreground">
                {detail.notes}
              </p>
            ) : null}
            <dl className="grid gap-1.5 pt-1 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] text-muted">Customer Identifier</dt>
                <dd className="truncate font-mono text-[11px] text-foreground">{detail.id}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">Created / Updated</dt>
                <dd className="text-foreground">
                  {formatShortDate(detail.createdAt, timezone)}
                  {detail.updatedAt ? ` · ${formatShortDate(detail.updatedAt, timezone)}` : ''}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
