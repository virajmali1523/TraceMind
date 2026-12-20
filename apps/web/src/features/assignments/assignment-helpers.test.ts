import assert from 'node:assert/strict';
import test from 'node:test';
import { AssignmentPriority, AssignmentStatus } from '@tracemind/shared-types';
import {
  assignmentRecordToFormValues,
  buildAssignmentUpdatePayload,
  formatAssignmentDueSummary,
  isAssignmentOverdue,
  isConfirmationRequiredForStatus,
  validateAndBuildCreatePayload,
  EMPTY_ASSIGNMENT_FORM,
} from './assignment-helpers';
import type { AssignmentRecord } from '@/services/operations.service';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const CUST_ID = '11111111-1111-4111-8111-111111111111';
const TEAM_ID = '22222222-2222-4222-8222-222222222222';
const EMP_ID = '33333333-3333-4333-8333-333333333333';

test('isAssignmentOverdue marks only non-terminal past-due tasks as overdue', () => {
  assert.equal(
    isAssignmentOverdue({ dueAt: '2026-12-19T12:00:00.000Z', status: AssignmentStatus.ASSIGNED }, NOW),
    true,
  );
  assert.equal(
    isAssignmentOverdue(
      { dueAt: '2026-12-19T12:00:00.000Z', status: AssignmentStatus.IN_PROGRESS },
      NOW,
    ),
    true,
  );
  assert.equal(
    isAssignmentOverdue(
      { dueAt: '2026-12-19T12:00:00.000Z', status: AssignmentStatus.COMPLETED },
      NOW,
    ),
    false,
  );
  assert.equal(
    isAssignmentOverdue(
      { dueAt: '2026-12-19T12:00:00.000Z', status: AssignmentStatus.CANCELLED },
      NOW,
    ),
    false,
  );
  assert.equal(
    isAssignmentOverdue({ dueAt: null, status: AssignmentStatus.PENDING }, NOW),
    false,
  );
});

test('formatAssignmentDueSummary reports overdue days cleanly without failing on flexible dates', () => {
  const overdue = formatAssignmentDueSummary(
    '2026-12-17T10:00:00.000Z',
    AssignmentStatus.PENDING,
    'Asia/Kolkata',
    NOW,
  );
  assert.equal(overdue.overdue, true);
  assert.equal(overdue.statusHint, '3d overdue');

  const flexible = formatAssignmentDueSummary(null, AssignmentStatus.ASSIGNED, 'UTC', NOW);
  assert.equal(flexible.label, 'Flexible');
  assert.equal(flexible.overdue, false);
});

test('validateAndBuildCreatePayload validates required fields, schedule chronology, and optional values', () => {
  const invalid = validateAndBuildCreatePayload({
    ...EMPTY_ASSIGNMENT_FORM,
    title: 'Hi',
    customerId: 'not-a-uuid',
    scheduledStart: '2026-12-22T14:00',
    scheduledEnd: '2026-12-22T12:00',
  });
  assert.equal(invalid.payload, undefined);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.customerId);
  assert.ok(invalid.errors.scheduledEnd);

  const valid = validateAndBuildCreatePayload({
    ...EMPTY_ASSIGNMENT_FORM,
    title: 'Inspect North Tower',
    customerId: CUST_ID,
    teamId: TEAM_ID,
    assigneeId: EMP_ID,
    priority: AssignmentPriority.HIGH,
    dueDate: '2026-12-25',
  });
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.payload?.title, 'Inspect North Tower');
  assert.equal(valid.payload?.dueAt, '2026-12-25T12:00:00.000Z');
  assert.equal(valid.payload?.priority, 'HIGH');
});

test('buildAssignmentUpdatePayload emits only changed fields including null clears', () => {
  const baseRecord: AssignmentRecord = {
    id: '44444444-4444-4444-8444-444444444444',
    title: 'Inspect North Tower',
    description: 'Initial notes',
    status: AssignmentStatus.ASSIGNED,
    priority: AssignmentPriority.MEDIUM,
    dueAt: '2026-12-25T12:00:00.000Z',
    scheduledStart: null,
    scheduledEnd: null,
    completedAt: null,
    createdAt: '2026-12-18T08:00:00.000Z',
    customer: { id: CUST_ID, name: 'North Tower', city: 'Pune' },
    assignee: { id: EMP_ID, firstName: 'Aarav', lastName: 'Patel' },
    team: { id: TEAM_ID, name: 'Alpha Team' },
  };
  const snapshot = assignmentRecordToFormValues(baseRecord, 'UTC');
  const patch = buildAssignmentUpdatePayload(
    {
      ...snapshot,
      priority: AssignmentPriority.URGENT,
      assigneeId: '',
      dueDate: '',
    },
    snapshot,
  );
  assert.deepEqual(patch.errors, {});
  assert.deepEqual(patch.payload, {
    priority: AssignmentPriority.URGENT,
    assigneeId: null,
    dueAt: null,
  });
});

test('isConfirmationRequiredForStatus flags destructive or terminal transitions', () => {
  assert.equal(
    isConfirmationRequiredForStatus(AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS),
    false,
  );
  assert.equal(
    isConfirmationRequiredForStatus(AssignmentStatus.IN_PROGRESS, AssignmentStatus.COMPLETED),
    true,
  );
  assert.equal(
    isConfirmationRequiredForStatus(AssignmentStatus.ASSIGNED, AssignmentStatus.CANCELLED),
    true,
  );
  assert.equal(
    isConfirmationRequiredForStatus(AssignmentStatus.CANCELLED, AssignmentStatus.ASSIGNED),
    true,
  );
});
