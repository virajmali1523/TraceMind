'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Globe,
  Users,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { AnalyticsSectionSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import {
  AnalyticsFiltersBar,
  DEFAULT_ANALYTICS_FILTERS,
} from '@/features/analytics/analytics-filters';
import { AssignmentsAnalyticsTab } from '@/features/analytics/assignments-tab';
import { AttendanceAnalyticsTab } from '@/features/analytics/attendance-tab';
import { CustomersAnalyticsTab } from '@/features/analytics/customers-tab';
import { OverviewTab } from '@/features/analytics/overview-tab';
import { PlatformAnalyticsTab } from '@/features/analytics/platform-tab';
import { VisitsAnalyticsTab } from '@/features/analytics/visits-tab';
import { WorkforceAnalyticsTab } from '@/features/analytics/workforce-tab';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import {
  analyticsService,
  type AnalyticsFilterState,
  type AnalyticsTabKey,
} from '@/services/analytics.service';
import { operationsService } from '@/services/operations.service';

export default function AnalyticsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;

  const [selectedTab, setSelectedTab] = React.useState<AnalyticsTabKey>('overview');
  const activeTab: AnalyticsTabKey = isSuperAdmin ? 'platform' : selectedTab;
  const setActiveTab = setSelectedTab;
  const [filters, setFilters] = React.useState<AnalyticsFilterState>(DEFAULT_ANALYTICS_FILTERS);
  const [isExporting, setIsExporting] = React.useState(false);

  React.useEffect(() => {
    if (isSuperAdmin) return;
    const syncActivityHash = (event?: Event) => {
      const custom = event as CustomEvent<{ hash?: string }> | undefined;
      const effectiveHash =
        typeof custom?.detail?.hash === 'string' ? custom.detail.hash : window.location.hash;
      if (effectiveHash === '#activity') {
        setSelectedTab('overview');
        window.requestAnimationFrame(() => {
          document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    };
    syncActivityHash();
    window.addEventListener('hashchange', syncActivityHash);
    window.addEventListener('tm:hashchange', syncActivityHash);
    return () => {
      window.removeEventListener('hashchange', syncActivityHash);
      window.removeEventListener('tm:hashchange', syncActivityHash);
    };
  }, [isSuperAdmin]);

  const tabs = React.useMemo(
    () =>
      isSuperAdmin
        ? [{ key: 'platform' as const, label: 'Platform Governance', icon: Globe }]
        : [
            { key: 'overview' as const, label: 'Overview', icon: BarChart3 },
            { key: 'attendance' as const, label: 'Attendance', icon: CalendarClock },
            { key: 'visits' as const, label: 'Visits', icon: ClipboardCheck },
            { key: 'assignments' as const, label: 'Assignments', icon: Briefcase },
            { key: 'workforce' as const, label: 'Workforce', icon: Users },
            { key: 'customers' as const, label: 'Customers', icon: Building2 },
          ],
    [isSuperAdmin],
  );

  const filtersValid =
    filters.preset !== 'custom' || (Boolean(filters.startDate) && Boolean(filters.endDate));

  const filterOptionsQuery = useQuery({
    queryKey: ['analytics', 'filters', user?.role, filters.organizationId, filters.teamId],
    queryFn: () => analyticsService.getFilterOptions(filters),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const platformOrgsQuery = useQuery({
    queryKey: ['platform', 'organizations', 'analytics-filter'],
    queryFn: () => operationsService.getPlatformOrganizations(),
    enabled: Boolean(user) && isSuperAdmin,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'executive-overview', filters],
    queryFn: () => analyticsService.getExecutiveOverview(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'overview',
  });

  const activityQuery = useQuery({
    queryKey: ['analytics', 'activity', user?.role, user?.organizationId],
    queryFn: () => analyticsService.getRecentActivity(),
    enabled: Boolean(user) && !isSuperAdmin && activeTab === 'overview',
  });

  const attendanceQuery = useQuery({
    queryKey: ['analytics', 'attendance', filters],
    queryFn: () => analyticsService.getAttendanceAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'attendance',
  });

  const visitsQuery = useQuery({
    queryKey: ['analytics', 'visits', filters],
    queryFn: () => analyticsService.getVisitAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'visits',
  });

  const assignmentsQuery = useQuery({
    queryKey: ['analytics', 'assignments', filters],
    queryFn: () => analyticsService.getAssignmentAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'assignments',
  });

  const workforceQuery = useQuery({
    queryKey: ['analytics', 'workforce', filters],
    queryFn: () => analyticsService.getWorkforcePerformance(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'workforce',
  });

  const customersQuery = useQuery({
    queryKey: ['analytics', 'customers', filters],
    queryFn: () => analyticsService.getCustomerAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'customers',
  });

  const platformQuery = useQuery({
    queryKey: ['analytics', 'platform', filters],
    queryFn: () => analyticsService.getPlatformAnalytics(filters),
    enabled: Boolean(user) && isSuperAdmin && filtersValid && activeTab === 'platform',
  });

  const handleExportCsv = async () => {
    if (!filtersValid) {
      notify({
        tone: 'error',
        title: 'Invalid date range',
        description: 'Select both start and end dates before exporting.',
      });
      return;
    }

    const exportSection = activeTab === 'overview' ? 'workforce' : activeTab;
    setIsExporting(true);
    try {
      await analyticsService.downloadCsvExport(exportSection, filters);
      notify({
        tone: 'success',
        title: 'CSV exported',
        description: `Downloaded ${exportSection} analytics report.`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export CSV',
      });
    } finally {
      setIsExporting(false);
    }
  };

  if (!user) return null;

  const activeTimezone =
    overviewQuery.data?.period.timezone ??
    platformQuery.data?.period.timezone ??
    user.organization?.timezone ??
    'UTC';
  const activeTimezoneScope =
    overviewQuery.data?.period.timezoneScope ??
    (isSuperAdmin && !filters.organizationId ? 'PLATFORM_UTC' : 'ORGANIZATION');

  const renderTabBody = () => {
    if (!filtersValid) {
      return (
        <ErrorState
          title="Select a custom date range"
          description="Choose both start date and end date to load analytics for your custom range."
        />
      );
    }

    switch (activeTab) {
      case 'overview':
        if (overviewQuery.isLoading && !overviewQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={8} charts={2} />;
        }
        if (overviewQuery.isError) {
          return (
            <ErrorState
              description={
                overviewQuery.error instanceof ApiClientError
                  ? overviewQuery.error.message
                  : 'Unable to load executive overview analytics.'
              }
              onRetry={() => void overviewQuery.refetch()}
            />
          );
        }
        return overviewQuery.data ? (
          <OverviewTab
            data={overviewQuery.data}
            activityEvents={activityQuery.data?.items ?? []}
            isSuperAdmin={isSuperAdmin}
          />
        ) : null;

      case 'attendance':
        if (attendanceQuery.isLoading && !attendanceQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={4} charts={2} hasTable />;
        }
        if (attendanceQuery.isError) {
          return (
            <ErrorState
              description={
                attendanceQuery.error instanceof ApiClientError
                  ? attendanceQuery.error.message
                  : 'Unable to load attendance analytics.'
              }
              onRetry={() => void attendanceQuery.refetch()}
            />
          );
        }
        return attendanceQuery.data ? (
          <AttendanceAnalyticsTab data={attendanceQuery.data} />
        ) : null;

      case 'visits':
        if (visitsQuery.isLoading && !visitsQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={4} charts={2} hasTable />;
        }
        if (visitsQuery.isError) {
          return (
            <ErrorState
              description={
                visitsQuery.error instanceof ApiClientError
                  ? visitsQuery.error.message
                  : 'Unable to load visit analytics.'
              }
              onRetry={() => void visitsQuery.refetch()}
            />
          );
        }
        return visitsQuery.data ? <VisitsAnalyticsTab data={visitsQuery.data} /> : null;

      case 'assignments':
        if (assignmentsQuery.isLoading && !assignmentsQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={4} charts={2} hasTable />;
        }
        if (assignmentsQuery.isError) {
          return (
            <ErrorState
              description={
                assignmentsQuery.error instanceof ApiClientError
                  ? assignmentsQuery.error.message
                  : 'Unable to load assignment analytics.'
              }
              onRetry={() => void assignmentsQuery.refetch()}
            />
          );
        }
        return assignmentsQuery.data ? (
          <AssignmentsAnalyticsTab data={assignmentsQuery.data} />
        ) : null;

      case 'workforce':
        if (workforceQuery.isLoading && !workforceQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={4} charts={1} hasTable />;
        }
        if (workforceQuery.isError) {
          return (
            <ErrorState
              description={
                workforceQuery.error instanceof ApiClientError
                  ? workforceQuery.error.message
                  : 'Unable to load workforce performance.'
              }
              onRetry={() => void workforceQuery.refetch()}
            />
          );
        }
        return workforceQuery.data ? (
          <WorkforceAnalyticsTab data={workforceQuery.data} />
        ) : null;

      case 'customers':
        if (customersQuery.isLoading && !customersQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={4} charts={1} hasTable />;
        }
        if (customersQuery.isError) {
          return (
            <ErrorState
              description={
                customersQuery.error instanceof ApiClientError
                  ? customersQuery.error.message
                  : 'Unable to load customer analytics.'
              }
              onRetry={() => void customersQuery.refetch()}
            />
          );
        }
        return customersQuery.data ? (
          <CustomersAnalyticsTab data={customersQuery.data} />
        ) : null;

      case 'platform':
        if (platformQuery.isLoading && !platformQuery.data) {
          return <AnalyticsSectionSkeleton kpiCount={4} charts={2} hasTable />;
        }
        if (platformQuery.isError) {
          return (
            <ErrorState
              description={
                platformQuery.error instanceof ApiClientError
                  ? platformQuery.error.message
                  : 'Unable to load platform analytics.'
              }
              onRetry={() => void platformQuery.refetch()}
            />
          );
        }
        return platformQuery.data ? <PlatformAnalyticsTab data={platformQuery.data} /> : null;
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {isSuperAdmin ? 'Platform Governance Analytics' : 'Operational Analytics & Reporting'}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {isSuperAdmin
            ? 'Platform-wide organization growth, tenant status distribution, and administrative directory scale.'
            : user.role === SystemRole.TEAM_LEADER
              ? 'Team-scoped attendance, visit verification, assignment, and employee productivity analytics.'
              : 'Organization-wide attendance, customer visit, assignment, and workforce analytics.'}
        </p>
      </div>

      {isSuperAdmin ? (
        platformOrgsQuery.data && platformOrgsQuery.data.items.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-[var(--tm-shadow-sm)]">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Scope: Platform UTC governance metrics</span>
            </div>
            <select
              aria-label="Filter platform analytics by organization"
              value={filters.organizationId}
              onChange={(e) =>
                setFilters({ ...filters, organizationId: e.target.value })
              }
              className="h-9 rounded-lg border border-border-strong bg-surface px-3 text-xs text-foreground"
            >
              <option value="">All Client Organizations</option>
              {platformOrgsQuery.data.items.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>
        ) : null
      ) : (
        <AnalyticsFiltersBar
          role={user.role}
          filters={filters}
          options={filterOptionsQuery.data}
          timezone={activeTimezone}
          timezoneScope={activeTimezoneScope}
          isExporting={isExporting}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_ANALYTICS_FILTERS)}
          onExportCsv={() => void handleExportCsv()}
        />
      )}

      <div
        role="tablist"
        aria-label="Analytics sections"
        className="flex flex-wrap gap-1.5 border-b border-border pb-2"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveTab(tab.key);
                if (typeof window !== 'undefined' && window.location.hash) {
                  window.history.replaceState(null, '', '/analytics');
                  window.dispatchEvent(new Event('tm:hashchange'));
                }
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer',
                isActive
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-muted hover:bg-primary-tint/60 hover:text-primary',
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {renderTabBody()}
    </div>
  );
}
