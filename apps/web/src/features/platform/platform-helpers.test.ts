import assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole } from '@tracemind/shared-types';
import {
  formatOrganizationScale,
  formatRoleDisplayLabel,
  formatShortDate,
  getInitials,
  getRoleBadgeVariant,
  pluralize,
} from './platform-helpers';

test('pluralize and formatOrganizationScale handle singular and plural counts cleanly (UX-030)', () => {
  assert.equal(pluralize(1, 'user'), 'user');
  assert.equal(pluralize(0, 'team'), 'teams');
  assert.equal(pluralize(1, 'team'), 'team');
  assert.equal(formatOrganizationScale(1, 1), '1 user · 1 team');
  assert.equal(formatOrganizationScale(1240, 12), '1,240 users · 12 teams');
});

test('getInitials generates compact initials safely across single and multi-word names', () => {
  assert.equal(getInitials('UrbanNest Realty'), 'UR');
  assert.equal(getInitials('Nexora'), 'NE');
  assert.equal(getInitials(['Viraj', 'Mali']), 'VM');
  assert.equal(getInitials(''), 'TM');
});

test('formatRoleDisplayLabel and getRoleBadgeVariant map all four SystemRoles cleanly', () => {
  assert.equal(formatRoleDisplayLabel(SystemRole.SUPER_ADMIN), 'Super Admin');
  assert.equal(formatRoleDisplayLabel(SystemRole.ORGANIZATION_ADMIN), 'Organization Admin');
  assert.equal(formatRoleDisplayLabel(SystemRole.TEAM_LEADER), 'Team Leader');
  assert.equal(formatRoleDisplayLabel(SystemRole.FIELD_AGENT), 'Field Employee (Mobile)');

  assert.equal(getRoleBadgeVariant(SystemRole.SUPER_ADMIN), 'default');
  assert.equal(getRoleBadgeVariant(SystemRole.ORGANIZATION_ADMIN), 'info');
  assert.equal(getRoleBadgeVariant(SystemRole.TEAM_LEADER), 'secondary');
  assert.equal(getRoleBadgeVariant(SystemRole.FIELD_AGENT), 'neutral');
});

test('formatShortDate formats valid ISO strings and handles invalid/missing values safely', () => {
  assert.equal(formatShortDate(null), '—');
  assert.equal(formatShortDate('not-a-date'), '—');
  assert.equal(formatShortDate('2026-12-18T12:00:00.000Z', 'UTC'), 'Dec 18, 2026');
});
