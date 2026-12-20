'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Search } from 'lucide-react';
import { AssignmentPriority, SystemRole } from '@tracemind/shared-types';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { formatCount } from '@/lib/format';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type AssignmentRecord, operationsService } from '@/services/operations.service';
import {
  assignmentRecordToFormValues,
  buildAssignmentUpdatePayload,
  EMPTY_ASSIGNMENT_FORM,
  validateAndBuildCreatePayload,
  type AssignmentFormErrors,
  type AssignmentFormValues,
} from './assignment-helpers';

const PRIORITY_OPTIONS: SelectOption[] = [
  { value: AssignmentPriority.LOW, label: 'Low', description: 'Routine follow-up' },
  { value: AssignmentPriority.MEDIUM, label: 'Medium', description: 'Standard schedule priority' },
  { value: AssignmentPriority.HIGH, label: 'High', description: 'Elevated operational priority' },
  { value: AssignmentPriority.URGENT, label: 'Urgent', description: 'Immediate dispatch required' },
];

export function AssignmentFormModal({
  open,
  editingAssignment,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingAssignment: AssignmentRecord | null;
  onClose: () => void;
  onSaved?: (saved: AssignmentRecord) => void;
}) {
  const { user } = useAuth();
  const timezone = user?.organization?.timezone;
  const initialSnapshot = React.useMemo(
    () =>
      editingAssignment
        ? assignmentRecordToFormValues(editingAssignment, timezone)
        : EMPTY_ASSIGNMENT_FORM,
    [editingAssignment, timezone],
  );
  const modalKey = `${user?.id ?? 'anon'}-${user?.organizationId ?? 'none'}-${editingAssignment?.id ?? 'create'}-${open ? 'open' : 'closed'}`;

  return (
    <AssignmentFormModalInner
      key={modalKey}
      open={open}
      editingAssignment={editingAssignment}
      initialSnapshot={initialSnapshot}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function AssignmentFormModalInner({
  open,
  editingAssignment,
  initialSnapshot,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingAssignment: AssignmentRecord | null;
  initialSnapshot: AssignmentFormValues;
  onClose: () => void;
  onSaved?: (saved: AssignmentRecord) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const isEditing = Boolean(editingAssignment);

  const [form, setForm] = React.useState<AssignmentFormValues>(initialSnapshot);
  const [errors, setErrors] = React.useState<AssignmentFormErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  const [customerSearchInput, setCustomerSearchInput] = React.useState('');
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = React.useState('');
  const [employeeSearchInput, setEmployeeSearchInput] = React.useState('');
  const [debouncedEmployeeSearch, setDebouncedEmployeeSearch] = React.useState('');

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedCustomerSearch(customerSearchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [customerSearchInput]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedEmployeeSearch(employeeSearchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [employeeSearchInput]);

  const isDirty = React.useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initialSnapshot),
    [form, initialSnapshot],
  );

  const customersQuery = useQuery({
    queryKey: ['assignment-customer-options', user?.id, user?.organizationId, debouncedCustomerSearch],
    queryFn: () =>
      operationsService.getCustomers({
        limit: 50,
        search: debouncedCustomerSearch || undefined,
        sortOrder: 'asc',
      }),
    enabled: open && Boolean(user),
  });

  const employeesQuery = useQuery({
    queryKey: ['assignment-employee-options', user?.id, user?.organizationId, debouncedEmployeeSearch],
    queryFn: () =>
      operationsService.getUsers({
        limit: 50,
        role: SystemRole.FIELD_AGENT,
        search: debouncedEmployeeSearch || undefined,
        sortOrder: 'asc',
      }),
    enabled: open && Boolean(user),
  });

  const teamsQuery = useQuery({
    queryKey: ['assignment-team-options', user?.id, user?.organizationId],
    queryFn: () => operationsService.getTeams(100),
    enabled: open && Boolean(user),
  });

  const customerOptions = React.useMemo<SelectOption[]>(() => {
    const rows = customersQuery.data?.items ?? [];
    const options: SelectOption[] = rows.map((c) => ({
      value: c.id,
      label: c.name,
      description: [c.companyName, c.city].filter(Boolean).join(' · ') || undefined,
    }));
    if (
      editingAssignment?.customer &&
      !options.some((opt) => opt.value === editingAssignment.customer.id)
    ) {
      options.unshift({
        value: editingAssignment.customer.id,
        label: editingAssignment.customer.name,
        description: editingAssignment.customer.city || 'Current site',
      });
    }
    return options;
  }, [customersQuery.data?.items, editingAssignment]);

  const teamOptions = React.useMemo<SelectOption[]>(() => {
    const rows = teamsQuery.data?.items ?? [];
    const options: SelectOption[] = [
      { value: '', label: 'Auto / Unassigned Team', description: 'Derive from assignee if selected' },
      ...rows.map((t) => ({
        value: t.id,
        label: t.name,
        description: t.leader ? `Leader: ${t.leader.firstName} ${t.leader.lastName}` : undefined,
      })),
    ];
    if (editingAssignment?.team && !options.some((opt) => opt.value === editingAssignment.team?.id)) {
      options.push({
        value: editingAssignment.team.id,
        label: editingAssignment.team.name,
      });
    }
    return options;
  }, [teamsQuery.data?.items, editingAssignment]);

  const employeeOptions = React.useMemo<SelectOption[]>(() => {
    const rows = employeesQuery.data?.items ?? [];
    const activeRows = rows.filter((u) => u.status === 'ACTIVE');
    const options: SelectOption[] = [
      { value: '', label: 'Assign Later (Queue as Pending / Team)', description: 'Leave unassigned' },
      ...activeRows.map((emp) => ({
        value: emp.id,
        label: `${emp.firstName} ${emp.lastName}`,
        description: [emp.employeeCode, emp.email].filter(Boolean).join(' · '),
      })),
    ];
    if (
      editingAssignment?.assignee &&
      !options.some((opt) => opt.value === editingAssignment.assignee?.id)
    ) {
      options.push({
        value: editingAssignment.assignee.id,
        label: `${editingAssignment.assignee.firstName} ${editingAssignment.assignee.lastName}`,
        description: editingAssignment.assignee.employeeCode || editingAssignment.assignee.email,
      });
    }
    return options;
  }, [employeesQuery.data?.items, editingAssignment]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingAssignment) {
        const { payload, errors: validationErrors } = buildAssignmentUpdatePayload(
          form,
          initialSnapshot,
        );
        if (!payload || Object.keys(validationErrors).length > 0) {
          setErrors(validationErrors);
          throw new Error('VALIDATION_FAILED');
        }
        if (Object.keys(payload).length === 0) {
          return editingAssignment;
        }
        return operationsService.updateAssignment(editingAssignment.id, payload);
      }

      const { payload, errors: validationErrors } = validateAndBuildCreatePayload(form);
      if (!payload || Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        throw new Error('VALIDATION_FAILED');
      }
      return operationsService.createAssignment(payload);
    },
    onSuccess: (saved) => {
      notify({
        tone: 'success',
        title: isEditing ? 'Assignment updated' : 'Assignment created',
        description: saved.title,
      });
      void queryClient.invalidateQueries({
        predicate: (query) =>
          Array.isArray(query.queryKey) &&
          (query.queryKey[0] === 'assignments' ||
            query.queryKey[0] === 'assignment-detail' ||
            query.queryKey[0] === 'analytics'),
      });
      onSaved?.(saved);
      onClose();
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'VALIDATION_FAILED') {
        setFormError('Please correct the highlighted fields before saving.');
        return;
      }
      setFormError(
        err instanceof ApiClientError ? err.message : 'Unable to save assignment changes.',
      );
    },
  });

  const handleAttemptClose = () => {
    if (saveMutation.isPending) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const updateField = <K extends keyof AssignmentFormValues>(
    field: K,
    value: AssignmentFormValues[K],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (formError) setFormError(null);
    if (confirmDiscard) setConfirmDiscard(false);
  };

  const customerTotal = customersQuery.data?.meta.total ?? customerOptions.length;
  const customerLoaded = customersQuery.data?.items.length ?? 0;
  const employeeTotal = employeesQuery.data?.meta.total ?? 0;
  const employeeLoaded = employeesQuery.data?.items.length ?? 0;

  return (
    <Modal
      open={open}
      onClose={handleAttemptClose}
      title={isEditing ? 'Edit & Reassign Task' : 'Create Field Assignment'}
      description={
        isEditing
          ? 'Update customer site details, team ownership, field assignee, or target schedule.'
          : 'Dispatch a customer site task to a field employee or team within your permitted scope.'
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
      >
        {formError ? <InlineErrorBanner message={formError} /> : null}

        {confirmDiscard ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-text"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Unsaved changes will be lost. Discard changes?
            </span>
            <div className="flex items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDiscard(false)}>
                Keep Editing
              </Button>
              <Button type="button" size="sm" variant="danger" onClick={onClose}>
                Discard
              </Button>
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="asnTitle">Assignment Title *</Label>
          <Input
            id="asnTitle"
            required
            maxLength={160}
            placeholder="Site inspection & buyer walkthrough"
            value={form.title}
            aria-invalid={Boolean(errors.title)}
            onChange={(e) => updateField('title', e.target.value)}
          />
          {errors.title ? <p className="text-xs text-danger-text">{errors.title}</p> : null}
        </div>

        {/* Searchable Customer Picker */}
        <div className="space-y-2 rounded-lg border border-border bg-surface-subtle/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <Label htmlFor="asnCustomerSearch" className="text-xs font-semibold uppercase tracking-wide text-muted">
              Customer Site *
            </Label>
            {customerTotal > customerLoaded ? (
              <span className="text-[11px] text-muted">
                Showing {formatCount(customerLoaded)} of {formatCount(customerTotal)} — search to narrow
              </span>
            ) : null}
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
              aria-hidden="true"
            />
            <Input
              id="asnCustomerSearch"
              value={customerSearchInput}
              onChange={(e) => setCustomerSearchInput(e.target.value)}
              placeholder="Search customer sites by name, company, or city..."
              className="pl-9"
              aria-label="Search customer sites for assignment"
            />
          </div>
          <Select
            id="asnCustomer"
            value={form.customerId}
            onChange={(val) => updateField('customerId', val)}
            options={customerOptions}
            loading={customersQuery.isFetching}
            placeholder="Select a customer site..."
            emptyLabel="No matching customers found"
            error={errors.customerId}
          />
        </div>

        {/* Team & Employee Assignment */}
        <div className="space-y-3 rounded-lg border border-border bg-surface-subtle/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              Team & Field Assignee
            </span>
            {employeeTotal > employeeLoaded ? (
              <span className="text-[11px] text-muted">
                Showing {formatCount(employeeLoaded)} of {formatCount(employeeTotal)} agents — search to narrow
              </span>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="asnTeam"
              label="Team Scope"
              value={form.teamId}
              onChange={(val) => updateField('teamId', val)}
              options={teamOptions}
              loading={teamsQuery.isFetching}
              placeholder="Auto / Unassigned Team"
              hint={
                user?.role === SystemRole.TEAM_LEADER
                  ? 'Scoped to your led team(s)'
                  : 'Optional team association'
              }
            />

            <div className="space-y-1.5">
              <Label htmlFor="asnEmployeeSearch">Find Field Employee</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <Input
                  id="asnEmployeeSearch"
                  value={employeeSearchInput}
                  onChange={(e) => setEmployeeSearchInput(e.target.value)}
                  placeholder="Filter by agent name or code..."
                  className="pl-9"
                  aria-label="Filter field employees"
                />
              </div>
            </div>
          </div>

          <Select
            id="asnEmployee"
            label="Field Employee"
            value={form.assigneeId}
            onChange={(val) => updateField('assigneeId', val)}
            options={employeeOptions}
            loading={employeesQuery.isFetching}
            placeholder="Assign later"
            emptyLabel="No active field employees matched"
            error={errors.assigneeId}
            hint={
              form.assigneeId && !form.teamId
                ? 'Team will be auto-linked from employee team membership when created.'
                : undefined
            }
          />
        </div>

        {/* Priority & Schedule */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            id="asnPriority"
            label="Priority"
            value={form.priority}
            onChange={(val) => updateField('priority', val as AssignmentPriority)}
            options={PRIORITY_OPTIONS}
          />

          <div className="space-y-1.5">
            <Label htmlFor="asnDue">Due Date</Label>
            <Input
              id="asnDue"
              type="date"
              value={form.dueDate}
              aria-invalid={Boolean(errors.dueDate)}
              onChange={(e) => updateField('dueDate', e.target.value)}
            />
            {errors.dueDate ? <p className="text-xs text-danger-text">{errors.dueDate}</p> : null}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="asnSchedStart">Scheduled Start (Optional)</Label>
            <Input
              id="asnSchedStart"
              type="datetime-local"
              value={form.scheduledStart}
              aria-invalid={Boolean(errors.scheduledStart)}
              onChange={(e) => updateField('scheduledStart', e.target.value)}
            />
            {errors.scheduledStart ? (
              <p className="text-xs text-danger-text">{errors.scheduledStart}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asnSchedEnd">Scheduled End (Optional)</Label>
            <Input
              id="asnSchedEnd"
              type="datetime-local"
              value={form.scheduledEnd}
              aria-invalid={Boolean(errors.scheduledEnd)}
              onChange={(e) => updateField('scheduledEnd', e.target.value)}
            />
            {errors.scheduledEnd ? (
              <p className="text-xs text-danger-text">{errors.scheduledEnd}</p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="asnDesc">Instructions / Site Notes</Label>
          <textarea
            id="asnDesc"
            rows={3}
            maxLength={2000}
            placeholder="Checklist items, arrival notes, or customer instructions..."
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          {errors.description ? (
            <p className="text-xs text-danger-text">{errors.description}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={handleAttemptClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            isLoading={saveMutation.isPending}
            data-testid="save-assignment-button"
          >
            {isEditing ? 'Save Changes' : 'Create Assignment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
