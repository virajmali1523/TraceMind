import { type AnalyticsFilterState, type AnalyticsPreset } from '@/services/analytics.service';

export const DASHBOARD_PRESET_OPTIONS: Array<{ value: AnalyticsPreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'custom', label: 'Custom range' },
];

export interface DashboardDateState {
  preset: AnalyticsPreset;
  startDate: string;
  endDate: string;
}

export const DEFAULT_DASHBOARD_DATE_STATE: DashboardDateState = {
  preset: 'last_30_days',
  startDate: '',
  endDate: '',
};

export function toAnalyticsFilters(dateState: DashboardDateState): AnalyticsFilterState {
  return {
    preset: dateState.preset,
    startDate: dateState.startDate,
    endDate: dateState.endDate,
    organizationId: '',
    teamId: '',
    employeeId: '',
    customerId: '',
  };
}

export function getPresetLabel(preset: AnalyticsPreset): string {
  return DASHBOARD_PRESET_OPTIONS.find((item) => item.value === preset)?.label ?? 'Selected period';
}

export function isCustomDateRangeValid(dateState: DashboardDateState): boolean {
  if (dateState.preset !== 'custom') return true;
  if (!dateState.startDate || !dateState.endDate) return false;
  return dateState.startDate <= dateState.endDate;
}

export function formatShortDateLabel(dateKey: string): string {
  if (!dateKey || dateKey.length < 10) return dateKey;
  return dateKey.slice(5);
}

export function getActivityDestination(entityType: string): string | null {
  const normalized = entityType.toUpperCase();
  if (normalized.includes('ORGANIZATION')) return '/platform/organizations';
  if (normalized.includes('USER') || normalized.includes('TEAM')) return '/workforce';
  if (normalized.includes('CUSTOMER')) return '/customers';
  if (normalized.includes('ATTENDANCE')) return '/attendance';
  if (normalized.includes('VISIT')) return '/visits';
  if (normalized.includes('ASSIGNMENT')) return '/assignments';
  if (normalized.includes('ANOMALY')) return '/intelligence#anomalies';
  if (normalized.includes('RECOMMENDATION')) return '/intelligence#recommendations';
  if (normalized.includes('BRIEFING')) return '/intelligence#briefings';
  if (normalized.includes('REPORT')) return '/intelligence#reports';
  return null;
}
