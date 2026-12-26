import * as assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole } from '@tracemind/shared-types';
import {
  formatAuditIpAddress,
  getSettingsNavItemsForRole,
  isSafeNotificationActionUrl,
  resolveActiveSettingsTab,
  validateOrganizationSettingsForm,
  validatePasswordChangeForm,
} from './settings-helpers';

test('getSettingsNavItemsForRole returns role-appropriate sections', () => {
  const tl = getSettingsNavItemsForRole(SystemRole.TEAM_LEADER);
  assert.deepEqual(
    tl.map((i) => i.id),
    ['profile', 'security', 'notifications'],
  );

  const oa = getSettingsNavItemsForRole(SystemRole.ORGANIZATION_ADMIN);
  assert.deepEqual(
    oa.map((i) => i.id),
    ['profile', 'security', 'notifications', 'organization', 'ai', 'audit'],
  );

  const sa = getSettingsNavItemsForRole(SystemRole.SUPER_ADMIN);
  assert.deepEqual(
    sa.map((i) => i.id),
    ['profile', 'security', 'notifications', 'ai', 'audit'],
  );
});

test('resolveActiveSettingsTab prevents unauthorized tab selection', () => {
  assert.equal(resolveActiveSettingsTab('organization', SystemRole.TEAM_LEADER), 'profile');
  assert.equal(resolveActiveSettingsTab('notifications', SystemRole.TEAM_LEADER), 'notifications');
  assert.equal(resolveActiveSettingsTab(null, SystemRole.ORGANIZATION_ADMIN), 'organization');
  assert.equal(resolveActiveSettingsTab(null, SystemRole.SUPER_ADMIN), 'profile');
});

test('validatePasswordChangeForm enforces policy and confirmation', () => {
  assert.equal(
    validatePasswordChangeForm({
      currentPassword: 'OldPass123!',
      newPassword: 'short',
      confirmPassword: 'short',
    }).valid,
    false,
  );
  assert.equal(
    validatePasswordChangeForm({
      currentPassword: 'OldPass123!',
      newPassword: 'NewStrongPass123!',
      confirmPassword: 'Mismatch123!',
    }).valid,
    false,
  );
  assert.equal(
    validatePasswordChangeForm({
      currentPassword: 'OldPass123!',
      newPassword: 'NewStrongPass123!',
      confirmPassword: 'NewStrongPass123!',
    }).valid,
    true,
  );
});

test('validateOrganizationSettingsForm rejects invalid timezone or inverted workday hours', () => {
  assert.equal(
    validateOrganizationSettingsForm({
      name: 'Apex Realty',
      industry: 'Real Estate',
      timezone: 'Invalid/Zone',
      workdayStartHour: 9,
      workdayEndHour: 18,
    }).valid,
    false,
  );
  assert.equal(
    validateOrganizationSettingsForm({
      name: 'Apex Realty',
      industry: 'Real Estate',
      timezone: 'Asia/Kolkata',
      workdayStartHour: 18,
      workdayEndHour: 9,
    }).valid,
    false,
  );
  assert.equal(
    validateOrganizationSettingsForm({
      name: 'Apex Realty',
      industry: 'Real Estate',
      timezone: 'Asia/Kolkata',
      workdayStartHour: 9,
      workdayEndHour: 18,
    }).valid,
    true,
  );
});

test('isSafeNotificationActionUrl blocks external, backslash, encoded, and unauthorized routes', () => {
  assert.equal(isSafeNotificationActionUrl('/intelligence?tab=reports'), true);
  assert.equal(isSafeNotificationActionUrl('/intelligence?tab=reports', SystemRole.ORGANIZATION_ADMIN), true);
  assert.equal(isSafeNotificationActionUrl('/intelligence?tab=reports', SystemRole.SUPER_ADMIN), false);
  assert.equal(isSafeNotificationActionUrl('/platform/organizations', SystemRole.SUPER_ADMIN), true);
  assert.equal(isSafeNotificationActionUrl('/platform/organizations', SystemRole.ORGANIZATION_ADMIN), false);
  assert.equal(isSafeNotificationActionUrl('https://evil.example'), false);
  assert.equal(isSafeNotificationActionUrl('//evil.example'), false);
  assert.equal(isSafeNotificationActionUrl('/\\evil.example'), false);
  assert.equal(isSafeNotificationActionUrl('/%2f/evil.example'), false);
  assert.equal(isSafeNotificationActionUrl('/%5cevil.example'), false);
  assert.equal(isSafeNotificationActionUrl('javascript:alert(1)'), false);
});

test('formatAuditIpAddress humanizes loopback addresses (UX-032)', () => {
  assert.equal(formatAuditIpAddress('::1'), 'Localhost (::1)');
  assert.equal(formatAuditIpAddress('127.0.0.1'), 'Localhost (127.0.0.1)');
  assert.equal(formatAuditIpAddress('::ffff:127.0.0.1'), 'Localhost (127.0.0.1)');
  assert.equal(formatAuditIpAddress('::ffff:192.168.1.10'), '192.168.1.10');
  assert.equal(formatAuditIpAddress(null), '—');
  assert.equal(isSafeNotificationActionUrl('//evil.example/phish'), false);
  assert.equal(isSafeNotificationActionUrl('https://evil.example/phish'), false);
  assert.equal(isSafeNotificationActionUrl(null), false);
});
