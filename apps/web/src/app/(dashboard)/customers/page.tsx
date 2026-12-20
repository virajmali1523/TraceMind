'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  Building2,
  ClipboardCheck,
  Eye,
  Info,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { CustomersPageSkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { CustomerArchiveDialog } from '@/features/customers/customer-archive-dialog';
import { CustomerDetailDrawer } from '@/features/customers/customer-detail-drawer';
import { CustomerFormModal } from '@/features/customers/customer-form-modal';
import {
  formatCustomerLocality,
  hasCustomerCoordinates,
} from '@/features/customers/customer-helpers';
import { formatShortDate, getInitials } from '@/features/platform/platform-helpers';
import { formatCount } from '@/lib/format';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type CustomerRecord, operationsService } from '@/services/operations.service';

const PAGE_LIMIT = 20;

const SORT_OPTIONS: SelectOption[] = [
  { value: 'desc', label: 'Created: Newest first' },
  { value: 'asc', label: 'Created: Oldest first' },
];

export default function CustomersPage() {
  const { user } = useAuth();
  return <CustomersPageInner key={`${user?.id ?? 'anon'}-${user?.organizationId ?? 'none'}`} />;
}

function CustomersPageInner() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;
  const canWrite = isOrgAdmin || isTeamLeader;
  const canLoadCustomers = Boolean(user && !isSuperAdmin);

  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingCustomer, setEditingCustomer] = React.useState<CustomerRecord | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = React.useState<CustomerRecord | null>(null);

  // Debounce server search and reset pagination cleanly
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const normalized = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== normalized) {
          setPage(1);
        }
        return normalized;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const customersQuery = useQuery({
    queryKey: ['customers', user?.id, user?.organizationId, page, sortOrder, debouncedSearch],
    queryFn: () =>
      operationsService.getCustomers({
        page,
        limit: PAGE_LIMIT,
        sortOrder,
        search: debouncedSearch || undefined,
      }),
    placeholderData: (previousData) => previousData,
    enabled: canLoadCustomers,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview', user?.id, user?.organizationId],
    queryFn: () => operationsService.getOverviewMetrics(),
    enabled: canLoadCustomers,
  });

  const items = React.useMemo(
    () => customersQuery.data?.items ?? [],
    [customersQuery.data?.items],
  );
  const meta = customersQuery.data?.meta;
  const overview = overviewQuery.data;
  const timezone = user?.organization?.timezone;
  const hasFilters = Boolean(searchInput.trim() || sortOrder !== 'desc');

  const selectedSummaryRow = React.useMemo(
    () => items.find((c) => c.id === selectedCustomerId) ?? null,
    [items, selectedCustomerId],
  );

  const openCreateModal = () => {
    if (!canWrite) return;
    setEditingCustomer(null);
    setFormOpen(true);
  };

  const openEditModal = (customer: CustomerRecord) => {
    if (!canWrite) return;
    setEditingCustomer(customer);
    setFormOpen(true);
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSortOrder('desc');
    setPage(1);
  };

  if (customersQuery.isLoading && !customersQuery.data) {
    return <CustomersPageSkeleton />;
  }

  if (customersQuery.isError && !customersQuery.data) {
    const message =
      customersQuery.error instanceof ApiClientError
        ? customersQuery.error.message
        : 'Unable to load customer sites.';
    return <ErrorState description={message} onRetry={() => void customersQuery.refetch()} />;
  }

  const columns: DataTableColumn<CustomerRecord>[] = [
    {
      key: 'name',
      header: 'Customer / Site',
      render: (row) => (
        <div className="flex max-w-[240px] min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
            {getInitials([row.name])}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground" title={row.name}>
              {row.name}
            </p>
            <p
              className="truncate text-xs text-muted"
              title={row.companyName || 'Direct customer site'}
            >
              {row.companyName || 'Direct customer site'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (row) => (
        <div className="max-w-[190px] min-w-0">
          <p
            className="truncate text-xs font-medium text-foreground"
            title={row.email || row.phone || 'Not provided'}
          >
            {row.email || row.phone || 'Not provided'}
          </p>
          <p className="truncate text-[11px] text-muted">
            {row.email && row.phone ? row.phone : row.email ? 'No phone listed' : 'Directory contact'}
          </p>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location & Geofence',
      render: (row) => {
        const locality = formatCustomerLocality(row);
        return (
          <div className="max-w-[240px] min-w-0">
            <p className="truncate text-xs font-medium text-foreground" title={locality}>
              {locality}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
              {hasCustomerCoordinates(row)
                ? `${row.latitude.toFixed(4)}, ${row.longitude.toFixed(4)} · ${formatCount(row.geofenceRadiusM)}m`
                : `Location not configured · ${formatCount(row.geofenceRadiusM)}m`}
            </p>
          </div>
        );
      },
    },
    {
      key: 'operations',
      header: 'Operations',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Badge variant="outline">{formatCount(row._count?.assignments ?? 0)} tasks</Badge>
          <Badge variant="neutral">{formatCount(row._count?.visits ?? 0)} visits</Badge>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Added',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-muted">
          {formatShortDate(row.createdAt, timezone)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div
          className="flex items-center justify-end gap-1 whitespace-nowrap"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="px-2"
            title="Inspect customer details"
            aria-label={`Inspect ${row.name}`}
            onClick={() => setSelectedCustomerId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Inspect</span>
          </Button>
          {canWrite ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="px-2"
              title="Edit customer site"
              aria-label={`Edit ${row.name}`}
              onClick={() => openEditModal(row)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Edit</span>
            </Button>
          ) : null}
          {isOrgAdmin ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="px-2"
              title="Archive customer site"
              aria-label={`Archive ${row.name}`}
              data-testid={`archive-customer-${row.id}`}
              onClick={() => setArchiveTarget(row)}
            >
              <Trash2 className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" />
              <span className="sr-only">Archive</span>
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const activeCustomersCount =
    overview?.totalCustomers ?? (!debouncedSearch ? (meta?.total ?? null) : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Customers</h1>
          <p className="mt-1 text-sm text-muted">
            Shared customer sites, contact details, and geofence configurations for{' '}
            {user?.organization?.name ?? 'your organization'}.
            {isTeamLeader ? ' Team Leaders may inspect, add, and update sites; archival is restricted to Organization Admins.' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void customersQuery.refetch();
              void overviewQuery.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
          {canWrite ? (
            <Button
              type="button"
              onClick={openCreateModal}
              data-testid="add-customer-button"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Customer Site
            </Button>
          ) : null}
        </div>
      </div>

      {customersQuery.isError && customersQuery.data ? (
        <InlineErrorBanner
          message="Unable to refresh customer directory. Showing last loaded entries."
          onRetry={() => void customersQuery.refetch()}
        />
      ) : null}

      <section aria-label="Customer operational summary">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiStatCard
            label="Active Customers"
            value={activeCustomersCount}
            isLoading={overviewQuery.isLoading && activeCustomersCount === null}
            icon={Building2}
            hint="Non-archived sites in organization"
            definition="Total non-archived customer sites registered within your organization."
          />
          <KpiStatCard
            label="Active Assignments"
            value={overview?.activeAssignments ?? null}
            isLoading={overviewQuery.isLoading}
            icon={Briefcase}
            hint={
              isTeamLeader
                ? 'Open tasks assigned to your team'
                : 'Pending, assigned, or in progress'
            }
            definition="Count of PENDING, ASSIGNED, and IN_PROGRESS assignments within your authorized scope."
          />
          <KpiStatCard
            label="Verified Visits"
            value={overview?.verifiedVisits ?? null}
            isLoading={overviewQuery.isLoading}
            icon={ClipboardCheck}
            hint={
              overview?.pendingVisits !== undefined
                ? `${formatCount(overview.pendingVisits)} pending review`
                : 'Completed visit verifications'
            }
            definition="Customer visits verified as compliant within your authorized scope."
          />
          <KpiStatCard
            label="Today's Visits"
            value={overview?.todaysVisits ?? null}
            isLoading={overviewQuery.isLoading}
            icon={MapPin}
            hint={
              isTeamLeader
                ? 'Team check-ins recorded today'
                : 'Organization check-ins recorded today'
            }
            definition="Customer visits logged since start of today in your organization timezone."
          />
        </div>
      </section>

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-6">
              <Label htmlFor="customers-search" className="mb-1.5 block text-xs font-medium text-muted">
                Search Customers
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="customers-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search customers by name, company, or city"
                  placeholder="Search customer name, company, or city..."
                  className="pl-9"
                />
              </div>
            </div>

            <div className="lg:col-span-4">
              <Select
                id="customers-sort"
                label="Sort Order"
                value={sortOrder}
                onChange={(val) => {
                  setSortOrder(val === 'asc' ? 'asc' : 'desc');
                  setPage(1);
                }}
                options={SORT_OPTIONS}
              />
            </div>

            {hasFilters ? (
              <div className="lg:col-span-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={handleClearFilters}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Clear Filters
                </Button>
              </div>
            ) : null}
          </div>

          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Server search queries customer name, company name, and city across all active organization sites. Archived sites and coordinate status filters are not exposed by the active list endpoint.
            </span>
          </p>
        </CardContent>
      </Card>

      {items.length === 0 && !customersQuery.isLoading && !customersQuery.isFetching ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Building2}
              title={debouncedSearch ? 'No matching customer sites' : 'No customer sites added yet'}
              description={
                debouncedSearch
                  ? 'No active customers matched your search criteria. Try clearing filters or checking spelling.'
                  : 'Add your first customer site to track assignments, field visits, and optional geofence coordinates.'
              }
              action={
                debouncedSearch ? (
                  <Button type="button" variant="outline" size="sm" onClick={handleClearFilters}>
                    Clear Search
                  </Button>
                ) : canWrite ? (
                  <Button type="button" size="sm" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add Customer Site
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          isLoading={customersQuery.isLoading}
          isFetching={customersQuery.isFetching}
          onRowClick={(row) => setSelectedCustomerId(row.id)}
          emptyTitle="No customer sites added yet"
          emptyDescription="Add your first customer site to track assignments, field visits, and optional geofence coordinates."
          pagination={
            meta
              ? {
                  page: meta.page,
                  total: meta.total,
                  limit: meta.limit,
                  onPageChange: setPage,
                }
              : undefined
          }
        />
      )}

      <CustomerFormModal
        open={formOpen}
        editingCustomer={editingCustomer}
        onClose={() => {
          setFormOpen(false);
          setEditingCustomer(null);
        }}
      />

      <CustomerDetailDrawer
        customerId={selectedCustomerId}
        summaryRow={selectedSummaryRow}
        onClose={() => setSelectedCustomerId(null)}
        onEdit={(customer) => {
          setSelectedCustomerId(null);
          openEditModal(customer);
        }}
        onArchive={(customer) => {
          setArchiveTarget(customer);
        }}
      />

      {isOrgAdmin ? (
        <CustomerArchiveDialog
          customer={archiveTarget}
          onClose={() => setArchiveTarget(null)}
          onArchived={(archivedId) => {
            if (selectedCustomerId === archivedId) {
              setSelectedCustomerId(null);
            }
          }}
        />
      ) : null}
    </div>
  );
}
