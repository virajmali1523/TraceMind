'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock3,
  Eye,
  Filter,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AssignmentPriority, AssignmentStatus, SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { AssignmentsPageSkeleton } from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState, InlineErrorBanner } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import { AssignmentDetailDrawer } from '@/features/assignments/assignment-detail-drawer';
import { AssignmentFormModal } from '@/features/assignments/assignment-form-modal';
import {
  formatAssignmentDate,
  formatAssignmentDueSummary,
} from '@/features/assignments/assignment-helpers';
import { AssignmentStatusDialog } from '@/features/assignments/assignment-status-dialog';
import { ApiClientError } from '@/lib/api-client';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { analyticsService } from '@/services/analytics.service';
import { type AssignmentRecord, operationsService } from '@/services/operations.service';

const PAGE_LIMIT = 20;

const STATUS_FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Statuses' },
  { value: AssignmentStatus.PENDING, label: 'Pending' },
  { value: AssignmentStatus.ASSIGNED, label: 'Assigned' },
  { value: AssignmentStatus.IN_PROGRESS, label: 'In Progress' },
  { value: AssignmentStatus.COMPLETED, label: 'Completed' },
  { value: AssignmentStatus.CANCELLED, label: 'Cancelled' },
];

const PRIORITY_FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Priorities' },
  { value: AssignmentPriority.URGENT, label: 'Urgent' },
  { value: AssignmentPriority.HIGH, label: 'High' },
  { value: AssignmentPriority.MEDIUM, label: 'Medium' },
  { value: AssignmentPriority.LOW, label: 'Low' },
];

type SortOptionValue = 'createdAt:desc' | 'createdAt:asc' | 'dueAt:asc' | 'dueAt:desc';

const SORT_OPTIONS: SelectOption[] = [
  { value: 'createdAt:desc', label: 'Newest Created' },
  { value: 'createdAt:asc', label: 'Oldest Created' },
  { value: 'dueAt:asc', label: 'Due Date: Soonest First' },
  { value: 'dueAt:desc', label: 'Due Date: Latest First' },
];

export default function AssignmentsPage() {
  const { user } = useAuth();
  return <AssignmentsPageInner key={`${user?.id ?? 'anon'}-${user?.organizationId ?? 'none'}`} />;
}

function AssignmentsPageInner() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = user?.role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = user?.role === SystemRole.TEAM_LEADER;
  const canManage = isOrgAdmin || isTeamLeader;
  const canLoad = Boolean(user && !isSuperAdmin);
  const timezone = user?.organization?.timezone;

  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AssignmentStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = React.useState<AssignmentPriority | ''>('');
  const [teamFilter, setTeamFilter] = React.useState('');
  const [assigneeFilter, setAssigneeFilter] = React.useState('');
  const [overdueOnly, setOverdueOnly] = React.useState(false);
  const [sortOption, setSortOption] = React.useState<SortOptionValue>('createdAt:desc');

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingAssignment, setEditingAssignment] = React.useState<AssignmentRecord | null>(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = React.useState<string | null>(null);
  const [statusDialogTarget, setStatusDialogTarget] = React.useState<{
    assignment: AssignmentRecord;
    presetStatus?: AssignmentStatus;
  } | null>(null);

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

  const [sortBy, sortOrder] = React.useMemo(() => {
    const [field, order] = sortOption.split(':') as ['createdAt' | 'dueAt', 'asc' | 'desc'];
    return [field, order] as const;
  }, [sortOption]);

  const assignmentsQuery = useQuery({
    queryKey: [
      'assignments',
      user?.id,
      user?.organizationId,
      page,
      debouncedSearch,
      statusFilter,
      priorityFilter,
      teamFilter,
      assigneeFilter,
      overdueOnly,
      sortBy,
      sortOrder,
    ],
    queryFn: () =>
      operationsService.getAssignments({
        page,
        limit: PAGE_LIMIT,
        search: debouncedSearch || undefined,
        status: statusFilter,
        priority: priorityFilter,
        teamId: teamFilter || undefined,
        assigneeId: assigneeFilter || undefined,
        overdue: overdueOnly || undefined,
        sortBy,
        sortOrder,
      }),
    placeholderData: (previousData) => previousData,
    enabled: canLoad,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview', user?.id, user?.organizationId],
    queryFn: () => operationsService.getOverviewMetrics(),
    enabled: canLoad,
  });

  const assignmentAnalyticsQuery = useQuery({
    queryKey: ['analytics', 'assignments', 'summary-30d', user?.id, user?.organizationId],
    queryFn: () =>
      analyticsService.getAssignmentAnalytics({
        preset: 'last_30_days',
        startDate: '',
        endDate: '',
        organizationId: '',
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
    enabled: canLoad,
  });

  const filterTeamsQuery = useQuery({
    queryKey: ['assignments-filter-teams', user?.id, user?.organizationId],
    queryFn: () => operationsService.getTeams(100),
    enabled: canLoad,
  });

  const filterEmployeesQuery = useQuery({
    queryKey: ['assignments-filter-employees', user?.id, user?.organizationId],
    queryFn: () => operationsService.getUsers({ limit: 50, role: SystemRole.FIELD_AGENT, sortOrder: 'asc' }),
    enabled: canLoad,
  });

  const teamOptions = React.useMemo<SelectOption[]>(() => {
    const items = filterTeamsQuery.data?.items ?? [];
    return [
      { value: '', label: isTeamLeader ? 'All My Teams' : 'All Teams' },
      ...items.map((t) => ({
        value: t.id,
        label: t.name,
        description: t.leader ? `Lead: ${t.leader.firstName} ${t.leader.lastName}` : undefined,
      })),
    ];
  }, [filterTeamsQuery.data?.items, isTeamLeader]);

  const employeeFilterOptions = React.useMemo<SelectOption[]>(() => {
    const items = filterEmployeesQuery.data?.items ?? [];
    return [
      { value: '', label: 'All Assignees' },
      ...items.map((emp) => ({
        value: emp.id,
        label: `${emp.firstName} ${emp.lastName}`,
        description: emp.employeeCode || emp.email,
      })),
    ];
  }, [filterEmployeesQuery.data?.items]);

  const items = React.useMemo(
    () => assignmentsQuery.data?.items ?? [],
    [assignmentsQuery.data?.items],
  );
  const meta = assignmentsQuery.data?.meta;
  const overview = overviewQuery.data;
  const summaryMetrics = assignmentAnalyticsQuery.data?.metrics;

  const hasFilters = Boolean(
    searchInput.trim() ||
      statusFilter ||
      priorityFilter ||
      teamFilter ||
      assigneeFilter ||
      overdueOnly ||
      sortOption !== 'createdAt:desc',
  );

  const selectedSummaryRow = React.useMemo(
    () => items.find((a) => a.id === selectedAssignmentId) ?? null,
    [items, selectedAssignmentId],
  );

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('');
    setPriorityFilter('');
    setTeamFilter('');
    setAssigneeFilter('');
    setOverdueOnly(false);
    setSortOption('createdAt:desc');
    setPage(1);
  };

  if (assignmentsQuery.isLoading && !assignmentsQuery.data) {
    return <AssignmentsPageSkeleton />;
  }

  if (assignmentsQuery.isError && !assignmentsQuery.data) {
    const message =
      assignmentsQuery.error instanceof ApiClientError
        ? assignmentsQuery.error.message
        : 'Unable to load field assignments.';
    return <ErrorState description={message} onRetry={() => void assignmentsQuery.refetch()} />;
  }

  const columns: DataTableColumn<AssignmentRecord>[] = [
    {
      key: 'title',
      header: 'Assignment',
      render: (row) => (
        <div className="flex max-w-[220px] min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
            <Briefcase className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground" title={row.title}>
              {row.title}
            </p>
            <p className="truncate text-xs text-muted">
              {row.scheduledStart
                ? `Scheduled ${formatAssignmentDate(row.scheduledStart, timezone, true)}`
                : `Created ${formatAssignmentDate(row.createdAt, timezone)}`}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer Site',
      render: (row) => (
        <div className="max-w-[175px] min-w-0">
          <p className="truncate text-xs font-medium text-foreground" title={row.customer.name}>
            {row.customer.name}
          </p>
          <p className="truncate text-[11px] text-muted">
            {row.customer.city || row.customer.addressLine1 || 'Location summary unavailable'}
          </p>
        </div>
      ),
    },
    {
      key: 'assignee',
      header: 'Assignee & Team',
      render: (row) => (
        <div className="max-w-[175px] min-w-0">
          <p className="truncate text-xs font-medium text-foreground">
            {row.assignee
              ? `${row.assignee.firstName} ${row.assignee.lastName}`
              : 'Unassigned Employee'}
          </p>
          <p className="truncate text-[11px] text-muted">
            {row.team?.name ?? 'No team'}
            {row.assignee?.employeeCode ? ` · ${row.assignee.employeeCode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'priorityDue',
      header: 'Priority & Due',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => {
        const due = formatAssignmentDueSummary(row.dueAt, row.status, timezone);
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <StatusBadge status={row.priority} />
              {due.overdue ? <StatusBadge status="OVERDUE" /> : null}
            </div>
            <p
              className={`text-xs ${due.overdue ? 'font-medium text-danger-text' : 'text-muted'}`}
            >
              {due.label}
              {due.overdue ? ` · ${due.statusHint}` : ''}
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
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <div
          className="flex items-center justify-end gap-1 whitespace-nowrap"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="px-2"
            title="Inspect assignment details"
            aria-label={`Inspect ${row.title}`}
            data-testid={`inspect-assignment-${row.id}`}
            onClick={() => setSelectedAssignmentId(row.id)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Inspect</span>
          </Button>
          {canManage ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="px-2"
                title="Edit or reassign task"
                aria-label={`Edit ${row.title}`}
                data-testid={`edit-assignment-${row.id}`}
                onClick={() => {
                  setEditingAssignment(row);
                  setFormOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">Edit</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="px-2"
                title="Update assignment status"
                aria-label={`Update status for ${row.title}`}
                data-testid={`status-assignment-${row.id}`}
                onClick={() => setStatusDialogTarget({ assignment: row })}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">Update status</span>
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const kpiIsLoading = overviewQuery.isLoading && assignmentAnalyticsQuery.isLoading;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Field Assignments</h1>
          <p className="mt-1 text-sm text-muted">
            {isTeamLeader
              ? `Dispatch, prioritize, and track field assignments strictly within your led team(s).`
              : `Schedule, dispatch, and track field task execution across ${user?.organization?.name ?? 'your organization'}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void assignmentsQuery.refetch();
              void overviewQuery.refetch();
              void assignmentAnalyticsQuery.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
          {canManage ? (
            <Button
              type="button"
              data-testid="new-assignment-button"
              onClick={() => {
                setEditingAssignment(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Assignment
            </Button>
          ) : null}
        </div>
      </div>

      {assignmentsQuery.isError && assignmentsQuery.data ? (
        <InlineErrorBanner
          message="Unable to refresh assignments list. Showing last loaded records."
          onRetry={() => void assignmentsQuery.refetch()}
        />
      ) : null}

      {/* Role-Scoped Operational Summary */}
      <section aria-label="Assignment workload summary">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiStatCard
            label="Active Backlog"
            value={overview?.activeAssignments ?? null}
            isLoading={overviewQuery.isLoading && overview?.activeAssignments === undefined}
            icon={Briefcase}
            hint={
              isTeamLeader
                ? 'Open tasks in your team scope'
                : 'Pending, assigned, or in progress'
            }
            definition="All non-archived assignments currently in PENDING, ASSIGNED, or IN_PROGRESS status within your authorized scope."
          />
          <KpiStatCard
            label="In Progress"
            periodLabel="30d"
            value={summaryMetrics?.inProgressCount ?? null}
            isLoading={kpiIsLoading}
            icon={Clock3}
            hint={
              summaryMetrics
                ? `${formatCount(summaryMetrics.pendingCount)} pending · ${formatCount(summaryMetrics.assignedCount)} assigned`
                : 'Active field tasks'
            }
            definition="Assignments created in the last 30 days currently being executed by field employees."
          />
          <KpiStatCard
            label="Overdue Open"
            periodLabel="30d"
            value={summaryMetrics?.overdueCount ?? null}
            isLoading={kpiIsLoading}
            icon={AlertTriangle}
            hint="Past due date and not closed"
            definition="Open assignments from the last 30 days whose due date has elapsed without completion or cancellation."
          />
          <KpiStatCard
            label="Completion Rate"
            periodLabel="30d"
            value={summaryMetrics?.completionRate ?? null}
            suffix="%"
            isLoading={kpiIsLoading}
            icon={CheckCircle2}
            hint={
              summaryMetrics
                ? `${formatCount(summaryMetrics.completedCount)} completed · ${summaryMetrics.avgCompletionHours}h avg`
                : 'Non-cancelled completion share'
            }
            definition="Share of non-cancelled assignments from the last 30 days that reached COMPLETED status."
          />
        </div>
      </section>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-4">
              <Label
                htmlFor="assignments-search"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Search Assignments
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="assignments-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search assignment title, customer site, or assignee"
                  placeholder="Search title, customer, or assignee..."
                  className="pl-9"
                />
              </div>
            </div>

            <div className="lg:col-span-2">
              <Select
                id="assignments-status-filter"
                label="Status"
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val as AssignmentStatus | '');
                  setPage(1);
                }}
                options={STATUS_FILTER_OPTIONS}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                id="assignments-priority-filter"
                label="Priority"
                value={priorityFilter}
                onChange={(val) => {
                  setPriorityFilter(val as AssignmentPriority | '');
                  setPage(1);
                }}
                options={PRIORITY_FILTER_OPTIONS}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                id="assignments-team-filter"
                label="Team"
                value={teamFilter}
                loading={filterTeamsQuery.isLoading}
                onChange={(val) => {
                  setTeamFilter(val);
                  setPage(1);
                }}
                options={teamOptions}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                id="assignments-sort"
                label="Sort"
                value={sortOption}
                onChange={(val) => {
                  setSortOption(val as SortOptionValue);
                  setPage(1);
                }}
                options={SORT_OPTIONS}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border/70 pt-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-64">
                <Select
                  id="assignments-assignee-filter"
                  label="Assignee Filter"
                  value={assigneeFilter}
                  loading={filterEmployeesQuery.isLoading}
                  onChange={(val) => {
                    setAssigneeFilter(val);
                    setPage(1);
                  }}
                  options={employeeFilterOptions}
                  hint={
                    (filterEmployeesQuery.data?.meta.total ?? 0) >
                    (filterEmployeesQuery.data?.items.length ?? 0)
                      ? `First ${formatCount(filterEmployeesQuery.data?.items.length ?? 0)} of ${formatCount(filterEmployeesQuery.data?.meta.total ?? 0)} agents shown`
                      : undefined
                  }
                />
              </div>

              <Button
                type="button"
                variant={overdueOnly ? 'primary' : 'outline'}
                size="sm"
                data-testid="overdue-filter-toggle"
                onClick={() => {
                  setOverdueOnly((prev) => !prev);
                  setPage(1);
                }}
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                Overdue Open Only
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {meta ? (
                <Badge variant="outline" className="tabular-nums">
                  {formatCount(meta.total)} {meta.total === 1 ? 'assignment' : 'assignments'}
                </Badge>
              ) : null}
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="clear-assignment-filters"
                  onClick={handleClearFilters}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear Filters
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Directory Table */}
      {items.length === 0 && !assignmentsQuery.isLoading && !assignmentsQuery.isFetching ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Briefcase}
              title={hasFilters ? 'No matching assignments' : 'No assignments created yet'}
              description={
                hasFilters
                  ? 'No assignments matched the active search or filters. Clear filters to view all authorized tasks.'
                  : 'Create a field assignment to dispatch an employee to a customer site.'
              }
              action={
                hasFilters ? (
                  <Button type="button" variant="outline" size="sm" onClick={handleClearFilters}>
                    Clear Filters
                  </Button>
                ) : canManage ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setEditingAssignment(null);
                      setFormOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New Assignment
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          isLoading={assignmentsQuery.isLoading}
          isFetching={assignmentsQuery.isFetching}
          onRowClick={(row) => setSelectedAssignmentId(row.id)}
          emptyTitle="No assignments found"
          emptyDescription="Create an assignment to dispatch a field employee to a customer site."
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

      {/* Create / Edit Modal */}
      <AssignmentFormModal
        open={formOpen}
        editingAssignment={editingAssignment}
        onClose={() => {
          setFormOpen(false);
          setEditingAssignment(null);
        }}
      />

      {/* Detail Slide-Over Drawer */}
      <AssignmentDetailDrawer
        assignmentId={selectedAssignmentId}
        summaryRow={selectedSummaryRow}
        onClose={() => setSelectedAssignmentId(null)}
        onEdit={(assignment) => {
          setSelectedAssignmentId(null);
          setEditingAssignment(assignment);
          setFormOpen(true);
        }}
        onChangeStatus={(assignment, presetStatus) => {
          setStatusDialogTarget({ assignment, presetStatus });
        }}
      />

      {/* Status Transition & Cancel Confirmation Dialog */}
      <AssignmentStatusDialog
        assignment={statusDialogTarget?.assignment ?? null}
        presetStatus={statusDialogTarget?.presetStatus}
        onClose={() => setStatusDialogTarget(null)}
      />
    </div>
  );
}
