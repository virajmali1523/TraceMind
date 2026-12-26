'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  Filter,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { VisitsPageSkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { VisitDetailDrawer } from '@/features/visits/visit-detail-drawer';
import { VisitEntityPicker, type EntityPickerOption } from '@/features/visits/visit-entity-picker';
import {
  type VisitDatePreset,
  evaluateVisitGeofence,
  formatVisitDate,
  formatVisitDuration,
  formatVisitLifecycleLabel,
  formatVisitTime,
  formatVisitVerificationLabel,
  getCustomerLocationText,
  isIncompleteCheckOut,
  resolveVisitDatePresetRange,
  validateCustomDateRange,
} from '@/features/visits/visit-helpers';
import { getInitials } from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { analyticsService } from '@/services/analytics.service';
import { type VisitRecord, operationsService } from '@/services/operations.service';
import VisitsLoading from './loading';

const PAGE_LIMIT = 20;

const DATE_PRESET_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
];

const VISIT_STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Lifecycle States' },
  { value: VisitStatus.SCHEDULED, label: 'Scheduled' },
  { value: VisitStatus.CHECKED_IN, label: 'Checked In' },
  { value: VisitStatus.CHECKED_OUT, label: 'Checked Out' },
  { value: VisitStatus.MISSED, label: 'Missed' },
  { value: VisitStatus.CANCELLED, label: 'Cancelled' },
];

const VERIFICATION_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Verification States' },
  { value: VisitVerificationStatus.PENDING, label: 'Pending Review' },
  { value: VisitVerificationStatus.VERIFIED, label: 'Verified' },
  { value: VisitVerificationStatus.FLAGGED, label: 'Flagged' },
  { value: VisitVerificationStatus.REJECTED, label: 'Rejected' },
];

const GEOFENCE_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Geofence States' },
  { value: 'WITHIN', label: 'Within Geofence' },
  { value: 'OUTSIDE', label: 'Outside Geofence' },
  { value: 'NOT_EVALUATED', label: 'Not Evaluated / No Coords' },
];

type VisitSortValue =
  | 'createdAt:desc'
  | 'createdAt:asc'
  | 'checkedInAt:desc'
  | 'checkedInAt:asc'
  | 'checkedOutAt:desc';

const SORT_OPTIONS: SelectOption[] = [
  { value: 'createdAt:desc', label: 'Recorded: Newest First' },
  { value: 'createdAt:asc', label: 'Recorded: Oldest First' },
  { value: 'checkedInAt:desc', label: 'Check-In: Latest First' },
  { value: 'checkedInAt:asc', label: 'Check-In: Earliest First' },
  { value: 'checkedOutAt:desc', label: 'Check-Out: Latest First' },
];

function VisitsWorkspace() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;
  const canLoad = Boolean(user && (isOrgAdmin || isTeamLeader));
  const orgTimezone = user?.organization?.timezone || 'UTC';

  React.useEffect(() => {
    if (!authLoading && isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  const initialPreset = (searchParams.get('datePreset') as VisitDatePreset | null) ?? '';
  const [datePreset, setDatePreset] = React.useState<VisitDatePreset>(initialPreset);
  const [startDate, setStartDate] = React.useState(searchParams.get('startDate') ?? '');
  const [endDate, setEndDate] = React.useState(searchParams.get('endDate') ?? '');
  const [searchInput, setSearchInput] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<VisitStatus | ''>('');
  const [verificationFilter, setVerificationFilter] = React.useState<VisitVerificationStatus | ''>(
    '',
  );
  const [geofenceFilter, setGeofenceFilter] = React.useState<
    'WITHIN' | 'OUTSIDE' | 'NOT_EVALUATED' | ''
  >('');
  const [teamFilter, setTeamFilter] = React.useState('');
  const [agentFilter, setAgentFilter] = React.useState('');
  const [customerFilter, setCustomerFilter] = React.useState('');
  const [incompleteOnly, setIncompleteOnly] = React.useState(false);
  const [sortOption, setSortOption] = React.useState<VisitSortValue>('createdAt:desc');
  const [page, setPage] = React.useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [selectedVisitId, setSelectedVisitId] = React.useState<string | null>(
    searchParams.get('visitId'),
  );

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const customRangeValidation = React.useMemo(
    () => validateCustomDateRange(startDate, endDate),
    [startDate, endDate],
  );

  const handlePresetChange = (nextPreset: VisitDatePreset) => {
    setDatePreset(nextPreset);
    setPage(1);
    if (!nextPreset) {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (nextPreset === 'custom') {
      if (!startDate || !endDate) {
        const range = resolveVisitDatePresetRange('last_30_days', orgTimezone);
        setStartDate(range.startDate);
        setEndDate(range.endDate);
      }
      return;
    }
    const range = resolveVisitDatePresetRange(nextPreset, orgTimezone);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const [sortBy, sortOrder] = sortOption.split(':') as [
    'createdAt' | 'checkedInAt' | 'checkedOutAt',
    'asc' | 'desc',
  ];

  // Role-scoped Teams dropdown for Organization Admin only
  const teamsQuery = useQuery({
    queryKey: ['teams', 'visits-filter', user?.id, user?.organizationId],
    queryFn: () => operationsService.getTeams(100),
    enabled: canLoad && isOrgAdmin,
  });

  // Searchable Field Agents directory (OA + TL scoped by backend)
  const agentsQuery = useQuery({
    queryKey: ['users', 'visits-filter', user?.id, user?.organizationId],
    queryFn: () =>
      operationsService.getUsers({
        page: 1,
        limit: 100,
        role: SystemRole.FIELD_AGENT,
        sortOrder: 'asc',
      }),
    enabled: canLoad,
  });

  // Searchable Customers directory (role/tenant-scoped by backend)
  const customersQuery = useQuery({
    queryKey: ['customers', 'visits-filter', user?.id, user?.organizationId],
    queryFn: () => operationsService.getCustomers({ page: 1, limit: 100 }),
    enabled: canLoad,
  });

  // KPI metrics driven directly by backend Visit Analytics endpoint
  const analyticsParams = React.useMemo(() => {
    const preset: 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'this_month' | 'last_month' | 'custom' =
      !datePreset
        ? 'last_30_days'
        : datePreset === 'custom' && (!customRangeValidation.valid || !startDate || !endDate)
          ? 'last_30_days'
          : datePreset;

    return {
      preset,
      startDate: preset === 'custom' ? startDate : '',
      endDate: preset === 'custom' ? endDate : '',
      organizationId: '',
      teamId: isOrgAdmin && teamFilter ? teamFilter : '',
      employeeId: agentFilter,
      customerId: customerFilter,
    };
  }, [
    datePreset,
    startDate,
    endDate,
    customRangeValidation.valid,
    isOrgAdmin,
    teamFilter,
    agentFilter,
    customerFilter,
  ]);

  const analyticsQuery = useQuery({
    queryKey: [
      'analytics-visits',
      user?.id,
      user?.organizationId,
      analyticsParams.preset,
      analyticsParams.startDate,
      analyticsParams.endDate,
      analyticsParams.teamId,
      analyticsParams.employeeId,
      analyticsParams.customerId,
    ],
    queryFn: () => analyticsService.getVisitAnalytics(analyticsParams),
    enabled: canLoad,
  });

  const visitsQuery = useQuery({
    queryKey: [
      'visits',
      user?.id,
      user?.organizationId,
      page,
      search,
      statusFilter,
      verificationFilter,
      geofenceFilter,
      teamFilter,
      agentFilter,
      customerFilter,
      startDate,
      endDate,
      incompleteOnly,
      sortBy,
      sortOrder,
    ],
    queryFn: () =>
      operationsService.getVisits({
        page,
        limit: PAGE_LIMIT,
        search: search || undefined,
        status: statusFilter || undefined,
        verificationStatus: verificationFilter || undefined,
        geofenceStatus: geofenceFilter || undefined,
        teamId: isOrgAdmin && teamFilter ? teamFilter : undefined,
        agentId: agentFilter || undefined,
        customerId: customerFilter || undefined,
        startDate: customRangeValidation.valid && startDate ? startDate : undefined,
        endDate: customRangeValidation.valid && endDate ? endDate : undefined,
        incompleteOnly: incompleteOnly || undefined,
        sortBy,
        sortOrder,
      }),
    enabled: canLoad && customRangeValidation.valid,
    placeholderData: (prev) => prev,
  });

  const teamOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'All Teams' },
      ...(teamsQuery.data?.items ?? []).map((t) => ({
        value: t.id,
        label: t.name,
      })),
    ],
    [teamsQuery.data?.items],
  );

  const agentOptions: EntityPickerOption[] = React.useMemo(
    () =>
      (agentsQuery.data?.items ?? []).map((a) => ({
        value: a.id,
        label: `${a.firstName} ${a.lastName}`,
        hint: [a.employeeCode, a.email].filter(Boolean).join(' · '),
      })),
    [agentsQuery.data?.items],
  );

  const customerOptions: EntityPickerOption[] = React.useMemo(
    () =>
      (customersQuery.data?.items ?? []).map((c) => ({
        value: c.id,
        label: c.name,
        hint: [c.city, c.companyName].filter(Boolean).join(' · ') || null,
      })),
    [customersQuery.data?.items],
  );

  const items = React.useMemo(
    () => visitsQuery.data?.items ?? [],
    [visitsQuery.data?.items],
  );
  const meta = visitsQuery.data?.meta;

  const selectedSummaryRow = React.useMemo(
    () => items.find((item) => item.id === selectedVisitId) ?? null,
    [items, selectedVisitId],
  );

  const activeFilterCount =
    (datePreset ? 1 : 0) +
    (search ? 1 : 0) +
    (statusFilter ? 1 : 0) +
    (verificationFilter ? 1 : 0) +
    (geofenceFilter ? 1 : 0) +
    (isOrgAdmin && teamFilter ? 1 : 0) +
    (agentFilter ? 1 : 0) +
    (customerFilter ? 1 : 0) +
    (incompleteOnly ? 1 : 0);

  const resetAllFilters = () => {
    setDatePreset('');
    setStartDate('');
    setEndDate('');
    setSearchInput('');
    setSearch('');
    setStatusFilter('');
    setVerificationFilter('');
    setGeofenceFilter('');
    setTeamFilter('');
    setAgentFilter('');
    setCustomerFilter('');
    setIncompleteOnly(false);
    setSortOption('createdAt:desc');
    setPage(1);
  };

  if (authLoading || isSuperAdmin) {
    return <VisitsLoading />;
  }

  if (!canLoad) {
    return (
      <ErrorState
        title="Visits workspace unavailable"
        description="Customer visits monitoring is restricted to Organization Administrators and Team Leaders."
      />
    );
  }

  const columns: DataTableColumn<VisitRecord>[] = [
    {
      key: 'customerAndAgent',
      header: 'Customer & Employee',
      render: (visit) => {
        const teamName = visit.agent.teamMemberships?.[0]?.team?.name;
        return (
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
              {getInitials([visit.agent.firstName, visit.agent.lastName])}
            </div>
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">{visit.customer.name}</p>
              <p className="truncate text-xs text-secondary">
                {visit.agent.firstName} {visit.agent.lastName}
                {teamName ? ` · ${teamName}` : ''}
              </p>
              <p className="truncate text-[11px] text-muted">
                {getCustomerLocationText(visit.customer)}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'lifecycle',
      header: 'Visit Lifecycle',
      render: (visit) => (
        <div className="space-y-1">
          <StatusBadge
            status={visit.status}
            label={formatVisitLifecycleLabel(visit.status)}
          />
          {isIncompleteCheckOut(visit) ? (
            <div>
              <StatusBadge status="INCOMPLETE" label="Missing Check-Out" />
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'timing',
      header: 'Timing & Duration',
      render: (visit) => {
        const tz = visit.organization?.timezone || orgTimezone;
        return (
          <div className="space-y-0.5 text-xs">
            <p className="font-medium text-foreground">
              {formatVisitDate(visit.checkedInAt || visit.scheduledAt || visit.createdAt, tz)}
            </p>
            <p className="tabular-nums text-muted">
              {visit.checkedInAt ? formatVisitTime(visit.checkedInAt, tz) : '—'}
              {' → '}
              {visit.checkedOutAt ? formatVisitTime(visit.checkedOutAt, tz) : '—'}
            </p>
            <p className="font-medium tabular-nums text-secondary">
              {formatVisitDuration(visit)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'geofence',
      header: 'Geofence',
      render: (visit) => {
        const geo = evaluateVisitGeofence(visit);
        return (
          <div className="space-y-1">
            <Badge variant={geo.badgeVariant}>{geo.label}</Badge>
            <p className="max-w-[180px] truncate text-[11px] text-muted" title={geo.detail}>
              {geo.detail}
            </p>
          </div>
        );
      },
    },
    {
      key: 'evidence',
      header: 'Evidence',
      render: (visit) => {
        const count = visit._count?.evidences ?? visit.evidences?.length ?? 0;
        return count > 0 ? (
          <Badge variant="outline" className="gap-1 tabular-nums">
            <ImageIcon className="h-3 w-3 text-primary" aria-hidden="true" />
            {count} {count === 1 ? 'file' : 'files'}
          </Badge>
        ) : (
          <span className="text-xs text-muted">None</span>
        );
      },
    },
    {
      key: 'verification',
      header: 'Verification',
      render: (visit) => (
        <div className="space-y-1">
          <StatusBadge
            status={visit.verificationStatus}
            label={formatVisitVerificationLabel(visit.verificationStatus)}
          />
          {visit.verifiedBy ? (
            <p className="truncate text-[11px] text-muted">
              By {visit.verifiedBy.firstName} {visit.verifiedBy.lastName}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right',
      render: (visit) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedVisitId(visit.id);
          }}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Details
        </Button>
      ),
    },
  ];

  const kpiMetrics = analyticsQuery.data?.metrics;
  const kpiPeriodLabel = analyticsQuery.data?.period
    ? `${analyticsQuery.data.period.startDate} → ${analyticsQuery.data.period.endDate}`
    : 'Last 30 days';

  const filterControls = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
      <div className="space-y-1 sm:col-span-2 lg:col-span-2">
        <Label htmlFor="visits-search" className="text-xs text-muted">
          Search Visits
        </Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
            aria-hidden="true"
          />
          <Input
            id="visits-search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Customer, employee name, or email..."
            className="pl-9"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="visits-date-preset" className="text-xs text-muted">
          Date Range ({orgTimezone})
        </Label>
        <Select
          id="visits-date-preset"
          aria-label={`Date Range (${orgTimezone})`}
          options={DATE_PRESET_OPTIONS}
          value={datePreset}
          onChange={(val) => handlePresetChange(val as VisitDatePreset)}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="visits-lifecycle-filter" className="text-xs text-muted">
          Visit Lifecycle
        </Label>
        <Select
          id="visits-lifecycle-filter"
          aria-label="Visit Lifecycle"
          options={VISIT_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val as VisitStatus | '');
            setPage(1);
          }}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="visits-verification-filter" className="text-xs text-muted">
          Verification Status
        </Label>
        <Select
          id="visits-verification-filter"
          aria-label="Verification Status"
          options={VERIFICATION_OPTIONS}
          value={verificationFilter}
          onChange={(val) => {
            setVerificationFilter(val as VisitVerificationStatus | '');
            setPage(1);
          }}
        />
      </div>

      {isOrgAdmin ? (
        <div className="space-y-1">
          <Label htmlFor="visits-team-filter" className="text-xs text-muted">
            Team
          </Label>
          <Select
            id="visits-team-filter"
            aria-label="Team"
            options={teamOptions}
            value={teamFilter}
            onChange={(val) => {
              setTeamFilter(val);
              setAgentFilter('');
              setPage(1);
            }}
          />
        </div>
      ) : null}

      <div className="space-y-1">
        <Label htmlFor="visits-agent-filter" className="text-xs text-muted">
          Field Employee
        </Label>
        <VisitEntityPicker
          id="visits-agent-filter"
          label="Field Employee"
          placeholder="All Employees"
          searchPlaceholder="Filter employees..."
          options={agentOptions}
          value={agentFilter}
          onChange={(val) => {
            setAgentFilter(val);
            setPage(1);
          }}
          totalAvailable={agentsQuery.data?.meta?.total}
          isLoading={agentsQuery.isLoading}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="visits-customer-filter" className="text-xs text-muted">
          Customer Site
        </Label>
        <VisitEntityPicker
          id="visits-customer-filter"
          label="Customer Site"
          placeholder="All Customers"
          searchPlaceholder="Filter customers..."
          options={customerOptions}
          value={customerFilter}
          onChange={(val) => {
            setCustomerFilter(val);
            setPage(1);
          }}
          totalAvailable={customersQuery.data?.meta?.total}
          isLoading={customersQuery.isLoading}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="visits-geofence-filter" className="text-xs text-muted">
          Geofence Outcome
        </Label>
        <Select
          id="visits-geofence-filter"
          aria-label="Geofence Outcome"
          options={GEOFENCE_OPTIONS}
          value={geofenceFilter}
          onChange={(val) => {
            setGeofenceFilter(
              val as 'WITHIN' | 'OUTSIDE' | 'NOT_EVALUATED' | '',
            );
            setPage(1);
          }}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="visits-sort-select" className="text-xs text-muted">
          Sort Order
        </Label>
        <Select
          id="visits-sort-select"
          aria-label="Sort Order"
          options={SORT_OPTIONS}
          value={sortOption}
          onChange={(val) => {
            setSortOption(val as VisitSortValue);
            setPage(1);
          }}
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Customer Visits & Evidence Verification
            </h1>
            <Badge variant="outline" className="gap-1 text-xs">
              <Users className="h-3 w-3 text-primary" aria-hidden="true" />
              {isTeamLeader ? 'Team Scope' : 'Organization Scope'}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            {isTeamLeader
              ? 'Monitor customer visits, site check-ins, evidence attachments, and verify compliance for your assigned teams.'
              : 'Review customer site visits, geofence evaluations, uploaded evidence, and compliance verifications across your organization.'}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void visitsQuery.refetch();
            void analyticsQuery.refetch();
          }}
          isLoading={visitsQuery.isFetching}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* Role-scoped KPI Summary Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiStatCard
          label="Total Visits"
          value={kpiMetrics?.totalVisits ?? null}
          icon={ClipboardCheck}
          periodLabel={kpiPeriodLabel}
          hint={
            kpiMetrics
              ? `${kpiMetrics.completedVisits} completed · ${kpiMetrics.checkedInVisits} active`
              : undefined
          }
          definition="Visits recorded in the selected analytics window within your authorized scope."
          isLoading={analyticsQuery.isLoading}
        />
        <KpiStatCard
          label="Verification Rate"
          value={kpiMetrics?.visitVerificationRate ?? null}
          suffix="%"
          icon={CheckCircle2}
          periodLabel={kpiPeriodLabel}
          hint={
            kpiMetrics
              ? `${kpiMetrics.verifiedVisits} verified · ${kpiMetrics.pendingVerification} pending`
              : undefined
          }
          definition="Share of completed/checked-in visits verified by an authorized manager."
          isLoading={analyticsQuery.isLoading}
        />
        <KpiStatCard
          label="Geofence Compliance"
          value={kpiMetrics?.geofenceComplianceRate ?? null}
          suffix="%"
          isUnavailable={Boolean(kpiMetrics && kpiMetrics.geofenceEvaluatedCount === 0)}
          icon={MapPin}
          periodLabel={kpiPeriodLabel}
          hint={
            kpiMetrics
              ? kpiMetrics.geofenceEvaluatedCount === 0
                ? `${kpiMetrics.geofenceNotEvaluatedCount} check-ins missing coordinates · not evaluated`
                : `${kpiMetrics.withinGeofenceCount} of ${kpiMetrics.geofenceEvaluatedCount} evaluated within geofence`
              : undefined
          }
          definition="Share of evaluated site check-ins recorded within the customer's configured geofence radius."
          isLoading={analyticsQuery.isLoading}
        />
        <KpiStatCard
          label="Flagged & Pending"
          value={
            kpiMetrics ? kpiMetrics.flaggedVisits + kpiMetrics.pendingVerification : null
          }
          icon={ShieldAlert}
          periodLabel={kpiPeriodLabel}
          hint={
            kpiMetrics
              ? `${kpiMetrics.flaggedVisits} flagged · ${kpiMetrics.rejectedVisits} rejected`
              : undefined
          }
          definition="Visits awaiting review or flagged for management follow-up."
          isLoading={analyticsQuery.isLoading}
        />
      </div>

      {/* Filter Toolbar (Desktop inline + Mobile Collapsible UX-013) */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </Button>
            {activeFilterCount > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={resetAllFilters}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            ) : null}
          </div>

          <div className={mobileFiltersOpen ? 'block' : 'hidden lg:block'}>
            {filterControls}

            {datePreset === 'custom' ? (
              <div className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:max-w-lg">
                <div className="space-y-1">
                  <Label htmlFor="visits-start-date" className="text-xs text-muted">
                    From Date
                  </Label>
                  <Input
                    id="visits-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="visits-end-date" className="text-xs text-muted">
                    To Date
                  </Label>
                  <Input
                    id="visits-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
            ) : null}

            {!customRangeValidation.valid ? (
              <div className="mt-3">
                <InlineErrorBanner message={customRangeValidation.message} />
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={incompleteOnly ? 'primary' : 'outline'}
                  onClick={() => {
                    setIncompleteOnly((prev) => !prev);
                    setPage(1);
                  }}
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Check-Ins Only
                </Button>
                {activeFilterCount > 0 ? (
                  <Badge variant="neutral" className="gap-1 text-xs">
                    <Filter className="h-3 w-3" aria-hidden="true" />
                    {activeFilterCount} active {activeFilterCount === 1 ? 'filter' : 'filters'}
                  </Badge>
                ) : null}
              </div>

              {activeFilterCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetAllFilters}
                  className="hidden lg:inline-flex"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Filters
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error State or Data Table */}
      {visitsQuery.isError && items.length === 0 ? (
        <ErrorState
          title="Unable to load visits"
          description={
            visitsQuery.error instanceof ApiClientError
              ? visitsQuery.error.message
              : 'An error occurred while loading customer visits.'
          }
          onRetry={() => void visitsQuery.refetch()}
        />
      ) : (
        <div className="space-y-3">
          {visitsQuery.isError ? (
            <InlineErrorBanner
              message={
                visitsQuery.error instanceof ApiClientError
                  ? visitsQuery.error.message
                  : 'Failed to refresh visits directory.'
              }
              onRetry={() => void visitsQuery.refetch()}
            />
          ) : null}

          {!visitsQuery.isLoading && !visitsQuery.isFetching && items.length === 0 ? (
            <EmptyState
              title={
                activeFilterCount > 0
                  ? 'No matching visits'
                  : 'No customer visits recorded'
              }
              description={
                activeFilterCount > 0
                  ? 'Adjust your date range, employee, customer, or geofence filters to inspect matching visits.'
                  : 'Field visits appear here once mobile field employees check in to customer sites.'
              }
              action={
                activeFilterCount > 0 ? (
                  <Button type="button" variant="outline" size="sm" onClick={resetAllFilters}>
                    Reset Filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <DataTable
              columns={columns}
              data={items}
              rowKey={(visit) => visit.id}
              isLoading={visitsQuery.isLoading}
              isFetching={visitsQuery.isFetching}
              loadingLabel="Loading visits directory"
              onRowClick={(visit) => setSelectedVisitId(visit.id)}
              emptyTitle="No customer visits recorded"
              emptyDescription="Field visits appear here once mobile field employees check in to customer sites."
            />
          )}

          {/* Server-Side Pagination Footer */}
          {meta ? (
            <div className="flex flex-col justify-between gap-2 border-t border-border pt-4 text-xs text-muted sm:flex-row sm:items-center">
              <p className="tabular-nums">
                Showing page {meta.page} of {meta.totalPages} ({meta.total.toLocaleString()}{' '}
                {meta.total === 1 ? 'visit' : 'visits'})
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={meta.page <= 1 || visitsQuery.isFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages || visitsQuery.isFetching}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Lazy Visit Detail Drawer + Review Modal */}
      <VisitDetailDrawer
        visitId={selectedVisitId}
        summaryRow={selectedSummaryRow}
        canReview={isOrgAdmin || isTeamLeader}
        onClose={() => setSelectedVisitId(null)}
      />
    </div>
  );
}

export default function VisitsPage() {
  return (
    <React.Suspense fallback={<VisitsPageSkeleton rows={8} />}>
      <VisitsWorkspace />
    </React.Suspense>
  );
}
