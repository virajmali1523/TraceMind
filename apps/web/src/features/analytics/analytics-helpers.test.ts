import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countActiveAnalyticsFilters,
  countActiveNonEmptyDates,
  formatChartDateShort,
  isSingleDayRange,
  paginateSlice,
  validateAnalyticsFilterRange,
} from './analytics-helpers';

test('validateAnalyticsFilterRange catches missing dates, inverted ranges, and >366 day spans', () => {
  assert.deepEqual(
    validateAnalyticsFilterRange({ preset: 'last_30_days', startDate: '', endDate: '' }),
    { valid: true },
  );

  const missing = validateAnalyticsFilterRange({ preset: 'custom', startDate: '2026-12-01', endDate: '' });
  assert.equal(missing.valid, false);

  const inverted = validateAnalyticsFilterRange({
    preset: 'custom',
    startDate: '2026-12-20',
    endDate: '2026-12-10',
  });
  assert.equal(inverted.valid, false);

  const tooLong = validateAnalyticsFilterRange({
    preset: 'custom',
    startDate: '2025-01-01',
    endDate: '2026-12-20',
  });
  assert.equal(tooLong.valid, false);

  const leapYearValid = validateAnalyticsFilterRange({
    preset: 'custom',
    startDate: '2024-01-01',
    endDate: '2024-12-31',
  });
  assert.equal(leapYearValid.valid, true);
});

test('single-day and active-point helpers detect isolated chart days reliably', () => {
  assert.equal(isSingleDayRange('2026-12-20', '2026-12-20'), true);
  assert.equal(isSingleDayRange('2026-12-19', '2026-12-20'), false);
  assert.equal(
    countActiveNonEmptyDates(
      [
        { date: '2026-12-18', completedVisits: 0 },
        { date: '2026-12-19', completedVisits: 4 },
        { date: '2026-12-20', completedVisits: 0 },
      ],
      ['completedVisits'],
    ),
    1,
  );
  assert.equal(formatChartDateShort('2026-12-05'), 'Dec 5');
});

test('paginateSlice and countActiveAnalyticsFilters preserve exact boundaries', () => {
  const rows = Array.from({ length: 45 }, (_, i) => i + 1);
  const p2 = paginateSlice(rows, 2, 20);
  assert.equal(p2.totalPages, 3);
  assert.deepEqual(p2.items.slice(0, 2), [21, 22]);
  assert.equal(paginateSlice(rows, 99, 20).safePage, 3);

  assert.equal(
    countActiveAnalyticsFilters(
      {
        preset: 'last_7_days',
        startDate: '',
        endDate: '',
        organizationId: 'org-1',
        teamId: 't-1',
        employeeId: '',
        customerId: 'c-1',
      },
      false,
    ),
    3,
  );
});
