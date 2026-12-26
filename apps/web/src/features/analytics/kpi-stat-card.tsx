'use client';

import * as React from 'react';
import { ArrowDownRight, ArrowUpRight, Info, Minus, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCount, formatDecimal } from '@/lib/format';
import { cn } from '@/lib/utils';
import { type KpiComparison } from '@/services/analytics.service';

export interface KpiStatCardProps {
  label: string;
  comparison?: KpiComparison;
  value?: number | null;
  suffix?: string;
  unit?: string;
  icon: LucideIcon;
  hint?: string;
  periodLabel?: string;
  definition?: string;
  invertTrend?: boolean;
  neutralTrend?: boolean;
  isLoading?: boolean;
  isUnavailable?: boolean;
  deltaPrecision?: number;
}

export function KpiStatCard({
  label,
  comparison,
  value,
  suffix = '',
  unit,
  icon: Icon,
  hint,
  periodLabel,
  definition,
  invertTrend = false,
  neutralTrend = false,
  isLoading = false,
  isUnavailable = false,
  deltaPrecision = 1,
}: KpiStatCardProps) {
  const [infoOpen, setInfoOpen] = React.useState(false);
  const infoId = React.useId();

  React.useEffect(() => {
    if (!infoOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setInfoOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [infoOpen]);

  const resolvedValue = comparison ? comparison.current : value;
  const metricUnavailable =
    isUnavailable || resolvedValue === undefined || resolvedValue === null || Number.isNaN(resolvedValue);

  const direction = comparison?.direction ?? 'na';
  const deltaPercent = comparison?.deltaPercent;
  const previous = comparison?.previous;

  const isPositive = !neutralTrend && (invertTrend ? direction === 'down' : direction === 'up');
  const isNegative = !neutralTrend && (invertTrend ? direction === 'up' : direction === 'down');

  const formatMetric = (val: number) => {
    if (suffix === '%' || !Number.isInteger(val)) {
      return formatDecimal(val, 1);
    }
    return formatCount(val);
  };

  const formattedDelta =
    deltaPercent !== null && deltaPercent !== undefined && Number.isFinite(deltaPercent)
      ? `${deltaPercent > 0 ? '+' : ''}${Number.isInteger(deltaPercent) ? deltaPercent : deltaPercent.toFixed(deltaPrecision)}`
      : null;

  return (
    <Card className="relative flex flex-col justify-between">
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5">
            <CardDescription className="line-clamp-2 text-xs font-semibold uppercase leading-snug tracking-wider">
              {label}
            </CardDescription>
            {definition ? (
              <div className="relative inline-flex shrink-0">
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  onBlur={() => setInfoOpen(false)}
                  aria-expanded={infoOpen}
                  aria-controls={infoOpen ? infoId : undefined}
                  aria-label={`Metric definition for ${label}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {infoOpen ? (
                  <div
                    id={infoId}
                    role="tooltip"
                    className="absolute left-0 top-6 z-30 w-56 rounded-lg border border-border bg-surface p-2.5 text-left text-[11px] font-normal normal-case leading-relaxed text-foreground shadow-[var(--tm-shadow-md)]"
                  >
                    {definition}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {periodLabel ? (
            <p className="truncate text-[11px] font-medium text-muted">{periodLabel}</p>
          ) : null}
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div aria-hidden="true" className="space-y-2">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-3.5 w-36" />
          </div>
        ) : (
          <>
            <div className="flex items-baseline gap-1.5">
              <span
                className={cn(
                  'text-2xl font-bold tabular-nums',
                  metricUnavailable ? 'text-muted' : 'text-foreground',
                )}
              >
                {metricUnavailable ? '—' : `${formatMetric(resolvedValue as number)}${suffix}`}
              </span>
              {unit && !metricUnavailable ? (
                <span className="text-xs font-medium text-muted">{unit}</span>
              ) : null}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate tabular-nums text-muted">
                {metricUnavailable
                  ? (hint ?? 'Unavailable in current scope')
                  : previous !== null && previous !== undefined
                    ? `Prev: ${formatMetric(previous)}${suffix}`
                    : (hint ?? 'Current scope')}
              </span>
              {!metricUnavailable && formattedDelta !== null ? (
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-0.5 font-semibold tabular-nums',
                    isPositive && 'text-success-text',
                    isNegative && 'text-danger-text',
                    !isPositive && !isNegative && 'text-muted',
                  )}
                >
                  {direction === 'up' ? (
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  {direction === 'down' ? (
                    <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  {direction === 'flat' ? (
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  {formattedDelta}
                  {suffix === '%' ? ' pts' : '%'}
                </span>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
