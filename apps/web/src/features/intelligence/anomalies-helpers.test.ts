import assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole, type OperationalAnomalyRecord } from '@tracemind/shared-types';
import {
  buildActualVsExpectedRows,
  buildAnomalyEntityLabel,
  buildAnomalyKpiSummary,
  canRoleAccessAnomalyControls,
  computeAnomalyDatePresetRange,
  doesTransitionRequireNotes,
  formatMetricRecord,
  formatMetricValue,
  formatSupportingEvidence,
  getAvailableStatusTransitions,
  validateAnomalyDateRange,
} from './anomalies-helpers';

const SAMPLE_ANOMALY: OperationalAnomalyRecord = {
  id: 'anom-1',
  organizationId: 'org-1',
  organizationName: 'Apex Realty',
  teamId: 'team-1',
  teamName: 'Alpha Field Team',
  employeeId: 'emp-1',
  employeeName: 'Employee One',
  customerId: null,
  customerName: null,
  ruleCode: 'HIGH_VISIT_REJECTION_RATE',
  ruleVersion: 2,
  category: 'VISITS',
  severity: 'HIGH',
  status: 'OPEN',
  detectionMethod: 'DETERMINISTIC_RULE',
  title: 'High visit rejection rate in Alpha Field Team',
  summary: '29 of 89 reviewed visits were rejected (32.6%).',
  observationStart: '2026-12-06T00:00:00.000Z',
  observationEnd: '2026-12-19T23:59:59.999Z',
  observedMetric: {
    sampleSize: 89,
    rejectedCount: 29,
    rejectionRatePercent: 32.6,
    missingOptionalMetric: null,
    unit: 'percent',
  },
  baselineMetric: {
    maxRejectionRatePercent: 25,
    unit: 'percent',
  },
  evidence: {
    sampleSize: 89,
    rejectedVisitIds: ['v-1', 'v-2', 'v-3'],
    dates: ['2026-12-18', '2026-12-19'],
  },
  limitations: ['Evaluated only across reviewed visits; pending visits excluded.'],
  fingerprint: 'org-1:HIGH_VISIT_REJECTION_RATE:team:team-1',
  occurrenceCount: 2,
  firstDetectedAt: '2026-12-18T10:00:00.000Z',
  lastDetectedAt: '2026-12-20T10:00:00.000Z',
  aiExplanation: null,
  explanationStatus: 'NOT_REQUESTED',
  reviewedByUserId: null,
  reviewedByName: null,
  reviewedAt: null,
  resolvedAt: null,
  createdAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

test('formatMetricValue and formatMetricRecord render Unavailable instead of misleading zero for null/missing metrics', () => {
  assert.deepEqual(formatMetricValue('modifiedZScore', null), {
    value: 'Unavailable',
    isUnavailable: true,
  });
  assert.deepEqual(formatMetricValue('minDurationMinutes', 240), {
    value: '240 min',
    isUnavailable: false,
  });
  assert.deepEqual(formatMetricValue('rejectionRatePercent', 32.6), {
    value: '32.6%',
    isUnavailable: false,
  });

  const items = formatMetricRecord(SAMPLE_ANOMALY.observedMetric);
  assert.equal(items.some((i) => i.key === 'unit'), false);
  const missingItem = items.find((i) => i.key === 'missingOptionalMetric');
  assert.equal(missingItem?.value, 'Unavailable');
  assert.equal(missingItem?.isUnavailable, true);
});

test('buildActualVsExpectedRows and formatSupportingEvidence extract human-readable comparisons and bounded evidence', () => {
  const rows = buildActualVsExpectedRows(SAMPLE_ANOMALY);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.observed, '32.6%');
  assert.equal(rows[0]?.expected, '≤ 25%');

  const ev = formatSupportingEvidence(SAMPLE_ANOMALY);
  assert.equal(ev.items[0]?.label, 'Evaluated Sample Size');
  assert.equal(ev.items[0]?.value, '89 record(s)');
  assert.deepEqual(ev.datePills, ['2026-12-18', '2026-12-19']);
  assert.equal(ev.linkedRecordCount, 3);
  assert.equal(ev.linkedRecordLabel, 'Rejected visit records referenced');

  assert.equal(buildAnomalyEntityLabel(SAMPLE_ANOMALY), 'Employee One (Alpha Field Team)');
});

test('computeAnomalyDatePresetRange and validateAnomalyDateRange respect org timezone and reject inverted/oversized ranges', () => {
  const range = computeAnomalyDatePresetRange(
    'last_7_days',
    'Asia/Kolkata',
    new Date('2026-12-20T20:00:00.000Z'), // 2026-12-21 01:30 IST
  );
  assert.equal(range.endDate, '2026-12-21');
  assert.equal(range.startDate, '2026-12-15');

  assert.equal(validateAnomalyDateRange('2026-12-20', '2026-12-10').valid, false);
  assert.equal(validateAnomalyDateRange('2025-01-01', '2026-01-05').valid, false);
  assert.equal(validateAnomalyDateRange('2026-12-01', '2026-12-20').valid, true);
});

test('lifecycle helpers, KPI summary, and role permissions enforce domain rules', () => {
  assert.equal(doesTransitionRequireNotes('OPEN', 'ACKNOWLEDGED'), false);
  assert.equal(doesTransitionRequireNotes('OPEN', 'RESOLVED'), true);
  assert.equal(doesTransitionRequireNotes('RESOLVED', 'OPEN'), true);
  assert.deepEqual(getAvailableStatusTransitions('RESOLVED'), ['OPEN']);

  const kpis = buildAnomalyKpiSummary({
    totalAnomalies: 12,
    openCount: 5,
    acknowledgedCount: 2,
    underReviewCount: 1,
    resolvedCount: 3,
    dismissedCount: 1,
    highSeverityOpenCount: 4,
    highSeverityCount: 6,
    byCategory: [],
    bySeverity: [],
    recentTrend: [],
  });
  assert.equal(kpis.unresolved, 8);
  assert.equal(kpis.inReview, 3);
  assert.equal(kpis.highTotal, 6);

  assert.equal(canRoleAccessAnomalyControls(SystemRole.ORGANIZATION_ADMIN).canRunDetection, true);
  assert.equal(canRoleAccessAnomalyControls(SystemRole.TEAM_LEADER).canRunDetection, false);
  assert.equal(canRoleAccessAnomalyControls(SystemRole.TEAM_LEADER).canView, true);
  assert.equal(canRoleAccessAnomalyControls(SystemRole.SUPER_ADMIN).canView, false);
  assert.equal(canRoleAccessAnomalyControls(SystemRole.FIELD_AGENT).canView, false);
});
