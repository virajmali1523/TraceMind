'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  MapPin,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import { SiteMapPreview } from '@/components/maps/site-map-preview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService, type VisitRecord } from '@/services/operations.service';

const VISIT_STATUS_BADGE: Record<VisitStatus, 'outline' | 'secondary' | 'success' | 'warning' | 'danger'> = {
  [VisitStatus.SCHEDULED]: 'outline',
  [VisitStatus.CHECKED_IN]: 'warning',
  [VisitStatus.CHECKED_OUT]: 'success',
  [VisitStatus.MISSED]: 'danger',
  [VisitStatus.CANCELLED]: 'outline',
};

const VERIFICATION_BADGE: Record<VisitVerificationStatus, 'warning' | 'success' | 'danger' | 'outline'> = {
  [VisitVerificationStatus.PENDING]: 'warning',
  [VisitVerificationStatus.VERIFIED]: 'success',
  [VisitVerificationStatus.FLAGGED]: 'warning',
  [VisitVerificationStatus.REJECTED]: 'danger',
};

function formatVisitDuration(inIso?: string | null, outIso?: string | null): string {
  if (!inIso || !outIso) return '—';
  const mins = Math.max(
    0,
    Math.round((new Date(outIso).getTime() - new Date(inIso).getTime()) / 60000),
  );
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
}

function EvidencePreviewItem({
  visitId,
  evidenceId,
  fileName,
  mimeType,
  fileSizeBytes,
  caption,
}: {
  visitId: string;
  evidenceId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  caption?: string | null;
}) {
  const [blobUrl, setBlobUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    operationsService
      .fetchVisitEvidenceBlobUrl(visitId, evidenceId)
      .then((url) => {
        createdUrl = url;
        if (active) {
          setBlobUrl(url);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [visitId, evidenceId]);

  const isImage = mimeType.startsWith('image/');

  return (
    <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-foreground">{fileName}</span>
        <span className="shrink-0 text-[11px] text-muted">
          {Math.round(fileSizeBytes / 1024)} KB
        </span>
      </div>
      {caption ? <p className="mt-0.5 text-[11px] text-muted">{caption}</p> : null}
      {error ? (
        <p className="mt-2 text-[11px] text-danger">Unable to load evidence preview</p>
      ) : blobUrl ? (
        isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={blobUrl}
            alt={fileName}
            className="mt-2 max-h-48 w-full rounded-md border border-border object-cover"
          />
        ) : (
          <a
            href={blobUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            <FileText className="h-3.5 w-3.5" />
            Open PDF Document
          </a>
        )
      ) : (
        <div role="status" aria-busy="true" aria-label="Loading evidence preview" className="mt-2">
          <Skeleton className="h-40 w-full rounded-md" />
        </div>
      )}
    </div>
  );
}

export default function VisitsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const canReview =
    user?.role === SystemRole.ORGANIZATION_ADMIN || user?.role === SystemRole.TEAM_LEADER;

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<VisitStatus | ''>('');
  const [verificationFilter, setVerificationFilter] = React.useState<VisitVerificationStatus | ''>('');
  const [teamId, setTeamId] = React.useState('');
  const [agentId, setAgentId] = React.useState('');
  const [customerId, setCustomerId] = React.useState('');
  const [orgId, setOrgId] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = React.useState('');

  const visitsQuery = useQuery({
    queryKey: [
      'visits',
      user?.role,
      user?.organizationId,
      page,
      search,
      startDate,
      endDate,
      statusFilter,
      verificationFilter,
      teamId,
      agentId,
      customerId,
      orgId,
    ],
    queryFn: () =>
      operationsService.getVisits({
        page,
        limit: 20,
        search: search.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status: statusFilter,
        verificationStatus: verificationFilter,
        teamId: teamId || undefined,
        agentId: agentId || undefined,
        customerId: customerId || undefined,
        organizationId: isSuperAdmin ? orgId || undefined : undefined,
      }),
    enabled: Boolean(user),
  });

  const teamsQuery = useQuery({
    queryKey: ['visits-teams', user?.organizationId],
    queryFn: () => operationsService.getTeams(50),
    enabled: Boolean(user) && isOrgAdmin,
  });

  const employeesQuery = useQuery({
    queryKey: ['visits-employees', user?.organizationId],
    queryFn: () => operationsService.getUsers({ limit: 50, role: SystemRole.FIELD_AGENT }),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const customersQuery = useQuery({
    queryKey: ['visits-customers', user?.organizationId],
    queryFn: () => operationsService.getCustomers(),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const orgsQuery = useQuery({
    queryKey: ['visits-orgs'],
    queryFn: () => operationsService.getPlatformOrganizations(),
    enabled: isSuperAdmin,
  });

  const detailQuery = useQuery({
    queryKey: ['visit-detail', selectedId],
    queryFn: () => operationsService.getVisitDetail(selectedId!),
    enabled: Boolean(selectedId),
  });

  const reviewMutation = useMutation({
    mutationFn: (status:
      | VisitVerificationStatus.VERIFIED
      | VisitVerificationStatus.FLAGGED
      | VisitVerificationStatus.REJECTED) =>
      operationsService.reviewVisit(selectedId!, {
        verificationStatus: status,
        reviewNotes: reviewNotes.trim() || undefined,
      }),
    onSuccess: (updated) => {
      notify({
        tone: 'success',
        title: `Visit marked ${updated.verificationStatus}`,
        description: 'Verification decision has been recorded in the audit log.',
      });
      setReviewNotes('');
      void queryClient.invalidateQueries({ queryKey: ['visits'] });
      void queryClient.invalidateQueries({ queryKey: ['visit-detail', selectedId] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Review failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to submit review',
      });
    },
  });

  if (visitsQuery.isError) {
    const message =
      visitsQuery.error instanceof ApiClientError
        ? visitsQuery.error.message
        : 'Unable to load customer visits.';
    return <ErrorState description={message} onRetry={() => void visitsQuery.refetch()} />;
  }

  const visits = visitsQuery.data?.items ?? [];
  const meta = visitsQuery.data?.meta;

  const columns: DataTableColumn<VisitRecord>[] = [
    {
      key: 'customer',
      header: 'Customer / Site',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">{row.customer.name}</p>
          <p className="text-xs text-muted">
            {row.customer.city || row.customer.addressLine1 || 'Site location'}
          </p>
          {isSuperAdmin && row.organization ? (
            <p className="text-[11px] text-secondary">{row.organization.name}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'employee',
      header: 'Employee & Team',
      render: (row) => {
        const team = row.agent.teamMemberships?.[0]?.team;
        return (
          <div>
            <p className="text-xs font-medium text-foreground">
              {row.agent.firstName} {row.agent.lastName}
            </p>
            <p className="text-[11px] text-muted">{team ? team.name : 'Unassigned Team'}</p>
          </div>
        );
      },
    },
    {
      key: 'timing',
      header: 'Check-In / Out & Duration',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">
            In: {row.checkedInAt ? new Date(row.checkedInAt).toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-muted">
            Out: {row.checkedOutAt ? new Date(row.checkedOutAt).toLocaleTimeString() : '—'} •{' '}
            {formatVisitDuration(row.checkedInAt, row.checkedOutAt)}
          </p>
        </div>
      ),
    },
    {
      key: 'geofence',
      header: 'Geofence',
      render: (row) => {
        const hasLocation =
          row.checkInLat !== null &&
          row.checkInLat !== undefined &&
          row.checkInLng !== null &&
          row.checkInLng !== undefined;
        return (
          <div>
            <Badge variant={row.isWithinGeofence ? 'success' : hasLocation ? 'warning' : 'secondary'}>
              {row.isWithinGeofence
                ? 'Within Geofence'
                : hasLocation
                  ? 'Outside / Unverified'
                  : 'Not Evaluated'}
            </Badge>
            {row.distanceFromSiteM !== null && row.distanceFromSiteM !== undefined ? (
              <p className="mt-0.5 text-[11px] text-muted">
                {Math.round(row.distanceFromSiteM)}m from site
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status & Review',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant={VISIT_STATUS_BADGE[row.status]}>{row.status}</Badge>
          <Badge variant={VERIFICATION_BADGE[row.verificationStatus]}>
            {row.verificationStatus}
          </Badge>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Inspect',
      render: (row) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setReviewNotes('');
            setSelectedId(row.id);
          }}
        >
          <Eye className="h-3.5 w-3.5" />
          Review ({row._count?.evidences ?? 0})
        </Button>
      ),
    },
  ];

  const activeDetail = detailQuery.data;
  const canSubmitReview =
    canReview &&
    activeDetail &&
    (activeDetail.status === VisitStatus.CHECKED_IN ||
      activeDetail.status === VisitStatus.CHECKED_OUT);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">
            Visit Management & Verification
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isSuperAdmin
              ? 'Platform-level customer visit visibility across client organizations.'
              : user?.role === SystemRole.TEAM_LEADER
                ? 'Inspect check-in coordinates, geofence compliance, and evidence for your team.'
                : 'Review field visits, verify geofence tolerances, inspect evidence, and audit approvals.'}
          </p>
        </div>
        {(search ||
          startDate ||
          endDate ||
          statusFilter ||
          verificationFilter ||
          teamId ||
          agentId ||
          customerId ||
          orgId) ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setPage(1);
              setSearch('');
              setStartDate('');
              setEndDate('');
              setStatusFilter('');
              setVerificationFilter('');
              setTeamId('');
              setAgentId('');
              setCustomerId('');
              setOrgId('');
            }}
          >
            Reset Filters
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            aria-label="Search visits by customer or employee"
            placeholder="Search customer or employee..."
            className="pl-9"
          />
        </div>
        <Input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => {
            setPage(1);
            setStartDate(e.target.value);
          }}
        />
        <Input
          type="date"
          aria-label="End date"
          value={endDate}
          onChange={(e) => {
            setPage(1);
            setEndDate(e.target.value);
          }}
        />
        <select
          value={verificationFilter}
          onChange={(e) => {
            setPage(1);
            setVerificationFilter(e.target.value as VisitVerificationStatus | '');
          }}
          className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
          aria-label="Filter by verification status"
        >
          <option value="">All Verification States</option>
          {Object.values(VisitVerificationStatus).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as VisitStatus | '');
          }}
          className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
          aria-label="Filter by visit status"
        >
          <option value="">All Visit Statuses</option>
          {Object.values(VisitStatus).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        {isSuperAdmin ? (
          <select
            value={orgId}
            onChange={(e) => {
              setPage(1);
              setOrgId(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by organization"
          >
            <option value="">All Organizations</option>
            {(orgsQuery.data?.items ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        ) : (
          <>
            {isOrgAdmin ? (
              <select
                value={teamId}
                onChange={(e) => {
                  setPage(1);
                  setTeamId(e.target.value);
                }}
                className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
                aria-label="Filter by team"
              >
                <option value="">All Teams</option>
                {(teamsQuery.data?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={agentId}
              onChange={(e) => {
                setPage(1);
                setAgentId(e.target.value);
              }}
              className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
              aria-label="Filter by employee"
            >
              <option value="">All Employees</option>
              {(employeesQuery.data?.items ?? []).map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName}
                </option>
              ))}
            </select>
            <select
              value={customerId}
              onChange={(e) => {
                setPage(1);
                setCustomerId(e.target.value);
              }}
              className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
              aria-label="Filter by customer"
            >
              <option value="">All Customers</option>
              {(customersQuery.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <DataTable
        columns={columns}
        data={visits}
        rowKey={(row) => row.id}
        isLoading={visitsQuery.isLoading}
        isFetching={visitsQuery.isFetching}
        emptyTitle="No customer visits recorded"
        emptyDescription="Visits appear automatically when field employees check in at customer sites from the mobile app."
      />

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} total)
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        variant="drawer"
        title={activeDetail?.customer.name ?? 'Visit Verification Details'}
        description={
          activeDetail
            ? `${activeDetail.agent.firstName} ${activeDetail.agent.lastName} • ${activeDetail.customer.city || ''}`
            : undefined
        }
      >
        {detailQuery.isLoading ? (
          <DetailDrawerSkeleton sections={3} showMap />
        ) : activeDetail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={VISIT_STATUS_BADGE[activeDetail.status]}>
                {activeDetail.status}
              </Badge>
              <Badge variant={VERIFICATION_BADGE[activeDetail.verificationStatus]}>
                {activeDetail.verificationStatus}
              </Badge>
              <Badge
                variant={
                  activeDetail.isWithinGeofence
                    ? 'success'
                    : activeDetail.checkInLat !== null && activeDetail.checkInLat !== undefined
                      ? 'warning'
                      : 'secondary'
                }
              >
                {activeDetail.isWithinGeofence
                  ? 'Within Geofence'
                  : activeDetail.checkInLat !== null && activeDetail.checkInLat !== undefined
                    ? 'Outside Geofence'
                    : 'Location Not Evaluated'}
              </Badge>
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
              <p className="font-semibold uppercase tracking-wider text-muted">
                Visit Telemetry & Geofence
              </p>
              <div className="flex justify-between">
                <span className="text-muted">Check-In</span>
                <span className="font-medium text-foreground">
                  {activeDetail.checkedInAt
                    ? new Date(activeDetail.checkedInAt).toLocaleString()
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Check-Out</span>
                <span className="font-medium text-foreground">
                  {activeDetail.checkedOutAt
                    ? new Date(activeDetail.checkedOutAt).toLocaleString()
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Duration</span>
                <span className="font-medium text-foreground">
                  {formatVisitDuration(activeDetail.checkedInAt, activeDetail.checkedOutAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Distance from Site</span>
                <span className="font-medium text-foreground">
                  {activeDetail.distanceFromSiteM !== null &&
                  activeDetail.distanceFromSiteM !== undefined
                    ? `${Math.round(activeDetail.distanceFromSiteM)}m (Limit: ${activeDetail.customer.geofenceRadiusM}m)`
                    : 'Site coordinates missing'}
                </span>
              </div>
              {activeDetail.summary ? (
                <div className="border-t border-border pt-2">
                  <span className="text-muted">Field Summary: </span>
                  <span className="text-foreground">{activeDetail.summary}</span>
                </div>
              ) : null}
              {activeDetail.verifiedBy ? (
                <div className="border-t border-border pt-2">
                  <p className="text-muted">
                    Reviewed by {activeDetail.verifiedBy.firstName}{' '}
                    {activeDetail.verifiedBy.lastName}{' '}
                    {activeDetail.verifiedAt
                      ? `on ${new Date(activeDetail.verifiedAt).toLocaleString()}`
                      : ''}
                  </p>
                  {activeDetail.reviewNotes ? (
                    <p className="mt-0.5 text-foreground">Notes: {activeDetail.reviewNotes}</p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {activeDetail.checkInLat !== null &&
            activeDetail.checkInLat !== undefined &&
            activeDetail.checkInLng !== null &&
            activeDetail.checkInLng !== undefined ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Check-In Location
                </p>
                <SiteMapPreview
                  latitude={activeDetail.checkInLat}
                  longitude={activeDetail.checkInLng}
                  label={`Check-in (${activeDetail.customer.name})`}
                  geofenceRadiusM={activeDetail.customer.geofenceRadiusM}
                />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                <MapPin className="mb-1 h-4 w-4" />
                No check-in coordinates recorded.
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Uploaded Evidence ({activeDetail.evidences?.length ?? 0})
              </p>
              {!activeDetail.evidences || activeDetail.evidences.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                  No evidence files uploaded for this visit.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activeDetail.evidences.map((ev) => (
                    <EvidencePreviewItem
                      key={ev.id}
                      visitId={activeDetail.id}
                      evidenceId={ev.id}
                      fileName={ev.fileName}
                      mimeType={ev.mimeType}
                      fileSizeBytes={ev.fileSizeBytes}
                      caption={ev.caption}
                    />
                  ))}
                </div>
              )}
            </div>

            {canSubmitReview ? (
              <div className="space-y-3 rounded-xl border border-border bg-surface-subtle/50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <ClipboardCheck className="h-4 w-4" />
                  Supervisor Verification Review
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reviewNotes">Review Notes (required for Flag / Reject)</Label>
                  <Input
                    id="reviewNotes"
                    placeholder="Add verification remarks..."
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    isLoading={reviewMutation.isPending}
                    onClick={() => reviewMutation.mutate(VisitVerificationStatus.VERIFIED)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Verify
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={reviewMutation.isPending}
                    onClick={() => reviewMutation.mutate(VisitVerificationStatus.FLAGGED)}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                    Flag
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    isLoading={reviewMutation.isPending}
                    onClick={() => reviewMutation.mutate(VisitVerificationStatus.REJECTED)}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </Button>
                </div>
              </div>
            ) : canReview ? (
              <div className="flex items-center gap-2 rounded-lg border border-border p-3 text-xs text-muted">
                <ShieldAlert className="h-4 w-4" />
                Only CHECKED_IN or CHECKED_OUT visits can be verified, flagged, or rejected.
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
