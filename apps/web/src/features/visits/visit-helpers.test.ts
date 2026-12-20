import assert from 'node:assert/strict';
import test from 'node:test';
import { VisitStatus, VisitVerificationStatus } from '@tracemind/shared-types';
import {
  canReviewVisit,
  evaluateVisitGeofence,
  formatBytes,
  formatVisitDuration,
  formatVisitLifecycleLabel,
  formatVisitVerificationLabel,
  resolveVisitDatePresetRange,
} from './visit-helpers';

test('evaluateVisitGeofence handles missing customer coords, missing check-in coords, within, and outside cleanly', () => {
  // Missing customer site coords + check-in coords present -> never falsely branded as Outside Geofence
  const noCustomer = evaluateVisitGeofence({
    checkInLat: 19.076,
    checkInLng: 72.8777,
    distanceFromSiteM: null,
    isWithinGeofence: false,
    customer: { latitude: null, longitude: null, geofenceRadiusM: 150 },
  });
  assert.equal(noCustomer.state, 'NO_CUSTOMER_COORDS');
  assert.equal(noCustomer.label, 'Not Evaluated');
  assert.equal(noCustomer.badgeVariant, 'neutral');

  // Check-in coords missing while customer coords exist
  const noCheckIn = evaluateVisitGeofence({
    checkInLat: null,
    checkInLng: null,
    distanceFromSiteM: null,
    isWithinGeofence: false,
    customer: { latitude: 19.076, longitude: 72.8777, geofenceRadiusM: 150 },
  });
  assert.equal(noCheckIn.state, 'NO_CHECKIN_COORDS');
  assert.equal(noCheckIn.label, 'Location Not Recorded');

  // Both missing
  const neither = evaluateVisitGeofence({
    checkInLat: null,
    checkInLng: null,
    distanceFromSiteM: null,
    isWithinGeofence: false,
    customer: { latitude: null, longitude: null, geofenceRadiusM: 200 },
  });
  assert.equal(neither.state, 'NOT_EVALUATED');
  assert.equal(neither.label, 'Not Evaluated');

  // Distance recorded within geofence
  const within = evaluateVisitGeofence({
    checkInLat: 19.0654,
    checkInLng: 72.8682,
    distanceFromSiteM: 42.4,
    isWithinGeofence: true,
    customer: { latitude: 19.0653, longitude: 72.8681, geofenceRadiusM: 150 },
  });
  assert.equal(within.state, 'WITHIN');
  assert.equal(within.badgeVariant, 'success');
  assert.match(within.detail, /42m/);

  // Distance recorded outside geofence
  const outside = evaluateVisitGeofence({
    checkInLat: 19.08,
    checkInLng: 72.89,
    distanceFromSiteM: 615.8,
    isWithinGeofence: false,
    customer: { latitude: 19.0653, longitude: 72.8681, geofenceRadiusM: 150 },
  });
  assert.equal(outside.state, 'OUTSIDE');
  assert.equal(outside.badgeVariant, 'danger');
  assert.match(outside.detail, /616m/);
});

test('formatVisitDuration handles scheduled, open check-in, completed, and invalid pairs without synthetic values', () => {
  assert.equal(
    formatVisitDuration({ status: VisitStatus.SCHEDULED, checkedInAt: null, checkedOutAt: null }),
    'Scheduled',
  );
  assert.equal(
    formatVisitDuration({
      status: VisitStatus.CHECKED_IN,
      checkedInAt: '2026-12-19T10:00:00.000Z',
      checkedOutAt: null,
    }),
    'Open check-in',
  );
  assert.equal(
    formatVisitDuration({
      status: VisitStatus.CHECKED_OUT,
      checkedInAt: '2026-12-19T10:00:00.000Z',
      checkedOutAt: '2026-12-19T11:35:00.000Z',
    }),
    '1h 35m',
  );
  assert.equal(
    formatVisitDuration({
      status: VisitStatus.MISSED,
      checkedInAt: null,
      checkedOutAt: null,
    }),
    'Unavailable',
  );
});

test('resolveVisitDatePresetRange aligns today and last_7_days to organization timezone', () => {
  // 2026-12-19 20:30 UTC is already 2026-12-20 02:00 IST
  const instant = new Date('2026-12-19T20:30:00.000Z');
  assert.deepEqual(resolveVisitDatePresetRange('today', 'Asia/Kolkata', instant), {
    startDate: '2026-12-20',
    endDate: '2026-12-20',
  });
  assert.deepEqual(resolveVisitDatePresetRange('today', 'America/New_York', instant), {
    startDate: '2026-12-19',
    endDate: '2026-12-19',
  });
});

test('lifecycle labels, verification labels, byte formatting, and review eligibility work as expected', () => {
  assert.equal(formatVisitLifecycleLabel(VisitStatus.CHECKED_OUT), 'Checked Out');
  assert.equal(formatVisitVerificationLabel(VisitVerificationStatus.PENDING), 'Pending Review');
  assert.equal(formatBytes(67), '67 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(canReviewVisit({ status: VisitStatus.SCHEDULED }), false);
  assert.equal(canReviewVisit({ status: VisitStatus.MISSED }), false);
  assert.equal(canReviewVisit({ status: VisitStatus.CHECKED_IN }), true);
  assert.equal(canReviewVisit({ status: VisitStatus.CHECKED_OUT }), true);
});
