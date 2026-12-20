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
  const wholeSecUtc = new Date(Math.floor(utcDate.getTime() / 1000) * 1000);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(wholeSecUtc);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - wholeSecUtc.getTime();
}

export function localBoundaryToUtc(dateKey: string, timeZone: string, endOfDay: boolean): Date {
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

function localWallClockToUtc(
  dateKey: string,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const naiveUtc = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, hour, minute, 0, 0);
  const pass1 = new Date(naiveUtc - getTimezoneOffsetMs(new Date(naiveUtc), timeZone));
  return new Date(naiveUtc - getTimezoneOffsetMs(pass1, timeZone));
}

export interface ResolvedBriefingPeriod {
  briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
  timezone: string;
  timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
  startDateKey: string;
  endDateKey: string;
  prevStartDateKey: string;
  prevEndDateKey: string;
  startUtc: Date;
  endUtc: Date;
  isPartialPeriod: boolean;
  dayCount: number;
}

export function resolveBriefingPeriodWindow(params: {
  briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
  startDate?: string;
  endDate?: string;
  timezone: string;
  timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
  now?: Date;
}): ResolvedBriefingPeriod {
  const tz = sanitizeTimezone(params.timezone);
  const now = params.now ?? new Date();
  const todayKey = formatDateKeyInTimezone(now, tz);

  let startDateKey = todayKey;
  let endDateKey = todayKey;

  switch (params.briefingType) {
    case 'DAILY': {
      const yesterday = addDaysToKey(todayKey, -1);
      startDateKey = yesterday;
      endDateKey = yesterday;
      break;
    }
    case 'WEEKLY': {
      const [y, m, d] = todayKey.split('-').map(Number);
      const dow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
      const isoDay = dow === 0 ? 7 : dow;
      const currentWeekMonday = addDaysToKey(todayKey, -(isoDay - 1));
      startDateKey = addDaysToKey(currentWeekMonday, -7);
      endDateKey = addDaysToKey(currentWeekMonday, -1);
      break;
    }
    case 'MONTHLY': {
      const [y, m] = todayKey.split('-').map(Number);
      const firstOfThisMonth = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, 1));
      const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 24 * 3600 * 1000);
      endDateKey = lastOfPrevMonth.toISOString().slice(0, 10);
      startDateKey = `${endDateKey.slice(0, 7)}-01`;
      break;
    }
    case 'CUSTOM': {
      if (!params.startDate || !params.endDate) {
        throw new BadRequestException(
          'Both startDate and endDate are required for CUSTOM operational briefings',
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

  let dayCount = 0;
  let cursor = startDateKey;
  while (cursor <= endDateKey && dayCount < 367) {
    dayCount += 1;
    cursor = addDaysToKey(cursor, 1);
  }
  if (dayCount > 366 || cursor <= endDateKey) {
    throw new BadRequestException('Briefing date range cannot exceed 366 days');
  }

  const prevEndDateKey = addDaysToKey(startDateKey, -1);
  const prevStartDateKey = addDaysToKey(prevEndDateKey, -(dayCount - 1));

  return {
    briefingType: params.briefingType,
    timezone: tz,
    timezoneScope: params.timezoneScope,
    startDateKey,
    endDateKey,
    prevStartDateKey,
    prevEndDateKey,
    startUtc: localBoundaryToUtc(startDateKey, tz, false),
    endUtc: localBoundaryToUtc(endDateKey, tz, true),
    isPartialPeriod: endDateKey >= todayKey,
    dayCount,
  };
}

export function computeNextBriefingRunAt(params: {
  briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  timezone: string;
  scheduledLocalTime: string;
  scheduledWeekday?: number | null;
  scheduledMonthDay?: number | null;
  afterDate?: Date;
}): Date {
  const tz = sanitizeTimezone(params.timezone);
  const after = params.afterDate ?? new Date();
  const [hhStr, mmStr] = params.scheduledLocalTime.split(':');
  const hour = Math.min(23, Math.max(0, Number(hhStr ?? 7) || 0));
  const minute = Math.min(59, Math.max(0, Number(mmStr ?? 0) || 0));

  const todayKey = formatDateKeyInTimezone(after, tz);

  if (params.briefingType === 'DAILY') {
    const todayCandidate = localWallClockToUtc(todayKey, hour, minute, tz);
    if (todayCandidate.getTime() > after.getTime()) {
      return todayCandidate;
    }
    return localWallClockToUtc(addDaysToKey(todayKey, 1), hour, minute, tz);
  }

  if (params.briefingType === 'WEEKLY') {
    const targetIsoDay = Math.min(7, Math.max(1, params.scheduledWeekday ?? 1));
    for (let offset = 0; offset <= 14; offset += 1) {
      const candidateKey = addDaysToKey(todayKey, offset);
      const [y, m, d] = candidateKey.split('-').map(Number);
      const dow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
      const isoDay = dow === 0 ? 7 : dow;
      if (isoDay !== targetIsoDay) continue;
      const utcCandidate = localWallClockToUtc(candidateKey, hour, minute, tz);
      if (utcCandidate.getTime() > after.getTime()) {
        return utcCandidate;
      }
    }
    return localWallClockToUtc(addDaysToKey(todayKey, 7), hour, minute, tz);
  }

  // MONTHLY (day 1..28)
  const targetDay = Math.min(28, Math.max(1, params.scheduledMonthDay ?? 1));
  const [baseY, baseM] = todayKey.split('-').map(Number);
  for (let monthOffset = 0; monthOffset <= 3; monthOffset += 1) {
    const probe = new Date(Date.UTC(baseY ?? 1970, (baseM ?? 1) - 1 + monthOffset, 1));
    const ym = probe.toISOString().slice(0, 7);
    const candidateKey = `${ym}-${String(targetDay).padStart(2, '0')}`;
    const utcCandidate = localWallClockToUtc(candidateKey, hour, minute, tz);
    if (utcCandidate.getTime() > after.getTime()) {
      return utcCandidate;
    }
  }
  return localWallClockToUtc(addDaysToKey(todayKey, 28), hour, minute, tz);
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
