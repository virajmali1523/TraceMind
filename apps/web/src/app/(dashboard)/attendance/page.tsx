'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Clock, Eye, MapPin, Search, ShieldCheck, Users } from 'lucide-react';
import { AttendanceStatus, SystemRole } from '@tracemind/shared-types';
import { SiteMapPreview } from '@/components/maps/site-map-preview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DetailDrawerSkeleton, KpiCardSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { MyAttendanceCard } from '@/features/dashboard/my-attendance-card';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { type AttendanceRecord, operationsService } from '@/services/operations.service';
import AttendanceLoading from './loading';

const ATTENDANCE_BADGE: Record<AttendanceStatus, 'success' | 'warning' | 'danger' | 'secondary'> = {
  [AttendanceStatus.PRESENT]: 'success',
  [AttendanceStatus.LATE]: 'warning',
  [AttendanceStatus.ABSENT]: 'danger',
  [AttendanceStatus.HALF_DAY]: 'secondary',
};

function formatDuration(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function formatTime(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatRoleLabel(role?: SystemRole | null): string {
  if (role === SystemRole.TEAM_LEADER) return 'Team Leader';
  if (role === SystemRole.FIELD_AGENT) return 'Field Agent';
  return 'Employee';
}

function resolveEmployeeTeams(user: AttendanceRecord['user']): string {
  const memberTeams = (user.teamMemberships ?? []).map((tm) => tm.team.name);
  const led = (user.ledTeams ?? []).map((t) => t.name);
  const merged = Array.from(new Set([...memberTeams, ...led].filter(Boolean)));
  return merged.join(', ');
}

function AttendanceWorkspace() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;

  const tlTab: 'team' | 'self' =
    isTeamLeader && searchParams.get('view') === 'self' ? 'self' : 'team';

  const todayIso = new Date().toISOString().slice(0, 10);

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AttendanceStatus | ''>('');
  const [roleFilter, setRoleFilter] = React.useState<SystemRole | ''>('');
  const [teamId, setTeamId] = React.useState('');
  const [userId, setUserId] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const handleSelectTlTab = (tab: 'team' | 'self') => {
    setPage(1);
    setSearch('');
    setTeamId('');
    setUserId('');
    router.replace(tab === 'self' ? '/attendance?view=self' : '/attendance?view=team');
  };

  const effectiveScope: 'self' | 'team' | undefined = isTeamLeader ? tlTab : undefined;

  const attendanceQuery = useQuery({
    queryKey: [
      'attendance',
      user?.id,
      user?.role,
      user?.organizationId,
      effectiveScope,
      page,
      search,
      startDate,
      endDate,
      statusFilter,
      roleFilter,
      teamId,
      userId,
    ],
    queryFn: () =>
      operationsService.getAttendance({
        page,
        limit: 20,
        search: effectiveScope === 'self' ? undefined : search.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status: statusFilter,
        teamId: effectiveScope === 'self' ? undefined : teamId || undefined,
        userId: effectiveScope === 'self' ? undefined : userId || undefined,
        scope: effectiveScope,
        role: isOrgAdmin ? roleFilter || undefined : undefined,
      }),
    enabled: Boolean(user && user.role !== SystemRole.SUPER_ADMIN),
  });

  const teamsQuery = useQuery({
    queryKey: ['attendance-teams', user?.organizationId],
    queryFn: () => operationsService.getTeams(50),
    enabled: Boolean(user && isOrgAdmin),
  });

  const employeesQuery = useQuery({
    queryKey: ['attendance-employees', user?.organizationId, user?.role, roleFilter],
    queryFn: () =>
      operationsService.getUsers({
        limit: 100,
        ...(isOrgAdmin && roleFilter ? { role: roleFilter } : {}),
      }),
    enabled: Boolean(user && (isOrgAdmin || (isTeamLeader && tlTab === 'team'))),
  });

  const eligibleFilterUsers = React.useMemo(
    () =>
      (employeesQuery.data?.items ?? []).filter(
        (u) =>
          u.role.systemRole === SystemRole.TEAM_LEADER ||
          u.role.systemRole === SystemRole.FIELD_AGENT,
      ),
    [employeesQuery.data?.items],
  );

  const detailQuery = useQuery({
    queryKey: ['attendance-detail', selectedId],
    queryFn: () => operationsService.getAttendanceDetail(selectedId!),
    enabled: Boolean(selectedId),
  });

  if (attendanceQuery.isError) {
    const message =
      attendanceQuery.error instanceof ApiClientError
        ? attendanceQuery.error.message
        : 'Unable to load attendance records.';
    return <ErrorState description={message} onRetry={() => void attendanceQuery.refetch()} />;
  }

  const records = attendanceQuery.data?.items ?? [];
  const meta = attendanceQuery.data?.meta;

  const presentCount = records.filter((r) => r.status === AttendanceStatus.PRESENT).length;
  const lateCount = records.filter((r) => r.status === AttendanceStatus.LATE).length;
  const activeShiftCount = records.filter((r) => r.punchInAt && !r.punchOutAt).length;

  const columns: DataTableColumn<AttendanceRecord>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => {
        const teamLabel = resolveEmployeeTeams(row.user);
        const roleCode = row.user.role?.systemRole;
        return (
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-semibold text-foreground">
                {row.user.firstName} {row.user.lastName}
              </p>
              <Badge
                variant={roleCode === SystemRole.TEAM_LEADER ? 'default' : 'outline'}
                className="text-[10px]"
              >
                {formatRoleLabel(roleCode)}
              </Badge>
            </div>
            <p className="text-xs text-muted">
              {row.user.employeeCode || row.user.email}
              {teamLabel ? ` • ${teamLabel}` : ''}
            </p>
          </div>
        );
      },
    },
    {
      key: 'date',
      header: 'Date',
      render: (row) => (
        <span className="text-xs font-medium text-foreground">
          {new Date(row.attendanceDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge variant={ATTENDANCE_BADGE[row.status]}>{row.status}</Badge>,
    },
    {
      key: 'punchIn',
      header: 'Punch In',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-foreground">{formatTime(row.punchInAt)}</p>
          <p className="text-[11px] text-muted">
            {row.punchInLat !== null && row.punchInLat !== undefined
              ? `${row.punchInLat.toFixed(4)}, ${row.punchInLng?.toFixed(4)}${
                  row.punchInAccuracyM !== null && row.punchInAccuracyM !== undefined
                    ? ` (±${Math.round(row.punchInAccuracyM)}m)`
                    : ''
                }`
              : 'No coordinates'}
          </p>
        </div>
      ),
    },
    {
      key: 'punchOut',
      header: 'Punch Out',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-foreground">{formatTime(row.punchOutAt)}</p>
          <p className="text-[11px] text-muted">
            {row.punchOutLat !== null && row.punchOutLat !== undefined
              ? `${row.punchOutLat.toFixed(4)}, ${row.punchOutLng?.toFixed(4)}${
                  row.punchOutAccuracyM !== null && row.punchOutAccuracyM !== undefined
                    ? ` (±${Math.round(row.punchOutAccuracyM)}m)`
                    : ''
                }`
              : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'duration',
      header: 'Duration',
      render: (row) => (
        <span className="text-xs font-semibold tabular-nums text-foreground">
          {formatDuration(row.totalMinutes)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Details',
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedId(row.id)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Inspect
        </Button>
      ),
    },
  ];

  const hasActiveFilters = Boolean(
    startDate || endDate || statusFilter || roleFilter || teamId || userId || search,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Attendance Management</h1>
          <p className="mt-1 text-sm text-muted">
            {isTeamLeader
              ? tlTab === 'self'
                ? 'Your personal daily attendance records with browser location capture.'
                : 'Daily attendance, shift timestamps, and durations for assigned team Field Agents.'
              : 'Organization-wide daily attendance across Team Leaders (web) and Field Agents (mobile).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPage(1);
              setStartDate(todayIso);
              setEndDate(todayIso);
            }}
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Today
          </Button>
          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPage(1);
                setSearch('');
                setStartDate('');
                setEndDate('');
                setStatusFilter('');
                setRoleFilter('');
                setTeamId('');
                setUserId('');
              }}
            >
              Reset Filters
            </Button>
          ) : null}
        </div>
      </div>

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

      {attendanceQuery.isLoading && !attendanceQuery.data ? (
        <KpiCardSkeleton count={4} columnsClass="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" compact />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase">
                Matching Records
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums text-primary">
                {formatCount(meta?.total ?? 0)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase">
                Present (Page)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums text-success-text">{presentCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase">
                Late (Page)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums text-warning-text">{lateCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription className="text-xs font-semibold uppercase">
                Active Shifts (Page)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums text-primary">{activeShiftCount}</p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
        {!(isTeamLeader && tlTab === 'self') ? (
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden="true" />
            <Input
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              aria-label="Search attendance by employee name, code, or email"
              placeholder="Search employee name, code, or email..."
              className="pl-9"
            />
          </div>
        ) : null}

        <Input
          type="date"
          aria-label="From date"
          value={startDate}
          onChange={(e) => {
            setPage(1);
            setStartDate(e.target.value);
          }}
        />
        <Input
          type="date"
          aria-label="To date"
          value={endDate}
          onChange={(e) => {
            setPage(1);
            setEndDate(e.target.value);
          }}
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as AttendanceStatus | '');
          }}
          className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
          aria-label="Filter by attendance status"
        >
          <option value="">All Statuses</option>
          {Object.values(AttendanceStatus).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        {isOrgAdmin ? (
          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setUserId('');
              setRoleFilter(e.target.value as SystemRole | '');
            }}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by role"
            data-testid="attendance-role-filter"
          >
            <option value="">All Eligible Employees</option>
            <option value={SystemRole.TEAM_LEADER}>Team Leaders</option>
            <option value={SystemRole.FIELD_AGENT}>Field Agents</option>
          </select>
        ) : isTeamLeader && tlTab === 'team' ? (
          <select
            value={userId}
            onChange={(e) => {
              setPage(1);
              setUserId(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by employee"
          >
            <option value="">All Team Employees</option>
            {eligibleFilterUsers.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName} {emp.lastName}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {isOrgAdmin ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
          <select
            value={teamId}
            onChange={(e) => {
              setPage(1);
              setTeamId(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by team"
          >
            <option value="">All Teams</option>
            {(teamsQuery.data?.items ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={userId}
            onChange={(e) => {
              setPage(1);
              setUserId(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by employee"
            data-testid="attendance-employee-filter"
          >
            <option value="">All Employees</option>
            {eligibleFilterUsers.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName} {emp.lastName} ({formatRoleLabel(emp.role.systemRole)} · {emp.employeeCode || emp.email})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={records}
        rowKey={(row) => row.id}
        isLoading={attendanceQuery.isLoading}
        isFetching={attendanceQuery.isFetching}
        emptyTitle="No attendance records found"
        emptyDescription={
          isTeamLeader && tlTab === 'self'
            ? 'Your personal attendance history will appear here once you Punch In from your dashboard or this screen.'
            : 'Attendance records appear when Team Leaders punch in from the web or Field Agents check in from mobile.'
        }
      />

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted">
          <span>
            Page {meta.page} of {meta.totalPages} ({formatCount(meta.total)} total)
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        variant="drawer"
        title={
          detailQuery.data
            ? `${detailQuery.data.user.firstName} ${detailQuery.data.user.lastName}`
            : 'Attendance Details'
        }
        description={
          detailQuery.data
            ? `${new Date(detailQuery.data.attendanceDate).toLocaleDateString()} • ${formatRoleLabel(detailQuery.data.user.role?.systemRole)} • ${detailQuery.data.user.email}`
            : undefined
        }
      >
        {detailQuery.isLoading ? (
          <DetailDrawerSkeleton sections={2} showMap />
        ) : detailQuery.data ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface-subtle/50 p-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="text-sm font-semibold text-foreground">
                  Duration: {formatDuration(detailQuery.data.totalMinutes)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant="outline">
                  {formatRoleLabel(detailQuery.data.user.role?.systemRole)}
                </Badge>
                <Badge variant={ATTENDANCE_BADGE[detailQuery.data.status]}>
                  {detailQuery.data.status}
                </Badge>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
              <p className="font-semibold uppercase tracking-wider text-muted">Shift Summary</p>
              <div className="flex justify-between">
                <span className="text-muted">Punch In</span>
                <span className="font-medium text-foreground">
                  {detailQuery.data.punchInAt
                    ? new Date(detailQuery.data.punchInAt).toLocaleString()
                    : 'Not punched in'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Punch Out</span>
                <span className="font-medium text-foreground">
                  {detailQuery.data.punchOutAt
                    ? new Date(detailQuery.data.punchOutAt).toLocaleString()
                    : 'Shift active'}
                </span>
              </div>
              {resolveEmployeeTeams(detailQuery.data.user) ? (
                <div className="flex justify-between">
                  <span className="text-muted">Team</span>
                  <span className="font-medium text-foreground">
                    {resolveEmployeeTeams(detailQuery.data.user)}
                  </span>
                </div>
              ) : null}
              {detailQuery.data.punchInAccuracyM !== null &&
              detailQuery.data.punchInAccuracyM !== undefined ? (
                <div className="flex justify-between">
                  <span className="text-muted">Punch-In Accuracy</span>
                  <span className="font-medium text-foreground">
                    ±{Math.round(detailQuery.data.punchInAccuracyM)}m
                  </span>
                </div>
              ) : null}
              {detailQuery.data.punchOutAccuracyM !== null &&
              detailQuery.data.punchOutAccuracyM !== undefined ? (
                <div className="flex justify-between">
                  <span className="text-muted">Punch-Out Accuracy</span>
                  <span className="font-medium text-foreground">
                    ±{Math.round(detailQuery.data.punchOutAccuracyM)}m
                  </span>
                </div>
              ) : null}
              {detailQuery.data.notes ? (
                <div className="border-t border-border pt-2">
                  <span className="text-muted">Notes: </span>
                  <span className="text-foreground">{detailQuery.data.notes}</span>
                </div>
              ) : null}
            </div>

            {detailQuery.data.punchInLat !== null &&
            detailQuery.data.punchInLat !== undefined &&
            detailQuery.data.punchInLng !== null &&
            detailQuery.data.punchInLng !== undefined ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Punch-In Location
                </p>
                <SiteMapPreview
                  latitude={detailQuery.data.punchInLat}
                  longitude={detailQuery.data.punchInLng}
                  label="Punch-In Location"
                  geofenceRadiusM={Math.max(50, Math.round(detailQuery.data.punchInAccuracyM ?? 100))}
                />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                <MapPin className="mb-1 h-4 w-4" aria-hidden="true" />
                No punch-in location coordinates recorded.
              </div>
            )}

            {detailQuery.data.punchOutLat !== null &&
            detailQuery.data.punchOutLat !== undefined &&
            detailQuery.data.punchOutLng !== null &&
            detailQuery.data.punchOutLng !== undefined ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Punch-Out Location
                </p>
                <SiteMapPreview
                  latitude={detailQuery.data.punchOutLat}
                  longitude={detailQuery.data.punchOutLng}
                  label="Punch-Out Location"
                  geofenceRadiusM={Math.max(50, Math.round(detailQuery.data.punchOutAccuracyM ?? 100))}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function AttendancePage() {
  return (
    <React.Suspense fallback={<AttendanceLoading />}>
      <AttendanceWorkspace />
    </React.Suspense>
  );
}
