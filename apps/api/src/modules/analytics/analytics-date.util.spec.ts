import { BadRequestException } from '@nestjs/common';
import {
  buildKpiComparison,
  resolveAnalyticsDateWindow,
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
});
