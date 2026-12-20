'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Globe,
  RefreshCw,
  Users,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, type SelectOption } from '@/components/ui/select';
import {
  AnalyticsSectionSkeleton,
  PlatformAnalyticsSkeleton,
} from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import {
  AnalyticsFiltersBar,
  DEFAULT_ANALYTICS_FILTERS,
} from '@/features/analytics/analytics-filters';
import { validateAnalyticsFilterRange } from '@/features/analytics/analytics-helpers';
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
import { intelligenceService } from '@/services/intelligence.service';
import { operationsService } from '@/services/operations.service';
import AnalyticsLoading from './loading';

const VALID_OPS_TABS: readonly AnalyticsTabKey[] = [
  'overview',
  'attendance',
  'visits',
  'assignments',
  'workforce',
  'customers',
];

function AnalyticsWorkspace() {
  const { user, isLoading: authLoading } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;

  const urlTab = searchParams.get('tab') as AnalyticsTabKey | null;
  const initialTab: AnalyticsTabKey =
    urlTab && VALID_OPS_TABS.includes(urlTab) && urlTab !== 'platform'
      ? urlTab
      : 'overview';

  const [selectedTab, setSelectedTab] = React.useState<AnalyticsTabKey>(initialTab);
  const activeTab: AnalyticsTabKey = isSuperAdmin ? 'platform' : selectedTab;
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

  const rangeValidation = React.useMemo(
    () => validateAnalyticsFilterRange(filters),
    [filters],
  );
  const filtersValid = rangeValidation.valid;

  const filterOptionsQuery = useQuery({
    queryKey: [
      'analytics',
      'filters',
      user?.id,
      user?.role,
      user?.organizationId,
      filters.teamId,
    ],
    queryFn: () => analyticsService.getFilterOptions(filters),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const platformOrgsQuery = useQuery({
    queryKey: ['platform', 'organizations', 'analytics-filter', user?.id],
    queryFn: () => operationsService.getPlatformOrganizations({ page: 1, limit: 100 }),
    enabled: Boolean(user) && isSuperAdmin,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'executive-overview', user?.id, user?.role, user?.organizationId, filters],
    queryFn: () => analyticsService.getExecutiveOverview(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'overview',
  });

  const activityQuery = useQuery({
    queryKey: ['analytics', 'activity', user?.id, user?.role, user?.organizationId],
    queryFn: () => analyticsService.getRecentActivity(),
    enabled: Boolean(user) && !isSuperAdmin && activeTab === 'overview',
  });

  const attendanceQuery = useQuery({
    queryKey: ['analytics', 'attendance', user?.id, user?.role, user?.organizationId, filters],
    queryFn: () => analyticsService.getAttendanceAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'attendance',
  });

  const visitsQuery = useQuery({
    queryKey: ['analytics', 'visits', user?.id, user?.role, user?.organizationId, filters],
    queryFn: () => analyticsService.getVisitAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'visits',
  });

  const assignmentsQuery = useQuery({
    queryKey: ['analytics', 'assignments', user?.id, user?.role, user?.organizationId, filters],
    queryFn: () => analyticsService.getAssignmentAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'assignments',
  });

  const workforceQuery = useQuery({
    queryKey: ['analytics', 'workforce', user?.id, user?.role, user?.organizationId, filters],
    queryFn: () => analyticsService.getWorkforcePerformance(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'workforce',
  });

  const customersQuery = useQuery({
    queryKey: ['analytics', 'customers', user?.id, user?.role, user?.organizationId, filters],
    queryFn: () => analyticsService.getCustomerAnalytics(filters),
    enabled: Boolean(user) && !isSuperAdmin && filtersValid && activeTab === 'customers',
  });

  const platformQuery = useQuery({
    queryKey: ['analytics', 'platform', user?.id, user?.role, filters.organizationId, filters.preset, filters.startDate, filters.endDate],
    queryFn: () => analyticsService.getPlatformAnalytics(filters),
    enabled: Boolean(user) && isSuperAdmin && filtersValid && activeTab === 'platform',
  });

  const aiAdminQuery = useQuery({
    queryKey: ['analytics', 'platform-ai-admin', user?.id, filters.organizationId],
    queryFn: () =>
      intelligenceService.getAdminOverview({
        ...(filters.organizationId ? { organizationId: filters.organizationId } : {}),
        days: 30,
      }),
    enabled: Boolean(user) && isSuperAdmin && activeTab === 'platform',
  });

  const handleRefreshActive = () => {
    if (activeTab === 'platform') {
      void platformQuery.refetch();
      void aiAdminQuery.refetch();
      return;
    }
    if (activeTab === 'overview') {
      void overviewQuery.refetch();
      void activityQuery.refetch();
      return;
    }
    if (activeTab === 'attendance') void attendanceQuery.refetch();
    else if (activeTab === 'visits') void visitsQuery.refetch();
    else if (activeTab === 'assignments') void assignmentsQuery.refetch();
    else if (activeTab === 'workforce') void workforceQuery.refetch();
    else if (activeTab === 'customers') void customersQuery.refetch();
  };

  const isRefreshingActive =
    (activeTab === 'platform' && platformQuery.isFetching) ||
    (activeTab === 'overview' && overviewQuery.isFetching) ||
    (activeTab === 'attendance' && attendanceQuery.isFetching) ||
    (activeTab === 'visits' && visitsQuery.isFetching) ||
    (activeTab === 'assignments' && assignmentsQuery.isFetching) ||
    (activeTab === 'workforce' && workforceQuery.isFetching) ||
    (activeTab === 'customers' && customersQuery.isFetching);

  const handleExportCsv = async () => {
    if (isSuperAdmin || isExporting) return;
    if (!rangeValidation.valid) {
      notify({
        tone: 'error',
        title: 'Invalid date range',
        description: rangeValidation.message,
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
        description: `Downloaded ${exportSection} analytics report for current filters.`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export CSV report',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const platformOrgOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'All Client Organizations' },
      ...(platformOrgsQuery.data?.items ?? []).map((org) => ({
        value: org.id,
        label: org.name,
      })),
    ],
    [platformOrgsQuery.data?.items],
  );

  if (authLoading) {
    return <AnalyticsLoading />;
  }

  if (!user) return null;

  const activePeriod =
    overviewQuery.data?.period ??
    attendanceQuery.data?.period ??
    visitsQuery.data?.period ??
    assignmentsQuery.data?.period ??
    workforceQuery.data?.period ??
    customersQuery.data?.period ??
    platformQuery.data?.period;

  const activeTimezone =
    activePeriod?.timezone ??
    (isSuperAdmin ? 'UTC' : user.organization?.timezone ?? 'UTC');

  const activeTimezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC' = isSuperAdmin
    ? 'PLATFORM_UTC'
    : 'ORGANIZATION';

  const periodLabel = activePeriod
    ? `${activePeriod.startDate} → ${activePeriod.endDate}`
    : undefined;

  const prevPeriodLabel = overviewQuery.data?.period
    ? `${overviewQuery.data.period.prevStartDate} → ${overviewQuery.data.period.prevEndDate}`
    : undefined;

  const renderTabBody = () => {
    if (!rangeValidation.valid) {
      return (
        <ErrorState
          title="Invalid custom date range"
          description={rangeValidation.message}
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
            activityError={activityQuery.isError}
            onRetryActivity={() => void activityQuery.refetch()}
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
          return <AnalyticsSectionSkeleton kpiCount={4} charts={3} hasTable />;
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
          <CustomersAnalyticsTab data={customersQuery.data} isTeamLeader={isTeamLeader} />
        ) : null;

      case 'platform':
        if (platformQuery.isLoading && !platformQuery.data) {
          return <PlatformAnalyticsSkeleton />;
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
        return platformQuery.data ? (
          <PlatformAnalyticsTab
            data={platformQuery.data}
            aiAdmin={aiAdminQuery.data}
            aiAdminLoading={aiAdminQuery.isLoading}
            aiAdminError={aiAdminQuery.isError}
            onRetryAiAdmin={() => void aiAdminQuery.refetch()}
          />
        ) : null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {isSuperAdmin ? 'Platform Governance Analytics' : 'Operational Analytics & Reporting'}
            </h1>
            <Badge variant="outline" className="text-xs">
              {isSuperAdmin
                ? 'Platform UTC Governance'
                : isTeamLeader
                  ? 'Team Scope'
                  : 'Organization Scope'}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            {isSuperAdmin
              ? 'Platform-wide organization growth, tenant structural scale, and authorized AI infrastructure quota health.'
              : isTeamLeader
                ? 'Team-scoped Field Agent attendance, visit verification, assignment execution, and customer activity.'
                : 'Organization-wide Field Agent attendance, visit verification, assignments, workforce, and customer engagement.'}
          </p>
        </div>
      </div>

      {/* Filters */}
      {isSuperAdmin ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--tm-shadow-sm)]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Scope: Platform UTC governance metrics</span>
            {periodLabel ? (
              <Badge variant="neutral" className="font-mono text-[11px]">
                {periodLabel}
              </Badge>
            ) : null}
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="min-w-[220px] flex-1 sm:flex-none">
              <Select
                id="platform-analytics-org-select"
                aria-label="Filter platform analytics by organization"
                options={platformOrgOptions}
                value={filters.organizationId}
                onChange={(val) => setFilters({ ...filters, organizationId: val })}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRefreshActive}
              isLoading={isRefreshingActive}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>
      ) : (
        <AnalyticsFiltersBar
          role={user.role}
          filters={filters}
          options={filterOptionsQuery.data}
          timezone={activeTimezone}
          timezoneScope={activeTimezoneScope}
          periodLabel={periodLabel}
          prevPeriodLabel={prevPeriodLabel}
          isRefreshing={isRefreshingActive}
          isExporting={isExporting}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_ANALYTICS_FILTERS)}
          onRefresh={handleRefreshActive}
          onExportCsv={() => void handleExportCsv()}
        />
      )}

      {/* Horizontal Scrollable Accessible Tab Strip */}
      <div
        role="tablist"
        aria-label="Analytics sections"
        className="flex flex-nowrap gap-1.5 overflow-x-auto border-b border-border pb-2"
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
                setSelectedTab(tab.key);
                if (!isSuperAdmin && typeof window !== 'undefined') {
                  const nextUrl = tab.key === 'overview' ? '/analytics' : `/analytics?tab=${tab.key}`;
                  router.replace(nextUrl, { scroll: false });
                  window.dispatchEvent(
                    new CustomEvent('tm:hashchange', { detail: { hash: '' } }),
                  );
                }
              }}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-muted hover:bg-primary-tint/60 hover:text-primary',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {renderTabBody()}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <React.Suspense fallback={<AnalyticsLoading />}>
      <AnalyticsWorkspace />
    </React.Suspense>
  );
}
