'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  Info,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { AttendanceStatus, SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { AttendancePageSkeleton } from '@/components/ui/skeleton-presets';
import AttendanceLoading from './loading';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { AttendanceDetailDrawer } from '@/features/attendance/attendance-detail-drawer';
import {
  type AttendanceDatePreset,
  describeAttendanceLocationSummary,
  formatAttendanceDateKey,
  formatAttendanceRoleLabel,
  formatAttendanceStatusLabel,
  formatPunchTime,
  formatShiftDurationDisplay,
  isIncompletePunchOut,
  resolveAttendanceDatePresetRange,
  resolveEmployeeTeams,
  summarizeAttendanceAnalytics,
  validateCustomDateRange,
} from '@/features/attendance/attendance-helpers';
import { MyAttendanceCard } from '@/features/dashboard/my-attendance-card';
import { getInitials } from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { analyticsService } from '@/services/analytics.service';
import { type AttendanceRecord, operationsService } from '@/services/operations.service';

const PAGE_LIMIT = 20;

const PRESET_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Statuses' },
  { value: AttendanceStatus.PRESENT, label: 'Present' },
  { value: AttendanceStatus.LATE, label: 'Late' },
  { value: AttendanceStatus.HALF_DAY, label: 'Half Day' },
  { value: AttendanceStatus.ABSENT, label: 'Absent' },
];

const ROLE_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Roles' },
  { value: SystemRole.TEAM_LEADER, label: 'Team Leaders' },
  { value: SystemRole.FIELD_AGENT, label: 'Field Agents' },
];

type AttendanceSortValue =
  | 'attendanceDate:desc'
  | 'attendanceDate:asc'
  | 'punchInAt:desc'
  | 'totalMinutes:desc'
  | 'totalMinutes:asc';

const SORT_OPTIONS: SelectOption[] = [
  { value: 'attendanceDate:desc', label: 'Date: Newest First' },
  { value: 'attendanceDate:asc', label: 'Date: Oldest First' },
  { value: 'punchInAt:desc', label: 'Latest Punch-In' },
  { value: 'totalMinutes:desc', label: 'Duration: Longest First' },
  { value: 'totalMinutes:asc', label: 'Duration: Shortest First' },
];

function AttendanceWorkspace() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;
  const canLoad = Boolean(user && !isSuperAdmin);
  const timezone = user?.organization?.timezone ?? 'UTC';

  const tlTab: 'team' | 'self' =
    isTeamLeader && searchParams.get('view') === 'self' ? 'self' : 'team';
  const effectiveScope: 'self' | 'team' | undefined = isTeamLeader ? tlTab : undefined;

  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [datePreset, setDatePreset] = React.useState<AttendanceDatePreset>('');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AttendanceStatus | ''>('');
  const [roleFilter, setRoleFilter] = React.useState<SystemRole | ''>('');
  const [teamId, setTeamId] = React.useState('');
  const [userId, setUserId] = React.useState('');
  const [employeeSearchInput, setEmployeeSearchInput] = React.useState('');
  const [debouncedEmployeeSearch, setDebouncedEmployeeSearch] = React.useState('');
  const [incompleteOnly, setIncompleteOnly] = React.useState(false);
  const [sortOption, setSortOption] = React.useState<AttendanceSortValue>('attendanceDate:desc');
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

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

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedEmployeeSearch(employeeSearchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [employeeSearchInput]);

  const dateValidation = React.useMemo(
    () => validateCustomDateRange(startDate, endDate),
    [startDate, endDate],
  );

  const [sortBy, sortOrder] = React.useMemo(() => {
    const [field, order] = sortOption.split(':') as [
      'attendanceDate' | 'punchInAt' | 'totalMinutes',
      'asc' | 'desc',
    ];
    return [field, order] as const;
  }, [sortOption]);

  const handleSelectTlTab = (tab: 'team' | 'self') => {
    setPage(1);
    setSearchInput('');
    setDebouncedSearch('');
    setTeamId('');
    setUserId('');
    setEmployeeSearchInput('');
    setDebouncedEmployeeSearch('');
    router.replace(tab === 'self' ? '/attendance?view=self' : '/attendance?view=team');
  };

  const applyPreset = (presetValue: AttendanceDatePreset) => {
    setPage(1);
    setDatePreset(presetValue);
    if (presetValue === '') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (presetValue === 'custom') {
      return;
    }
    const range = resolveAttendanceDatePresetRange(presetValue, timezone);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const attendanceQuery = useQuery({
    queryKey: [
      'attendance',
      user?.id,
      user?.role,
      user?.organizationId,
      effectiveScope,
      page,
      debouncedSearch,
      startDate,
      endDate,
      statusFilter,
      roleFilter,
      teamId,
      userId,
      incompleteOnly,
      sortBy,
      sortOrder,
    ],
    queryFn: () =>
      operationsService.getAttendance({
        page,
        limit: PAGE_LIMIT,
        search: effectiveScope === 'self' ? undefined : debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status: statusFilter,
        teamId: effectiveScope === 'self' ? undefined : teamId || undefined,
        userId: effectiveScope === 'self' ? undefined : userId || undefined,
        scope: effectiveScope,
        role: isOrgAdmin ? roleFilter || undefined : undefined,
        incompleteOnly: incompleteOnly || undefined,
        sortBy,
        sortOrder,
      }),
    placeholderData: (previousData) => previousData,
    enabled: canLoad && dateValidation.valid,
  });

  const analyticsFilterState = React.useMemo(() => {
    const analyticsPreset =
      datePreset !== '' ? datePreset : startDate || endDate ? 'custom' : 'last_30_days';
    return {
      preset: analyticsPreset,
      startDate: analyticsPreset === 'custom' ? startDate : '',
      endDate: analyticsPreset === 'custom' ? endDate : '',
      organizationId: '',
      teamId: effectiveScope === 'self' ? '' : teamId,
      employeeId:
        effectiveScope !== 'self' && roleFilter !== SystemRole.TEAM_LEADER ? userId : '',
      customerId: '',
    };
  }, [datePreset, startDate, endDate, effectiveScope, teamId, roleFilter, userId]);

  const analyticsQuery = useQuery({
    queryKey: [
      'analytics',
      'attendance',
      'directory-summary',
      user?.id,
      user?.organizationId,
      analyticsFilterState,
    ],
    queryFn: () => analyticsService.getAttendanceAnalytics(analyticsFilterState),
    enabled: canLoad && effectiveScope !== 'self' && dateValidation.valid,
  });

  const teamsQuery = useQuery({
    queryKey: ['attendance-teams', user?.id, user?.organizationId],
    queryFn: () => operationsService.getTeams(100),
    enabled: canLoad && effectiveScope !== 'self',
  });

  const employeesQuery = useQuery({
    queryKey: [
      'attendance-employees',
      user?.id,
      user?.organizationId,
      user?.role,
      roleFilter,
      debouncedEmployeeSearch,
    ],
    queryFn: () =>
      operationsService.getUsers({
        limit: 50,
        search: debouncedEmployeeSearch || undefined,
        ...(isOrgAdmin && roleFilter
          ? { role: roleFilter }
          : isTeamLeader
            ? { role: SystemRole.FIELD_AGENT }
            : {}),
        sortOrder: 'asc',
      }),
    enabled: canLoad && effectiveScope !== 'self',
  });

  const eligibleEmployees = React.useMemo(
    () =>
      (employeesQuery.data?.items ?? []).filter(
        (emp) =>
          emp.role.systemRole === SystemRole.TEAM_LEADER ||
          emp.role.systemRole === SystemRole.FIELD_AGENT,
      ),
    [employeesQuery.data?.items],
  );

  const teamOptions = React.useMemo<SelectOption[]>(() => {
    const items = teamsQuery.data?.items ?? [];
    return [
      { value: '', label: isTeamLeader ? 'All My Teams' : 'All Teams' },
      ...items.map((t) => ({
        value: t.id,
        label: t.name,
        description: t.leader ? `Lead: ${t.leader.firstName} ${t.leader.lastName}` : undefined,
      })),
    ];
  }, [teamsQuery.data?.items, isTeamLeader]);

  const employeeOptions = React.useMemo<SelectOption[]>(() => {
    return [
      { value: '', label: isTeamLeader ? 'All Team Employees' : 'All Employees' },
      ...eligibleEmployees.map((emp) => ({
        value: emp.id,
        label: `${emp.firstName} ${emp.lastName}`,
        description: `${formatAttendanceRoleLabel(emp.role.systemRole)} · ${emp.employeeCode || emp.email}`,
      })),
    ];
  }, [eligibleEmployees, isTeamLeader]);

  const records = React.useMemo(
    () => attendanceQuery.data?.items ?? [],
    [attendanceQuery.data?.items],
  );
  const meta = attendanceQuery.data?.meta;
  const selectedSummaryRow = React.useMemo(
    () => records.find((r) => r.id === selectedId) ?? null,
    [records, selectedId],
  );
  const summary = React.useMemo(
    () => summarizeAttendanceAnalytics(analyticsQuery.data),
    [analyticsQuery.data],
  );

  const activeFilterCount = [
    Boolean(searchInput.trim()),
    Boolean(startDate),
    Boolean(endDate),
    Boolean(statusFilter),
    Boolean(roleFilter),
    Boolean(teamId),
    Boolean(userId),
    incompleteOnly,
    sortOption !== 'attendanceDate:desc',
  ].filter(Boolean).length;

  const hasActiveFilters = activeFilterCount > 0 || datePreset !== '';

  const handleResetFilters = () => {
    setPage(1);
    setSearchInput('');
    setDebouncedSearch('');
    setDatePreset('');
    setStartDate('');
    setEndDate('');
    setStatusFilter('');
    setRoleFilter('');
    setTeamId('');
    setUserId('');
    setEmployeeSearchInput('');
    setDebouncedEmployeeSearch('');
    setIncompleteOnly(false);
    setSortOption('attendanceDate:desc');
  };

  if (attendanceQuery.isLoading && !attendanceQuery.data) {
    return (
      <AttendancePageSkeleton
        showTabs={isTeamLeader}
        showPersonalCard={isTeamLeader && tlTab === 'self'}
      />
    );
  }

  if (attendanceQuery.isError && !attendanceQuery.data) {
    const message =
      attendanceQuery.error instanceof ApiClientError
        ? attendanceQuery.error.message
        : 'Unable to load attendance records.';
    return <ErrorState description={message} onRetry={() => void attendanceQuery.refetch()} />;
  }

  const columns: DataTableColumn<AttendanceRecord>[] = [
    {
      key: 'employee',
      header: 'Employee & Team',
      render: (row) => {
        const teamLabel = resolveEmployeeTeams(row.user);
        const roleCode = row.user.role?.systemRole;
        const fullName = `${row.user.firstName} ${row.user.lastName}`;
        return (
          <div className="flex max-w-[235px] min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
              {getInitials([row.user.firstName, row.user.lastName])}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate font-semibold text-foreground" title={fullName}>
                  {fullName}
                </p>
                <Badge
                  variant={roleCode === SystemRole.TEAM_LEADER ? 'default' : 'outline'}
                  className="shrink-0 text-[10px]"
                >
                  {formatAttendanceRoleLabel(roleCode)}
                </Badge>
              </div>
              <p
                className="truncate text-[11px] text-muted"
                title={`${row.user.employeeCode || row.user.email}${teamLabel ? ` · ${teamLabel}` : ''}`}
              >
                {row.user.employeeCode || row.user.email}
                {teamLabel ? ` · ${teamLabel}` : ''}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'date',
      header: 'Date',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-xs font-medium tabular-nums text-foreground">
          {formatAttendanceDateKey(row.attendanceDate)}
        </span>
      ),
    },
    {
      key: 'punches',
      header: 'Punch In & Out',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => {
        const rowTz = row.organization?.timezone ?? timezone;
        const incomplete = isIncompletePunchOut(row);
        return (
          <div className="space-y-0.5 text-xs tabular-nums">
            <p className="font-medium text-foreground">
              In: {formatPunchTime(row.punchInAt, rowTz)}
            </p>
            {incomplete ? (
              <p className="font-medium text-warning-text">Out: Incomplete session</p>
            ) : (
              <p className="text-muted">Out: {formatPunchTime(row.punchOutAt, rowTz)}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'duration',
      header: 'Duration',
      align: 'right',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-xs font-semibold tabular-nums text-foreground">
          {formatShiftDurationDisplay(row.totalMinutes)}
        </span>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      render: (row) => {
        const loc = describeAttendanceLocationSummary(row);
        return (
          <div className="max-w-[155px] min-w-0">
            <p className="truncate text-xs font-medium text-foreground" title={loc.label}>
              {loc.label}
            </p>
            <p className="truncate text-[11px] text-muted" title={loc.detail}>
              {loc.detail}
            </p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge
            status={row.status}
            label={formatAttendanceStatusLabel(row.status)}
          />
          {isIncompletePunchOut(row) ? (
            <StatusBadge status="INCOMPLETE" label="Open" />
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <div
          className="flex justify-end"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid={`inspect-attendance-${row.id}`}
            aria-label={`Inspect attendance for ${row.user.firstName} ${row.user.lastName}`}
            onClick={() => setSelectedId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  const activeRangeBadge =
    startDate && endDate
      ? `${startDate} to ${endDate}`
      : startDate
        ? `From ${startDate}`
        : endDate
          ? `Up to ${endDate}`
          : 'All Dates';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Attendance Management
            </h1>
            <Badge variant="outline" className="font-mono text-[11px]">
              {timezone}
            </Badge>
            <Badge variant="neutral" className="text-[11px]">
              {activeRangeBadge}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            {isTeamLeader
              ? tlTab === 'self'
                ? 'Your personal shift timestamps, duration history, and explicit browser punch controls.'
                : 'Daily and historical attendance for Field Agents assigned to your led team(s).'
              : `Authoritative attendance directory across Team Leaders (web) and Field Agents (mobile) for ${user?.organization?.name ?? 'your organization'}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void attendanceQuery.refetch();
              if (effectiveScope !== 'self') {
                void analyticsQuery.refetch();
              }
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            type="button"
            variant={datePreset === 'today' ? 'primary' : 'outline'}
            data-testid="attendance-preset-today"
            onClick={() => applyPreset('today')}
          >
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            Today
          </Button>
        </div>
      </div>

      {/* Team Leader Personal vs Team Separation */}
      {isTeamLeader ? (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Attendance scope views"
            className="inline-flex rounded-xl border border-border bg-surface-subtle p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tlTab === 'team'}
              onClick={() => handleSelectTlTab('team')}
              data-testid="attendance-tab-team"
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                tlTab === 'team'
                  ? 'bg-surface text-primary shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              Team Attendance
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tlTab === 'self'}
              onClick={() => handleSelectTlTab('self')}
              data-testid="attendance-tab-self"
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                tlTab === 'self'
                  ? 'bg-surface text-primary shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              My Attendance
            </button>
          </div>

          {tlTab === 'self' ? <MyAttendanceCard showHistoryLink={false} /> : null}
        </div>
      ) : null}

      {attendanceQuery.isError && attendanceQuery.data ? (
        <InlineErrorBanner
          message="Unable to refresh attendance records. Showing last loaded entries."
          onRetry={() => void attendanceQuery.refetch()}
        />
      ) : null}

      {/* Role-Scoped Attendance Summary KPI Strip (excludes personal TL tab to prevent double-counting) */}
      {effectiveScope !== 'self' ? (
        <section aria-label="Attendance analytics summary" className="space-y-2">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiStatCard
              label="Attendance Rate"
              periodLabel={analyticsQuery.data?.period ? `${analyticsQuery.data.period.dayCount}d` : '30d'}
              value={summary?.attendanceRate ?? null}
              suffix="%"
              isLoading={analyticsQuery.isLoading}
              icon={CheckCircle2}
              hint={
                summary
                  ? `${formatCount(summary.presentRecords)} present · ${formatCount(summary.lateRecords)} late · ${formatCount(summary.halfDayRecords)} half day`
                  : 'Active Field Agent ratio'
              }
              definition={
                analyticsQuery.data?.semanticsNote ??
                'Attended records divided by total recorded Field Agent entries in the selected range.'
              }
            />
            <KpiStatCard
              label="Recorded vs Missing"
              periodLabel={analyticsQuery.data?.period ? `${analyticsQuery.data.period.dayCount}d` : '30d'}
              value={summary?.totalRecorded ?? null}
              isLoading={analyticsQuery.isLoading}
              icon={Users}
              hint={
                summary
                  ? `${formatCount(summary.totalEmployees)} agents · ${formatCount(summary.totalMissingDays)} unrecorded days · ${formatCount(summary.absentRecords)} absent`
                  : 'Records vs unrecorded days'
              }
              definition="Recorded Field Agent shifts compared against unrecorded calendar days and explicit ABSENT entries. Missing records are never automatically marked ABSENT."
            />
            <KpiStatCard
              label="Incomplete Shifts"
              periodLabel={analyticsQuery.data?.period ? `${analyticsQuery.data.period.dayCount}d` : '30d'}
              value={summary?.incompleteRecords ?? null}
              isLoading={analyticsQuery.isLoading}
              icon={AlertTriangle}
              hint="Punched in with no punch-out yet"
              definition="Attendance records with a punch-in timestamp and no finalized punch-out timestamp."
            />
            <KpiStatCard
              label="Avg Recorded Span"
              periodLabel={analyticsQuery.data?.period ? `${analyticsQuery.data.period.dayCount}d` : '30d'}
              value={
                summary && summary.avgWorkingMinutes > 0
                  ? Math.round((summary.avgWorkingMinutes / 60) * 10) / 10
                  : summary
                    ? 0
                    : null
              }
              suffix="h"
              isLoading={analyticsQuery.isLoading}
              icon={Clock}
              hint={
                summary
                  ? `${formatShiftDurationDisplay(summary.avgWorkingMinutes)} per completed shift`
                  : 'Server-computed shift duration'
              }
              definition="Average recorded duration across completed Field Agent shifts. Reflects server-recorded shift span rather than verified productive time."
            />
          </div>
          {isOrgAdmin && roleFilter === SystemRole.TEAM_LEADER ? (
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Summary metrics reflect active Field Agent attendance analytics for the selected date range; the directory table below is filtered to Team Leaders.
              </span>
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Filter Toolbar (Collapsible on Mobile UX-013) */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 md:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={mobileFiltersOpen}
              data-testid="mobile-attendance-filters-toggle"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {mobileFiltersOpen ? 'Hide Filters' : 'Filters'}
              {activeFilterCount > 0 ? (
                <Badge variant="default" className="ml-1 text-[10px]">
                  {activeFilterCount}
                </Badge>
              ) : null}
            </Button>

            {meta ? (
              <Badge variant="outline" className="tabular-nums">
                {formatCount(meta.total)} {meta.total === 1 ? 'record' : 'records'}
              </Badge>
            ) : null}
          </div>

          <div
            className={`${mobileFiltersOpen ? 'block' : 'hidden'} space-y-4 md:block`}
          >
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
              {effectiveScope !== 'self' ? (
                <div className="lg:col-span-4">
                  <Label
                    htmlFor="attendance-search"
                    className="mb-1.5 block text-xs font-medium text-muted"
                  >
                    Search Employee
                  </Label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                      aria-hidden="true"
                    />
                    <Input
                      id="attendance-search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      aria-label="Search attendance by employee name, code, or email"
                      placeholder="Search name, code, or email..."
                      className="pl-9"
                    />
                  </div>
                </div>
              ) : null}

              <div className={effectiveScope === 'self' ? 'lg:col-span-3' : 'lg:col-span-2'}>
                <Select
                  id="attendance-date-preset"
                  label="Date Preset"
                  value={datePreset}
                  onChange={(val) => applyPreset(val as AttendanceDatePreset)}
                  options={PRESET_OPTIONS}
                />
              </div>

              <div className="lg:col-span-2">
                <Label
                  htmlFor="attendance-from-date"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  From Date
                </Label>
                <Input
                  id="attendance-from-date"
                  type="date"
                  aria-label="From date"
                  value={startDate}
                  aria-invalid={!dateValidation.valid}
                  onChange={(e) => {
                    setPage(1);
                    setDatePreset('custom');
                    setStartDate(e.target.value);
                  }}
                />
              </div>

              <div className="lg:col-span-2">
                <Label
                  htmlFor="attendance-to-date"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  To Date
                </Label>
                <Input
                  id="attendance-to-date"
                  type="date"
                  aria-label="To date"
                  value={endDate}
                  aria-invalid={!dateValidation.valid}
                  onChange={(e) => {
                    setPage(1);
                    setDatePreset('custom');
                    setEndDate(e.target.value);
                  }}
                />
              </div>

              <div className={effectiveScope === 'self' ? 'lg:col-span-3' : 'lg:col-span-2'}>
                <Select
                  id="attendance-status-filter"
                  label="Status"
                  value={statusFilter}
                  onChange={(val) => {
                    setPage(1);
                    setStatusFilter(val as AttendanceStatus | '');
                  }}
                  options={STATUS_OPTIONS}
                />
              </div>
            </div>

            {!dateValidation.valid ? (
              <InlineErrorBanner message={dateValidation.message} />
            ) : null}

            <div className="grid gap-3 border-t border-border/70 pt-3 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
              {isOrgAdmin ? (
                <div className="lg:col-span-2">
                  <Select
                    id="attendance-role-filter"
                    data-testid="attendance-role-filter"
                    label="Role"
                    value={roleFilter}
                    onChange={(val) => {
                      setPage(1);
                      setUserId('');
                      setRoleFilter(val as SystemRole | '');
                    }}
                    options={ROLE_OPTIONS}
                  />
                </div>
              ) : null}

              {effectiveScope !== 'self' ? (
                <>
                  <div className={isOrgAdmin ? 'lg:col-span-3' : 'lg:col-span-3'}>
                    <Select
                      id="attendance-team-filter"
                      label="Team"
                      value={teamId}
                      loading={teamsQuery.isLoading}
                      onChange={(val) => {
                        setPage(1);
                        setTeamId(val);
                      }}
                      options={teamOptions}
                    />
                  </div>

                  <div className={isOrgAdmin ? 'lg:col-span-5' : 'lg:col-span-6'}>
                    <div className="grid gap-2 sm:grid-cols-2 sm:items-end">
                      <div>
                        <Label
                          htmlFor="attendance-employee-picker-search"
                          className="mb-1.5 block text-xs font-medium text-muted"
                        >
                          Filter Employee List
                        </Label>
                        <div className="relative">
                          <Search
                            className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                            aria-hidden="true"
                          />
                          <Input
                            id="attendance-employee-picker-search"
                            value={employeeSearchInput}
                            onChange={(e) => setEmployeeSearchInput(e.target.value)}
                            placeholder="Type name or code..."
                            className="pl-9"
                            aria-label="Search employee dropdown options"
                          />
                        </div>
                      </div>
                      <Select
                        id="attendance-employee-filter"
                        data-testid="attendance-employee-filter"
                        label="Employee"
                        value={userId}
                        loading={employeesQuery.isFetching}
                        onChange={(val) => {
                          setPage(1);
                          setUserId(val);
                        }}
                        options={employeeOptions}
                        hint={
                          (employeesQuery.data?.meta.total ?? 0) >
                          (employeesQuery.data?.items.length ?? 0)
                            ? `Showing ${formatCount(employeesQuery.data?.items.length ?? 0)} of ${formatCount(employeesQuery.data?.meta.total ?? 0)} — refine search`
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </>
              ) : null}

              <div className={effectiveScope === 'self' ? 'lg:col-span-4' : 'lg:col-span-2'}>
                <Select
                  id="attendance-sort"
                  label="Sort Order"
                  value={sortOption}
                  onChange={(val) => {
                    setPage(1);
                    setSortOption(val as AttendanceSortValue);
                  }}
                  options={SORT_OPTIONS}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={incompleteOnly ? 'primary' : 'outline'}
                  data-testid="incomplete-filter-toggle"
                  onClick={() => {
                    setPage(1);
                    setIncompleteOnly((prev) => !prev);
                  }}
                >
                  <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                  Incomplete Punch-Outs Only
                </Button>
                <span className="hidden items-center gap-1 text-xs text-muted sm:inline-flex">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Browse history without requesting browser location
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {meta ? (
                  <Badge variant="outline" className="hidden tabular-nums md:inline-flex">
                    {formatCount(meta.total)} {meta.total === 1 ? 'record' : 'records'}
                  </Badge>
                ) : null}
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-testid="clear-attendance-filters"
                    onClick={handleResetFilters}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear Filters
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Directory Table */}
      {records.length === 0 && !attendanceQuery.isLoading && !attendanceQuery.isFetching ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={CalendarClock}
              title={
                hasActiveFilters
                  ? 'No matching attendance records'
                  : 'No attendance records found'
              }
              description={
                hasActiveFilters
                  ? 'No records matched your selected dates or filters. Clear filters to view recent attendance history.'
                  : isTeamLeader && tlTab === 'self'
                    ? 'Your personal attendance history will appear here once you Punch In from your dashboard or this screen.'
                    : 'Attendance records appear when Team Leaders punch in from the web or Field Agents check in from mobile.'
              }
              action={
                hasActiveFilters ? (
                  <Button type="button" size="sm" variant="outline" onClick={handleResetFilters}>
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={records}
          rowKey={(row) => row.id}
          isLoading={attendanceQuery.isLoading}
          isFetching={attendanceQuery.isFetching}
          onRowClick={(row) => setSelectedId(row.id)}
          emptyTitle="No attendance records found"
          emptyDescription="Attendance records appear when Team Leaders punch in from the web or Field Agents check in from mobile."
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

      <AttendanceDetailDrawer
        attendanceId={selectedId}
        summaryRow={selectedSummaryRow}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}

export default function AttendancePage() {
  const { user } = useAuth();
  return (
    <React.Suspense fallback={<AttendanceLoading />}>
      <AttendanceWorkspace key={`${user?.id ?? 'anon'}-${user?.organizationId ?? 'none'}`} />
    </React.Suspense>
  );
}
