import { AssignmentPriority, AssignmentStatus } from '@tracemind/shared-types';
import { createAssignmentSchema, type CreateAssignmentInput } from '@tracemind/validation';
import type { AssignmentRecord } from '@/services/operations.service';

export interface AssignmentFormValues {
  title: string;
  description: string;
  customerId: string;
  teamId: string;
  assigneeId: string;
  priority: AssignmentPriority;
  dueDate: string;
  scheduledStart: string;
  scheduledEnd: string;
}

export type AssignmentFormErrors = Partial<Record<keyof AssignmentFormValues, string>>;

export const EMPTY_ASSIGNMENT_FORM: AssignmentFormValues = {
  title: '',
  description: '',
  customerId: '',
  teamId: '',
  assigneeId: '',
  priority: AssignmentPriority.MEDIUM,
  dueDate: '',
  scheduledStart: '',
  scheduledEnd: '',
};

const TERMINAL_STATUSES = new Set<AssignmentStatus>([
  AssignmentStatus.COMPLETED,
  AssignmentStatus.CANCELLED,
]);

export function isAssignmentTerminal(status: AssignmentStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function isAssignmentOverdue(
  assignment: Pick<AssignmentRecord, 'dueAt' | 'status'>,
  now: Date = new Date(),
): boolean {
  if (!assignment.dueAt || isAssignmentTerminal(assignment.status)) {
    return false;
  }
  const due = new Date(assignment.dueAt);
  if (Number.isNaN(due.getTime())) {
    return false;
  }
  return due.getTime() < now.getTime();
}

export function formatAssignmentDate(
  iso: string | null | undefined,
  timezone?: string,
  includeTime = false,
): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const options: Intl.DateTimeFormatOptions = includeTime
    ? {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        ...(timezone ? { timeZone: timezone } : {}),
      }
    : {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        ...(timezone ? { timeZone: timezone } : {}),
      };
  try {
    return new Intl.DateTimeFormat('en-US', options).format(date);
  } catch {
    const fallbackOptions: Intl.DateTimeFormatOptions = includeTime
      ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric', year: 'numeric' };
    return new Intl.DateTimeFormat('en-US', fallbackOptions).format(date);
  }
}

export function formatAssignmentDueSummary(
  dueAt: string | null | undefined,
  status: AssignmentStatus,
  timezone?: string,
  now: Date = new Date(),
): { label: string; overdue: boolean; statusHint: string } {
  if (!dueAt) {
    return { label: 'Flexible', overdue: false, statusHint: 'No due date set' };
  }
  const formatted = formatAssignmentDate(dueAt, timezone, false);
  if (formatted === '—') {
    return { label: 'Flexible', overdue: false, statusHint: 'No due date set' };
  }
  const overdue = isAssignmentOverdue({ dueAt, status }, now);
  if (overdue) {
    const due = new Date(dueAt);
    const diffDays = Math.max(1, Math.floor((now.getTime() - due.getTime()) / 86_400_000));
    return {
      label: formatted,
      overdue: true,
      statusHint: `${diffDays}d overdue`,
    };
  }
  if (status === AssignmentStatus.COMPLETED) {
    return { label: formatted, overdue: false, statusHint: 'Completed' };
  }
  if (status === AssignmentStatus.CANCELLED) {
    return { label: formatted, overdue: false, statusHint: 'Cancelled' };
  }
  return { label: formatted, overdue: false, statusHint: 'On schedule' };
}

export function isoToDateInput(iso: string | null | undefined, timezone?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function isoToDateTimeLocalInput(iso: string | null | undefined, timezone?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(timezone ? { timeZone: timezone } : {}),
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const hh = get('hour') === '24' ? '00' : get('hour');
    return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}`;
  } catch {
    return date.toISOString().slice(0, 16);
  }
}

export function dateInputToIso(dateInput: string): string | undefined {
  const trimmed = dateInput.trim();
  if (!trimmed) return undefined;
  // Use 12:00 UTC so date-only deadlines render as the same calendar date across standard timezones
  const parsed = new Date(`${trimmed}T12:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function dateTimeLocalToIso(localInput: string): string | undefined {
  const trimmed = localInput.trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function assignmentRecordToFormValues(
  record: AssignmentRecord,
  timezone?: string,
): AssignmentFormValues {
  return {
    title: record.title,
    description: record.description ?? '',
    customerId: record.customer.id,
    teamId: record.team?.id ?? '',
    assigneeId: record.assignee?.id ?? '',
    priority: record.priority,
    dueDate: isoToDateInput(record.dueAt, timezone),
    scheduledStart: isoToDateTimeLocalInput(record.scheduledStart, timezone),
    scheduledEnd: isoToDateTimeLocalInput(record.scheduledEnd, timezone),
  };
}

export function validateAndBuildCreatePayload(form: AssignmentFormValues): {
  payload?: CreateAssignmentInput;
  errors: AssignmentFormErrors;
} {
  const errors: AssignmentFormErrors = {};
  const title = form.title.trim();
  const description = form.description.trim();
  const dueIso = dateInputToIso(form.dueDate);
  const startIso = dateTimeLocalToIso(form.scheduledStart);
  const endIso = dateTimeLocalToIso(form.scheduledEnd);

  if (form.dueDate.trim() && !dueIso) {
    errors.dueDate = 'Enter a valid due date.';
  }
  if (form.scheduledStart.trim() && !startIso) {
    errors.scheduledStart = 'Enter a valid scheduled start date and time.';
  }
  if (form.scheduledEnd.trim() && !endIso) {
    errors.scheduledEnd = 'Enter a valid scheduled end date and time.';
  }
  if (startIso && endIso && new Date(endIso).getTime() <= new Date(startIso).getTime()) {
    errors.scheduledEnd = 'Scheduled end must be later than scheduled start.';
  }

  const candidate = {
    title,
    ...(description ? { description } : {}),
    customerId: form.customerId,
    ...(form.teamId ? { teamId: form.teamId } : {}),
    ...(form.assigneeId ? { assigneeId: form.assigneeId } : {}),
    priority: form.priority,
    ...(dueIso ? { dueAt: dueIso } : {}),
    ...(startIso ? { scheduledStart: startIso } : {}),
    ...(endIso ? { scheduledEnd: endIso } : {}),
  };

  const parsed = createAssignmentSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof AssignmentFormValues | undefined;
      if (key && !errors[key]) {
        errors[key] = issue.message;
      }
    }
  }

  if (Object.keys(errors).length > 0 || !parsed.success) {
    return { errors };
  }
  return { payload: parsed.data, errors: {} };
}

export function buildAssignmentUpdatePayload(
  form: AssignmentFormValues,
  initialSnapshot: AssignmentFormValues,
): {
  payload?: Record<string, unknown>;
  errors: AssignmentFormErrors;
} {
  const { errors } = validateAndBuildCreatePayload(form);
  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  const patch: Record<string, unknown> = {};
  if (form.title.trim() !== initialSnapshot.title.trim()) {
    patch.title = form.title.trim();
  }
  if (form.description.trim() !== initialSnapshot.description.trim()) {
    patch.description = form.description.trim();
  }
  if (form.customerId !== initialSnapshot.customerId) {
    patch.customerId = form.customerId;
  }
  if (form.teamId !== initialSnapshot.teamId) {
    patch.teamId = form.teamId || null;
  }
  if (form.assigneeId !== initialSnapshot.assigneeId) {
    patch.assigneeId = form.assigneeId || null;
  }
  if (form.priority !== initialSnapshot.priority) {
    patch.priority = form.priority;
  }
  if (form.dueDate !== initialSnapshot.dueDate) {
    patch.dueAt = form.dueDate.trim() ? dateInputToIso(form.dueDate) : null;
  }
  if (form.scheduledStart !== initialSnapshot.scheduledStart) {
    patch.scheduledStart = form.scheduledStart.trim()
      ? dateTimeLocalToIso(form.scheduledStart)
      : null;
  }
  if (form.scheduledEnd !== initialSnapshot.scheduledEnd) {
    patch.scheduledEnd = form.scheduledEnd.trim()
      ? dateTimeLocalToIso(form.scheduledEnd)
      : null;
  }

  return { payload: patch, errors: {} };
}

export function isConfirmationRequiredForStatus(
  fromStatus: AssignmentStatus,
  toStatus: AssignmentStatus,
): boolean {
  if (fromStatus === toStatus) return false;
  if (toStatus === AssignmentStatus.CANCELLED || toStatus === AssignmentStatus.COMPLETED) {
    return true;
  }
  return isAssignmentTerminal(fromStatus);
}

export function formatStatusLabel(status: AssignmentStatus | AssignmentPriority): string {
  switch (status) {
    case AssignmentStatus.PENDING:
      return 'Pending';
    case AssignmentStatus.ASSIGNED:
      return 'Assigned';
    case AssignmentStatus.IN_PROGRESS:
      return 'In Progress';
    case AssignmentStatus.COMPLETED:
      return 'Completed';
    case AssignmentStatus.CANCELLED:
      return 'Cancelled';
    case AssignmentPriority.LOW:
      return 'Low';
    case AssignmentPriority.MEDIUM:
      return 'Medium';
    case AssignmentPriority.HIGH:
      return 'High';
    case AssignmentPriority.URGENT:
      return 'Urgent';
    default:
      return String(status);
  }
}
