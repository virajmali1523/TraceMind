import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCustomerUpdatePayload,
  customerRecordToFormValues,
  EMPTY_CUSTOMER_FORM,
  formatCustomerAddress,
  hasCustomerCoordinates,
  summarizeCustomerRelationships,
  validateAndBuildCustomerPayload,
} from './customer-helpers';
import { AssignmentPriority, AssignmentStatus } from '@tracemind/shared-types';
import type { CustomerDetailRecord, CustomerRecord } from '@/services/operations.service';

const SAMPLE_CUSTOMER: CustomerRecord = {
  id: 'cust-1',
  organizationId: 'org-1',
  name: 'Skyline Residences Phase II',
  companyName: 'Skyline Developers',
  email: 'site@skyline.example.com',
  phone: '+1 555 010 2030',
  addressLine1: '100 Market St',
  city: 'New York',
  state: 'NY',
  postalCode: '10005',
  country: 'USA',
  latitude: 40.7074,
  longitude: -74.0112,
  geofenceRadiusM: 200,
  notes: 'Check in at security lobby.',
  createdAt: '2026-12-10T10:00:00.000Z',
};

test('hasCustomerCoordinates validates finite numeric coordinate pairs without 0,0 fallback distortion', () => {
  assert.equal(hasCustomerCoordinates({ latitude: null, longitude: null }), false);
  assert.equal(hasCustomerCoordinates({ latitude: 19.06, longitude: null }), false);
  assert.equal(hasCustomerCoordinates({ latitude: 0, longitude: 0 }), true);
  assert.equal(hasCustomerCoordinates(SAMPLE_CUSTOMER), true);
});

test('validateAndBuildCustomerPayload omits empty optional fields and enforces paired coordinates', () => {
  const validMinimal = validateAndBuildCustomerPayload({
    ...EMPTY_CUSTOMER_FORM,
    name: '  Norwalk Plaza  ',
    geofenceRadiusM: '150',
  });
  assert.deepEqual(validMinimal.errors, {});
  assert.equal(validMinimal.payload?.name, 'Norwalk Plaza');
  assert.equal(validMinimal.payload?.email, undefined);
  assert.equal(validMinimal.payload?.latitude, undefined);
  assert.equal(validMinimal.payload?.longitude, undefined);

  const halfCoords = validateAndBuildCustomerPayload({
    ...EMPTY_CUSTOMER_FORM,
    name: 'Half Coords Site',
    latitude: '19.0653',
  });
  assert.ok(halfCoords.errors.longitude);
  assert.equal(halfCoords.payload, undefined);

  const invalidEmail = validateAndBuildCustomerPayload({
    ...EMPTY_CUSTOMER_FORM,
    name: 'Invalid Email Site',
    email: 'not-an-email',
  });
  assert.ok(invalidEmail.errors.email);
});

test('buildCustomerUpdatePayload preserves unedited existing coordinates and handles address formatting', () => {
  const unconfigured: CustomerRecord = {
    ...SAMPLE_CUSTOMER,
    latitude: null,
    longitude: null,
    postalCode: null,
    country: null,
  };
  const values = customerRecordToFormValues(unconfigured);
  values.companyName = 'Updated Holdings';
  const result = buildCustomerUpdatePayload(values, unconfigured);
  assert.deepEqual(result.errors, {});
  assert.equal(result.payload?.companyName, 'Updated Holdings');
  assert.equal('latitude' in (result.payload ?? {}), false);
  assert.equal(formatCustomerAddress(SAMPLE_CUSTOMER), '100 Market St, New York, NY, 10005, USA');
});

test('summarizeCustomerRelationships aggregates recent visits and active assignments safely', () => {
  const detail: CustomerDetailRecord = {
    ...SAMPLE_CUSTOMER,
    assignments: [
      {
        id: 'a-1',
        title: 'Site Inspection',
        status: AssignmentStatus.IN_PROGRESS,
        priority: AssignmentPriority.HIGH,
        assignee: { id: 'u-1', firstName: 'Asha', lastName: 'Rao' },
      },
      {
        id: 'a-2',
        title: 'Completed Followup',
        status: AssignmentStatus.COMPLETED,
        priority: AssignmentPriority.LOW,
      },
    ],
    visits: [
      {
        id: 'v-1',
        status: 'CHECKED_OUT',
        verificationStatus: 'VERIFIED',
        checkedInAt: '2026-12-12T09:00:00.000Z',
        isWithinGeofence: true,
        agent: { id: 'u-1', firstName: 'Asha', lastName: 'Rao' },
      },
      {
        id: 'v-2',
        status: 'CHECKED_OUT',
        verificationStatus: 'PENDING',
        checkedInAt: '2026-12-15T14:30:00.000Z',
        isWithinGeofence: false,
        agent: { id: 'u-2', firstName: 'Vikram', lastName: 'Patel' },
      },
    ],
  };

  const summary = summarizeCustomerRelationships(detail);
  assert.equal(summary.recentAssignmentCount, 2);
  assert.equal(summary.activeAssignmentCount, 1);
  assert.equal(summary.recentVisitCount, 2);
  assert.equal(summary.verifiedVisitCount, 1);
  assert.equal(summary.lastVisitAt, '2026-12-15T14:30:00.000Z');
});
