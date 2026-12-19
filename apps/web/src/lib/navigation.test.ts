import assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole } from '@tracemind/shared-types';
import {
  getAuthorizedNavGroups,
  getAuthorizedNavItems,
  getBreadcrumbsForRoute,
  getContentWidthClass,
  isNavItemActive,
} from './navigation';

test('role-based navigation preserves strict permissions and avoids empty or duplicate groups', () => {
  for (const role of [SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER]) {
    const groups = getAuthorizedNavGroups(role);
    assert.ok(groups.length > 0);
    const seenHrefs = new Set<string>();
    for (const group of groups) {
      assert.ok(group.items.length > 0, `Empty nav group ${group.section} for ${role}`);
      for (const item of group.items) {
        assert.ok(!seenHrefs.has(item.href), `Duplicate href ${item.href} for ${role}`);
        seenHrefs.add(item.href);
      }
    }
  }

  const tlHrefs = getAuthorizedNavItems(SystemRole.TEAM_LEADER).map((i) => i.href);
  assert.equal(tlHrefs.includes('/platform/organizations'), false);
  assert.equal(tlHrefs.includes('/platform/users'), false);
  assert.equal(tlHrefs.includes('/settings'), false);
  assert.equal(tlHrefs.includes('/analytics#activity'), true);

  const saHrefs = getAuthorizedNavItems(SystemRole.SUPER_ADMIN).map((i) => i.href);
  assert.equal(saHrefs.includes('/platform/organizations'), true);
  assert.equal(saHrefs.includes('/platform/users'), true);
  assert.equal(saHrefs.includes('/hierarchy'), true);
  assert.equal(saHrefs.includes('/analytics'), true);
  assert.equal(saHrefs.includes('/settings'), true);
  // SUPER_ADMIN is strictly excluded from private tenant operational routes
  assert.equal(saHrefs.includes('/workforce'), false);
  assert.equal(saHrefs.includes('/customers'), false);
  assert.equal(saHrefs.includes('/assignments'), false);
  assert.equal(saHrefs.includes('/attendance'), false);
  assert.equal(saHrefs.includes('/visits'), false);
  assert.equal(saHrefs.includes('/live-tracking'), false);
  assert.equal(saHrefs.includes('/analytics#activity'), false);
  assert.equal(saHrefs.includes('/intelligence'), false);
});

test('isNavItemActive separates /analytics and /analytics#activity cleanly (UX-001)', () => {
  assert.equal(
    isNavItemActive('/analytics', '/analytics', '', SystemRole.ORGANIZATION_ADMIN),
    true,
  );
  assert.equal(
    isNavItemActive('/analytics#activity', '/analytics', '', SystemRole.ORGANIZATION_ADMIN),
    false,
  );

  // When hash is #activity, ONLY Activity is highlighted for Org Admin & Team Leader
  assert.equal(
    isNavItemActive('/analytics', '/analytics', '#activity', SystemRole.ORGANIZATION_ADMIN),
    false,
  );
  assert.equal(
    isNavItemActive('/analytics#activity', '/analytics', '#activity', SystemRole.ORGANIZATION_ADMIN),
    true,
  );
  assert.equal(
    isNavItemActive('/analytics#activity', '/analytics', 'activity', SystemRole.TEAM_LEADER),
    true,
  );

  // Super Admin has no Activity sibling item, so Analytics remains active
  assert.equal(
    isNavItemActive('/analytics', '/analytics', '#activity', SystemRole.SUPER_ADMIN),
    true,
  );

  // Nested path matches child routes, /dashboard does not falsely match subpaths
  assert.equal(isNavItemActive('/platform/organizations', '/platform/organizations/123', ''), true);
  assert.equal(isNavItemActive('/dashboard', '/platform/organizations', ''), false);
});

test('getContentWidthClass widens operational and analytics workspaces for 1920px viewports (UX-024)', () => {
  assert.equal(getContentWidthClass('/analytics').includes('max-w-[1600px]'), true);
  assert.equal(getContentWidthClass('/visits').includes('max-w-[1600px]'), true);
  assert.equal(getContentWidthClass('/attendance').includes('max-w-[1600px]'), true);
  assert.equal(getContentWidthClass('/dashboard').includes('max-w-[1440px]'), true);
  assert.equal(getContentWidthClass('/settings').includes('max-w-[1440px]'), true);
});

test('getBreadcrumbsForRoute avoids non-existent clickable segments and handles #activity', () => {
  const orgCrumbs = getBreadcrumbsForRoute('/platform/organizations', '', SystemRole.SUPER_ADMIN);
  assert.equal(orgCrumbs[0]?.label, 'Platform Management');
  assert.equal(orgCrumbs[0]?.href, undefined);
  assert.equal(orgCrumbs[1]?.label, 'Organizations');
  assert.equal(orgCrumbs[1]?.isCurrent, true);

  const activityCrumbs = getBreadcrumbsForRoute(
    '/analytics',
    '#activity',
    SystemRole.ORGANIZATION_ADMIN,
  );
  assert.deepEqual(
    activityCrumbs.map((c) => ({ label: c.label, isCurrent: c.isCurrent })),
    [
      { label: 'Intelligence', isCurrent: false },
      { label: 'Analytics', isCurrent: false },
      { label: 'Activity', isCurrent: true },
    ],
  );
});
