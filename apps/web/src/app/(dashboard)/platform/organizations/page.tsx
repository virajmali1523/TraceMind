'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Eye, Plus, RefreshCw, Search, ShieldOff, Users, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { PlatformDirectorySkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { OrganizationDetailDrawer } from '@/features/platform/organization-detail-drawer';
import { OrganizationProvisioningModal } from '@/features/platform/organization-provisioning-modal';
import { OrganizationStatusDialog } from '@/features/platform/organization-status-dialog';
import {
  formatOrganizationScale,
  formatShortDate,
  getInitials,
} from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  operationsService,
  type PlatformOrganizationRecord,
} from '@/services/operations.service';

const PAGE_LIMIT = 20;

const ORG_SORT_OPTIONS: SelectOption[] = [
  { value: 'desc', label: 'Created: Newest first' },
  { value: 'asc', label: 'Created: Oldest first' },
];

const ORG_TABLE_HEADERS = [
  'Organization',
  'Administered Scale',
  'Tier',
  'Created & TZ',
  'Status',
  'Actions',
];

const ORG_HEADER_CLASSES = [
  'text-left',
  'text-right tabular-nums',
  'text-left',
  'text-left',
  'text-left',
  'text-right',
];

export default function PlatformOrganizationsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [page, setPage] = React.useState(1);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [statusTarget, setStatusTarget] = React.useState<PlatformOrganizationRecord | null>(null);
  const [detailOrg, setDetailOrg] = React.useState<PlatformOrganizationRecord | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) {
          setPage(1);
        }
        return next;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const summaryQuery = useQuery({
    queryKey: ['platform', user?.id, 'governance-summary'],
    queryFn: () => operationsService.getPlatformGovernanceSummary(),
    enabled: Boolean(user),
  });

  const orgsQuery = useQuery({
    queryKey: ['platform', user?.id, 'organizations', page, PAGE_LIMIT, debouncedSearch, sortOrder],
    queryFn: () =>
      operationsService.getPlatformOrganizations({
        page,
        limit: PAGE_LIMIT,
        search: debouncedSearch || undefined,
        sortOrder,
      }),
    enabled: Boolean(user),
    placeholderData: (previous) => previous,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      operationsService.updateOrganizationStatus(id, isActive),
    onSuccess: (updated) => {
      notify({
        tone: 'success',
        title: updated.isActive ? 'Organization activated' : 'Organization suspended',
        description: updated.isActive
          ? `${updated.name ?? 'Workspace'} can now accept authorized logins.`
          : `${updated.name ?? 'Workspace'} access paused and active sessions revoked.`,
      });
      setStatusTarget(null);
      setDetailOrg((prev) =>
        prev && prev.id === updated.id ? { ...prev, isActive: updated.isActive } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['platform', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Status update failed',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to update organization status.',
      });
    },
  });

  const hasActiveFilters = Boolean(searchInput.trim()) || sortOrder !== 'desc';

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSortOrder('desc');
    setPage(1);
  };

  if (orgsQuery.isLoading && !orgsQuery.data) {
    return (
      <PlatformDirectorySkeleton
        withAction
        filterCount={2}
        label="Loading client organizations"
        headers={ORG_TABLE_HEADERS}
        headerClasses={ORG_HEADER_CLASSES}
      />
    );
  }

  if (orgsQuery.isError && !orgsQuery.data) {
    const message =
      orgsQuery.error instanceof ApiClientError
        ? orgsQuery.error.message
        : 'Unable to load client organizations.';
    return (
      <ErrorState
        description={message}
        onRetry={() => {
          void orgsQuery.refetch();
          void summaryQuery.refetch();
        }}
      />
    );
  }

  const items = orgsQuery.data?.items ?? [];
  const meta = orgsQuery.data?.meta ?? { page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 };
  const summary = summaryQuery.data;

  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endIndex = Math.min(meta.page * meta.limit, meta.total);

  const columns: DataTableColumn<PlatformOrganizationRecord>[] = [
    {
      key: 'name',
      header: 'Organization',
      render: (row) => (
        <div className="flex min-w-[220px] items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-xs font-semibold text-primary">
            {getInitials(row.name)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{row.name}</p>
            <p className="truncate text-xs text-muted">
              {row.industry} · <span className="font-mono text-[11px]">{row.slug}</span>
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'scale',
      header: 'Administered Scale',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap text-xs font-medium text-foreground">
          {formatOrganizationScale(row._count.users, row._count.teams)}
        </span>
      ),
    },
    {
      key: 'tier',
      header: 'Tier',
      render: (row) => <Badge variant="outline">{row.subscriptionTier}</Badge>,
    },
    {
      key: 'created',
      header: 'Created & TZ',
      render: (row) => (
        <div className="min-w-[110px]">
          <p className="text-xs font-medium tabular-nums text-foreground">
            {formatShortDate(row.createdAt)}
          </p>
          <p className="font-mono text-[11px] text-muted">{row.timezone}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.isActive ? 'ACTIVE' : 'SUSPENDED'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-9 px-2.5"
            aria-label={`Inspect details for ${row.name}`}
            onClick={() => setDetailOrg(row)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Details</span>
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9 min-w-[88px]"
            variant={row.isActive ? 'outline' : 'success'}
            onClick={() => setStatusTarget(row)}
          >
            {row.isActive ? 'Suspend' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Organizations</h1>
          <p className="mt-1 text-sm text-muted">
            Manage client organizations and their workspaces.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void orgsQuery.refetch();
              void summaryQuery.refetch();
            }}
            disabled={orgsQuery.isFetching}
          >
            <RefreshCw
              className={`h-4 w-4 ${orgsQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Provision Organization</span>
          </Button>
        </div>
      </div>

      {orgsQuery.isError ? (
        <InlineErrorBanner
          message="Unable to refresh client organizations right now. Showing previously loaded records."
          onRetry={() => void orgsQuery.refetch()}
        />
      ) : summaryQuery.isError ? (
        <InlineErrorBanner
          message="Platform-wide summary counters could not refresh cleanly."
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : null}

      <section aria-label="Organization governance summary">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiStatCard
            label="Total Organizations"
            value={summary?.totalOrganizations ?? null}
            icon={Building2}
            periodLabel="Tenant registry"
            hint="Provisioned client workspaces"
            definition="Total non-deleted client organizations provisioned across TraceMind."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
          <KpiStatCard
            label="Active Workspaces"
            value={summary?.activeOrganizations ?? null}
            icon={CheckCircle2}
            periodLabel="Workspace status"
            hint="Live login & API access"
            definition="Client organizations currently marked active and permitted to authenticate."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
          <KpiStatCard
            label="Suspended Tenants"
            value={summary?.suspendedOrganizations ?? null}
            icon={ShieldOff}
            periodLabel="Access paused"
            hint="Active sessions revoked"
            definition="Organizations temporarily suspended by platform governance."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
          <KpiStatCard
            label="Configured Teams"
            value={summary?.totalTeams ?? null}
            icon={Users}
            periodLabel="Directory scale"
            hint={
              summary
                ? `${formatCount(summary.totalEmployees)} mobile field employees`
                : 'Cross-tenant structure'
            }
            definition="Total configured teams and registered Field Employee accounts across organizations."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
        </div>
      </section>

      <Card>
        <CardContent className="pt-4">
          <div className="grid gap-3 md:grid-cols-12 md:items-end">
            <div className="space-y-1.5 md:col-span-6">
              <Label htmlFor="orgs-search-input">Search organizations</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="orgs-search-input"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search organizations"
                  placeholder="Search by name, slug, or industry..."
                  className="pl-9 pr-9"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedSearch('');
                      setPage(1);
                    }}
                    aria-label="Clear organization search"
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="md:col-span-4">
              <Select
                id="orgs-sort-select"
                label="Sort order"
                aria-label="Sort organizations"
                value={sortOrder}
                onChange={(val) => {
                  setSortOrder(val as 'asc' | 'desc');
                  setPage(1);
                }}
                options={ORG_SORT_OPTIONS}
              />
            </div>

            <div className="flex items-center justify-between gap-2 md:col-span-2 md:justify-end">
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full md:w-auto"
                  onClick={handleClearFilters}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted">
            <span className="tabular-nums">
              {meta.total === 0
                ? '0 organizations found'
                : `Showing ${formatCount(startIndex)}–${formatCount(endIndex)} of ${formatCount(meta.total)} organizations`}
            </span>
            <span>Click any organization row or Details to inspect administrators and teams.</span>
          </div>
        </CardContent>
      </Card>

      {!orgsQuery.isLoading && !orgsQuery.isFetching && items.length === 0 ? (
        <EmptyState
          title={debouncedSearch ? 'No matching organizations' : 'No client organizations'}
          description={
            debouncedSearch
              ? `No client organizations matched "${debouncedSearch}".`
              : 'Provision your first client organization workspace to begin.'
          }
          action={
            debouncedSearch ? (
              <Button type="button" variant="outline" onClick={handleClearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Provision Organization</span>
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          isLoading={orgsQuery.isLoading}
          isFetching={orgsQuery.isFetching}
          onRowClick={(row) => setDetailOrg(row)}
          pagination={{
            page: meta.page,
            limit: meta.limit,
            total: meta.total,
            onPageChange: (nextPage) => setPage(nextPage),
          }}
        />
      )}

      <OrganizationProvisioningModal open={createOpen} onClose={() => setCreateOpen(false)} />

      <OrganizationStatusDialog
        organization={statusTarget}
        isPending={statusMutation.isPending}
        onClose={() => setStatusTarget(null)}
        onConfirm={(org, nextIsActive) =>
          statusMutation.mutate({ id: org.id, isActive: nextIsActive })
        }
      />

      <OrganizationDetailDrawer
        organization={detailOrg}
        onClose={() => setDetailOrg(null)}
        onRequestStatusChange={(org) => {
          setDetailOrg(null);
          setStatusTarget(org);
        }}
      />
    </div>
  );
}
