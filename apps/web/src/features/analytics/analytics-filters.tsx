'use client';

import { Calendar, Download, RotateCcw } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  type AnalyticsFilterOptions,
  type AnalyticsFilterState,
  type AnalyticsPreset,
} from '@/services/analytics.service';

export const DEFAULT_ANALYTICS_FILTERS: AnalyticsFilterState = {
  preset: 'last_30_days',
  startDate: '',
  endDate: '',
  organizationId: '',
  teamId: '',
  employeeId: '',
  customerId: '',
};

const PRESET_OPTIONS: Array<{ value: AnalyticsPreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'custom', label: 'Custom range' },
];

export function AnalyticsFiltersBar({
  role,
  filters,
  options,
  timezone,
  timezoneScope,
  isExporting,
  onChange,
  onReset,
  onExportCsv,
}: {
  role: SystemRole;
  filters: AnalyticsFilterState;
  options?: AnalyticsFilterOptions;
  timezone?: string;
  timezoneScope?: 'ORGANIZATION' | 'PLATFORM_UTC';
  isExporting?: boolean;
  onChange: (next: AnalyticsFilterState) => void;
  onReset: () => void;
  onExportCsv: () => void;
}) {
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const hasActiveFilters =
    filters.preset !== 'last_30_days' ||
    Boolean(filters.organizationId) ||
    Boolean(filters.teamId) ||
    Boolean(filters.employeeId) ||
    Boolean(filters.customerId);

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Calendar className="h-3.5 w-3.5 text-primary" />
            <span>
              Reporting Timezone:{' '}
              <strong className="text-foreground">{timezone ?? 'UTC'}</strong>
            </span>
            {timezoneScope ? (
              <Badge variant="outline">
                {timezoneScope === 'PLATFORM_UTC' ? 'Platform UTC' : 'Organization TZ'}
              </Badge>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters ? (
              <Button size="sm" variant="ghost" onClick={onReset}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            ) : null}
            <Button size="sm" variant="outline" isLoading={isExporting} onClick={onExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <select
            aria-label="Date range preset"
            value={filters.preset}
            onChange={(e) =>
              onChange({
                ...filters,
                preset: e.target.value as AnalyticsPreset,
              })
            }
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
          >
            {PRESET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {filters.preset === 'custom' ? (
            <>
              <Input
                type="date"
                aria-label="Custom start date"
                value={filters.startDate}
                onChange={(e) => onChange({ ...filters, startDate: e.target.value })}
              />
              <Input
                type="date"
                aria-label="Custom end date"
                value={filters.endDate}
                onChange={(e) => onChange({ ...filters, endDate: e.target.value })}
              />
            </>
          ) : null}

          {isSuperAdmin ? (
            <select
              aria-label="Filter by organization"
              value={filters.organizationId}
              onChange={(e) =>
                onChange({
                  ...filters,
                  organizationId: e.target.value,
                  teamId: '',
                  employeeId: '',
                  customerId: '',
                })
              }
              className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
            >
              <option value="">All Organizations</option>
              {(options?.organizations ?? []).map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          ) : null}

          <select
            aria-label="Filter by team"
            value={filters.teamId}
            onChange={(e) =>
              onChange({
                ...filters,
                teamId: e.target.value,
                employeeId: '',
              })
            }
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
          >
            <option value="">All Authorized Teams</option>
            {(options?.teams ?? []).map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by employee"
            value={filters.employeeId}
            onChange={(e) => onChange({ ...filters, employeeId: e.target.value })}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
          >
            <option value="">All Employees</option>
            {(options?.employees ?? []).map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName} {emp.lastName}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by customer"
            value={filters.customerId}
            onChange={(e) => onChange({ ...filters, customerId: e.target.value })}
            className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground"
          >
            <option value="">All Customers</option>
            {(options?.customers ?? []).map((cust) => (
              <option key={cust.id} value={cust.id}>
                {cust.name}
              </option>
            ))}
          </select>
        </div>
      </CardContent>
    </Card>
  );
}
