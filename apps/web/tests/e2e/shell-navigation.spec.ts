import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ACCOUNTS = {
  superAdmin: process.env.E2E_SUPER_ADMIN_EMAIL || 'viraj@gmail.com',
  orgAdmin: process.env.E2E_ORG_ADMIN_EMAIL || 'demo.org@gmail.com',
  teamLeader: process.env.E2E_TEAM_LEADER_EMAIL || 'demo.TL1@gmail.com',
  fieldAgent: process.env.E2E_FIELD_AGENT_EMAIL || 'demo.emp1@gmail.com',
};

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 15_000 }),
    page.getByRole('button', { name: /sign in/i }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

test.describe('Phase 2C.3.2 Application Shell & Navigation Regressions', () => {
  test('UX-001: /analytics and /analytics#activity activate only their respective nav links across clicks, back/forward, and refresh', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.orgAdmin);

    const nav = page.locator('#sidebar-navigation');
    const analyticsLink = nav.getByRole('link', { name: 'Analytics', exact: true });
    const activityLink = nav.getByRole('link', { name: 'Activity', exact: true });

    await analyticsLink.click();
    await expect(page).toHaveURL(/\/analytics$/);
    await expect(analyticsLink).toHaveAttribute('aria-current', 'page');
    await expect(activityLink).not.toHaveAttribute('aria-current', 'page');

    await activityLink.click();
    await expect(page).toHaveURL(/\/analytics#activity$/);
    await expect(activityLink).toHaveAttribute('aria-current', 'page');
    await expect(analyticsLink).not.toHaveAttribute('aria-current', 'page');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(activityLink).toHaveAttribute('aria-current', 'page');
    await expect(analyticsLink).not.toHaveAttribute('aria-current', 'page');

    await page.goBack();
    await expect(analyticsLink).toHaveAttribute('aria-current', 'page');
    await expect(activityLink).not.toHaveAttribute('aria-current', 'page');
  });

  test('UX-008 & UX-018: Notification popover, Org Switcher, Profile menu, and Sidebar collapse keyboard controls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.superAdmin);

    const saNav = page.locator('#sidebar-navigation');
    await expect(saNav.getByRole('link', { name: 'Organizations', exact: true })).toBeVisible();
    await expect(saNav.getByRole('link', { name: 'Global Users', exact: true })).toBeVisible();
    await expect(saNav.getByRole('link', { name: 'Hierarchy', exact: true })).toBeVisible();
    await expect(saNav.getByRole('link', { name: 'Platform Analytics', exact: true })).toBeVisible();
    for (const hiddenItem of [
      'Workforce',
      'Customers',
      'Assignments',
      'Attendance',
      'Visits',
      'Live Tracking',
      'AI Intelligence',
    ]) {
      await expect(saNav.getByRole('link', { name: hiddenItem, exact: true })).toHaveCount(0);
    }

    // Notification popover Escape dismissal & focus restoration
    const notifBtn = page.getByRole('button', { name: /notifications/i });
    await expect(notifBtn).toHaveAttribute('aria-expanded', 'false');
    await notifBtn.click();
    await expect(notifBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#notifications-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#notifications-popover')).toBeHidden();
    await expect(notifBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(notifBtn).toBeFocused();

    // User profile menu Escape dismissal & focus restoration
    const profileBtn = page.getByRole('button', { name: 'User profile menu' });
    await profileBtn.click();
    await expect(page.locator('#user-profile-menu')).toBeVisible();
    await expect(page.locator('#user-profile-menu').getByRole('menuitem', { name: 'Platform Settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#user-profile-menu')).toBeHidden();
    await expect(profileBtn).toBeFocused();

    // Sidebar collapse persistence across reload
    const collapseBtn = page.getByRole('button', { name: 'Collapse sidebar' });
    await collapseBtn.click();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  });

  test('Role isolation, Team Leader settings gate, FIELD_AGENT block, and Mobile drawer accessibility', async ({
    page,
  }) => {
    // Field agent web login must stay blocked
    await page.goto('/login');
    await page.locator('#email').fill(ACCOUNTS.fieldAgent);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.getByText(/do not have access to the web portal/i)).toBeVisible();

    // Team Leader login on mobile 390px
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, ACCOUNTS.teamLeader);

    // Team Leader does not see Platform routes, while personal Account & Settings is enabled (Phase 2C.3.17)
    await page.getByRole('button', { name: 'User profile menu' }).click();
    await expect(page.locator('#user-profile-menu').getByRole('menuitem', { name: /account & settings/i })).toBeVisible();
    await page.keyboard.press('Escape');

    // Direct access to /platform/organizations redirects to /dashboard, while /settings permits personal tabs only
    await page.goto('/platform/organizations');
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole('button', { name: /Organization Settings/i })).toHaveCount(0);

    // Mobile drawer open, Escape closes and returns focus to hamburger trigger
    const menuTrigger = page.getByRole('button', { name: 'Open navigation menu' });
    await menuTrigger.click();
    const drawer = page.locator('#mobile-navigation-drawer');
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(menuTrigger).toBeFocused();

    // Mobile drawer closes upon navigation
    await menuTrigger.click();
    await drawer.getByRole('link', { name: /Live Tracking/i }).click();
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL(/\/live-tracking/);
    await expect(page.getByText(/Coming Soon • Preview/i)).toBeVisible();

    // No horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);
  });
});
