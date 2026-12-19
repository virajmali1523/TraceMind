'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import {
  operationsService,
  type PlatformOrganizationRecord,
} from '@/services/operations.service';

export default function PlatformOrganizationsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    organizationName: '',
    industry: 'Real Estate Sales',
    timezone: 'Asia/Kolkata',
    adminFirstName: '',
    adminLastName: '',
    adminEmail: '',
    adminPassword: '',
  });

  const orgsQuery = useQuery({
    queryKey: ['platform', 'organizations', search],
    queryFn: () => operationsService.getPlatformOrganizations(search.trim() || undefined),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      operationsService.updateOrganizationStatus(id, isActive),
    onSuccess: (updated) => {
      notify({
        tone: 'success',
        title: updated.isActive ? 'Organization activated' : 'Organization suspended',
      });
      void queryClient.invalidateQueries({ queryKey: ['platform', 'organizations'] });
      void queryClient.invalidateQueries({ queryKey: ['platform', 'hierarchy'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to update organization',
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: operationsService.createPlatformOrganization,
    onSuccess: () => {
      notify({
        tone: 'success',
        title: 'Organization provisioned',
        description: 'Client workspace and initial Organization Admin are ready.',
      });
      setCreateOpen(false);
      setForm({
        organizationName: '',
        industry: 'Real Estate Sales',
        timezone: 'Asia/Kolkata',
        adminFirstName: '',
        adminLastName: '',
        adminEmail: '',
        adminPassword: '',
      });
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Provisioning failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to create organization',
      });
    },
  });

  if (orgsQuery.isError) {
    const message =
      orgsQuery.error instanceof ApiClientError
        ? orgsQuery.error.message
        : 'Unable to load client organizations.';
    return <ErrorState description={message} onRetry={() => void orgsQuery.refetch()} />;
  }

  const columns: DataTableColumn<PlatformOrganizationRecord>[] = [
    {
      key: 'name',
      header: 'Organization',
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <p className="font-semibold text-foreground">{row.name}</p>
            <p className="text-xs text-muted">
              {row.industry} • {row.slug}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'counts',
      header: 'Scale',
      render: (row) => (
        <span className="text-xs text-muted">
          {row._count.users} users • {row._count.teams} teams • {row._count.visits} visits
        </span>
      ),
    },
    {
      key: 'tier',
      header: 'Tier',
      render: (row) => <Badge variant="outline">{row.subscriptionTier}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.isActive ? 'success' : 'danger'}>
          {row.isActive ? 'ACTIVE' : 'SUSPENDED'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Governance',
      render: (row) => (
        <Button
          size="sm"
          variant={row.isActive ? 'outline' : 'success'}
          isLoading={statusMutation.isPending}
          onClick={() => statusMutation.mutate({ id: row.id, isActive: !row.isActive })}
        >
          {row.isActive ? 'Suspend' : 'Activate'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">
            Client Organizations
          </h1>
          <p className="mt-1 text-sm text-muted">
            Super Admin control plane for onboarding, activating, and suspending client tenants.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Provision Organization
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search organizations"
          placeholder="Search organizations..."
          className="pl-9"
        />
      </div>

      <DataTable
        columns={columns}
        data={orgsQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={orgsQuery.isLoading}
        isFetching={orgsQuery.isFetching}
        emptyTitle="No client organizations"
        emptyDescription="Provision your first client organization to begin."
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision Client Organization"
        description="Creates an isolated tenant organization and its initial Organization Admin."
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(form);
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="orgName">Organization Name</Label>
            <Input
              id="orgName"
              required
              value={form.organizationName}
              onChange={(e) => setForm((p) => ({ ...p, organizationName: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="industry">Industry</Label>
              <Input
                id="industry"
                required
                value={form.industry}
                onChange={(e) => setForm((p) => ({ ...p, industry: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tz">Timezone</Label>
              <Input
                id="tz"
                required
                value={form.timezone}
                onChange={(e) => setForm((p) => ({ ...p, timezone: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="admFirst">Admin First Name</Label>
              <Input
                id="admFirst"
                required
                value={form.adminFirstName}
                onChange={(e) => setForm((p) => ({ ...p, adminFirstName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="admLast">Admin Last Name</Label>
              <Input
                id="admLast"
                required
                value={form.adminLastName}
                onChange={(e) => setForm((p) => ({ ...p, adminLastName: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="admEmail">Admin Email</Label>
            <Input
              id="admEmail"
              type="email"
              required
              value={form.adminEmail}
              onChange={(e) => setForm((p) => ({ ...p, adminEmail: e.target.value }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="admPass">Admin Password</Label>
            <Input
              id="admPass"
              type="password"
              required
              placeholder="Min 10 chars, upper, lower, number"
              value={form.adminPassword}
              onChange={(e) => setForm((p) => ({ ...p, adminPassword: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Create Organization
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
