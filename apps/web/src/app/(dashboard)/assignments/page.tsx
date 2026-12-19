'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Plus, Search } from 'lucide-react';
import {
  AssignmentPriority,
  AssignmentStatus,
  SystemRole,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type AssignmentRecord, operationsService } from '@/services/operations.service';

const PRIORITY_BADGE: Record<AssignmentPriority, 'outline' | 'secondary' | 'warning' | 'danger'> = {
  [AssignmentPriority.LOW]: 'outline',
  [AssignmentPriority.MEDIUM]: 'secondary',
  [AssignmentPriority.HIGH]: 'warning',
  [AssignmentPriority.URGENT]: 'danger',
};

const STATUS_BADGE: Record<AssignmentStatus, 'outline' | 'secondary' | 'warning' | 'success' | 'danger'> = {
  [AssignmentStatus.PENDING]: 'outline',
  [AssignmentStatus.ASSIGNED]: 'secondary',
  [AssignmentStatus.IN_PROGRESS]: 'warning',
  [AssignmentStatus.COMPLETED]: 'success',
  [AssignmentStatus.CANCELLED]: 'danger',
};

export default function AssignmentsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AssignmentStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = React.useState<AssignmentPriority | ''>('');
  const [createOpen, setCreateOpen] = React.useState(false);

  const [form, setForm] = React.useState({
    title: '',
    description: '',
    customerId: '',
    assigneeId: '',
    teamId: '',
    priority: AssignmentPriority.MEDIUM,
    dueAt: '',
  });

  const assignmentsQuery = useQuery({
    queryKey: ['assignments', user?.organizationId, search, statusFilter, priorityFilter],
    queryFn: () =>
      operationsService.getAssignments({
        search: search.trim() || undefined,
        status: statusFilter,
        priority: priorityFilter,
      }),
    enabled: Boolean(user),
  });

  const customersQuery = useQuery({
    queryKey: ['customers-options', user?.organizationId],
    queryFn: () => operationsService.getCustomers(),
    enabled: createOpen,
  });

  const employeesQuery = useQuery({
    queryKey: ['employees-options', user?.organizationId],
    queryFn: () => operationsService.getUsers({ limit: 50, role: SystemRole.FIELD_AGENT }),
    enabled: createOpen,
  });

  const teamsQuery = useQuery({
    queryKey: ['teams-options', user?.organizationId],
    queryFn: () => operationsService.getTeams(50),
    enabled: createOpen,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      operationsService.createAssignment({
        title: form.title,
        description: form.description || undefined,
        customerId: form.customerId,
        assigneeId: form.assigneeId || undefined,
        teamId: form.teamId || undefined,
        priority: form.priority,
        dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
      }),
    onSuccess: () => {
      notify({ tone: 'success', title: 'Assignment created' });
      setCreateOpen(false);
      setForm({
        title: '',
        description: '',
        customerId: '',
        assigneeId: '',
        teamId: '',
        priority: AssignmentPriority.MEDIUM,
        dueAt: '',
      });
      void queryClient.invalidateQueries({ queryKey: ['assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Creation failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to create assignment',
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AssignmentStatus }) =>
      operationsService.updateAssignmentStatus(id, status),
    onSuccess: () => {
      notify({ tone: 'success', title: 'Assignment status updated' });
      void queryClient.invalidateQueries({ queryKey: ['assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to update status',
      });
    },
  });

  if (assignmentsQuery.isError) {
    const message =
      assignmentsQuery.error instanceof ApiClientError
        ? assignmentsQuery.error.message
        : 'Unable to load assignments.';
    return <ErrorState description={message} onRetry={() => void assignmentsQuery.refetch()} />;
  }

  const columns: DataTableColumn<AssignmentRecord>[] = [
    {
      key: 'title',
      header: 'Assignment',
      render: (row) => (
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Briefcase className="h-4 w-4" />
          </div>
          <div>
            <p className="font-semibold text-foreground">{row.title}</p>
            <p className="text-xs text-muted">
              {row.customer.name} {row.customer.city ? `• ${row.customer.city}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'assignee',
      header: 'Assigned To',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-foreground">
            {row.assignee
              ? `${row.assignee.firstName} ${row.assignee.lastName}`
              : 'Unassigned Employee'}
          </p>
          <p className="text-[11px] text-muted">{row.team?.name ?? 'No team'}</p>
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (row) => <Badge variant={PRIORITY_BADGE[row.priority]}>{row.priority}</Badge>,
    },
    {
      key: 'dueAt',
      header: 'Due',
      render: (row) => (
        <span className="text-xs text-muted">
          {row.dueAt ? new Date(row.dueAt).toLocaleDateString() : 'Flexible'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="flex items-center gap-2">
          <Badge variant={STATUS_BADGE[row.status]}>{row.status}</Badge>
          <select
            aria-label={`Change status for ${row.title}`}
            value={row.status}
            disabled={statusMutation.isPending}
            onChange={(e) =>
              statusMutation.mutate({
                id: row.id,
                status: e.target.value as AssignmentStatus,
              })
            }
            className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
          >
            {Object.values(AssignmentStatus).map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Field Assignments</h1>
          <p className="mt-1 text-sm text-muted">
            {user?.role === SystemRole.TEAM_LEADER
              ? 'Dispatch and track field tasks strictly within your assigned team.'
              : 'Schedule, prioritize, and dispatch field tasks across customers and teams.'}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Assignment
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search assignment title or customer"
            placeholder="Search assignment title or customer..."
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as AssignmentStatus | '')}
          className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          {Object.values(AssignmentStatus).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as AssignmentPriority | '')}
          className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm"
          aria-label="Filter by priority"
        >
          <option value="">All Priorities</option>
          {Object.values(AssignmentPriority).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={columns}
        data={assignmentsQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={assignmentsQuery.isLoading}
        isFetching={assignmentsQuery.isFetching}
        emptyTitle="No assignments found"
        emptyDescription="Create an assignment to dispatch a field employee to a customer site."
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Field Assignment"
        description="Assign a customer site task to a team or field employee within your permitted scope."
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="asnTitle">Title</Label>
            <Input
              id="asnTitle"
              required
              placeholder="Site inspection & buyer walkthrough"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="asnCustomer">Customer Site</Label>
            <select
              id="asnCustomer"
              required
              value={form.customerId}
              onChange={(e) => setForm((p) => ({ ...p, customerId: e.target.value }))}
              className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
            >
              <option value="">Select customer...</option>
              {(customersQuery.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.city ? `(${c.city})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="asnTeam">Team</Label>
              <select
                id="asnTeam"
                value={form.teamId}
                onChange={(e) => setForm((p) => ({ ...p, teamId: e.target.value }))}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
              >
                <option value="">Auto / None</option>
                {(teamsQuery.data?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="asnEmployee">Field Employee</Label>
              <select
                id="asnEmployee"
                value={form.assigneeId}
                onChange={(e) => setForm((p) => ({ ...p, assigneeId: e.target.value }))}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
              >
                <option value="">Assign later</option>
                {(employeesQuery.data?.items ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} ({emp.employeeCode || emp.email})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="asnPriority">Priority</Label>
              <select
                id="asnPriority"
                value={form.priority}
                onChange={(e) =>
                  setForm((p) => ({ ...p, priority: e.target.value as AssignmentPriority }))
                }
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
              >
                {Object.values(AssignmentPriority).map((pr) => (
                  <option key={pr} value={pr}>
                    {pr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="asnDue">Due Date</Label>
              <Input
                id="asnDue"
                type="date"
                value={form.dueAt}
                onChange={(e) => setForm((p) => ({ ...p, dueAt: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="asnDesc">Instructions</Label>
            <Input
              id="asnDesc"
              placeholder="Optional checklist or site notes"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Create Assignment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
