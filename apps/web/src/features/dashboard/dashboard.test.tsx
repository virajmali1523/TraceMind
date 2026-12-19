import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Users, AlertTriangle } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { DashboardSkeleton } from '@/components/ui/skeleton-presets';
import { KpiStatCard } from '@/features/analytics/kpi-stat-card';
import {
  formatShortDateLabel,
  getActivityDestination,
  getPresetLabel,
  isCustomDateRangeValid,
} from './dashboard-types';

test('KpiStatCard formats counts, handles unavailable values without showing 0, and supports neutral trends', () => {
  const populatedHtml = renderToStaticMarkup(
    <KpiStatCard
      label="Completed Visits"
      comparison={{
        current: 13346,
        previous: 12000,
        delta: 1346,
        deltaPercent: 11.2,
        direction: 'up',
      }}
      icon={Users}
      periodLabel="Last 30 days"
      definition="Checked-out visits in window"
    />,
  );
  assert.match(populatedHtml, /13,346/);
  assert.match(populatedHtml, /Prev: 12,000/);
  assert.match(populatedHtml, /\+11\.2%/);
  assert.match(populatedHtml, /aria-label="Metric definition for Completed Visits"/);

  const unavailableHtml = renderToStaticMarkup(
    <KpiStatCard
      label="Open Anomalies"
      value={null}
      isUnavailable
      icon={AlertTriangle}
      hint="Anomaly summary unavailable"
    />,
  );
  assert.match(unavailableHtml, /—/);
  assert.doesNotMatch(unavailableHtml, />0</);

  // Neutral trend avoids positive green coloring for anomaly increases
  const neutralHtml = renderToStaticMarkup(
    <KpiStatCard
      label="Open Anomalies"
      comparison={{
        current: 24,
        previous: 18,
        delta: 6,
        deltaPercent: 33.3,
        direction: 'up',
      }}
      icon={AlertTriangle}
      neutralTrend
    />,
  );
  assert.doesNotMatch(neutralHtml, /text-success-text/);
  assert.doesNotMatch(neutralHtml, /text-danger-text/);
});

test('DashboardSkeleton renders auth-safe neutral skeleton without duplicate status landmarks', () => {
  const neutralHtml = renderToStaticMarkup(<DashboardSkeleton />);
  assert.equal((neutralHtml.match(/role="status"/g) ?? []).length, 1);
  assert.match(neutralHtml, /aria-busy="true"/);
  assert.doesNotMatch(neutralHtml, /Platform Overview/);
  assert.doesNotMatch(neutralHtml, /Operational Overview/);

  const saHtml = renderToStaticMarkup(<DashboardSkeleton role={SystemRole.SUPER_ADMIN} />);
  assert.equal((saHtml.match(/role="status"/g) ?? []).length, 1);

  const tlHtml = renderToStaticMarkup(<DashboardSkeleton role={SystemRole.TEAM_LEADER} />);
  assert.equal((tlHtml.match(/role="status"/g) ?? []).length, 1);
});

test('Dashboard date validation and activity route mapping stay deterministic', () => {
  assert.equal(getPresetLabel('last_30_days'), 'Last 30 days');
  assert.equal(formatShortDateLabel('2026-12-19'), '12-19');

  assert.equal(
    isCustomDateRangeValid({ preset: 'last_30_days', startDate: '', endDate: '' }),
    true,
  );
  assert.equal(
    isCustomDateRangeValid({ preset: 'custom', startDate: '2026-12-10', endDate: '2026-12-01' }),
    false,
  );
  assert.equal(
    isCustomDateRangeValid({ preset: 'custom', startDate: '2026-12-01', endDate: '2026-12-10' }),
    true,
  );

  assert.equal(getActivityDestination('ATTENDANCE'), '/attendance');
  assert.equal(getActivityDestination('VISIT'), '/visits');
  assert.equal(getActivityDestination('ANOMALY'), '/intelligence#anomalies');
  assert.equal(getActivityDestination('ORGANIZATION'), '/platform/organizations');
});
