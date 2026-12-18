import { BadRequestException } from '@nestjs/common';

export type AnalyticsPreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface ResolvedDateWindow {
  preset: AnalyticsPreset;
  timezone: string;
  timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
  startDateKey: string;
  endDateKey: string;
  prevStartDateKey: string;
  prevEndDateKey: string;
  startUtc: Date;
  endUtc: Date;
  prevStartUtc: Date;
  prevEndUtc: Date;
  startDateOnly: Date;
  endDateOnly: Date;
  prevStartDateOnly: Date;
  prevEndDateOnly: Date;
  dayKeys: string[];
  dayCount: number;
}

export interface KpiComparison {
  current: number;
  previous: number | null;
  delta: number | null;
  deltaPercent: number | null;
  direction: 'up' | 'down' | 'flat' | 'na';
}

export function sanitizeTimezone(tz?: string | null): string {
  if (!tz) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

export function formatDateKeyInTimezone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getTimezoneOffsetMs(utcDate: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utcDate);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - utcDate.getTime();
}

function localBoundaryToUtc(dateKey: string, timeZone: string, endOfDay: boolean): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const h = endOfDay ? 23 : 0;
  const min = endOfDay ? 59 : 0;
  const sec = endOfDay ? 59 : 0;
  const ms = endOfDay ? 999 : 0;

  const naiveUtc = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, h, min, sec, ms));
  const offset = getTimezoneOffsetMs(naiveUtc, timeZone);
  return new Date(naiveUtc.getTime() - offset);
}

export function dateKeyToDateOnly(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

export function resolveAnalyticsDateWindow(params: {
  preset?: AnalyticsPreset;
  startDate?: string;
  endDate?: string;
  timezone: string;
  timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
}): ResolvedDateWindow {
  const tz = sanitizeTimezone(params.timezone);
  const preset: AnalyticsPreset = params.preset ?? 'last_30_days';
  const todayKey = formatDateKeyInTimezone(new Date(), tz);

  let startDateKey = todayKey;
  let endDateKey = todayKey;

  switch (preset) {
    case 'today':
      startDateKey = todayKey;
      endDateKey = todayKey;
      break;
    case 'yesterday':
      startDateKey = addDaysToKey(todayKey, -1);
      endDateKey = startDateKey;
      break;
    case 'last_7_days':
      startDateKey = addDaysToKey(todayKey, -6);
      endDateKey = todayKey;
      break;
    case 'last_30_days':
      startDateKey = addDaysToKey(todayKey, -29);
      endDateKey = todayKey;
      break;
    case 'this_month':
      startDateKey = `${todayKey.slice(0, 7)}-01`;
      endDateKey = todayKey;
      break;
    case 'last_month': {
      const [y, m] = todayKey.split('-').map(Number);
      const firstOfThisMonth = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, 1));
      const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 24 * 3600 * 1000);
      endDateKey = lastOfPrevMonth.toISOString().slice(0, 10);
      startDateKey = `${endDateKey.slice(0, 7)}-01`;
      break;
    }
    case 'custom': {
      if (!params.startDate || !params.endDate) {
        throw new BadRequestException(
          'Both startDate and endDate are required when preset is custom',
        );
      }
      startDateKey = params.startDate.slice(0, 10);
      endDateKey = params.endDate.slice(0, 10);
      if (startDateKey > endDateKey) {
        throw new BadRequestException('startDate cannot be after endDate');
      }
      break;
    }
  }

  const dayKeys: string[] = [];
  let cursor = startDateKey;
  let guard = 0;
  while (cursor <= endDateKey && guard < 366) {
    dayKeys.push(cursor);
    cursor = addDaysToKey(cursor, 1);
    guard += 1;
  }

  if (cursor <= endDateKey) {
    throw new BadRequestException('Analytics date range cannot exceed 366 days');
  }

  const dayCount = dayKeys.length;
  const prevEndDateKey = addDaysToKey(startDateKey, -1);
  const prevStartDateKey = addDaysToKey(prevEndDateKey, -(dayCount - 1));

  return {
    preset,
    timezone: tz,
    timezoneScope: params.timezoneScope,
    startDateKey,
    endDateKey,
    prevStartDateKey,
    prevEndDateKey,
    startUtc: localBoundaryToUtc(startDateKey, tz, false),
    endUtc: localBoundaryToUtc(endDateKey, tz, true),
    prevStartUtc: localBoundaryToUtc(prevStartDateKey, tz, false),
    prevEndUtc: localBoundaryToUtc(prevEndDateKey, tz, true),
    startDateOnly: dateKeyToDateOnly(startDateKey),
    endDateOnly: dateKeyToDateOnly(endDateKey),
    prevStartDateOnly: dateKeyToDateOnly(prevStartDateKey),
    prevEndDateOnly: dateKeyToDateOnly(prevEndDateKey),
    dayKeys,
    dayCount,
  };
}

export function buildKpiComparison(
  current: number,
  previous: number | null,
  mode: 'relative_percent' | 'percentage_points' = 'relative_percent',
): KpiComparison {
  if (previous === null) {
    return { current, previous: null, delta: null, deltaPercent: null, direction: 'na' };
  }

  const delta = Math.round((current - previous) * 100) / 100;
  if (mode === 'percentage_points') {
    return {
      current,
      previous,
      delta,
      deltaPercent: previous === 0 ? null : delta,
      direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
    };
  }

  if (previous === 0) {
    return {
      current,
      previous,
      delta,
      deltaPercent: null,
      direction: current > 0 ? 'up' : 'flat',
    };
  }

  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  return {
    current,
    previous,
    delta,
    deltaPercent: pct,
    direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
  };
}
