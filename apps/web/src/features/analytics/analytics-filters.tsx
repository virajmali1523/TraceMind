'use client';

import * as React from 'react';
import {
  Calendar,
  Download,
  Filter,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { InlineErrorBanner } from '@/components/ui/states';
import { VisitEntityPicker, type EntityPickerOption } from '@/features/visits/visit-entity-picker';
import {
  type AnalyticsFilterOptions,
  type AnalyticsFilterState,
  type AnalyticsPreset,
} from '@/services/analytics.service';
import {
  countActiveAnalyticsFilters,
  validateAnalyticsFilterRange,
} from './analytics-helpers';

export const DEFAULT_ANALYTICS_FILTERS: AnalyticsFilterState = {
  preset: 'last_30_days',
  startDate: '',
  endDate: '',
  organizationId: '',
  teamId: '',
  employeeId: '',
  customerId: '',
};

const PRESET_OPTIONS: SelectOption[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
];

export function AnalyticsFiltersBar({
  role,
  filters,
  options,
  timezone,
  timezoneScope,
  periodLabel,
  prevPeriodLabel,
  isRefreshing,
  isExporting,
  canExport = true,
  onChange,
  onReset,
  onRefresh,
  onExportCsv,
}: {
  role: SystemRole;
  filters: AnalyticsFilterState;
  options?: AnalyticsFilterOptions;
  timezone?: string;
  timezoneScope?: 'ORGANIZATION' | 'PLATFORM_UTC';
  periodLabel?: string;
  prevPeriodLabel?: string;
  isRefreshing?: boolean;
  isExporting?: boolean;
  canExport?: boolean;
  onChange: (next: AnalyticsFilterState) => void;
  onReset: () => void;
  onRefresh?: () => void;
  onExportCsv: () => void;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const activeCount = countActiveAnalyticsFilters(filters, isSuperAdmin);
  const validation = React.useMemo(
    () => validateAnalyticsFilterRange(filters),
    [filters],
  );

  const teamOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'All Authorized Teams' },
      ...(options?.teams ?? []).map((team) => ({
        value: team.id,
        label: team.name,
      })),
    ],
    [options?.teams],
  );

  const employeeOptions: EntityPickerOption[] = React.useMemo(
    () =>
      (options?.employees ?? []).map((emp) => ({
        value: emp.id,
        label: `${emp.firstName} ${emp.lastName}`,
        hint: emp.employeeCode || null,
      })),
    [options?.employees],
  );

  const customerOptions: EntityPickerOption[] = React.useMemo(
    () =>
      (options?.customers ?? []).map((cust) => ({
        value: cust.id,
        label: cust.name,
        hint: cust.city || null,
      })),
    [options?.customers],
  );

  const organizationOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'All Client Organizations' },
      ...(options?.organizations ?? []).map((org) => ({
        value: org.id,
        label: org.name,
      })),
    ],
    [options?.organizations],
  );

  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        {/* Top Metadata & Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Timezone: <strong className="text-foreground">{timezone ?? 'UTC'}</strong>
            </span>
            {timezoneScope ? (
              <Badge variant="outline" className="text-[11px]">
                {timezoneScope === 'PLATFORM_UTC' ? 'Platform UTC' : 'Organization TZ'}
              </Badge>
            ) : null}
            {periodLabel ? (
              <Badge variant="neutral" className="font-mono text-[11px]">
                {periodLabel}
              </Badge>
            ) : null}
            {prevPeriodLabel ? (
              <span className="text-[11px] text-muted">vs {prevPeriodLabel}</span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCount > 0 ? (
              <Badge variant="neutral" className="gap-1 text-xs">
                <Filter className="h-3 w-3" aria-hidden="true" />
                {activeCount} {activeCount === 1 ? 'filter' : 'filters'}
              </Badge>
            ) : null}
            {activeCount > 0 ? (
              <Button type="button" size="sm" variant="ghost" onClick={onReset}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            ) : null}
            {onRefresh ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRefresh}
                isLoading={isRefreshing}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </Button>
            ) : null}
            {canExport ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                isLoading={isExporting}
                disabled={!validation.valid || isExporting}
                onClick={onExportCsv}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </Button>
            ) : null}
          </div>
        </div>

        {/* Mobile Filter Toggle (UX-013) */}
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Filters {activeCount > 0 ? `(${activeCount})` : ''}
          </Button>
          {mobileOpen && activeCount > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </Button>
          ) : null}
        </div>

        {/* Responsive 4-Column Labeled Grid — Prevents UX-002 Select Truncation */}
        <div className={mobileOpen ? 'space-y-3' : 'hidden space-y-3 lg:block'}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="analytics-preset-select" className="text-xs text-muted">
                Date Window
              </Label>
              <Select
                id="analytics-preset-select"
                aria-label="Date range preset"
                options={PRESET_OPTIONS}
                value={filters.preset}
                onChange={(val) =>
                  onChange({
                    ...filters,
                    preset: val as AnalyticsPreset,
                  })
                }
              />
            </div>

            {isSuperAdmin ? (
              <div className="space-y-1 sm:col-span-1 lg:col-span-2">
                <Label htmlFor="analytics-org-select" className="text-xs text-muted">
                  Client Organization Scope
                </Label>
                <Select
                  id="analytics-org-select"
                  aria-label="Filter by organization"
                  options={organizationOptions}
                  value={filters.organizationId}
                  onChange={(val) =>
                    onChange({
                      ...filters,
                      organizationId: val,
                      teamId: '',
                      employeeId: '',
                      customerId: '',
                    })
                  }
                />
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <Label htmlFor="analytics-team-select" className="text-xs text-muted">
                    Authorized Team
                  </Label>
                  <Select
                    id="analytics-team-select"
                    aria-label="Filter by team"
                    options={teamOptions}
                    value={filters.teamId}
                    onChange={(val) =>
                      onChange({
                        ...filters,
                        teamId: val,
                        employeeId: '',
                      })
                    }
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="analytics-employee-picker" className="text-xs text-muted">
                    Field Employee ({employeeOptions.length} authorized)
                  </Label>
                  <VisitEntityPicker
                    id="analytics-employee-picker"
                    label="Field Employee"
                    placeholder="All Employees"
                    searchPlaceholder="Search employee..."
                    options={employeeOptions}
                    value={filters.employeeId}
                    onChange={(val) => onChange({ ...filters, employeeId: val })}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="analytics-customer-picker" className="text-xs text-muted">
                    Customer Site ({customerOptions.length} authorized)
                  </Label>
                  <VisitEntityPicker
                    id="analytics-customer-picker"
                    label="Customer Site"
                    placeholder="All Customers"
                    searchPlaceholder="Search customer..."
                    options={customerOptions}
                    value={filters.customerId}
                    onChange={(val) => onChange({ ...filters, customerId: val })}
                  />
                </div>
              </>
            )}
          </div>

          {filters.preset === 'custom' ? (
            <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:max-w-lg">
              <div className="space-y-1">
                <Label htmlFor="analytics-start-date" className="text-xs text-muted">
                  From Date
                </Label>
                <Input
                  id="analytics-start-date"
                  type="date"
                  aria-label="Custom start date"
                  value={filters.startDate}
                  onChange={(e) => onChange({ ...filters, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="analytics-end-date" className="text-xs text-muted">
                  To Date
                </Label>
                <Input
                  id="analytics-end-date"
                  type="date"
                  aria-label="Custom end date"
                  value={filters.endDate}
                  onChange={(e) => onChange({ ...filters, endDate: e.target.value })}
                />
              </div>
            </div>
          ) : null}

          {!validation.valid ? <InlineErrorBanner message={validation.message} /> : null}
        </div>
      </CardContent>
    </Card>
  );
}
