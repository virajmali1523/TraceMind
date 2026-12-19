'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Clock, Eye, MapPin, Search } from 'lucide-react';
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
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type AttendanceRecord, operationsService } from '@/services/operations.service';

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

export default function AttendancePage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;

  const todayIso = new Date().toISOString().slice(0, 10);

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AttendanceStatus | ''>('');
  const [teamId, setTeamId] = React.useState('');
  const [userId, setUserId] = React.useState('');
  const [orgId, setOrgId] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const attendanceQuery = useQuery({
    queryKey: [
      'attendance',
      user?.role,
      user?.organizationId,
      page,
      search,
      startDate,
      endDate,
      statusFilter,
      teamId,
      userId,
      orgId,
    ],
    queryFn: () =>
      operationsService.getAttendance({
        page,
        limit: 20,
        search: search.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status: statusFilter,
        teamId: teamId || undefined,
        userId: userId || undefined,
        organizationId: isSuperAdmin ? orgId || undefined : undefined,
      }),
    enabled: Boolean(user),
  });

  const teamsQuery = useQuery({
    queryKey: ['attendance-teams', user?.organizationId],
    queryFn: () => operationsService.getTeams(50),
    enabled: Boolean(user) && isOrgAdmin,
  });

  const employeesQuery = useQuery({
    queryKey: ['attendance-employees', user?.organizationId],
    queryFn: () => operationsService.getUsers({ limit: 50, role: SystemRole.FIELD_AGENT }),
    enabled: Boolean(user) && !isSuperAdmin,
  });

  const orgsQuery = useQuery({
    queryKey: ['attendance-orgs'],
    queryFn: () => operationsService.getPlatformOrganizations(),
    enabled: isSuperAdmin,
  });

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
        const team = row.user.teamMemberships?.[0]?.team;
        return (
          <div>
            <p className="font-semibold text-foreground">
              {row.user.firstName} {row.user.lastName}
            </p>
            <p className="text-xs text-muted">
              {row.user.employeeCode || row.user.email}
              {team ? ` • ${team.name}` : ''}
            </p>
            {isSuperAdmin && row.organization ? (
              <p className="text-[11px] text-secondary">{row.organization.name}</p>
            ) : null}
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
              ? `${row.punchInLat.toFixed(4)}, ${row.punchInLng?.toFixed(4)}`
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
              ? `${row.punchOutLat.toFixed(4)}, ${row.punchOutLng?.toFixed(4)}`
              : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'duration',
      header: 'Duration',
      render: (row) => (
        <span className="text-xs font-semibold text-foreground">
          {formatDuration(row.totalMinutes)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Details',
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedId(row.id)}>
          <Eye className="h-3.5 w-3.5" />
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Attendance Management</h1>
          <p className="mt-1 text-sm text-muted">
            {isSuperAdmin
              ? 'Platform-wide employee attendance telemetry across client organizations.'
              : user?.role === SystemRole.TEAM_LEADER
                ? 'Daily punch-in, punch-out, and shift durations for your assigned team.'
                : 'Organization-wide daily attendance records captured from field mobile devices.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPage(1);
              setStartDate(todayIso);
              setEndDate(todayIso);
            }}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Today
          </Button>
          {(startDate || endDate || statusFilter || teamId || userId || orgId || search) ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPage(1);
                setSearch('');
                setStartDate('');
                setEndDate('');
                setStatusFilter('');
                setTeamId('');
                setUserId('');
                setOrgId('');
              }}
            >
              Reset Filters
            </Button>
          ) : null}
        </div>
      </div>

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
              <p className="text-2xl font-bold tabular-nums text-primary">{meta?.total ?? 0}</p>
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
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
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
        <Input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => {
            setPage(1);
            setStartDate(e.target.value);
          }}
        />
        <Input
          type="date"
          aria-label="End date"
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
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          {Object.values(AttendanceStatus).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        {isSuperAdmin ? (
          <select
            value={orgId}
            onChange={(e) => {
              setPage(1);
              setOrgId(e.target.value);
            }}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by organization"
          >
            <option value="">All Organizations</option>
            {(orgsQuery.data?.items ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        ) : isOrgAdmin ? (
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
        ) : (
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
            {(employeesQuery.data?.items ?? []).map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName} {emp.lastName}
              </option>
            ))}
          </select>
        )}
      </div>

      {isOrgAdmin ? (
        <div className="max-w-xs">
          <select
            value={userId}
            onChange={(e) => {
              setPage(1);
              setUserId(e.target.value);
            }}
            className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
            aria-label="Filter by employee"
          >
            <option value="">All Employees</option>
            {(employeesQuery.data?.items ?? []).map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName} {emp.lastName} ({emp.employeeCode || emp.email})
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
        emptyDescription="Attendance records appear automatically when field employees punch in and punch out from the mobile application."
      />

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} total)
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
            ? `${new Date(detailQuery.data.attendanceDate).toLocaleDateString()} • ${detailQuery.data.user.email}`
            : undefined
        }
      >
        {detailQuery.isLoading ? (
          <DetailDrawerSkeleton sections={2} showMap />
        ) : detailQuery.data ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface-subtle/50 p-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">
                  Duration: {formatDuration(detailQuery.data.totalMinutes)}
                </span>
              </div>
              <Badge variant={ATTENDANCE_BADGE[detailQuery.data.status]}>
                {detailQuery.data.status}
              </Badge>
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
              {detailQuery.data.user.teamMemberships?.[0]?.team ? (
                <div className="flex justify-between">
                  <span className="text-muted">Assigned Team</span>
                  <span className="font-medium text-foreground">
                    {detailQuery.data.user.teamMemberships[0].team.name}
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
                  geofenceRadiusM={100}
                />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted">
                <MapPin className="mb-1 h-4 w-4" />
                No punch-in GPS coordinates recorded.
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
                  geofenceRadiusM={100}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
