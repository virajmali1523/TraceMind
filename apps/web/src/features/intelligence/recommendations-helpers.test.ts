import assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole, type OperationalRecommendationRecord } from '@tracemind/shared-types';
import {
  buildOutcomeEvaluationSummary,
  buildRecommendationEntityLabel,
  buildRecommendationKpiSummary,
  buildRecommendationModuleLink,
  canRoleAccessRecommendationControls,
  computeRecommendationDatePresetRange,
  doesRecTransitionRequireNotes,
  formatRecMetricValue,
  formatRecommendationEvidence,
  getAvailableRecommendationTransitions,
  getRecommendationSource,
  humanizeActionType,
  validateRecommendationDateRange,
} from './recommendations-helpers';

const baseRec: OperationalRecommendationRecord = {
  id: 'rec-1',
  organizationId: 'org-1',
  organizationName: 'Apex Realty',
  teamId: 'team-1',
  teamName: 'Alpha Field Team',
  employeeId: 'emp-1',
  employeeName: 'Rohan Kulkarni',
  customerId: null,
  customerName: null,
  sourceAnomalyId: 'anom-1',
  sourceAnomalyTitle: 'Repeated late attendance for Rohan Kulkarni',
  sourceAnomalySeverity: 'HIGH',
  sourceAnomalyStatus: 'OPEN',
  sourceAnomalyRuleCode: 'REPEATED_LATE_ATTENDANCE',
  source: 'ANOMALY_LINKED',
  ruleCode: 'REVIEW_REPEATED_LATE_ATTENDANCE',
  ruleVersion: 1,
  category: 'ATTENDANCE',
  priority: 'HIGH',
  status: 'OPEN',
  title: 'Review Repeated Late Attendance: Rohan Kulkarni',
  summary: '5 late check-ins recorded over 14 days.',
  suggestedActionType: 'SCHEDULE_AND_SHIFT_REVIEW',
  suggestedActions: ['Confirm first-stop distance vs shift start time.'],
  metricReferences: [
    {
      metricKey: 'lateCount',
      label: 'Late Check-Ins',
      observedValue: 5,
      baselineOrThreshold: 3,
      unit: 'count',
      scopeLabel: 'Rohan Kulkarni',
      periodStart: '2026-12-06',
      periodEnd: '2026-12-20',
    },
  ],
  evidence: {
    sampleSize: 8,
    occurrenceCount: 2,
    sourceEvidence: { dates: ['2026-12-18', '2026-12-19'] },
  },
  evidenceVersion: 2,
  limitations: ['Leave calendars unavailable.'],
  reportingPeriodStart: '2026-12-06T00:00:00.000Z',
  reportingPeriodEnd: '2026-12-20T00:00:00.000Z',
  aiExplanation: null,
  explanationStatus: 'NOT_REQUESTED',
  fingerprint: 'fp-1',
  firstGeneratedAt: '2026-12-18T10:00:00.000Z',
  lastEvaluatedAt: '2026-12-20T10:00:00.000Z',
  expiresAt: '2027-01-03T10:00:00.000Z',
  reviewedByUserId: null,
  reviewedByName: null,
  reviewedAt: null,
  implementedAt: null,
  createdAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

test('formatRecMetricValue distinguishes missing data cleanly from valid numbers', () => {
  assert.deepEqual(formatRecMetricValue(null, 'count'), { value: 'Unavailable', isUnavailable: true });
  assert.deepEqual(formatRecMetricValue(undefined, '%'), { value: 'Unavailable', isUnavailable: true });
  assert.equal(formatRecMetricValue(5, 'count').value, '5');
  assert.equal(formatRecMetricValue(32.5, 'percent').value, '32.5%');
  assert.equal(formatRecMetricValue(8, 'days').value, '8 days');
});

test('evidence, outcome evaluation, source, and entity helpers preserve factual grounding', () => {
  assert.equal(getRecommendationSource(baseRec), 'ANOMALY_LINKED');
  assert.equal(humanizeActionType('SCHEDULE_AND_SHIFT_REVIEW'), 'Schedule & Shift Review');
  assert.equal(buildRecommendationEntityLabel(baseRec), 'Rohan Kulkarni · Alpha Field Team');
  assert.equal(buildRecommendationModuleLink(baseRec), '/attendance?employeeId=emp-1&teamId=team-1');

  const evView = formatRecommendationEvidence(baseRec);
  assert.equal(evView.hasRawMetadata, true);
  assert.ok(evView.items.some((i) => i.label === 'Evaluated Sample Size' && i.value.includes('8')));
  assert.ok(evView.items.some((i) => i.label === 'Recurring Observations' && i.value === '2x'));

  const outcome = buildOutcomeEvaluationSummary(baseRec);
  assert.match(outcome.baselineSummary, /Late Check-Ins: 5/);
  assert.match(outcome.implementedLabel, /Not recorded as implemented/i);
  assert.match(outcome.limitationNote, /does not perform automated counterfactual/i);
});

test('org-timezone date presets and range validation reject invalid or oversized windows', () => {
  const now = new Date('2026-12-21T02:00:00.000Z'); // Dec 20 21:00 in America/New_York
  const nyToday = computeRecommendationDatePresetRange('today', 'America/New_York', now);
  assert.deepEqual(nyToday, { startDate: '2026-12-20', endDate: '2026-12-20' });

  const istToday = computeRecommendationDatePresetRange('today', 'Asia/Kolkata', now);
  assert.deepEqual(istToday, { startDate: '2026-12-21', endDate: '2026-12-21' });

  assert.equal(validateRecommendationDateRange('2026-12-20', '2026-12-10').valid, false);
  assert.equal(validateRecommendationDateRange('2025-01-01', '2026-12-21').valid, false);
  assert.equal(validateRecommendationDateRange('2026-12-01', '2026-12-21').valid, true);
});

test('KPI summary, lifecycle transitions, and role capabilities reflect domain rules', () => {
  const kpi = buildRecommendationKpiSummary({
    totalRecommendations: 10,
    openCount: 5,
    acknowledgedCount: 1,
    inProgressCount: 2,
    implementedCount: 1,
    dismissedCount: 1,
    expiredCount: 0,
    highPriorityOpenCount: 3,
    highPriorityCount: 4,
    byCategory: [],
    byPriority: [],
  });
  assert.equal(kpi.total, 10);
  assert.equal(kpi.pendingActionable, 8);
  assert.equal(kpi.highPriorityOpen, 3);
  assert.equal(kpi.highPriorityTotal, 4);
  assert.equal(kpi.implementedCount, 1);

  assert.deepEqual(getAvailableRecommendationTransitions('OPEN'), [
    'ACKNOWLEDGED',
    'IN_PROGRESS',
    'IMPLEMENTED',
    'DISMISSED',
  ]);
  assert.deepEqual(getAvailableRecommendationTransitions('EXPIRED'), ['OPEN']);
  assert.equal(doesRecTransitionRequireNotes('OPEN', 'IMPLEMENTED'), true);
  assert.equal(doesRecTransitionRequireNotes('OPEN', 'ACKNOWLEDGED'), false);
  assert.equal(doesRecTransitionRequireNotes('IMPLEMENTED', 'OPEN'), true);

  const oaPerms = canRoleAccessRecommendationControls(SystemRole.ORGANIZATION_ADMIN);
  assert.equal(oaPerms.canEvaluateNow, true);
  const tlPerms = canRoleAccessRecommendationControls(SystemRole.TEAM_LEADER);
  assert.equal(tlPerms.canEvaluateNow, false);
  assert.equal(tlPerms.canReviewLifecycle, true);
  const saPerms = canRoleAccessRecommendationControls(SystemRole.SUPER_ADMIN);
  assert.equal(saPerms.canViewWorkspace, false);
});
