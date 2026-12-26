'use client';

import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnomalyOverviewStats } from '@tracemind/shared-types';
import {
  CHART_AXIS_TICK_COMPACT,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCount } from '@/lib/format';
import { ANOMALY_STATUS_META, CATEGORY_LABELS } from './anomalies-helpers';

type DistributionTab = 'category' | 'severity' | 'status';

export function AnomalyChartsSection({
  overview,
}: {
  overview: AnomalyOverviewStats;
}) {
  const [distTab, setDistTab] = React.useState<DistributionTab>('category');

  const trendData = React.useMemo(
    () =>
      overview.recentTrend.map((pt) => {
        const high = Math.max(0, pt.highSeverity);
        const other = Math.max(0, pt.count - high);
        return {
          date: pt.date,
          shortDate: pt.date.slice(5),
          total: pt.count,
          highSeverity: high,
          otherSeverity: other,
        };
      }),
    [overview.recentTrend],
  );

  const hasTrendDetections = trendData.some((pt) => pt.total > 0);

  const distributionData = React.useMemo(() => {
    if (distTab === 'severity') {
      const order: Array<{ key: 'HIGH' | 'MEDIUM' | 'LOW'; label: string; color: string }> = [
        { key: 'HIGH', label: 'High', color: CHART_COLORS.danger },
        { key: 'MEDIUM', label: 'Medium', color: CHART_COLORS.warning },
        { key: 'LOW', label: 'Low', color: CHART_COLORS.neutral },
      ];
      return order.map((item) => ({
        name: item.label,
        count: overview.bySeverity.find((s) => s.severity === item.key)?.count ?? 0,
        color: item.color,
      }));
    }

    if (distTab === 'status') {
      const statusColors: Record<string, string> = {
        OPEN: CHART_COLORS.danger,
        ACKNOWLEDGED: CHART_COLORS.warning,
        UNDER_REVIEW: CHART_COLORS.info,
        RESOLVED: CHART_COLORS.success,
        DISMISSED: CHART_COLORS.neutral,
      };
      const items =
        overview.byStatus ?? [
          { status: 'OPEN', count: overview.openCount },
          { status: 'ACKNOWLEDGED', count: overview.acknowledgedCount },
          { status: 'UNDER_REVIEW', count: overview.underReviewCount },
          { status: 'RESOLVED', count: overview.resolvedCount },
          { status: 'DISMISSED', count: overview.dismissedCount },
        ];
      return items.map((item) => ({
        name: ANOMALY_STATUS_META[item.status]?.label ?? item.status,
        count: item.count,
        color: statusColors[item.status] ?? CHART_COLORS.secondary,
      }));
    }

    return overview.byCategory.map((item) => ({
      name: CATEGORY_LABELS[item.category]?.full ?? item.category,
      count: item.count,
      color: CHART_COLORS.primary,
    }));
  }, [distTab, overview]);

  if (overview.totalAnomalies === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div className="min-w-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Detection Frequency ({trendData.length} Days)
            </CardTitle>
            {overview.periodStart && overview.periodEnd ? (
              <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                {overview.periodStart} to {overview.periodEnd}
                {overview.timezone ? ` (${overview.timezone})` : ''}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: CHART_COLORS.primary }}
                aria-hidden="true"
              />
              High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: CHART_COLORS.secondary }}
                aria-hidden="true"
              />
              Medium / Low
            </span>
          </div>
        </CardHeader>
        <CardContent className="pt-1">
          {!hasTrendDetections ? (
            <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted">
              No detection events recorded inside this chart window.
            </div>
          ) : (
            <div className="h-44 w-full" data-testid="anomaly-trend-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 6, right: 6, left: -16, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} vertical={false} />
                  <XAxis
                    dataKey="shortDate"
                    tick={CHART_AXIS_TICK_COMPACT}
                    minTickGap={18}
                  />
                  <YAxis allowDecimals={false} tick={CHART_AXIS_TICK_COMPACT} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelFormatter={(_label, payload) => {
                      const row = payload?.[0]?.payload as { date?: string } | undefined;
                      return row?.date ?? '';
                    }}
                    formatter={(value, name) => [
                      formatCount(Number(value ?? 0)),
                      String(name),
                    ]}
                  />
                  <Bar
                    dataKey="highSeverity"
                    name="High Severity"
                    stackId="anomalies"
                    fill={CHART_COLORS.primary}
                    radius={[0, 0, 0, 0]}
                    maxBarSize={22}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="otherSeverity"
                    name="Medium / Low"
                    stackId="anomalies"
                    fill={CHART_COLORS.secondary}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={22}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
            Filtered Distribution
          </CardTitle>
          <div
            role="group"
            aria-label="Distribution breakdown mode"
            className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5"
          >
            {(
              [
                { id: 'category', label: 'Type' },
                { id: 'severity', label: 'Severity' },
                { id: 'status', label: 'Status' },
              ] as const
            ).map((tab) => {
              const active = distTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDistTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-surface text-foreground shadow-2xs'
                      : 'text-muted hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent className="pt-1">
          <div className="h-44 w-full" data-testid="anomaly-distribution-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={distributionData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={CHART_AXIS_TICK_COMPACT} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={92}
                  interval={0}
                  tick={CHART_AXIS_TICK_COMPACT}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => [formatCount(Number(value ?? 0)), 'Anomalies']}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
                  {distributionData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
