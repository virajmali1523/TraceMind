'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar, Filter, RotateCcw, Shield } from 'lucide-react';
import { AIAnalyticsPreset, AIQueryFilterInput, SystemRole } from '@tracemind/shared-types';
import { analyticsService } from '@/services/analytics.service';
import { useAuth } from '@/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { InlineErrorBanner } from '@/components/ui/states';
import {
  VisitEntityPicker,
  type EntityPickerOption,
} from '@/features/visits/visit-entity-picker';
import {
  countActiveAiContextFilters,
  formatContextScopeSummary,
  validateAiContextFilters,
} from './ask-tracemind-helpers';

const PRESET_OPTIONS: SelectOption[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
];

export function FilterContextBar({
  role,
  timezone,
  value,
  onChange,
  disabled,
}: {
  role: SystemRole;
  timezone?: string;
  value: AIQueryFilterInput;
  onChange: (next: AIQueryFilterInput) => void;
  disabled?: boolean;
}) {
  const { user } = useAuth();
  const [expanded, setExpanded] = React.useState(false);

  const filterOptionsQuery = useQuery({
    queryKey: [
      'intelligence',
      'filters',
      user?.id ?? '',
      role,
      user?.organizationId ?? '',
      value.teamId ?? '',
    ],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: value.preset ?? 'last_30_days',
        startDate: value.startDate ?? '',
        endDate: value.endDate ?? '',
        organizationId: '',
        teamId: value.teamId ?? '',
        employeeId: '',
        customerId: '',
      }),
    enabled: Boolean(user && role !== SystemRole.SUPER_ADMIN && role !== SystemRole.FIELD_AGENT),
  });

  const opts = filterOptionsQuery.data;
  const activeCount = countActiveAiContextFilters(value);
  const validation = React.useMemo(() => validateAiContextFilters(value), [value]);

  const scopePills = React.useMemo(
    () =>
      formatContextScopeSummary({
        role,
        filters: value,
        teams: opts?.teams,
        employees: opts?.employees,
        customers: opts?.customers,
      }),
    [role, value, opts?.teams, opts?.employees, opts?.customers],
  );

  const teamOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'All Authorized Teams' },
      ...(opts?.teams ?? []).map((t) => ({ value: t.id, label: t.name })),
    ],
    [opts?.teams],
  );

  const employeeOptions: EntityPickerOption[] = React.useMemo(
    () =>
      (opts?.employees ?? []).map((emp) => ({
        value: emp.id,
        label: `${emp.firstName} ${emp.lastName}`.trim(),
        hint: emp.employeeCode || null,
      })),
    [opts?.employees],
  );

  const customerOptions: EntityPickerOption[] = React.useMemo(
    () =>
      (opts?.customers ?? []).map((c) => ({
        value: c.id,
        label: c.name,
        hint: c.city || null,
      })),
    [opts?.customers],
  );

  const updateField = (patch: Partial<AIQueryFilterInput>) => {
    const next: AIQueryFilterInput = { ...value, ...patch };
    if ('teamId' in patch && patch.teamId !== value.teamId) {
      next.employeeId = undefined;
    }
    onChange(next);
  };

  return (
    <div className="border-b border-border bg-surface px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={expanded}
            aria-controls="ask-context-filter-panel"
            onClick={() => setExpanded((prev) => !prev)}
          >
            <Filter className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Context
            {activeCount > 0 ? (
              <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                {activeCount}
              </span>
            ) : null}
          </Button>

          <div className="w-40 shrink-0">
            <Select
              id="ask-date-preset-select"
              aria-label="Date range preset"
              disabled={disabled}
              options={PRESET_OPTIONS}
              value={value.preset ?? 'last_30_days'}
              onChange={(presetVal) => {
                const preset = presetVal as AIAnalyticsPreset;
                updateField({
                  preset,
                  ...(preset !== 'custom' ? { startDate: undefined, endDate: undefined } : {}),
                });
              }}
            />
          </div>

          <span className="hidden items-center gap-1 text-[11px] text-muted sm:inline-flex">
            <Calendar className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>{timezone ?? 'UTC'}</span>
          </span>

          {activeCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onChange({ preset: 'last_30_days' })}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </Button>
          ) : null}
        </div>

        <div className="hidden flex-wrap items-center gap-1.5 xl:flex">
          {scopePills.map((pill) => (
            <Badge key={pill} variant="neutral" className="text-[11px] font-normal">
              {pill}
            </Badge>
          ))}
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 xl:hidden">
        <Shield className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
        <span className="text-[11px] text-muted">{scopePills.join(' · ')}</span>
      </div>

      {expanded || value.preset === 'custom' ? (
        <div
          id="ask-context-filter-panel"
          className="mt-3 space-y-3 border-t border-border pt-3"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {value.preset === 'custom' ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor="ask-start-date" className="text-xs text-muted">
                    From Date
                  </Label>
                  <Input
                    id="ask-start-date"
                    type="date"
                    aria-label="Custom start date"
                    disabled={disabled}
                    value={value.startDate ?? ''}
                    onChange={(e) => updateField({ startDate: e.target.value || undefined })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ask-end-date" className="text-xs text-muted">
                    To Date
                  </Label>
                  <Input
                    id="ask-end-date"
                    type="date"
                    aria-label="Custom end date"
                    disabled={disabled}
                    value={value.endDate ?? ''}
                    onChange={(e) => updateField({ endDate: e.target.value || undefined })}
                  />
                </div>
              </>
            ) : null}

            {(opts?.teams?.length ?? 0) > 0 ? (
              <div className="space-y-1">
                <Label htmlFor="ask-team-select" className="text-xs text-muted">
                  Authorized Team
                </Label>
                <Select
                  id="ask-team-select"
                  aria-label="Filter AI context by team"
                  disabled={disabled}
                  options={teamOptions}
                  value={value.teamId ?? ''}
                  onChange={(val) => updateField({ teamId: val || undefined })}
                />
              </div>
            ) : null}

            {(opts?.employees?.length ?? 0) > 0 ? (
              <div className="space-y-1">
                <Label htmlFor="ask-employee-picker" className="text-xs text-muted">
                  Field Employee ({employeeOptions.length})
                </Label>
                <VisitEntityPicker
                  id="ask-employee-picker"
                  label="Field Employee"
                  placeholder="All Employees"
                  searchPlaceholder="Search employee..."
                  options={employeeOptions}
                  value={value.employeeId ?? ''}
                  onChange={(val) => updateField({ employeeId: val || undefined })}
                  disabled={disabled}
                />
              </div>
            ) : null}

            {(opts?.customers?.length ?? 0) > 0 ? (
              <div className="space-y-1">
                <Label htmlFor="ask-customer-picker" className="text-xs text-muted">
                  Customer Site ({customerOptions.length})
                </Label>
                <VisitEntityPicker
                  id="ask-customer-picker"
                  label="Customer Site"
                  placeholder="All Customers"
                  searchPlaceholder="Search customer..."
                  options={customerOptions}
                  value={value.customerId ?? ''}
                  onChange={(val) => updateField({ customerId: val || undefined })}
                  disabled={disabled}
                />
              </div>
            ) : null}
          </div>

          {!validation.valid ? <InlineErrorBanner message={validation.message} /> : null}
        </div>
      ) : !validation.valid ? (
        <div className="mt-2">
          <InlineErrorBanner message={validation.message} />
        </div>
      ) : null}
    </div>
  );
}
