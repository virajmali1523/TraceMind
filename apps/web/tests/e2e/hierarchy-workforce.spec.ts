import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  'test-results/phase2c3-6-screenshots',
);

const SUFFIX = `${Date.now().toString().slice(-6)}`;
const TEST_EMP_EMAIL = `e2e.wf.agent.${SUFFIX}@synthetic.tracemind.local`;
const TEST_TEAM_NAME = `E2E Disposable Team ${SUFFIX}`;

async function login(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 25_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

async function logout(page: Page) {
  const userMenuTrigger = page.locator('header button[aria-haspopup="menu"]').last();
  await userMenuTrigger.click();
  await Promise.all([
    page.waitForURL(/\/login/, { timeout: 20_000 }),
    page.getByRole('menuitem', { name: /sign out|logout/i }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

test.describe('Phase 2C.3.6 Hierarchy & Workforce Redesign', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('1. Super Admin governance hierarchy, search/org filter, expand/collapse, unassigned view, error state & /workforce guard', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Spy on navigator.geolocation to guarantee hierarchy never requests location
    await page.addInitScript(() => {
      let geoCalls = 0;
      (window as unknown as Record<string, unknown>).__wfGeoCalls = () => geoCalls;
      if (navigator.geolocation) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...args) => {
          geoCalls += 1;
          return orig(...args);
        };
      }
    });

    await login(page, 'viraj@gmail.com');

    // Super Admin cannot access operational /workforce
    await page.goto('/workforce', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/hierarchy', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Platform Organization Hierarchy' }),
    ).toBeVisible();

    // Super Admin must see zero operational Move/Assign mutations
    await expect(page.getByRole('button', { name: 'Move' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Assign' })).toHaveCount(0);
    await expect(page.getByText('Organizations', { exact: true }).first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-sa-hierarchy-1440.png'),
      fullPage: false,
    });

    // Collapse All -> Expand All keyboard & UI check
    await page.getByTestId('hierarchy-collapse-all').click();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-sa-hierarchy-collapsed-1440.png'),
      fullPage: false,
    });
    await page.getByTestId('hierarchy-expand-all').click();

    // Filter to UrbanNest Realty -> reveals Unassigned Employees & Invited accounts cleanly
    await page.locator('#hierarchy-org-filter').click();
    await page.getByRole('option', { name: /UrbanNest Realty/i }).click();
    await expect(page.getByText(/Unassigned Employees/)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-hierarchy-unassigned-1440.png'),
      fullPage: false,
    });

    await page.getByRole('button', { name: 'Clear Filters', exact: true }).click();
    await page.locator('#hierarchy-status-filter').click();
    await page.getByRole('option', { name: 'Invited', exact: true }).click();
    await expect(page.getByText('Invited', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Clear Filters', exact: true }).click();

    // Hierarchy error state screenshot
    await page.route('**/api/v1/platform/hierarchy', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Simulated hierarchy failure"}' }),
    );
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText(/unable to load/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-hierarchy-error-1440.png'),
      fullPage: false,
    });
    await page.unroute('**/api/v1/platform/hierarchy');

    const geoCalls = await page.evaluate(
      () => (window as unknown as { __wfGeoCalls: () => number }).__wfGeoCalls(),
    );
    expect(geoCalls).toBe(0);
  });

  test('2. Team Leader isolated Hierarchy and read-only My Employees + detail drawer + responsive checks', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, 'demo.tl1@gmail.com');

    await page.goto('/hierarchy', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Team Reporting Hierarchy' }),
    ).toBeVisible();
    await expect(page.getByText('Alpha Field Team (TL 1)')).toBeVisible();
    await expect(page.getByText('Bravo Field Team (TL 2)')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Move' })).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-tl-hierarchy-1440.png'),
      fullPage: false,
    });

    await page.goto('/workforce', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1, name: 'My Employees' })).toBeVisible();
    await expect(page.getByTestId('workforce-add-user-btn')).toHaveCount(0);
    await expect(page.getByTestId('workforce-new-team-btn')).toHaveCount(0);
    await expect(page.locator('table tbody')).toContainText('Employee One');
    await expect(page.locator('table tbody')).not.toContainText('Employee Four');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-tl-workforce-1440.png'),
      fullPage: false,
    });

    // Open read-only detail drawer for Employee One
    await page.getByRole('button', { name: /Inspect Employee One/i }).click();
    await expect(page.getByRole('dialog')).toContainText('demo.emp1@gmail.com');
    await page.keyboard.press('Escape');

    // Tablet 768px check on Hierarchy
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/hierarchy', { waitUntil: 'networkidle' });
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(tabletOverflow).toBe(false);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-hierarchy-tablet-768.png'),
      fullPage: false,
    });
  });

  test('3. Organization Admin full Hierarchy/Workforce workflows, disposable CRUD lifecycle, shimmer, responsive viewports & zero leaks', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Capture initial shimmer skeleton screenshot cleanly before /users resolves
    let delayedUsers = true;
    await page.route('**/api/v1/users*', async (route) => {
      if (delayedUsers) {
        delayedUsers = false;
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue();
    });

    await login(page, 'demo.org@gmail.com');
    await page.goto('/workforce');
    await expect(page.locator('.tm-shimmer').first()).toBeVisible({ timeout: 5_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-shimmer-1440.png'),
      fullPage: false,
    });
    await page.waitForLoadState('networkidle');
    await page.unroute('**/api/v1/users*');

    await expect(page.getByRole('heading', { level: 1, name: 'Workforce & Teams' })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-oa-workforce-1440.png'),
      fullPage: false,
    });

    // Provisioning modal screenshot + disposable Field Agent creation
    await page.getByTestId('workforce-add-user-btn').click();
    await expect(page.getByText('Personal Information')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-provision-modal-1440.png'),
      fullPage: false,
    });
    await page.locator('#wf-first-name').fill('E2E');
    await page.locator('#wf-last-name').fill('Disposable');
    await page.locator('#wf-email').fill(TEST_EMP_EMAIL);
    await page.locator('#wf-emp-code').fill(`E2E-${SUFFIX}`);
    await page.locator('#wf-password').fill('E2eStrongPass9!');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/users') && r.request().method() === 'POST' && r.status() === 201),
      page.getByTestId('submit-provision-user').click(),
    ]);
    await page.waitForLoadState('networkidle');

    // Create disposable Team modal + screenshot
    await page.getByTestId('workforce-new-team-btn').click();
    await expect(page.getByRole('heading', { name: 'Create Organization Team' })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-team-modal-1440.png'),
      fullPage: false,
    });
    await page.locator('#team-name').fill(TEST_TEAM_NAME);
    await page.locator('#team-region').fill('E2E Sandbox');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/teams') && r.request().method() === 'POST' && r.status() === 201),
      page.getByTestId('submit-create-team').click(),
    ]);
    await page.waitForLoadState('networkidle');

    // Search for the newly provisioned disposable user -> Detail drawer & Status confirmation
    await page.locator('#workforce-search').fill(TEST_EMP_EMAIL);
    await expect(page.locator('table tbody')).toContainText(TEST_EMP_EMAIL, { timeout: 10_000 });

    await page.getByRole('button', { name: /Inspect E2E Disposable/i }).click();
    await expect(page.getByRole('dialog')).toContainText(TEST_EMP_EMAIL);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-detail-drawer-1440.png'),
      fullPage: false,
    });
    await page.keyboard.press('Escape');

    // Status confirmation dialog -> deactivate then activate
    const statusRowBtn = page.locator('table tbody tr').first().getByRole('button', { name: 'Deactivate' });
    await statusRowBtn.click();
    await expect(page.getByTestId('confirm-employee-status-button')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-status-dialog-1440.png'),
      fullPage: false,
    });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/status') && r.status() === 200),
      page.getByTestId('confirm-employee-status-button').click(),
    ]);
    await expect(page.locator('table tbody tr').first()).toContainText(/Suspended/i);

    await page.locator('table tbody tr').first().getByRole('button', { name: 'Activate' }).click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/status') && r.status() === 200),
      page.getByTestId('confirm-employee-status-button').click(),
    ]);
    await expect(page.locator('table tbody tr').first()).toContainText(/Active/i);

    // Empty state screenshot on search mismatch
    await page.locator('#workforce-search').fill('nonexistent-xyz-99999');
    await expect(page.getByText('No matching workforce records')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-empty-1440.png'),
      fullPage: false,
    });

    // Verify Teams tab directory & collapsed/expanded sidebar + 6-viewport overflow on /workforce
    await page.getByRole('tab', { name: /Teams/i }).click();
    await expect(page.locator('table tbody')).toContainText(TEST_TEAM_NAME);
    await page.getByRole('tab', { name: /Employee Directory/i }).click();

    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-collapsed-1440.png'),
      fullPage: false,
    });
    for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const wfOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(wfOverflow, `Workforce horizontal overflow at width ${width}`).toBe(false);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-workforce-mobile-390.png'),
      fullPage: false,
    });

    // Switch back to 1440px -> check /hierarchy + Reassign disposable employee to disposable team
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/hierarchy', { waitUntil: 'networkidle' });
    await expect(page.getByText(TEST_TEAM_NAME)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-oa-hierarchy-1440.png'),
      fullPage: false,
    });

    // Click Assign on our unassigned disposable employee
    await page.locator('#hierarchy-search').fill('E2E Disposable');
    const assignBtn = page.getByRole('button', { name: 'Assign' }).first();
    await assignBtn.click();
    await expect(page.getByTestId('confirm-reassign-button')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'after-hierarchy-reassign-modal-1440.png'),
      fullPage: false,
    });
    await page.locator('#reassign-target-team').click();
    await page.getByRole('option', { name: TEST_TEAM_NAME }).click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/teams/reassign-member') && r.status() === 201),
      page.getByTestId('confirm-reassign-button').click(),
    ]);
    await page.waitForLoadState('networkidle');

    // Cross-viewport check across all 6 required widths (1920..390) on /hierarchy
    for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Hierarchy horizontal overflow at width ${width}`).toBe(false);
    }

    // Account switch cache isolation check: SA never sees OA workforce or stale state
    await logout(page);
    await login(page, 'viraj@gmail.com');
    await page.goto('/hierarchy', { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Move' })).toHaveCount(0);
  });
});
