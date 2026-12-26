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
import type { RecommendationOverviewStats } from '@tracemind/shared-types';
import {
  CHART_AXIS_TICK_COMPACT,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCount } from '@/lib/format';
import {
  PRIORITY_META,
  RECOMMENDATION_CATEGORY_LABELS,
  RECOMMENDATION_STATUS_META,
} from './recommendations-helpers';

type DistributionTab = 'category' | 'priority' | 'status' | 'source';

export function RecommendationChartsSection({
  overview,
}: {
  overview: RecommendationOverviewStats;
}) {
  const [distTab, setDistTab] = React.useState<DistributionTab>('category');

  const trendData = React.useMemo(
    () =>
      (overview.recentTrend ?? []).map((pt) => {
        const high = Math.max(0, pt.highPriority);
        const other = Math.max(0, pt.count - high);
        return {
          date: pt.date,
          shortDate: pt.date.slice(5),
          total: pt.count,
          highPriority: high,
          otherPriority: other,
        };
      }),
    [overview.recentTrend],
  );

  const hasTrendItems = trendData.some((pt) => pt.total > 0);

  const distributionData = React.useMemo(() => {
    if (distTab === 'priority') {
      const order: Array<{ key: 'HIGH' | 'MEDIUM' | 'LOW'; color: string }> = [
        { key: 'HIGH', color: CHART_COLORS.danger },
        { key: 'MEDIUM', color: CHART_COLORS.warning },
        { key: 'LOW', color: CHART_COLORS.neutral },
      ];
      return order.map((item) => ({
        name: PRIORITY_META[item.key].label,
        count: overview.byPriority.find((p) => p.priority === item.key)?.count ?? 0,
        color: item.color,
      }));
    }

    if (distTab === 'status') {
      const statusColors: Record<string, string> = {
        OPEN: CHART_COLORS.danger,
        ACKNOWLEDGED: CHART_COLORS.warning,
        IN_PROGRESS: CHART_COLORS.info,
        IMPLEMENTED: CHART_COLORS.success,
        DISMISSED: CHART_COLORS.neutral,
        EXPIRED: CHART_COLORS.neutral,
      };
      const items =
        overview.byStatus ?? [
          { status: 'OPEN', count: overview.openCount },
          { status: 'ACKNOWLEDGED', count: overview.acknowledgedCount },
          { status: 'IN_PROGRESS', count: overview.inProgressCount },
          { status: 'IMPLEMENTED', count: overview.implementedCount },
          { status: 'DISMISSED', count: overview.dismissedCount },
          { status: 'EXPIRED', count: overview.expiredCount },
        ];
      return items.map((item) => ({
        name: RECOMMENDATION_STATUS_META[item.status]?.label ?? item.status,
        count: item.count,
        color: statusColors[item.status] ?? CHART_COLORS.secondary,
      }));
    }

    if (distTab === 'source') {
      const items = overview.bySource ?? [];
      return items.map((item) => ({
        name: item.source === 'ANOMALY_LINKED' ? 'Anomaly-Linked' : 'Direct Operational',
        count: item.count,
        color: item.source === 'ANOMALY_LINKED' ? CHART_COLORS.primary : CHART_COLORS.secondary,
      }));
    }

    return overview.byCategory.map((item) => ({
      name: RECOMMENDATION_CATEGORY_LABELS[item.category]?.full ?? item.category,
      count: item.count,
      color: CHART_COLORS.primary,
    }));
  }, [distTab, overview]);

  if (overview.totalRecommendations === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div className="min-w-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Evaluation Trend ({trendData.length} Days)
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
        <CardContent>
          <div className="h-48 w-full min-w-0" data-testid="recommendation-trend-chart">
            {hasTrendItems ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="shortDate" tick={CHART_AXIS_TICK_COMPACT} minTickGap={18} />
                  <YAxis allowDecimals={false} tick={CHART_AXIS_TICK_COMPACT} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelFormatter={(_lbl, payload) => {
                      const entry = payload?.[0]?.payload as
                        | { date?: string; total?: number }
                        | undefined;
                      return entry?.date
                        ? `${entry.date} · ${formatCount(entry.total ?? 0)} recommendations`
                        : '';
                    }}
                  />
                  <Bar
                    dataKey="highPriority"
                    name="High Priority"
                    stackId="rec"
                    fill={CHART_COLORS.primary}
                    isAnimationActive={false}
                    maxBarSize={18}
                  />
                  <Bar
                    dataKey="otherPriority"
                    name="Medium / Low"
                    stackId="rec"
                    fill={CHART_COLORS.secondary}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                    maxBarSize={18}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle/30 px-4 text-center text-xs text-muted">
                No recommendations evaluated within this {trendData.length}-day window.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
            Filtered Distribution
          </CardTitle>
          <div
            role="group"
            aria-label="Recommendation distribution breakdown mode"
            className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5 text-[11px]"
          >
            {(
              [
                { id: 'category', label: 'Category' },
                { id: 'priority', label: 'Priority' },
                { id: 'status', label: 'Status' },
                { id: 'source', label: 'Source' },
              ] as const
            ).map((tab) => {
              const active = distTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDistTab(tab.id)}
                  aria-pressed={active}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    active ? 'bg-surface text-foreground shadow-xs' : 'text-muted hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-48 w-full min-w-0" data-testid="recommendation-distribution-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={distributionData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis type="number" allowDecimals={false} tick={CHART_AXIS_TICK_COMPACT} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={CHART_AXIS_TICK_COMPACT}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="count"
                  name="Recommendations"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                  barSize={18}
                >
                  {distributionData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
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
