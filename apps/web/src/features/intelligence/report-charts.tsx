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
import type { IntelligenceReportOverviewStats } from '@tracemind/shared-types';
import {
  CHART_AXIS_TICK_COMPACT,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCount } from '@/lib/format';
import {
  REPORT_STATUS_META,
  REPORT_TEMPLATE_CATALOG,
  type ParsedReportSnapshot,
} from './reports-helpers';

type DistributionMode = 'type' | 'status' | 'scope' | 'mode';

export function ReportOverviewChartsSection({
  overview,
}: {
  overview: IntelligenceReportOverviewStats;
}) {
  const [distMode, setDistMode] = React.useState<DistributionMode>('type');

  const trendData = React.useMemo(
    () =>
      (overview.recentTrend ?? []).map((pt) => ({
        date: pt.date,
        shortDate: pt.date.slice(5),
        completed: Math.max(0, pt.completedCount),
        other: Math.max(0, pt.count - pt.completedCount),
        total: pt.count,
      })),
    [overview.recentTrend],
  );

  const hasTrendActivity = trendData.some((pt) => pt.total > 0);

  const distributionData = React.useMemo(() => {
    if (distMode === 'status') {
      const statusColors: Record<string, string> = {
        COMPLETED: CHART_COLORS.success,
        GENERATING: CHART_COLORS.warning,
        QUEUED: CHART_COLORS.info,
        FAILED: CHART_COLORS.danger,
        CANCELLED: CHART_COLORS.neutral,
      };
      return overview.byStatus.map((item) => ({
        name: REPORT_STATUS_META[item.status]?.label ?? item.status,
        count: item.count,
        color: statusColors[item.status] ?? CHART_COLORS.secondary,
      }));
    }

    if (distMode === 'scope') {
      return overview.byScope.map((item) => ({
        name:
          item.scopeType === 'ORGANIZATION'
            ? 'Organization'
            : item.scopeType === 'TEAM'
              ? 'Team'
              : 'Platform',
        count: item.count,
        color: item.scopeType === 'ORGANIZATION' ? CHART_COLORS.primary : CHART_COLORS.info,
      }));
    }

    if (distMode === 'mode') {
      return overview.byGenerationMode.map((item) => ({
        name: item.generationMode === 'SCHEDULED' ? 'Scheduled' : 'On-Demand',
        count: item.count,
        color:
          item.generationMode === 'SCHEDULED' ? CHART_COLORS.secondary : CHART_COLORS.primary,
      }));
    }

    return overview.byType
      .filter((item) => item.count > 0)
      .map((item) => ({
        name: REPORT_TEMPLATE_CATALOG[item.reportType]?.shortLabel ?? item.reportType,
        count: item.count,
        color: CHART_COLORS.primary,
      }));
  }, [distMode, overview]);

  if (overview.totalReports === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div className="min-w-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Report Generation Activity
            </CardTitle>
            <p className="mt-0.5 text-[11px] text-muted">
              {overview.periodStart} to {overview.periodEnd} ({overview.timezone})
            </p>
          </div>
          <span className="text-xs font-medium text-foreground">
            {formatCount(overview.totalReports)} total
          </span>
        </CardHeader>
        <CardContent className="pt-1">
          {!hasTrendActivity ? (
            <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-border/80 bg-surface-subtle/30 px-4 text-center text-xs text-muted">
              No report activity recorded inside this trend window.
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} vertical={false} />
                  <XAxis
                    dataKey="shortDate"
                    tick={CHART_AXIS_TICK_COMPACT}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={CHART_AXIS_TICK_COMPACT}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: unknown, name: unknown) => [
                      formatCount(Number(value ?? 0)),
                      name === 'completed' ? 'Completed' : 'Processing / Failed',
                    ]}
                  />
                  <Bar
                    dataKey="completed"
                    name="completed"
                    stackId="rep"
                    fill={CHART_COLORS.success}
                    radius={[2, 2, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="other"
                    name="other"
                    stackId="rep"
                    fill={CHART_COLORS.warning}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div className="min-w-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Reports Distribution
            </CardTitle>
            <p className="mt-0.5 text-[11px] text-muted">
              Filtered across authorized scope
            </p>
          </div>
          <div
            role="group"
            aria-label="Report distribution view"
            className="inline-flex flex-wrap rounded-lg border border-border bg-surface-subtle/50 p-0.5"
          >
            {(
              [
                ['type', 'Template'],
                ['status', 'Status'],
                ['scope', 'Scope'],
                ['mode', 'Mode'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDistMode(key)}
                className={`min-h-7 rounded-md px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  distMode === key
                    ? 'bg-surface text-foreground shadow-xs'
                    : 'text-muted hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="pt-1">
          {distributionData.length === 0 ? (
            <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-border/80 bg-surface-subtle/30 px-4 text-center text-xs text-muted">
              No distribution data for active filters.
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={CHART_AXIS_TICK_COMPACT}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={CHART_AXIS_TICK_COMPACT}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(val: unknown) => [formatCount(Number(val ?? 0)), 'Reports']}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={36}>
                    {distributionData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ReportSnapshotRatesChart({
  kpis,
}: {
  kpis: ParsedReportSnapshot['kpis'];
}) {
  const attendanceCurrent = kpis.attendanceRate?.current;
  const verificationCurrent = kpis.visitVerificationRate?.current;
  const assignmentCurrent = kpis.assignmentCompletionRate?.current;

  const rateSeries: Array<{ label: string; value: number; color: string }> = [];
  if (typeof attendanceCurrent === 'number') {
    rateSeries.push({
      label: 'Attendance %',
      value: attendanceCurrent,
      color: CHART_COLORS.primary,
    });
  }
  if (typeof verificationCurrent === 'number') {
    rateSeries.push({
      label: 'Verified %',
      value: verificationCurrent,
      color: CHART_COLORS.info,
    });
  }
  if (typeof assignmentCurrent === 'number') {
    rateSeries.push({
      label: 'Tasks Done %',
      value: assignmentCurrent,
      color: CHART_COLORS.success,
    });
  }

  if (rateSeries.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-foreground">
          Authoritative Snapshot Rates (%)
        </p>
        <span className="text-[11px] text-muted">Observed snapshot metrics</span>
      </div>
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rateSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...CHART_GRID_PROPS} vertical={false} />
            <XAxis
              dataKey="label"
              tick={CHART_AXIS_TICK_COMPACT}
              axisLine={false}
              tickLine={false}
              interval={0}
            />
            <YAxis
              domain={[0, 100]}
              tick={CHART_AXIS_TICK_COMPACT}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, 'Observed Rate']}
            />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={48}>
              {rateSeries.map((entry, idx) => (
                <Cell key={idx} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
