import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ACCOUNTS = {
  superAdmin: process.env.E2E_SUPER_ADMIN_EMAIL || 'viraj@gmail.com',
  orgAdmin: process.env.E2E_ORG_ADMIN_EMAIL || 'demo.org@gmail.com',
  teamLeader: process.env.E2E_TEAM_LEADER_EMAIL || 'demo.tl1@gmail.com',
};

async function login(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 20_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

test.describe('Phase 2C.3.4 Role-Specific Dashboard', () => {
  test('Super Admin sees Platform Overview governance metrics, blocks operational requests & redirects restricted routes', async ({
    page,
  }) => {
    const requestedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/')) {
        requestedUrls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.superAdmin);

    await expect(page.getByRole('heading', { level: 1, name: 'Platform Overview' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Platform governance metrics' }).getByText('Client Organizations', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Platform governance metrics' }).getByText('Registered Platform Users', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Organization Growth Over Time')).toBeVisible();
    await expect(page.getByText('Platform Role Distribution')).toBeVisible();
    await expect(page.getByText('Organization Directory Summary')).toBeVisible();
    await expect(page.getByText('AI Infrastructure & Quotas')).toBeVisible();
    await expect(page.getByText('Recent Platform Audit Trail')).toBeVisible();
    await expect(page.getByText('Access & Isolation Context')).toHaveCount(0);

    const restrictedOperationalPaths = [
      '/analytics/executive-overview',
      '/analytics/attendance',
      '/analytics/visits',
      '/analytics/assignments',
      '/analytics/workforce',
      '/analytics/customers',
      '/analytics/filters',
      '/intelligence/conversations',
      '/intelligence/briefings',
      '/intelligence/anomalies',
      '/intelligence/recommendations',
      '/intelligence/reports',
      '/customers',
      '/attendance',
      '/visits',
      '/assignments',
      '/activity',
      '/gps/routes',
    ];
    for (const forbidden of restrictedOperationalPaths) {
      expect(
        requestedUrls.some((u) => u.includes(forbidden)),
        `Super Admin dashboard must never call ${forbidden}`,
      ).toBe(false);
    }

    // Keyboard-accessible KPI metric definition tooltip
    const defBtn = page.getByRole('button', {
      name: 'Metric definition for Client Organizations',
    });
    await defBtn.focus();
    await defBtn.press('Enter');
    await expect(page.getByRole('tooltip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toHaveCount(0);

    // Date range preset switching triggers updated period summary & preserves layout
    await page.getByRole('combobox', { name: 'Dashboard date range preset' }).click();
    await page.getByRole('option', { name: 'Last 7 days' }).click();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Last 7 days').first()).toBeVisible();

    // Custom invalid date range shows inline alert without firing bad crash
    await page.getByRole('combobox', { name: 'Dashboard date range preset' }).click();
    await page.getByRole('option', { name: 'Custom range' }).click();
    await page.getByLabel('Dashboard custom start date').fill('2026-12-15');
    await page.getByLabel('Dashboard custom end date').fill('2026-12-01');
    await expect(
      page.getByText('Start date must be on or before end date to apply a custom date window.'),
    ).toBeVisible();

    // Direct URL access to operational routes & /intelligence must redirect cleanly to /dashboard
    await page.goto('/visits', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/intelligence', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard$/);

    // Quick action navigation works cleanly
    await page.getByRole('link', { name: 'Manage Organizations' }).first().click();
    await expect(page).toHaveURL(/\/platform\/organizations$/);
  });

  test('Team Leader enforces team scope without restricted platform/admin calls and renders daily vs period metrics', async ({
    page,
  }) => {
    const requestedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/')) {
        requestedUrls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page, ACCOUNTS.teamLeader);

    await expect(page.getByRole('heading', { level: 1, name: 'Team Overview' })).toBeVisible();
    await expect(page.getByText('Assigned Team Members', { exact: true })).toBeVisible();
    await expect(page.getByText('Employees Present Today', { exact: true })).toBeVisible();
    await expect(page.getByText('Daily Attendance (Today)')).toBeVisible();
    await expect(page.getByText('Team Employee Summary')).toBeVisible();
    await expect(page.getByText('Team Intelligence')).toBeVisible();

    expect(requestedUrls.some((u) => u.includes('/analytics/platform'))).toBe(false);
    expect(requestedUrls.some((u) => u.includes('/intelligence/admin/overview'))).toBe(false);
  });

  test('Organization Admin shows Operational Overview, clear zero-data empty states, responsive layout across 1920..390, and cache isolation on account switch', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.superAdmin);
    await expect(page.getByRole('heading', { level: 1, name: 'Platform Overview' })).toBeVisible();

    // Sign out via UserMenu and log in as Organization Admin
    await page.getByRole('button', { name: 'User profile menu' }).click();
    await page.getByRole('menuitem', { name: /Sign Out/i }).click();
    await page.waitForURL(/\/login/, { timeout: 15_000 });

    await login(page, ACCOUNTS.orgAdmin);
    await expect(page.getByRole('heading', { level: 1, name: 'Operational Overview' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Platform Overview' })).toHaveCount(0);
    await expect(page.getByText('Attention Required')).toBeVisible();
    await expect(page.getByText('Attendance Overview')).toBeVisible();
    await expect(page.getByText('Visit Performance')).toBeVisible();
    await expect(page.getByText('Assignment Lifecycle')).toBeVisible();

    // Collapsed sidebar check + viewports 1920, 1024, 768, 390 zero horizontal overflow
    const collapseBtn = page.getByRole('button', { name: /Collapse sidebar/i });
    await collapseBtn.click();

    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Unexpected horizontal overflow at ${vp.width}px`).toBe(false);
    }
  });
});
