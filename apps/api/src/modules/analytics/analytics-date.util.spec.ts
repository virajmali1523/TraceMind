import { BadRequestException } from '@nestjs/common';
import {
  buildKpiComparison,
  computeNextBriefingRunAt,
  resolveAnalyticsDateWindow,
  resolveBriefingPeriodWindow,
} from './analytics-date.util';

describe('analytics-date.util', () => {
  it('resolves last_7_days with matching previous 7-day window', () => {
    const window = resolveAnalyticsDateWindow({
      preset: 'last_7_days',
      timezone: 'Asia/Kolkata',
      timezoneScope: 'ORGANIZATION',
    });

    expect(window.dayCount).toBe(7);
    expect(window.timezone).toBe('Asia/Kolkata');
    expect(window.timezoneScope).toBe('ORGANIZATION');
    expect(window.prevEndDateKey < window.startDateKey).toBe(true);
    expect(window.startUtc.getTime()).toBeLessThan(window.endUtc.getTime());
  });

  it('rejects custom ranges where startDate > endDate or range exceeds 366 days', () => {
    expect(() =>
      resolveAnalyticsDateWindow({
        preset: 'custom',
        startDate: '2026-12-20',
        endDate: '2026-12-10',
        timezone: 'UTC',
        timezoneScope: 'PLATFORM_UTC',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      resolveAnalyticsDateWindow({
        preset: 'custom',
        startDate: '2025-01-01',
        endDate: '2026-12-31',
        timezone: 'UTC',
        timezoneScope: 'PLATFORM_UTC',
      }),
    ).toThrow(BadRequestException);
  });

  it('omits percentage change when previous value is zero or null', () => {
    const zeroPrev = buildKpiComparison(12, 0);
    expect(zeroPrev.deltaPercent).toBeNull();
    expect(zeroPrev.direction).toBe('up');

    const nullPrev = buildKpiComparison(5, null);
    expect(nullPrev.deltaPercent).toBeNull();
    expect(nullPrev.direction).toBe('na');

    const normal = buildKpiComparison(15, 10);
    expect(normal.deltaPercent).toBe(50);
    expect(normal.direction).toBe('up');
  });

  it('resolves completed DAILY, WEEKLY, and MONTHLY briefing boundaries', () => {
    // Friday Dec 18, 2026 UTC
    const refNow = new Date('2026-12-18T10:00:00Z');

    const daily = resolveBriefingPeriodWindow({
      briefingType: 'DAILY',
      timezone: 'UTC',
      timezoneScope: 'PLATFORM_UTC',
      now: refNow,
    });
    expect(daily.startDateKey).toBe('2026-12-17');
    expect(daily.endDateKey).toBe('2026-12-17');
    expect(daily.isPartialPeriod).toBe(false);

    const weekly = resolveBriefingPeriodWindow({
      briefingType: 'WEEKLY',
      timezone: 'UTC',
      timezoneScope: 'PLATFORM_UTC',
      now: refNow,
    });
    // Completed Mon-Sun week prior to Mon Dec 14..Sun Dec 20
    expect(weekly.startDateKey).toBe('2026-12-07');
    expect(weekly.endDateKey).toBe('2026-12-13');
    expect(weekly.isPartialPeriod).toBe(false);

    const monthly = resolveBriefingPeriodWindow({
      briefingType: 'MONTHLY',
      timezone: 'UTC',
      timezoneScope: 'PLATFORM_UTC',
      now: refNow,
    });
    expect(monthly.startDateKey).toBe('2026-11-01');
    expect(monthly.endDateKey).toBe('2026-11-30');
    expect(monthly.isPartialPeriod).toBe(false);

    const partialCustom = resolveBriefingPeriodWindow({
      briefingType: 'CUSTOM',
      startDate: '2026-12-10',
      endDate: '2026-12-18',
      timezone: 'UTC',
      timezoneScope: 'PLATFORM_UTC',
      now: refNow,
    });
    expect(partialCustom.isPartialPeriod).toBe(true);
  });

  it('computes next briefing schedule run accurately across DST spring-forward and fall-back', () => {
    // 2026-03-08 is US DST spring-forward (-05:00 -> -04:00 at 02:00) in America/New_York
    const beforeSpring = new Date('2026-03-07T13:00:00Z'); // 08:00 EST -> next 07:00 is March 8 EDT (-04:00 = 11:00Z)
    const springRun = computeNextBriefingRunAt({
      briefingType: 'DAILY',
      timezone: 'America/New_York',
      scheduledLocalTime: '07:00',
      afterDate: beforeSpring,
    });
    expect(springRun.toISOString()).toBe('2026-03-08T11:00:00.000Z');

    // 2026-11-01 is US DST fall-back (-04:00 -> -05:00 at 02:00) in America/New_York
    const beforeFall = new Date('2026-10-31T13:00:00Z'); // 09:00 EDT -> next 07:00 is Nov 1 EST (-05:00 = 12:00Z)
    const fallRun = computeNextBriefingRunAt({
      briefingType: 'DAILY',
      timezone: 'America/New_York',
      scheduledLocalTime: '07:00',
      afterDate: beforeFall,
    });
    expect(fallRun.toISOString()).toBe('2026-11-01T12:00:00.000Z');
  });
});
