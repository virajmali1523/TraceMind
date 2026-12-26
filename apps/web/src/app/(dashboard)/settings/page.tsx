'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  Cpu,
  History,
  KeyRound,
  Search,
  UserCheck,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { SettingsSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { AIAdminPanel } from '@/features/intelligence/ai-admin-panel';
import { NotificationCenterSection } from '@/features/settings/notification-center-section';
import { OrganizationSettingsSection } from '@/features/settings/organization-settings-section';
import {
  AccountSecuritySection,
  MyProfileSection,
} from '@/features/settings/profile-security-section';
import {
  formatAuditIpAddress,
  getSettingsNavItemsForRole,
  resolveActiveSettingsTab,
  type SettingsTabId,
} from '@/features/settings/settings-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type AuditLogRecord, operationsService } from '@/services/operations.service';

const TAB_ICONS: Record<SettingsTabId, React.ComponentType<{ className?: string }>> = {
  profile: UserCheck,
  security: KeyRound,
  notifications: Bell,
  organization: Building2,
  ai: Cpu,
  audit: History,
};

function SettingsPageInner() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [auditSearch, setAuditSearch] = React.useState('');

  const role = user?.role ?? SystemRole.TEAM_LEADER;
  const navItems = React.useMemo(() => getSettingsNavItemsForRole(role), [role]);
  const activeTab = resolveActiveSettingsTab(searchParams.get('tab'), role);

  const switchTab = (tab: SettingsTabId) => {
    router.replace(`/settings?tab=${tab}`);
  };

  const canViewAudit =
    role === SystemRole.ORGANIZATION_ADMIN || role === SystemRole.SUPER_ADMIN;

  const auditQuery = useQuery({
    queryKey: ['audit', user?.organizationId, auditSearch],
    queryFn: () => operationsService.getAuditLogs(auditSearch.trim() || undefined),
    enabled: Boolean(user) && canViewAudit && activeTab === 'audit',
  });

  if (authLoading || !user) {
    return <SettingsSkeleton isAdmin={role !== SystemRole.TEAM_LEADER} />;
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
      render: (row) => (
        <span className="font-mono text-xs text-muted">{formatAuditIpAddress(row.ipAddress)}</span>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-muted">{new Date(row.createdAt).toLocaleString()}</span>
      ),
    },
  ];

  const personalItems = navItems.filter((i) => i.group === 'personal');
  const workspaceItems = navItems.filter((i) => i.group === 'workspace');
  const activeMeta = navItems.find((i) => i.id === activeTab);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Settings & Notifications
        </h1>
        <p className="mt-1 text-sm text-muted">
          {activeMeta?.description ??
            'Manage your personal profile, account security, notifications, and workspace configuration.'}
        </p>
      </div>

      {/* Mobile & Tablet Horizontal Navigation */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex gap-1.5 overflow-x-auto rounded-xl border border-border bg-surface p-1.5 lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = TAB_ICONS[item.id];
          const selected = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => switchTab(item.id)}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                selected
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-muted hover:bg-surface-subtle hover:text-foreground'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Desktop Sidebar + Content */}
      <div className="grid gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
        <aside
          aria-label="Settings navigation"
          className="hidden space-y-4 rounded-xl border border-border bg-surface p-3 lg:block"
        >
          <div className="space-y-1">
            <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              Personal
            </p>
            {personalItems.map((item) => {
              const Icon = TAB_ICONS[item.id];
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={selected ? 'page' : undefined}
                  className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? 'bg-primary-tint text-primary'
                      : 'text-foreground hover:bg-surface-subtle'
                  }`}
                  data-testid={`settings-nav-${item.id}`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {workspaceItems.length > 0 ? (
            <div className="space-y-1 border-t border-border pt-3">
              <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                {role === SystemRole.SUPER_ADMIN ? 'Platform' : 'Organization'}
              </p>
              {workspaceItems.map((item) => {
                const Icon = TAB_ICONS[item.id];
                const selected = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    aria-current={selected ? 'page' : undefined}
                    className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? 'bg-primary-tint text-primary'
                        : 'text-foreground hover:bg-surface-subtle'
                    }`}
                    data-testid={`settings-nav-${item.id}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </aside>

        <div className="min-w-0 space-y-6">
          {activeTab === 'profile' ? <MyProfileSection /> : null}
          {activeTab === 'security' ? <AccountSecuritySection /> : null}
          {activeTab === 'notifications' ? <NotificationCenterSection /> : null}
          {activeTab === 'organization' && role === SystemRole.ORGANIZATION_ADMIN ? (
            <OrganizationSettingsSection />
          ) : null}
          {activeTab === 'ai' && canViewAudit ? <AIAdminPanel /> : null}
          {activeTab === 'audit' && canViewAudit ? (
            auditQuery.isError ? (
              <ErrorState
                description={
                  auditQuery.error instanceof ApiClientError
                    ? auditQuery.error.message
                    : 'Unable to load audit logs.'
                }
                onRetry={() => void auditQuery.refetch()}
              />
            ) : (
              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle>Audit Trail</CardTitle>
                    <CardDescription>
                      Immutable audit events scoped to your authorized workspace.
                    </CardDescription>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search
                      className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      className="min-h-9 pl-9"
                      placeholder="Filter audit actions..."
                      aria-label="Filter audit trail events"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  <DataTable
                    columns={auditColumns}
                    data={auditQuery.data?.items ?? []}
                    rowKey={(row) => row.id}
                    isLoading={auditQuery.isLoading}
                    emptyTitle="No audit events match this filter"
                    emptyDescription="Authentication and administrative actions will appear here automatically."
                  />
                </CardContent>
              </Card>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <React.Suspense fallback={<SettingsSkeleton isAdmin />}>
      <SettingsPageInner />
    </React.Suspense>
  );
}
