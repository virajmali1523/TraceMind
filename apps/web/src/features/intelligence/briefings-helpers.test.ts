import assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole, type AIBriefingKpiMetric, type AIBriefingRecord } from '@tracemind/shared-types';
import {
  computeResolvedPeriodPreview,
  formatBriefingKpiDisplay,
  formatBriefingScheduleSummary,
  getProvenanceInfo,
  parseBriefingSnapshotView,
  validateBriefingCustomRange,
} from './briefings-helpers';

test('validateBriefingCustomRange enforces required dates, chronological order, and <=366d cap', () => {
  assert.equal(validateBriefingCustomRange('', '2026-12-10').valid, false);
  assert.equal(validateBriefingCustomRange('2026-12-15', '2026-12-01').valid, false);
  const leapYearCap = validateBriefingCustomRange('2024-01-01', '2024-12-31');
  assert.equal(leapYearCap.valid, true);
  assert.equal(leapYearCap.dayCount, 366);
  const overCap = validateBriefingCustomRange('2024-01-01', '2025-01-01');
  assert.equal(overCap.valid, false);
});

test('computeResolvedPeriodPreview handles DAILY, WEEKLY, MONTHLY, and leap-year boundary in org timezone', () => {
  const dailyLeap = computeResolvedPeriodPreview({
    briefingType: 'DAILY',
    timezone: 'America/New_York',
    now: new Date('2024-03-01T12:00:00Z'),
  });
  assert.equal(dailyLeap.startDateKey, '2024-02-29');
  assert.equal(dailyLeap.endDateKey, '2024-02-29');
  assert.equal(dailyLeap.isPartialPeriod, false);

  const weekly = computeResolvedPeriodPreview({
    briefingType: 'WEEKLY',
    timezone: 'Asia/Kolkata',
    now: new Date('2026-12-20T12:00:00Z'), // Sunday -> prev Mon 2026-12-07 to Sun 2026-12-13
  });
  assert.equal(weekly.startDateKey, '2026-12-07');
  assert.equal(weekly.endDateKey, '2026-12-13');

  const monthlyJan = computeResolvedPeriodPreview({
    briefingType: 'MONTHLY',
    timezone: 'UTC',
    now: new Date('2026-01-15T10:00:00Z'),
  });
  assert.equal(monthlyJan.startDateKey, '2025-12-01');
  assert.equal(monthlyJan.endDateKey, '2025-12-31');
});

test('formatBriefingKpiDisplay renders dash instead of misleading 0% on zero_records and surfaces geofence semantics', () => {
  const zeroVer: AIBriefingKpiMetric = {
    key: 'visitVerificationRate',
    label: 'Visit Verification Rate',
    value: 0,
    unit: 'percent',
    formattedValue: '0%',
    previousValue: null,
    delta: null,
    deltaPercent: null,
    comparisonMode: 'none',
    direction: 'na',
    dataAvailability: 'zero_records',
  };
  const formattedVer = formatBriefingKpiDisplay(zeroVer);
  assert.equal(formattedVer.displayValue, '—');
  assert.equal(formattedVer.isUnavailable, true);

  const zeroGeo: AIBriefingKpiMetric = {
    ...zeroVer,
    key: 'geofenceCompliance',
    label: 'Geofence Compliance Rate',
  };
  const formattedGeo = formatBriefingKpiDisplay(zeroGeo);
  assert.equal(formattedGeo.displayValue, '—');
  assert.match(formattedGeo.comparisonText, /Not evaluated/);

  const validAtt: AIBriefingKpiMetric = {
    key: 'attendanceRate',
    label: 'Attendance Rate',
    value: 92.5,
    unit: 'percent',
    formattedValue: '92.5%',
    previousValue: 90,
    delta: 2.5,
    deltaPercent: 2.5,
    comparisonMode: 'percentage_points',
    direction: 'up',
    dataAvailability: 'available',
    numerator: 37,
    denominator: 40,
  };
  const formattedAtt = formatBriefingKpiDisplay(validAtt);
  assert.equal(formattedAtt.displayValue, '92.5%');
  assert.equal(formattedAtt.denominatorText, '37 / 40');
});

test('parseBriefingSnapshotView extracts chronological trends, team breakdowns, anomalies, and recommendations safely', () => {
  const parsed = parseBriefingSnapshotView({
    hasOperationalRecords: true,
    trends: [
      { date: '2026-12-18', present: 5, completedVisits: 2 },
      { date: '2026-12-17', present: 4, completedVisits: 1 },
    ],
    comparisons: [
      { name: 'Team Alpha', leaderName: 'TL 1', employeesCount: 3, attendanceRate: 100, completedVisits: 2, visitVerificationRate: 50, assignmentCompletionRate: 75 },
    ],
    anomalies: {
      totalAnomalies: 2,
      openCount: 1,
      highSeverityOpenCount: 1,
      resolvedCount: 1,
      recentItems: [{ title: 'Late spike', category: 'ATTENDANCE', severity: 'HIGH', status: 'OPEN', ruleCode: 'R1' }],
    },
    recommendations: {
      totalRecommendations: 1,
      openCount: 1,
      highPriorityOpenCount: 0,
      implementedCount: 0,
      recentItems: [{ title: 'Review pending', category: 'VISITS', priority: 'MEDIUM', status: 'OPEN', ruleCode: 'REC1' }],
    },
  });

  assert.equal(parsed.trends[0]?.date, '2026-12-17');
  assert.equal(parsed.trends[1]?.date, '2026-12-18');
  assert.equal(parsed.teamRows[0]?.name, 'Team Alpha');
  assert.equal(parsed.anomalies?.openCount, 1);
  assert.equal(parsed.recommendations?.recentItems.length, 1);
});

test('getProvenanceInfo distinguishes AI narrative, accuracy fallback, deterministic fallback, and schedule summary timezone', () => {
  const base = {
    id: 'b1',
    briefingType: 'DAILY',
    generationMode: 'ON_DEMAND',
    scopeType: 'ORGANIZATION',
    organizationId: 'org-1',
    teamId: null,
    requestedByUserId: 'u1',
    scheduleId: null,
    periodStart: '2026-12-18T00:00:00Z',
    periodEnd: '2026-12-18T23:59:59Z',
    periodStartKey: '2026-12-18',
    periodEndKey: '2026-12-18',
    isPartialPeriod: false,
    timezone: 'America/New_York',
    title: 'Briefing',
    executiveSummary: 'Summary',
    structuredContent: null,
    dataSources: null,
    limitations: null,
    generationStatus: 'COMPLETED',
    isSystemFallback: true,
    errorCode: 'AI_ACCURACY_VALIDATION_FAILED',
    model: 'gemini-3.5-flash-lite',
    createdAt: '2026-12-19T00:00:00Z',
    updatedAt: '2026-12-19T00:00:00Z',
  } as AIBriefingRecord;

  assert.equal(getProvenanceInfo(base).label, 'Accuracy-Validated System Summary');
  assert.equal(
    getProvenanceInfo({ ...base, isSystemFallback: false, errorCode: null }).tone,
    'success',
  );
  assert.match(
    formatBriefingScheduleSummary({
      briefingType: 'WEEKLY',
      scheduledLocalTime: '08:30',
      scheduledWeekday: 3,
      timezone: 'America/New_York',
    }),
    /Wednesday at 08:30 \(America\/New_York\)/,
  );
  assert.ok(SystemRole.ORGANIZATION_ADMIN);
});
