'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { ApiClientError } from '@/lib/api-client';
import { operationsService, type WorkforceUserRecord } from '@/services/operations.service';

export default function PlatformUsersPage() {
  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<SystemRole | ''>('');

  const usersQuery = useQuery({
    queryKey: ['platform', 'users', search, roleFilter],
    queryFn: () =>
      operationsService.getPlatformUsers({
        search: search.trim() || undefined,
        role: roleFilter || undefined,
      }),
  });

  if (usersQuery.isError) {
    const message =
      usersQuery.error instanceof ApiClientError
        ? usersQuery.error.message
        : 'Unable to load platform users.';
    return <ErrorState description={message} onRetry={() => void usersQuery.refetch()} />;
  }

  const columns: DataTableColumn<WorkforceUserRecord>[] = [
    {
      key: 'user',
      header: 'User',
      render: (row) => (
        <div>
          <p className="font-semibold text-foreground">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-muted">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'org',
      header: 'Organization',
      render: (row) =>
        row.organization ? (
          <span className="text-xs font-medium text-foreground">{row.organization.name}</span>
        ) : (
          <Badge variant="default">Platform Owner</Badge>
        ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <Badge variant="secondary">
          {row.role.systemRole === SystemRole.FIELD_AGENT
            ? 'FIELD EMPLOYEE (Mobile)'
            : row.role.systemRole.replaceAll('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === 'ACTIVE' ? 'success' : 'danger'}>{row.status}</Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">
          Global User Directory
        </h1>
        <p className="mt-1 text-sm text-muted">
          Cross-organization directory of Super Admins, Organization Admins, Team Leaders, and
          Mobile Field Employees.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search users across all organizations"
            placeholder="Search across all organizations..."
            className="pl-9"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as SystemRole | '')}
          className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
          aria-label="Filter by role"
        >
          <option value="">All Roles</option>
          <option value={SystemRole.SUPER_ADMIN}>Super Admins</option>
          <option value={SystemRole.ORGANIZATION_ADMIN}>Organization Admins</option>
          <option value={SystemRole.TEAM_LEADER}>Team Leaders</option>
          <option value={SystemRole.FIELD_AGENT}>Field Employees</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        data={usersQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={usersQuery.isLoading}
        isFetching={usersQuery.isFetching}
        emptyTitle="No matching users"
        emptyDescription="Try clearing filters or search keywords."
      />
    </div>
  );
}
