import * as assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole, type IntelligenceReportOverviewStats } from '@tracemind/shared-types';
import {
  buildReportKpiSummary,
  canActorDeleteReport,
  canRoleAccessReportsControls,
  computeReportDatePresetRange,
  formatMetricCount,
  formatMetricRate,
  formatReportFileSize,
  getReportProvenanceInfo,
  getReportScopeLabel,
  parseReportSnapshot,
  previewReportCadencePeriod,
  REPORT_TEMPLATE_CATALOG,
  REPORT_TYPE_VALUES,
  validateReportDateRange,
} from './reports-helpers';

test('REPORT_TEMPLATE_CATALOG defines all 8 domain report templates', () => {
  assert.equal(REPORT_TYPE_VALUES.length, 8);
  for (const reportType of REPORT_TYPE_VALUES) {
    const meta = REPORT_TEMPLATE_CATALOG[reportType];
    assert.ok(meta.label.length > 0);
    assert.ok(meta.description.length > 10);
    assert.ok(meta.dataSourcesNote.length > 0);
  }
});

test('canRoleAccessReportsControls enforces OA vs TL vs restricted role permissions', () => {
  const oa = canRoleAccessReportsControls(SystemRole.ORGANIZATION_ADMIN);
  assert.equal(oa.canViewWorkspace, true);
  assert.equal(oa.canSelectOrganizationScope, true);

  const tl = canRoleAccessReportsControls(SystemRole.TEAM_LEADER);
  assert.equal(tl.canViewWorkspace, true);
  assert.equal(tl.canSelectOrganizationScope, false);

  const sa = canRoleAccessReportsControls(SystemRole.SUPER_ADMIN);
  assert.equal(sa.canViewWorkspace, false);

  const agent = canRoleAccessReportsControls(SystemRole.FIELD_AGENT);
  assert.equal(agent.canViewWorkspace, false);
});

test('canActorDeleteReport restricts Team Leaders to reports they requested', () => {
  assert.equal(
    canActorDeleteReport({ requestedByUserId: 'user-other' }, 'oa-1', SystemRole.ORGANIZATION_ADMIN),
    true,
  );
  assert.equal(
    canActorDeleteReport({ requestedByUserId: 'user-other' }, 'tl-1', SystemRole.TEAM_LEADER),
    false,
  );
  assert.equal(
    canActorDeleteReport({ requestedByUserId: 'tl-1' }, 'tl-1', SystemRole.TEAM_LEADER),
    true,
  );
});

test('validateReportDateRange and preset computation handle valid, inverted, and oversized ranges', () => {
  assert.deepEqual(validateReportDateRange('2026-12-01', '2026-12-10'), {
    valid: true,
    error: null,
  });
  const inverted = validateReportDateRange('2026-12-15', '2026-12-01');
  assert.equal(inverted.valid, false);
  assert.match(inverted.error ?? '', /cannot be later/i);

  const tooLong = validateReportDateRange('2026-01-01', '2026-05-01', 90);
  assert.equal(tooLong.valid, false);
  assert.match(tooLong.error ?? '', /exceed 90 days/i);

  const preset7 = computeReportDatePresetRange('last_7_days', 'America/New_York');
  assert.match(preset7.startDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(preset7.endDate, /^\d{4}-\d{2}-\d{2}$/);

  const preview = previewReportCadencePeriod('CUSTOM', '2026-12-01', '2026-12-07', 'America/New_York');
  assert.equal(preview, '2026-12-01 to 2026-12-07 (America/New_York)');
});

test('buildReportKpiSummary, formatting, provenance, and snapshot parsing avoid misleading zeros', () => {
  const overview: IntelligenceReportOverviewStats = {
    totalReports: 12,
    completedCount: 9,
    queuedCount: 1,
    generatingCount: 1,
    processingCount: 2,
    failedCount: 1,
    cancelledCount: 0,
    scheduledCount: 4,
    onDemandCount: 8,
    timezone: 'Asia/Kolkata',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-20',
    byType: [],
    byStatus: [],
    byScope: [],
    byGenerationMode: [],
    recentTrend: [],
  };

  assert.deepEqual(buildReportKpiSummary(overview), {
    total: 12,
    completed: 9,
    processing: 2,
    failed: 1,
    cancelled: 0,
  });

  assert.equal(formatMetricRate(null), 'Unavailable');
  assert.equal(formatMetricRate(undefined), 'Unavailable');
  assert.equal(formatMetricRate(96.5), '96.5%');
  assert.equal(formatMetricCount(null), 'Unavailable');
  assert.equal(formatMetricCount(42), '42');
  assert.equal(formatReportFileSize(5120), '5 KB');

  assert.deepEqual(
    getReportProvenanceInfo({ isSystemFallback: true, provider: 'system-deterministic', model: null }),
    { label: 'System-Generated Narrative', isAiGenerated: false },
  );
  assert.deepEqual(
    getReportProvenanceInfo({ isSystemFallback: false, provider: 'gemini', model: 'gemini-2.5-flash' }),
    { label: 'AI-Assisted (gemini-2.5-flash)', isAiGenerated: true },
  );

  assert.equal(
    getReportScopeLabel({ scopeType: 'TEAM', teamName: 'Alpha Squad', organizationName: 'Apex' }),
    'Alpha Squad',
  );
  assert.equal(
    getReportScopeLabel({ scopeType: 'ORGANIZATION', teamName: null, organizationName: 'Apex' }),
    'Apex',
  );

  const parsed = parseReportSnapshot({
    kpis: { attendanceRate: { current: 94.2 } },
    anomalies: { items: [{ id: 'a1', title: 'Late spike' }] },
    recommendations: { items: [{ id: 'r1', title: 'Adjust shift' }] },
  });
  assert.equal(parsed.kpis.attendanceRate?.current, 94.2);
  assert.equal(parsed.anomalies.length, 1);
  assert.equal(parsed.recommendations.length, 1);
  assert.equal(parsed.customerRows.length, 0);
});
