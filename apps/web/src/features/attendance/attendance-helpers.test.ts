import assert from 'node:assert/strict';
import test from 'node:test';
import { AttendanceStatus, SystemRole } from '@tracemind/shared-types';
import {
  describeAttendanceLocationSummary,
  formatAttendanceDateKey,
  formatDateKeyInTimezone,
  formatPunchTime,
  formatShiftDurationDisplay,
  hasValidCoordinatePair,
  isIncompletePunchOut,
  resolveAttendanceDatePresetRange,
  resolveEmployeeTeams,
  summarizeAttendanceAnalytics,
  validateCustomDateRange,
} from './attendance-helpers';

test('formatDateKeyInTimezone and preset resolution follow organization timezone across UTC day boundaries', () => {
  // 2026-12-20T03:00:00Z = Dec 19 22:00 America/New_York, Dec 20 08:30 Asia/Kolkata
  const instant = new Date('2026-12-20T03:00:00.000Z');
  assert.equal(formatDateKeyInTimezone(instant, 'America/New_York'), '2026-12-19');
  assert.equal(formatDateKeyInTimezone(instant, 'Asia/Kolkata'), '2026-12-20');

  const nyToday = resolveAttendanceDatePresetRange('today', 'America/New_York', instant);
  assert.deepEqual(nyToday, { startDate: '2026-12-19', endDate: '2026-12-19' });

  const istYesterday = resolveAttendanceDatePresetRange('yesterday', 'Asia/Kolkata', instant);
  assert.deepEqual(istYesterday, { startDate: '2026-12-19', endDate: '2026-12-19' });

  const lastMonthJan = resolveAttendanceDatePresetRange(
    'last_month',
    'UTC',
    new Date('2026-01-15T12:00:00.000Z'),
  );
  assert.deepEqual(lastMonthJan, { startDate: '2025-12-01', endDate: '2025-12-31' });
});

test('formatAttendanceDateKey keeps UTC @db.Date calendar day stable and formats punch times in org timezone', () => {
  assert.equal(formatAttendanceDateKey('2026-12-20T00:00:00.000Z'), 'Dec 20, 2026');
  assert.equal(formatPunchTime('2026-12-20T14:05:00.000Z', 'America/New_York'), '09:05 AM');
  assert.equal(formatPunchTime('2026-12-20T03:35:00.000Z', 'Asia/Kolkata'), '09:05 AM');
  assert.equal(formatPunchTime(null, 'UTC'), '—');
});

test('validateCustomDateRange rejects inverted custom ranges', () => {
  assert.deepEqual(validateCustomDateRange('2026-12-10', '2026-12-20'), { valid: true });
  assert.equal(validateCustomDateRange('2026-12-21', '2026-12-20').valid, false);
});

test('duration, incomplete punch-out, and coordinate validation never fabricate zeros or 0,0', () => {
  assert.equal(formatShiftDurationDisplay(null), '—');
  assert.equal(formatShiftDurationDisplay(undefined), '—');
  assert.equal(formatShiftDurationDisplay(515), '8h 35m');
  assert.equal(
    isIncompletePunchOut({ punchInAt: '2026-12-20T09:00:00Z', punchOutAt: null }),
    true,
  );
  assert.equal(
    isIncompletePunchOut({
      punchInAt: '2026-12-20T09:00:00Z',
      punchOutAt: '2026-12-20T17:00:00Z',
    }),
    false,
  );
  assert.equal(hasValidCoordinatePair(0, 0), false);
  assert.equal(hasValidCoordinatePair(null, null), false);
  assert.equal(hasValidCoordinatePair(19.0728, 72.8826), true);

  const missingLoc = describeAttendanceLocationSummary({
    punchInLat: null,
    punchInLng: null,
    punchInAccuracyM: null,
    punchOutLat: null,
    punchOutLng: null,
  });
  assert.equal(missingLoc.label, 'Location Not Recorded');
  assert.equal(missingLoc.hasAny, false);
});

test('resolveEmployeeTeams deduplicates member and led teams, and summarizeAttendanceAnalytics tracks missingDays separately', () => {
  const teams = resolveEmployeeTeams({
    id: 'u1',
    firstName: 'Aarav',
    lastName: 'Patel',
    email: 'a@example.com',
    role: { systemRole: SystemRole.TEAM_LEADER },
    teamMemberships: [{ team: { id: 't1', name: 'Alpha Team' } }],
    ledTeams: [
      { id: 't1', name: 'Alpha Team' },
      { id: 't2', name: 'Bravo Team' },
    ],
  });
  assert.equal(teams, 'Alpha Team, Bravo Team');

  const summary = summarizeAttendanceAnalytics({
    period: { startDate: '2026-12-19', endDate: '2026-12-20', timezone: 'UTC', dayCount: 2 },
    semanticsNote: 'Missing != absent',
    metrics: {
      totalRecorded: 3,
      presentRecords: 2,
      absentRecords: 1,
      lateRecords: 0,
      halfDayRecords: 0,
      incompleteRecords: 1,
      attendanceRate: 66.7,
      punctualityRate: 100,
      avgWorkingMinutes: 480,
    },
    dailyTrend: [],
    statusDistribution: [{ status: AttendanceStatus.PRESENT, count: 2 }],
    teamComparison: [],
    employeeBreakdown: [
      {
        employeeId: 'e1',
        name: 'Emp 1',
        employeeCode: 'E1',
        teamName: 'Alpha',
        calendarDaysInRange: 2,
        recordedDays: 2,
        missingDays: 0,
        presentDays: 2,
        absentDays: 0,
        lateDays: 0,
        halfDays: 0,
        incompleteRecords: 0,
        avgWorkingMinutes: 480,
        attendanceRate: 100,
      },
      {
        employeeId: 'e2',
        name: 'Emp 2',
        employeeCode: 'E2',
        teamName: 'Alpha',
        calendarDaysInRange: 2,
        recordedDays: 1,
        missingDays: 1,
        presentDays: 0,
        absentDays: 1,
        lateDays: 0,
        halfDays: 0,
        incompleteRecords: 1,
        avgWorkingMinutes: 0,
        attendanceRate: 0,
      },
    ],
  });
  assert.equal(summary?.totalEmployees, 2);
  assert.equal(summary?.totalMissingDays, 1);
  assert.equal(summary?.absentRecords, 1);
});
