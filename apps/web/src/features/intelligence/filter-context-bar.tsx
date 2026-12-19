'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Filter, RotateCcw } from 'lucide-react';
import { AIAnalyticsPreset, AIQueryFilterInput, SystemRole } from '@tracemind/shared-types';
import { analyticsService } from '@/services/analytics.service';
import { Button } from '@/components/ui/button';

export function FilterContextBar({
  role,
  value,
  onChange,
  disabled,
}: {
  role: SystemRole;
  value: AIQueryFilterInput;
  onChange: (next: AIQueryFilterInput) => void;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = React.useState(false);

  const filterOptionsQuery = useQuery({
    queryKey: ['intelligence', 'filters', value.organizationId ?? '', value.teamId ?? ''],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: value.preset ?? 'last_30_days',
        startDate: value.startDate ?? '',
        endDate: value.endDate ?? '',
        organizationId: value.organizationId ?? '',
        teamId: value.teamId ?? '',
        employeeId: '',
        customerId: '',
      }),
  });

  const opts = filterOptionsQuery.data;
  const activeCount = [
    value.preset && value.preset !== 'last_30_days' ? value.preset : null,
    value.organizationId,
    value.teamId,
    value.employeeId,
    value.customerId,
  ].filter(Boolean).length;

  const updateField = (patch: Partial<AIQueryFilterInput>) => {
    const next: AIQueryFilterInput = { ...value, ...patch };
    if ('organizationId' in patch) {
      next.teamId = undefined;
      next.employeeId = undefined;
      next.customerId = undefined;
    }
    if ('teamId' in patch) {
      next.employeeId = undefined;
    }
    onChange(next);
  };

  return (
    <div className="border-b border-border bg-surface px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-2.5 py-1 font-medium text-foreground hover:bg-primary-tint/40"
          >
            <Filter className="h-3.5 w-3.5 text-primary" />
            Context Filters
            {activeCount > 0 ? (
              <span className="rounded-full bg-primary px-1.5 py-0.2 text-[10px] font-semibold text-white">
                {activeCount}
              </span>
            ) : null}
          </button>

          <select
            aria-label="Date preset"
            disabled={disabled}
            value={value.preset ?? 'last_30_days'}
            onChange={(e) => {
              const preset = e.target.value as AIAnalyticsPreset;
              updateField({
                preset,
                ...(preset !== 'custom' ? { startDate: undefined, endDate: undefined } : {}),
              });
            }}
            className="h-7 rounded-md border border-border bg-surface px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last_7_days">Last 7 days</option>
            <option value="last_30_days">Last 30 days</option>
            <option value="this_month">This month</option>
            <option value="last_month">Last month</option>
            <option value="custom">Custom range</option>
          </select>

          {activeCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted hover:text-foreground"
              disabled={disabled}
              onClick={() => onChange({ preset: 'last_30_days' })}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          ) : null}
        </div>
      </div>

      {expanded || value.preset === 'custom' ? (
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {value.preset === 'custom' ? (
            <>
              <input
                type="date"
                aria-label="Start date"
                disabled={disabled}
                value={value.startDate ?? ''}
                onChange={(e) => updateField({ startDate: e.target.value || undefined })}
                className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
              />
              <input
                type="date"
                aria-label="End date"
                disabled={disabled}
                value={value.endDate ?? ''}
                onChange={(e) => updateField({ endDate: e.target.value || undefined })}
                className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
              />
            </>
          ) : null}

          {role === SystemRole.SUPER_ADMIN && opts?.organizations ? (
            <select
              aria-label="Organization filter"
              disabled={disabled}
              value={value.organizationId ?? ''}
              onChange={(e) => updateField({ organizationId: e.target.value || undefined })}
              className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
            >
              <option value="">All organizations</option>
              {opts.organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          ) : null}

          {opts?.teams && opts.teams.length > 0 ? (
            <select
              aria-label="Team filter"
              disabled={disabled}
              value={value.teamId ?? ''}
              onChange={(e) => updateField({ teamId: e.target.value || undefined })}
              className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
            >
              <option value="">All authorized teams</option>
              {opts.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          ) : null}

          {opts?.employees && opts.employees.length > 0 ? (
            <select
              aria-label="Employee filter"
              disabled={disabled}
              value={value.employeeId ?? ''}
              onChange={(e) => updateField({ employeeId: e.target.value || undefined })}
              className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
            >
              <option value="">All authorized employees</option>
              {opts.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName}
                  {emp.employeeCode ? ` (${emp.employeeCode})` : ''}
                </option>
              ))}
            </select>
          ) : null}

          {opts?.customers && opts.customers.length > 0 ? (
            <select
              aria-label="Customer filter"
              disabled={disabled}
              value={value.customerId ?? ''}
              onChange={(e) => updateField({ customerId: e.target.value || undefined })}
              className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-foreground"
            >
              <option value="">All authorized customers</option>
              {opts.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
