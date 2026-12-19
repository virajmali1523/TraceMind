'use client';

import Link from 'next/link';
import { ArrowRight, Calendar, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { type AnalyticsPreset } from '@/services/analytics.service';
import {
  DASHBOARD_PRESET_OPTIONS,
  type DashboardDateState,
  isCustomDateRangeValid,
} from './dashboard-types';

export interface DashboardHeaderProps {
  title: string;
  subtitle: string;
  scopeBadge: string;
  timezoneLabel?: string;
  periodSummary?: string;
  dateState: DashboardDateState;
  onDateStateChange: (next: DashboardDateState) => void;
  primaryAction?: { label: string; href: string };
  isFetching?: boolean;
  onRefresh?: () => void;
}

export function DashboardHeader({
  title,
  subtitle,
  scopeBadge,
  timezoneLabel,
  periodSummary,
  dateState,
  onDateStateChange,
  primaryAction,
  isFetching = false,
  onRefresh,
}: DashboardHeaderProps) {
  const customRangeInvalid =
    dateState.preset === 'custom' &&
    Boolean(dateState.startDate && dateState.endDate) &&
    !isCustomDateRangeValid(dateState);

  return (
    <header className="space-y-4">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
            <Badge variant="outline" className="font-medium">
              {scopeBadge}
            </Badge>
            {timezoneLabel ? (
              <Badge variant="neutral" className="font-mono text-[11px]">
                {timezoneLabel}
              </Badge>
            ) : null}
          </div>
          <p className="min-w-0 break-words text-sm text-muted">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          {onRefresh ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={isFetching}
              aria-label="Refresh dashboard metrics"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')}
                aria-hidden="true"
              />
              {isFetching ? 'Refreshing...' : 'Refresh'}
            </Button>
          ) : null}

          {primaryAction ? (
            <Link
              href={primaryAction.href}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span>{primaryAction.label}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-[var(--tm-shadow-sm)] sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
          <Calendar className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {periodSummary ? (
              <>
                Reporting window:{' '}
                <strong className="font-semibold tabular-nums text-foreground">
                  {periodSummary}
                </strong>
              </>
            ) : (
              'Select reporting period for trend and operational aggregates'
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-44">
            <Select
              aria-label="Dashboard date range preset"
              value={dateState.preset}
              options={DASHBOARD_PRESET_OPTIONS}
              onChange={(val) =>
                onDateStateChange({
                  ...dateState,
                  preset: val as AnalyticsPreset,
                })
              }
            />
          </div>

          {dateState.preset === 'custom' ? (
            <>
              <Input
                type="date"
                aria-label="Dashboard custom start date"
                value={dateState.startDate}
                onChange={(e) =>
                  onDateStateChange({
                    ...dateState,
                    startDate: e.target.value,
                  })
                }
                error={customRangeInvalid}
                className="h-10 w-full sm:w-36"
              />
              <Input
                type="date"
                aria-label="Dashboard custom end date"
                value={dateState.endDate}
                onChange={(e) =>
                  onDateStateChange({
                    ...dateState,
                    endDate: e.target.value,
                  })
                }
                error={customRangeInvalid}
                className="h-10 w-full sm:w-36"
              />
            </>
          ) : null}
        </div>
      </div>

      {customRangeInvalid ? (
        <p role="alert" className="text-xs font-medium text-danger-text">
          Start date must be on or before end date to apply a custom date window.
        </p>
      ) : null}
    </header>
  );
}
