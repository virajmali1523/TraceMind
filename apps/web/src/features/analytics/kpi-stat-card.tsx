import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { type KpiComparison } from '@/services/analytics.service';

export function KpiStatCard({
  label,
  comparison,
  suffix = '',
  icon: Icon,
  hint,
  invertTrend = false,
}: {
  label: string;
  comparison?: KpiComparison;
  suffix?: string;
  icon: LucideIcon;
  hint?: string;
  invertTrend?: boolean;
}) {
  const current = comparison?.current ?? 0;
  const direction = comparison?.direction ?? 'na';
  const deltaPercent = comparison?.deltaPercent;
  const previous = comparison?.previous;

  const isPositive = invertTrend ? direction === 'down' : direction === 'up';
  const isNegative = invertTrend ? direction === 'up' : direction === 'down';

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardDescription className="text-xs font-semibold uppercase tracking-wider">
          {label}
        </CardDescription>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-tint text-primary">
          <Icon className="h-4 w-4" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold text-foreground">
          {current}
          {suffix}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-muted">
            {previous !== null && previous !== undefined
              ? `Prev: ${previous}${suffix}`
              : (hint ?? 'Current scope')}
          </span>
          {deltaPercent !== null && deltaPercent !== undefined ? (
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-0.5 font-semibold',
                isPositive && 'text-success',
                isNegative && 'text-danger',
                !isPositive && !isNegative && 'text-muted',
              )}
            >
              {direction === 'up' ? <ArrowUpRight className="h-3.5 w-3.5" /> : null}
              {direction === 'down' ? <ArrowDownRight className="h-3.5 w-3.5" /> : null}
              {direction === 'flat' ? <Minus className="h-3.5 w-3.5" /> : null}
              {deltaPercent > 0 ? `+${deltaPercent}` : deltaPercent}
              {suffix === '%' ? ' pts' : '%'}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
