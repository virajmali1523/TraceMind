'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { GitBranch, RefreshCw, Search, Shield, Users, X } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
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
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import {
  formatRoleDisplayLabel,
  formatShortDate,
  getInitials,
  getRoleBadgeVariant,
} from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { operationsService, type WorkforceUserRecord } from '@/services/operations.service';

const PAGE_LIMIT = 20;

const ROLE_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Roles' },
  { value: SystemRole.SUPER_ADMIN, label: 'Super Admin' },
  { value: SystemRole.ORGANIZATION_ADMIN, label: 'Organization Admin' },
  { value: SystemRole.TEAM_LEADER, label: 'Team Leader' },
  { value: SystemRole.FIELD_AGENT, label: 'Field Employee (Mobile)' },
];

const USER_SORT_OPTIONS: SelectOption[] = [
  { value: 'desc', label: 'Joined: Newest first' },
  { value: 'asc', label: 'Joined: Oldest first' },
];

const USER_TABLE_HEADERS = [
  'User',
  'Organization',
  'Role',
  'Team & Lead',
  'Status',
  'Joined',
];

const USER_HEADER_CLASSES = [
  'text-left',
  'text-left',
  'text-left',
  'text-left',
  'text-left',
  'text-right tabular-nums',
];

export default function PlatformUsersPage() {
  const { user } = useAuth();

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [organizationId, setOrganizationId] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<SystemRole | ''>('');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [page, setPage] = React.useState(1);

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

  const orgOptionsQuery = useQuery({
    queryKey: ['platform', user?.id, 'organization-filter-options'],
    queryFn: () =>
      operationsService.getPlatformOrganizations({ page: 1, limit: 100, sortOrder: 'asc' }),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const usersQuery = useQuery({
    queryKey: [
      'platform',
      user?.id,
      'users',
      page,
      PAGE_LIMIT,
      organizationId,
      roleFilter,
      debouncedSearch,
      sortOrder,
    ],
    queryFn: () =>
      operationsService.getPlatformUsers({
        page,
        limit: PAGE_LIMIT,
        organizationId: organizationId || undefined,
        role: roleFilter || undefined,
        search: debouncedSearch || undefined,
        sortOrder,
      }),
    enabled: Boolean(user),
    placeholderData: (previous) => previous,
  });

  const organizationOptions: SelectOption[] = React.useMemo(() => {
    const base: SelectOption[] = [{ value: '', label: 'All Organizations' }];
    const sorted = [...(orgOptionsQuery.data?.items ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const org of sorted) {
      base.push({
        value: org.id,
        label: org.name,
        description: org.isActive ? org.industry : `${org.industry} · Suspended`,
      });
    }
    return base;
  }, [orgOptionsQuery.data?.items]);

  const hasActiveFilters = Boolean(
    searchInput.trim() || organizationId || roleFilter || sortOrder !== 'desc',
  );

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setOrganizationId('');
    setRoleFilter('');
    setSortOrder('desc');
    setPage(1);
  };

  if (usersQuery.isLoading && !usersQuery.data) {
    return (
      <PlatformDirectorySkeleton
        withAction={false}
        filterCount={4}
        label="Loading platform users"
        headers={USER_TABLE_HEADERS}
        headerClasses={USER_HEADER_CLASSES}
      />
    );
  }

  if (usersQuery.isError && !usersQuery.data) {
    const message =
      usersQuery.error instanceof ApiClientError
        ? usersQuery.error.message
        : 'Unable to load platform users.';
    return (
      <ErrorState
        description={message}
        onRetry={() => {
          void usersQuery.refetch();
          void summaryQuery.refetch();
        }}
      />
    );
  }

  const items = usersQuery.data?.items ?? [];
  const meta = usersQuery.data?.meta ?? { page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 };
  const summary = summaryQuery.data;

  const startIndex = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endIndex = Math.min(meta.page * meta.limit, meta.total);

  const columns: DataTableColumn<WorkforceUserRecord>[] = [
    {
      key: 'user',
      header: 'User',
      render: (row) => (
        <div className="flex min-w-[220px] items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-xs font-semibold text-foreground">
            {getInitials([row.firstName, row.lastName])}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">
              {row.firstName} {row.lastName}
              {row.employeeCode ? (
                <span className="ml-1.5 font-mono text-[11px] font-normal text-muted">
                  {row.employeeCode}
                </span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'organization',
      header: 'Organization',
      render: (row) =>
        row.organization ? (
          <div className="min-w-[160px]">
            <p className="text-xs font-medium text-foreground">{row.organization.name}</p>
            <p className="font-mono text-[11px] text-muted">{row.organization.slug}</p>
          </div>
        ) : (
          <Badge variant="default" className="whitespace-nowrap">
            Platform Governance
          </Badge>
        ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <Badge variant={getRoleBadgeVariant(row.role.systemRole)} className="whitespace-nowrap">
          {formatRoleDisplayLabel(row.role.systemRole)}
        </Badge>
      ),
    },
    {
      key: 'team',
      header: 'Team & Lead',
      render: (row) => {
        const primary = row.teamMemberships?.[0]?.team;
        const extraCount = (row.teamMemberships?.length ?? 0) - 1;
        if (!primary) {
          return <span className="text-xs text-muted">—</span>;
        }
        return (
          <div className="min-w-[150px]">
            <p className="text-xs font-medium text-foreground">
              {primary.name}
              {extraCount > 0 ? ` (+${extraCount})` : ''}
            </p>
            {primary.leader ? (
              <p className="text-[11px] text-muted">
                Lead: {primary.leader.firstName} {primary.leader.lastName}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'joined',
      header: 'Joined',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-muted">
          {formatShortDate(row.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Platform Users</h1>
          <p className="mt-1 text-sm text-muted">
            View and manage authorized user accounts across organizations.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void usersQuery.refetch();
            void summaryQuery.refetch();
          }}
          disabled={usersQuery.isFetching}
        >
          <RefreshCw
            className={`h-4 w-4 ${usersQuery.isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      {usersQuery.isError ? (
        <InlineErrorBanner
          message="Unable to refresh platform user directory. Showing previously loaded accounts."
          onRetry={() => void usersQuery.refetch()}
        />
      ) : summaryQuery.isError ? (
        <InlineErrorBanner
          message="Platform-wide role breakdown counts could not refresh."
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : null}

      <section aria-label="Platform user directory summary">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiStatCard
            label="Registered Users"
            value={summary?.totalUsers ?? null}
            icon={Users}
            periodLabel="All platform & tenant accounts"
            hint="Non-deleted accounts across all roles"
            definition="Total registered accounts across TraceMind including Platform Governance, Organization Admins, Team Leaders, and mobile Field Employees."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
          <KpiStatCard
            label="Organization Admins"
            value={summary?.totalOrgAdmins ?? null}
            icon={Shield}
            periodLabel="Client tenant owners"
            hint="Organization management portal"
            definition="Administrator accounts governing individual client organizations."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
          <KpiStatCard
            label="Team Leaders"
            value={summary?.totalTeamLeaders ?? null}
            icon={GitBranch}
            periodLabel="Assigned team leads"
            hint="Team-scoped web managers"
            definition="Team Leader accounts managing assigned field employees."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
          <KpiStatCard
            label="Field Employees"
            value={summary?.totalEmployees ?? null}
            icon={Users}
            periodLabel="Mobile-only accounts"
            hint="Blocked from web portal access"
            definition="Registered Field Employee accounts restricted to mobile operations; operational employee telemetry remains private to each organization."
            isLoading={summaryQuery.isLoading && !summary}
            isUnavailable={summaryQuery.isError}
          />
        </div>
      </section>

      <Card>
        <CardContent className="pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
              <Label htmlFor="platform-users-search">Search directory</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="platform-users-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search platform users"
                  placeholder="Search by name or email..."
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
                    aria-label="Clear user search"
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-3">
              <Select
                id="platform-users-org-select"
                label="Organization"
                aria-label="Filter by organization"
                value={organizationId}
                loading={orgOptionsQuery.isLoading}
                onChange={(val) => {
                  setOrganizationId(val);
                  setPage(1);
                }}
                options={organizationOptions}
              />
            </div>

            <div className="lg:col-span-3">
              <Select
                id="platform-users-role-select"
                label="Role"
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(val) => {
                  setRoleFilter(val as SystemRole | '');
                  setPage(1);
                }}
                options={ROLE_OPTIONS}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                id="platform-users-sort-select"
                label="Sort order"
                aria-label="Sort platform users"
                value={sortOrder}
                onChange={(val) => {
                  setSortOrder(val as 'asc' | 'desc');
                  setPage(1);
                }}
                options={USER_SORT_OPTIONS}
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted">
            <div className="flex flex-wrap items-center gap-3">
              <span className="tabular-nums">
                {meta.total === 0
                  ? '0 accounts found'
                  : `Showing ${formatCount(startIndex)}–${formatCount(endIndex)} of ${formatCount(meta.total)} accounts`}
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
            <span>
              Read-only governance directory · Account creation stays inside Organization Provisioning &amp; Client Admin portals.
            </span>
          </div>
        </CardContent>
      </Card>

      {!usersQuery.isLoading && !usersQuery.isFetching && items.length === 0 ? (
        <EmptyState
          title="No matching users"
          description={
            hasActiveFilters
              ? 'No user accounts match the selected organization, role, or search filters.'
              : 'No registered user accounts are available in the platform directory.'
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" onClick={handleClearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          isLoading={usersQuery.isLoading}
          isFetching={usersQuery.isFetching}
          pagination={{
            page: meta.page,
            limit: meta.limit,
            total: meta.total,
            onPageChange: (nextPage) => setPage(nextPage),
          }}
        />
      )}
    </div>
  );
}
