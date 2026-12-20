import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ACCOUNTS = {
  superAdmin: process.env.E2E_SUPER_ADMIN_EMAIL || 'viraj@gmail.com',
  orgAdmin: process.env.E2E_ORG_ADMIN_EMAIL || 'demo.org@gmail.com',
};

async function login(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 15_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
}

async function createDeferredRoute(page: Page, pattern: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  return async () => {
    await page.unroute(pattern);
    release();
  };
}

test.describe('Phase 2C.3.3A Shimmer & Loading States', () => {
  test('Dashboard initial loading shows DashboardSkeleton without 0-valued KPIs, then loads real metrics, and handles API failure', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Hold initial platform governance request BEFORE login resolves to /dashboard
    const releasePlatform = await createDeferredRoute(page, '**/api/v1/analytics/platform?*');
    await login(page, ACCOUNTS.superAdmin);

    const loadingRegion = page.getByRole('status', { name: 'Loading dashboard metrics' });
    await expect(loadingRegion).toBeVisible();
    await expect(page.locator('#main-content').getByText('CLIENT ORGANIZATIONS')).toHaveCount(0);

    await releasePlatform();

    await expect(
      page
        .getByRole('region', { name: 'Platform governance metrics' })
        .getByText('Client Organizations', { exact: true }),
    ).toBeVisible();
    await expect(loadingRegion).toHaveCount(0);

    // Failure path on fresh reload when primary dashboard query fails: must render ErrorState + Retry
    await page.route('**/api/v1/analytics/platform?*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Simulated analytics error' },
        }),
      }),
    );

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Simulated analytics error')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await page.unroute('**/api/v1/analytics/platform?*');
  });

  test('Attendance & Visits loading: header-matched TableSkeleton, EmptyState separation, DrawerSkeleton, and prefers-reduced-motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page, ACCOUNTS.orgAdmin);
    await page.waitForLoadState('networkidle');

    // Delay /attendance API response
    const releaseAttendance = await createDeferredRoute(page, '**/api/v1/attendance?*');

    await page.locator('#sidebar-navigation').getByRole('link', { name: 'Attendance' }).click();
    const tableLoading = page.getByRole('status', { name: 'Loading attendance directory' });
    await expect(tableLoading).toBeVisible();

    // Verify prefers-reduced-motion disables shimmer animation CSS while keeping visible base
    const shimmerAnimation = await page.evaluate(() => {
      const el = document.querySelector('.tm-shimmer');
      return el ? getComputedStyle(el).animationName : null;
    });
    expect(shimmerAnimation).toBe('none');

    // Attendance summary KPIs must not render before data resolves
    await expect(page.getByText('Attendance Rate')).toHaveCount(0);

    await releaseAttendance();
    await expect(page.getByText('Attendance Rate')).toBeVisible();

    // Filtered EmptyState check without showing skeleton indefinitely
    await page.route('**/api/v1/attendance?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: [],
            meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
          },
        }),
      }),
    );
    await page.getByLabel(/Search attendance/i).fill('no-such-agent-xyz');
    await expect(page.getByText('No matching attendance records')).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading attendance directory' })).toHaveCount(0);
    await page.unroute('**/api/v1/attendance?*');

    // Responsive check on slow /visits at 390px mobile
    await page.setViewportSize({ width: 390, height: 844 });
    const releaseVisits = await createDeferredRoute(page, '**/api/v1/visits?*');
    await page.goto('/visits');
    await expect(page.getByRole('status', { name: 'Loading visits directory' })).toBeVisible();
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow390).toBe(false);
    await releaseVisits();
  });

  test('Analytics and Intelligence workspace skeletons stay isolated by section and survive logout safely', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.orgAdmin);
    await page.waitForLoadState('networkidle');

    const releaseAnalytics = await createDeferredRoute(
      page,
      '**/api/v1/analytics/executive-overview*',
    );

    await page.locator('#sidebar-navigation').getByRole('link', { name: 'Analytics' }).click();
    await expect(page.getByRole('status', { name: 'Loading analytics section' })).toBeVisible();
    // Filter bar & tablist remain visible while only section loads
    await expect(page.getByRole('tablist', { name: 'Analytics sections' })).toBeVisible();
    await releaseAnalytics();
    await expect(page.getByText(/Total Field Agents/i).first()).toBeVisible();

    // Pending intelligence request + immediate logout must clear cleanly to /login
    await page.route('**/api/v1/intelligence/anomalies?*', async (route) => {
      await new Promise((r) => setTimeout(r, 1000));
      await route.continue().catch(() => {});
    });
    await page.goto('/intelligence?tab=anomalies');
    await page.getByRole('button', { name: 'User profile menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.unroute('**/api/v1/intelligence/anomalies?*');
  });
});
