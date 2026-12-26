'use client';

import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AIStructuredBlock } from '@tracemind/shared-types';
import { formatCount } from '@/lib/format';
import {
  CHART_AXIS_TICK,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import { validateChartStructuredBlock } from './ask-tracemind-helpers';

function formatBlockValue(val: string | number): string {
  if (typeof val === 'number') return formatCount(val);
  return val;
}

export function StructuredBlocksView({ blocks }: { blocks?: AIStructuredBlock[] | null }) {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;

  return (
    <div className="mt-3 space-y-3">
      {blocks.map((block, idx) => {
        if (!block || typeof block !== 'object') return null;

        if (block.type === 'kpi_summary' && Array.isArray(block.items)) {
          return (
            <div
              key={`${block.title}-${idx}`}
              className="rounded-lg border border-border bg-surface-subtle/40 p-3"
            >
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {block.title}
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {block.items.map((item, itemIdx) => (
                  <div
                    key={`${item.label}-${itemIdx}`}
                    className="rounded-md border border-border bg-surface px-2.5 py-2"
                  >
                    <p className="text-[11px] text-muted">{item.label}</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                      {formatBlockValue(item.value)}
                    </p>
                    {item.sublabel ? (
                      <p className="mt-0.5 text-[10px] text-muted">{item.sublabel}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (
          (block.type === 'summary' || block.type === 'recommendation') &&
          Array.isArray(block.items)
        ) {
          return (
            <div
              key={`${block.title}-${idx}`}
              className="rounded-lg border border-border bg-surface-subtle/40 p-3"
            >
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                {block.title}
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                {block.items.map((item, iIdx) => (
                  <li key={iIdx}>{item}</li>
                ))}
              </ul>
            </div>
          );
        }

        if (block.type === 'chart') {
          const validChart = validateChartStructuredBlock(block);
          if (!validChart) return null;
          const singlePoint = validChart.data.length <= 1;

          return (
            <figure
              key={`${validChart.title}-${idx}`}
              aria-label={`Chart: ${validChart.title}`}
              className="rounded-lg border border-border bg-surface p-3"
            >
              <figcaption className="mb-2 text-xs font-semibold text-foreground">
                {validChart.title}
              </figcaption>
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  {validChart.chartType === 'line' ? (
                    <LineChart data={validChart.data}>
                      <CartesianGrid {...CHART_GRID_PROPS} />
                      <XAxis dataKey={validChart.xKey} tick={CHART_AXIS_TICK} />
                      <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {validChart.series.map((s) => (
                        <Line
                          key={s.dataKey}
                          type="monotone"
                          dataKey={s.dataKey}
                          name={s.label}
                          stroke={s.color}
                          strokeWidth={2}
                          dot={singlePoint ? { r: 4, fill: s.color } : false}
                          isAnimationActive={false}
                        />
                      ))}
                    </LineChart>
                  ) : (
                    <BarChart data={validChart.data}>
                      <CartesianGrid {...CHART_GRID_PROPS} />
                      <XAxis dataKey={validChart.xKey} tick={CHART_AXIS_TICK} />
                      <YAxis tick={CHART_AXIS_TICK} allowDecimals={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {validChart.series.map((s) => (
                        <Bar
                          key={s.dataKey}
                          dataKey={s.dataKey}
                          name={s.label}
                          fill={s.color}
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      ))}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </figure>
          );
        }

        if (
          block.type === 'comparison_table' &&
          Array.isArray(block.columns) &&
          Array.isArray(block.rows)
        ) {
          return (
            <div
              key={`${block.title}-${idx}`}
              tabIndex={0}
              role="region"
              aria-label={`Scrollable comparison table: ${block.title}`}
              className="max-w-full overflow-x-auto rounded-lg border border-border bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <div className="border-b border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-foreground">
                {block.title}
              </div>
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted">
                    {block.columns.map((col, cIdx) => (
                      <th key={cIdx} scope="col" className="whitespace-nowrap px-3 py-1.5 font-medium">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {Array.isArray(row)
                        ? row.map((val, vIdx) => (
                            <td key={vIdx} className="px-3 py-1.5 tabular-nums text-foreground">
                              {formatBlockValue(val)}
                            </td>
                          ))
                        : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
