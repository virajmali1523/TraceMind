'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  MapPin,
  Pencil,
  RefreshCw,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { AssignmentStatus, SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { type AssignmentRecord, operationsService } from '@/services/operations.service';
import { formatAssignmentDate, formatAssignmentDueSummary } from './assignment-helpers';

export function AssignmentDetailDrawer({
  assignmentId,
  summaryRow,
  onClose,
  onEdit,
  onChangeStatus,
}: {
  assignmentId: string | null;
  summaryRow?: AssignmentRecord | null;
  onClose: () => void;
  onEdit: (assignment: AssignmentRecord) => void;
  onChangeStatus: (assignment: AssignmentRecord, presetStatus?: AssignmentStatus) => void;
}) {
  const { user } = useAuth();
  const canManage =
    user?.role === SystemRole.ORGANIZATION_ADMIN || user?.role === SystemRole.TEAM_LEADER;
  const timezone = user?.organization?.timezone;

  const detailQuery = useQuery({
    queryKey: ['assignment-detail', user?.id, user?.organizationId, assignmentId],
    queryFn: () => operationsService.getAssignment(assignmentId!),
    enabled: Boolean(user && assignmentId),
  });

  const detail = detailQuery.data;
  const display = detail ?? summaryRow ?? null;
  const dueSummary = display
    ? formatAssignmentDueSummary(display.dueAt, display.status, timezone)
    : null;

  return (
    <Modal
      open={Boolean(assignmentId)}
      onClose={onClose}
      variant="drawer"
      title={display?.title ?? 'Assignment Details'}
      description={
        display
          ? `${display.customer.name}${display.customer.city ? ` · ${display.customer.city}` : ''}`
          : 'Field assignment dispatch & execution timeline'
      }
    >
      {detailQuery.isLoading ? (
        <DetailDrawerSkeleton showMap={false} sections={4} />
      ) : detailQuery.isError ? (
        <InlineErrorBanner
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Unable to load assignment details.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : detail ? (
        <div className="space-y-5">
          {/* Overview Card */}
          <div className="rounded-xl border border-border bg-surface-subtle/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-tint text-primary">
                  <Briefcase className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-foreground">{detail.title}</h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={detail.status} />
                    <StatusBadge status={detail.priority} />
                    {dueSummary?.overdue ? <StatusBadge status="OVERDUE" /> : null}
                  </div>
                </div>
              </div>
            </div>

            {canManage ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="drawer-edit-assignment"
                  onClick={() => onEdit(detail)}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit / Reassign
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="drawer-change-status"
                  onClick={() => onChangeStatus(detail)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Update Status
                </Button>
                {detail.status !== AssignmentStatus.CANCELLED &&
                detail.status !== AssignmentStatus.COMPLETED ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-danger-text hover:bg-danger-soft"
                    data-testid="drawer-cancel-assignment"
                    onClick={() => onChangeStatus(detail, AssignmentStatus.CANCELLED)}
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel Task
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Assignee & Team */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <UserCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Dispatch & Accountability
            </h4>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Assigned Employee</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {detail.assignee
                    ? `${detail.assignee.firstName} ${detail.assignee.lastName}`
                    : 'Unassigned Employee'}
                </dd>
                {detail.assignee?.employeeCode || detail.assignee?.email ? (
                  <dd className="text-xs text-muted">
                    {[detail.assignee.employeeCode, detail.assignee.email].filter(Boolean).join(' · ')}
                  </dd>
                ) : null}
              </div>
              <div>
                <dt className="text-xs text-muted">Assigned Team</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                  <Users className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  {detail.team?.name ?? 'No team assigned'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Created By</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {detail.createdBy
                    ? `${detail.createdBy.firstName} ${detail.createdBy.lastName}`
                    : 'System'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Created At</dt>
                <dd className="mt-0.5 text-foreground">
                  {formatAssignmentDate(detail.createdAt, timezone, true)}
                </dd>
              </div>
            </dl>
          </section>

          {/* Customer Site Details */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Customer Site
            </h4>
            <div className="space-y-1.5 text-sm">
              <p className="font-semibold text-foreground">{detail.customer.name}</p>
              {detail.customer.companyName ? (
                <p className="text-xs text-muted">{detail.customer.companyName}</p>
              ) : null}
              <p className="text-xs text-muted">
                {[detail.customer.addressLine1, detail.customer.city].filter(Boolean).join(', ') ||
                  'Street address not listed'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge variant="outline" className="font-mono text-[11px]">
                  <MapPin className="mr-1 h-3 w-3" aria-hidden="true" />
                  {detail.customer.latitude != null && detail.customer.longitude != null
                    ? `${detail.customer.latitude.toFixed(4)}, ${detail.customer.longitude.toFixed(4)}`
                    : 'Location not configured'}
                </Badge>
                {detail.customer.geofenceRadiusM ? (
                  <Badge variant="neutral" className="text-[11px]">
                    Geofence {formatCount(detail.customer.geofenceRadiusM)}m
                  </Badge>
                ) : null}
              </div>
            </div>
          </section>

          {/* Schedule & SLA */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Schedule & Execution Window
            </h4>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Due Date</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {dueSummary?.label ?? 'Flexible'}
                </dd>
                {dueSummary ? (
                  <dd
                    className={`text-xs ${dueSummary.overdue ? 'font-medium text-danger-text' : 'text-muted'}`}
                  >
                    {dueSummary.statusHint}
                  </dd>
                ) : null}
              </div>
              <div>
                <dt className="text-xs text-muted">Completed At</dt>
                <dd className="mt-0.5 flex items-center gap-1 font-medium text-foreground">
                  {detail.completedAt ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                      {formatAssignmentDate(detail.completedAt, timezone, true)}
                    </>
                  ) : (
                    'Not yet completed'
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Scheduled Start</dt>
                <dd className="mt-0.5 text-foreground">
                  {detail.scheduledStart
                    ? formatAssignmentDate(detail.scheduledStart, timezone, true)
                    : 'Flexible window'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Scheduled End</dt>
                <dd className="mt-0.5 text-foreground">
                  {detail.scheduledEnd
                    ? formatAssignmentDate(detail.scheduledEnd, timezone, true)
                    : 'Flexible window'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Instructions */}
          <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Field Instructions & Notes
            </h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {detail.description?.trim() || 'No special instructions recorded for this assignment.'}
            </p>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
