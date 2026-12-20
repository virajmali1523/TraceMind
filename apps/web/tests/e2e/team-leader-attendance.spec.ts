import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  'test-results/phase2c3-5a-screenshots',
);

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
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

test.describe('Phase 2C.3.5A Team Leader Web Attendance & Browser Geolocation', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('1. Handles delayed skeleton loading, zero auto-geolocation, and error states without persisting records', async ({
    page,
    context,
  }) => {
    await context.clearPermissions();
    await page.setViewportSize({ width: 1440, height: 900 });

    // Inject geolocation spy + mock error sequence (denied -> unavailable -> timeout)
    await page.addInitScript(() => {
      let calls = 0;
      let mode: 'denied' | 'unavailable' | 'timeout' = 'denied';
      (window as unknown as Record<string, unknown>).__geoCalls = () => calls;
      (window as unknown as Record<string, unknown>).__setGeoErrorMode = (
        m: 'denied' | 'unavailable' | 'timeout',
      ) => {
        mode = m;
      };

      const fakeGeo = {
        getCurrentPosition: (
          _success: PositionCallback,
          error?: PositionErrorCallback,
        ) => {
          calls += 1;
          const code = mode === 'denied' ? 1 : mode === 'unavailable' ? 2 : 3;
          error?.({
            code,
            message: `Simulated geolocation error (${mode})`,
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        },
        watchPosition: () => {
          throw new Error('watchPosition must never be invoked');
        },
        clearWatch: () => undefined,
      };
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: fakeGeo,
      });
    });

    // Delay /attendance/me/today briefly to observe shimmer card cleanly
    let delayedOnce = false;
    await page.route('**/api/v1/attendance/me/today', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true;
        await new Promise((r) => setTimeout(r, 350));
      }
      await route.continue();
    });

    await login(page, 'demo.tl1@gmail.com');
    await expect(page.getByRole('heading', { level: 1, name: 'Team Overview' })).toBeVisible();
    await expect(page.getByTestId('my-attendance-status-badge')).toHaveText('Not Punched In');

    // Verify geolocation was NEVER called automatically on login or dashboard mount
    const autoCalls = await page.evaluate(
      () => (window as unknown as { __geoCalls: () => number }).__geoCalls(),
    );
    expect(autoCalls).toBe(0);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '01-tl-dashboard-before.png'),
      fullPage: false,
    });

    // 1a. Permission denied
    await page.getByTestId('my-attendance-punch-in').click();
    await expect(page.getByTestId('my-attendance-geo-error')).toContainText(/denied/i);
    await expect(page.getByTestId('my-attendance-status-badge')).toHaveText('Not Punched In');

    // 1b. Position unavailable
    await page.evaluate(() =>
      (window as unknown as { __setGeoErrorMode: (m: string) => void }).__setGeoErrorMode('unavailable'),
    );
    await page.getByTestId('my-attendance-retry-geo').click();
    await expect(page.getByTestId('my-attendance-geo-error')).toContainText(/unable to determine|device or network/i);

    // 1c. Request timeout
    await page.evaluate(() =>
      (window as unknown as { __setGeoErrorMode: (m: string) => void }).__setGeoErrorMode('timeout'),
    );
    await page.getByTestId('my-attendance-retry-geo').click();
    await expect(page.getByTestId('my-attendance-geo-error')).toContainText(/timed out/i);

    // Dashboard never replaced with full-page skeleton during failed retries
    await expect(page.getByRole('heading', { level: 1, name: 'Team Overview' })).toBeVisible();
  });

  test('2. Emulates browser geolocation for Punch In/Out, duplicate prevention, reload, separated views, Org Admin role filter, and mobile overflow', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 19.0728, longitude: 72.8826, accuracy: 14.2 });
    await page.setViewportSize({ width: 1440, height: 900 });

    let punchInRequests = 0;
    await page.route('**/api/v1/attendance/punch-in', async (route) => {
      punchInRequests += 1;
      await new Promise((r) => setTimeout(r, 350));
      await route.continue();
    });

    await login(page, 'demo.tl1@gmail.com');
    await expect(page.getByTestId('my-attendance-punch-in')).toBeEnabled();

    // Trigger click and verify disabled lock prevents duplicate submission
    const punchBtn = page.getByTestId('my-attendance-punch-in');
    await punchBtn.click();
    await expect(punchBtn).toBeDisabled();
    await punchBtn.click({ force: true }).catch(() => undefined);

    await expect(page.getByTestId('my-attendance-punch-out')).toBeVisible({ timeout: 15_000 });
    expect(punchInRequests).toBe(1);
    await expect(page.getByTestId('my-attendance-punch-in-time')).not.toHaveText('—');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '02-tl-dashboard-punched-in.png'),
      fullPage: false,
    });

    // Reload browser and verify server state persists cleanly
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('my-attendance-punch-out')).toBeVisible();

    // Follow "My Attendance History" deep link into separated self view
    await page.getByTestId('my-attendance-history-link').click();
    await page.waitForURL(/\/attendance\?view=self/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('attendance-tab-self')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('table tbody tr').first()).toContainText('Team Leader');
    await expect(page.locator('table tbody')).not.toContainText('Field Agent');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '03-tl-my-attendance.png'),
      fullPage: false,
    });

    // Switch to Team Attendance tab -> strictly Field Agents only
    await page.getByTestId('attendance-tab-team').click();
    await page.waitForURL(/\/attendance\?view=team/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('attendance-tab-team')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('table tbody tr').first()).toContainText('Field Agent');
    await expect(page.locator('table tbody')).not.toContainText('Team Leader');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '04-tl-team-attendance.png'),
      fullPage: false,
    });

    // Switch back to My Attendance, update browser geolocation, and Punch Out
    await page.getByTestId('attendance-tab-self').click();
    await page.waitForURL(/\/attendance\?view=self/, { timeout: 15_000 });
    await context.setGeolocation({ latitude: 19.0731, longitude: 72.8829, accuracy: 11.4 });
    await page.getByTestId('my-attendance-punch-out').click();
    await expect(page.getByTestId('my-attendance-completed-badge')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('my-attendance-duration')).not.toHaveText('—');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '05-tl-completed-attendance.png'),
      fullPage: false,
    });

    // Mobile 390px viewport overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    const dashOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(dashOverflow).toBe(false);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-tl-mobile-390.png'),
      fullPage: false,
    });

    // Switch account -> Organization Admin role filter verification
    await page.setViewportSize({ width: 1440, height: 900 });
    await logout(page);
    await login(page, 'demo.org@gmail.com');
    await page.goto('/attendance', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('attendance-role-filter')).toBeVisible();

    await page.getByTestId('attendance-role-filter').click();
    await page.getByRole('option', { name: 'Team Leaders', exact: true }).click();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('table tbody tr').first()).toContainText('Team Leader');
    await expect(page.locator('table tbody')).not.toContainText('Field Agent');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '07-oa-role-filter-tl.png'),
      fullPage: false,
    });

    await page.getByTestId('attendance-role-filter').click();
    await page.getByRole('option', { name: 'Field Agents', exact: true }).click();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('table tbody tr').first()).toContainText('Field Agent');
    await expect(page.locator('table tbody')).not.toContainText('Team Leader');

    // Non-location Visits badge check (Apex Realty)
    await page.goto('/visits', { waitUntil: 'networkidle' });
    await expect(page.locator('table tbody')).toContainText('Not Evaluated');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '08-visits-not-evaluated.png'),
      fullPage: false,
    });

    // Super Admin blocked from /attendance -> redirected cleanly to /dashboard
    await logout(page);
    await login(page, 'viraj@gmail.com');
    await page.goto('/attendance', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
