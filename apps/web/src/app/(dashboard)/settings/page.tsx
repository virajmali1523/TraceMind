'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Search, ShieldCheck } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { AIAdminPanel } from '@/features/intelligence/ai-admin-panel';
import { useAuth } from '@/providers/auth-provider';
import { type AuditLogRecord, operationsService } from '@/services/operations.service';

interface OrgSettingsFormState {
  name: string;
  industry: string;
  timezone: string;
  workdayStartHour: number;
  workdayEndHour: number;
  defaultGeofenceM: number;
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;

  const [auditSearch, setAuditSearch] = React.useState('');
  const [draft, setDraft] = React.useState<Partial<OrgSettingsFormState>>({});

  const orgQuery = useQuery({
    queryKey: ['organizations', 'current', user?.organizationId],
    queryFn: () => operationsService.getCurrentOrganization(),
    enabled: Boolean(user) && isOrgAdmin,
  });

  const orgForm: OrgSettingsFormState = {
    name: draft.name ?? orgQuery.data?.name ?? '',
    industry: draft.industry ?? orgQuery.data?.industry ?? '',
    timezone: draft.timezone ?? orgQuery.data?.timezone ?? '',
    workdayStartHour: draft.workdayStartHour ?? orgQuery.data?.workdayStartHour ?? 9,
    workdayEndHour: draft.workdayEndHour ?? orgQuery.data?.workdayEndHour ?? 18,
    defaultGeofenceM: draft.defaultGeofenceM ?? orgQuery.data?.defaultGeofenceM ?? 150,
  };

  const auditQuery = useQuery({
    queryKey: ['audit', user?.organizationId, auditSearch],
    queryFn: () => operationsService.getAuditLogs(auditSearch.trim() || undefined),
    enabled: Boolean(user),
  });

  const saveMutation = useMutation({
    mutationFn: () => operationsService.updateCurrentOrganization(orgForm),
    onSuccess: () => {
      notify({
        tone: 'success',
        title: 'Settings saved',
        description: 'Organization operational defaults have been updated.',
      });
      setDraft({});
      void queryClient.invalidateQueries({ queryKey: ['organizations', 'current'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save settings',
      });
    },
  });

  if (isOrgAdmin && orgQuery.isLoading && !orgQuery.data) {
    return <SettingsSkeleton isAdmin />;
  }

  if (auditQuery.isError) {
    const message =
      auditQuery.error instanceof ApiClientError
        ? auditQuery.error.message
        : 'Unable to load audit logs.';
    return <ErrorState description={message} onRetry={() => void auditQuery.refetch()} />;
  }

  const auditColumns: DataTableColumn<AuditLogRecord>[] = [
    {
      key: 'action',
      header: 'Event',
      render: (row) => (
        <div>
          <Badge variant="outline">{row.action}</Badge>
          <p className="mt-1 text-xs text-muted">{row.resourceType}</p>
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (row) =>
        row.actor ? (
          <div>
            <p className="text-xs font-medium text-foreground">
              {row.actor.firstName} {row.actor.lastName}
            </p>
            <p className="text-[11px] text-muted">{row.actor.email}</p>
          </div>
        ) : (
          <span className="text-xs text-muted">System</span>
        ),
    },
    {
      key: 'ip',
      header: 'IP Address',
      render: (row) => <span className="text-xs text-muted">{row.ipAddress || '—'}</span>,
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-muted">{new Date(row.createdAt).toLocaleString()}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">
          {isOrgAdmin ? 'Organization Settings & Audit Logs' : 'Platform Security & Audit Logs'}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {isOrgAdmin
            ? 'Configure organization profile, workday hours, default geofence tolerances, and inspect audit trails.'
            : 'Inspect platform-wide authentication and governance audit events.'}
        </p>
      </div>

      {isOrgAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-secondary" />
              Organization Profile & Geofence Defaults
            </CardTitle>
            <CardDescription>
              Changes apply to your authenticated organization workspace only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="setOrgName">Organization Name</Label>
                <Input
                  id="setOrgName"
                  required
                  value={orgForm.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="setIndustry">Industry</Label>
                <Input
                  id="setIndustry"
                  required
                  value={orgForm.industry}
                  onChange={(e) => setDraft((p) => ({ ...p, industry: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="setTz">Timezone</Label>
                <Input
                  id="setTz"
                  required
                  value={orgForm.timezone}
                  onChange={(e) => setDraft((p) => ({ ...p, timezone: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="setStart">Workday Start Hour (0-23)</Label>
                <Input
                  id="setStart"
                  type="number"
                  min={0}
                  max={23}
                  value={orgForm.workdayStartHour}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, workdayStartHour: Number(e.target.value) }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="setEnd">Workday End Hour (0-23)</Label>
                <Input
                  id="setEnd"
                  type="number"
                  min={0}
                  max={23}
                  value={orgForm.workdayEndHour}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, workdayEndHour: Number(e.target.value) }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="setGeo">Default Geofence Radius (m)</Label>
                <Input
                  id="setGeo"
                  type="number"
                  min={25}
                  max={5000}
                  value={orgForm.defaultGeofenceM}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, defaultGeofenceM: Number(e.target.value) }))
                  }
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <Button type="submit" isLoading={saveMutation.isPending}>
                  <Save className="h-4 w-4" />
                  Save Organization Settings
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <AIAdminPanel />

      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-lg font-semibold text-primary">Audit Trail</h2>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
            <Input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              aria-label="Filter audit actions"
              placeholder="Filter audit actions..."
              className="pl-9"
            />
          </div>
        </div>
        <DataTable
          columns={auditColumns}
          data={auditQuery.data?.items ?? []}
          rowKey={(row) => row.id}
          isLoading={auditQuery.isLoading}
          isFetching={auditQuery.isFetching}
          emptyTitle="No audit events recorded yet"
          emptyDescription="Authentication, settings, and operational changes appear here automatically."
        />
      </div>
    </div>
  );
}
