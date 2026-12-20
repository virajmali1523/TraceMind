import type { AnalyticsFilterState, AnalyticsPreset } from '@/services/analytics.service';

export function isSingleDayRange(startDate?: string | null, endDate?: string | null): boolean {
  if (!startDate || !endDate) return false;
  return startDate.slice(0, 10) === endDate.slice(0, 10);
}

export function countActiveNonEmptyDates<T extends Record<string, unknown>>(
  rows: T[],
  keys: string[],
): number {
  let count = 0;
  for (const row of rows) {
    const sum = keys.reduce((acc, k) => acc + (Number(row[k]) || 0), 0);
    if (sum > 0) count += 1;
  }
  return count;
}

export function validateAnalyticsFilterRange(
  filters: Pick<AnalyticsFilterState, 'preset' | 'startDate' | 'endDate'>,
): { valid: true } | { valid: false; message: string } {
  if (filters.preset !== 'custom') {
    return { valid: true };
  }
  if (!filters.startDate || !filters.endDate) {
    return {
      valid: false,
      message: 'Select both From Date and To Date to load custom range analytics.',
    };
  }
  if (filters.startDate > filters.endDate) {
    return {
      valid: false,
      message: 'From Date cannot be later than To Date.',
    };
  }
  const startMs = Date.parse(`${filters.startDate.slice(0, 10)}T00:00:00Z`);
  const endMs = Date.parse(`${filters.endDate.slice(0, 10)}T00:00:00Z`);
  const days = Math.floor((endMs - startMs) / 86_400_000) + 1;
  if (days > 366) {
    return {
      valid: false,
      message: 'Custom analytics date range cannot exceed 366 days.',
    };
  }
  return { valid: true };
}

export function formatAnalyticsPresetLabel(preset: AnalyticsPreset): string {
  switch (preset) {
    case 'today':
      return 'Today';
    case 'yesterday':
      return 'Yesterday';
    case 'last_7_days':
      return 'Last 7 Days';
    case 'last_30_days':
      return 'Last 30 Days';
    case 'this_month':
      return 'This Month';
    case 'last_month':
      return 'Last Month';
    case 'custom':
      return 'Custom Range';
  }
}

export function formatChartDateShort(dateKey: string): string {
  if (!dateKey || dateKey.length < 10) return dateKey;
  const [, m, d] = dateKey.slice(0, 10).split('-');
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthLabel = months[(Number(m) || 1) - 1] ?? m;
  return `${monthLabel} ${Number(d) || d}`;
}

export function countActiveAnalyticsFilters(filters: AnalyticsFilterState, isSuperAdmin: boolean): number {
  let count = 0;
  if (filters.preset !== 'last_30_days') count += 1;
  if (isSuperAdmin && filters.organizationId) count += 1;
  if (!isSuperAdmin) {
    if (filters.teamId) count += 1;
    if (filters.employeeId) count += 1;
    if (filters.customerId) count += 1;
  }
  return count;
}

export function paginateSlice<T>(rows: T[], page: number, pageSize = 20): {
  items: T[];
  total: number;
  totalPages: number;
  safePage: number;
} {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: rows.slice(start, start + pageSize),
    total,
    totalPages,
    safePage,
  };
}
