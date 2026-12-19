'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, MapPin, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DetailDrawerSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { SiteMapPreview } from '@/components/maps/site-map-preview';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type CustomerRecord, operationsService } from '@/services/operations.service';

const EMPTY_FORM = {
  name: '',
  companyName: '',
  email: '',
  phone: '',
  addressLine1: '',
  city: '',
  state: '',
  latitude: '',
  longitude: '',
  geofenceRadiusM: '150',
  notes: '',
};

export default function CustomersPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;

  const [search, setSearch] = React.useState('');
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState(EMPTY_FORM);

  const customersQuery = useQuery({
    queryKey: ['customers', user?.organizationId, search],
    queryFn: () => operationsService.getCustomers(search.trim() || undefined),
    enabled: Boolean(user),
  });

  const detailQuery = useQuery({
    queryKey: ['customer-detail', selectedId],
    queryFn: () => operationsService.getCustomer(selectedId!),
    enabled: Boolean(selectedId),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        companyName: form.companyName || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        addressLine1: form.addressLine1 || undefined,
        city: form.city || undefined,
        state: form.state || undefined,
        latitude: form.latitude ? Number(form.latitude) : undefined,
        longitude: form.longitude ? Number(form.longitude) : undefined,
        geofenceRadiusM: Number(form.geofenceRadiusM || 150),
        notes: form.notes || undefined,
      };
      return editingId
        ? operationsService.updateCustomer(editingId, payload)
        : operationsService.createCustomer(payload);
    },
    onSuccess: () => {
      notify({
        tone: 'success',
        title: editingId ? 'Customer updated' : 'Customer created',
      });
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save customer',
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: operationsService.archiveCustomer,
    onSuccess: () => {
      notify({ tone: 'success', title: 'Customer archived' });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Archive failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to archive customer',
      });
    },
  });

  if (customersQuery.isError) {
    const message =
      customersQuery.error instanceof ApiClientError
        ? customersQuery.error.message
        : 'Unable to load customers.';
    return <ErrorState description={message} onRetry={() => void customersQuery.refetch()} />;
  }

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (row: CustomerRecord) => {
    setEditingId(row.id);
    setForm({
      name: row.name,
      companyName: row.companyName ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
      addressLine1: row.addressLine1 ?? '',
      city: row.city ?? '',
      state: row.state ?? '',
      latitude: row.latitude !== null && row.latitude !== undefined ? String(row.latitude) : '',
      longitude:
        row.longitude !== null && row.longitude !== undefined ? String(row.longitude) : '',
      geofenceRadiusM: String(row.geofenceRadiusM ?? 150),
      notes: row.notes ?? '',
    });
    setFormOpen(true);
  };

  const columns: DataTableColumn<CustomerRecord>[] = [
    {
      key: 'name',
      header: 'Customer / Site',
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <p className="font-semibold text-foreground">{row.name}</p>
            <p className="text-xs text-muted">{row.companyName || row.email || 'Site account'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location & Geofence',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-foreground">
            {[row.addressLine1, row.city, row.state].filter(Boolean).join(', ') || 'No address'}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {row.latitude !== null && row.latitude !== undefined
              ? `${row.latitude.toFixed(4)}, ${row.longitude?.toFixed(4)} • ${row.geofenceRadiusM}m radius`
              : `Geofence: ${row.geofenceRadiusM}m (no coordinates)`}
          </p>
        </div>
      ),
    },
    {
      key: 'activity',
      header: 'Operations',
      render: (row) => (
        <div className="flex gap-1.5">
          <Badge variant="outline">{row._count?.assignments ?? 0} tasks</Badge>
          <Badge variant="secondary">{row._count?.visits ?? 0} visits</Badge>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setSelectedId(row.id)}>
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openEdit(row)} aria-label="Edit customer">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          {isOrgAdmin ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => archiveMutation.mutate(row.id)}
              aria-label="Archive customer"
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Customers & Sites</h1>
          <p className="mt-1 text-sm text-muted">
            Manage geolocated property sites, customer contacts, and PostGIS geofence boundaries.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Customer Site
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search customers, companies, or cities"
          placeholder="Search customers, companies, or cities..."
          className="pl-9"
        />
      </div>

      <DataTable
        columns={columns}
        data={customersQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={customersQuery.isLoading}
        isFetching={customersQuery.isFetching}
        emptyTitle="No customers added yet"
        emptyDescription="Add your first customer site with GPS coordinates and geofence radius."
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Customer Site' : 'Add Customer Site'}
        description="Coordinates are persisted as PostGIS geography(Point, 4326) for visit verification."
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="custName">Customer / Site Name</Label>
            <Input
              id="custName"
              required
              placeholder="Skyline Residences Phase II"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="compName">Company Name</Label>
              <Input
                id="compName"
                value={form.companyName}
                onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="custPhone">Phone</Label>
              <Input
                id="custPhone"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="custAddr">Address</Label>
              <Input
                id="custAddr"
                value={form.addressLine1}
                onChange={(e) => setForm((p) => ({ ...p, addressLine1: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="custCity">City</Label>
              <Input
                id="custCity"
                value={form.city}
                onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="custLat">Latitude</Label>
              <Input
                id="custLat"
                type="number"
                step="any"
                placeholder="19.0653"
                value={form.latitude}
                onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="custLng">Longitude</Label>
              <Input
                id="custLng"
                type="number"
                step="any"
                placeholder="72.8681"
                value={form.longitude}
                onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="custRadius">Geofence (m)</Label>
              <Input
                id="custRadius"
                type="number"
                min={25}
                max={5000}
                value={form.geofenceRadiusM}
                onChange={(e) => setForm((p) => ({ ...p, geofenceRadiusM: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={saveMutation.isPending}>
              {editingId ? 'Save Changes' : 'Create Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        variant="drawer"
        title={detailQuery.data?.name ?? 'Customer Details'}
        description={detailQuery.data?.companyName ?? 'Geolocation & operational history'}
      >
        {detailQuery.isLoading ? (
          <DetailDrawerSkeleton showMap sections={2} />
        ) : detailQuery.data ? (
          <div className="space-y-5">
            {detailQuery.data.latitude !== null &&
            detailQuery.data.latitude !== undefined &&
            detailQuery.data.longitude !== null &&
            detailQuery.data.longitude !== undefined ? (
              <SiteMapPreview
                latitude={detailQuery.data.latitude}
                longitude={detailQuery.data.longitude}
                label={detailQuery.data.name}
                geofenceRadiusM={detailQuery.data.geofenceRadiusM}
              />
            ) : (
              <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted">
                <MapPin className="mb-1 h-4 w-4" />
                No coordinates configured for this customer yet. Edit to add latitude & longitude.
              </div>
            )}

            <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
              <p className="font-semibold uppercase tracking-wider text-muted">Recent Assignments</p>
              {detailQuery.data.assignments.length === 0 ? (
                <p className="text-muted">No assignments linked to this customer.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detailQuery.data.assignments.map((a) => (
                    <li key={a.id} className="flex items-center justify-between">
                      <span className="font-medium text-foreground">{a.title}</span>
                      <Badge variant="outline">{a.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
              <p className="font-semibold uppercase tracking-wider text-muted">Visit History</p>
              {detailQuery.data.visits.length === 0 ? (
                <p className="text-muted">No visits recorded for this customer yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detailQuery.data.visits.map((v) => (
                    <li key={v.id} className="flex items-center justify-between">
                      <span>
                        {v.agent.firstName} {v.agent.lastName}
                      </span>
                      <Badge variant={v.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>
                        {v.verificationStatus}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
