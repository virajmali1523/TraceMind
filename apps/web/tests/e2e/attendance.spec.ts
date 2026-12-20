import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-9-attendance',
);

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

function unwrapPaginatedMetaTotal(json: unknown): number {
  const obj = json as { meta?: { total?: number }; data?: { meta?: { total?: number } } };
  return obj?.data?.meta?.total ?? obj?.meta?.total ?? 0;
}

test.describe('Phase 2C.3.9 Attendance Management Redesign', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test('1. Super Admin denied /attendance access with zero attendance API requests', async ({
    page,
  }) => {
    const blockedCalls: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/api/v1/attendance') ||
        req.url().includes('/api/v1/analytics/attendance')
      ) {
        blockedCalls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, 'viraj@gmail.com');

    await expect(
      page.locator('#sidebar-navigation').getByRole('link', { name: 'Attendance', exact: true }),
    ).toHaveCount(0);

    await page.goto('/attendance', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(blockedCalls).toHaveLength(0);
  });

  test('2. Team Leader self attendance, geolocation error/retry, punch-in/out dual markers & team scoping', async ({
    page,
    context,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });

    // Controllable geolocation shim starting in permission-denied error mode, then valid points
    await page.addInitScript(() => {
      let calls = 0;
      let mode: 'denied' | 'pointA' | 'pointB' = 'denied';
      (window as unknown as Record<string, unknown>).__tlAttGeoCalls = () => calls;
      (window as unknown as Record<string, unknown>).__setTlAttGeoMode = (
        next: 'denied' | 'pointA' | 'pointB',
      ) => {
        mode = next;
      };
      const fakeGeo = {
        getCurrentPosition: (success: PositionCallback, error?: PositionErrorCallback) => {
          calls += 1;
          if (mode === 'denied') {
            error?.({
              code: 1,
              message: 'User denied Geolocation',
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            } as GeolocationPositionError);
            return;
          }
          const coords =
            mode === 'pointA'
              ? { latitude: 19.0728, longitude: 72.8826, accuracy: 14.2 }
              : { latitude: 19.0731, longitude: 72.8829, accuracy: 11.4 };
          success({
            coords: {
              ...coords,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now(),
          } as GeolocationPosition);
        },
        watchPosition: () => {
          throw new Error('watchPosition must never be invoked');
        },
        clearWatch: () => undefined,
      };
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: fakeGeo });
    });

    await login(page, 'demo.tl1@gmail.com');

    await page.goto('/attendance?view=team', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { level: 1, name: 'Attendance Management' }),
    ).toBeVisible();
    await expect(page.locator('table tbody tr').first()).toBeVisible();
    await expect(page.locator('table tbody')).toContainText('Field Agent');
    await expect(page.locator('table tbody')).not.toContainText('Team Leader');

    // Zero automatic geolocation requests during browsing/filtering
    expect(
      await page.evaluate(
        () => (window as unknown as { __tlAttGeoCalls: () => number }).__tlAttGeoCalls(),
      ),
    ).toBe(0);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-tl-team-1440.png'),
      fullPage: false,
    });

    // Switch to Personal Attendance tab -> independent of team filters
    await page.getByTestId('attendance-tab-self').click();
    await page.waitForURL(/\/attendance\?view=self/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('my-attendance-status-badge')).toHaveText('Not Punched In');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-tl-punch-in-available-1440.png'),
      fullPage: false,
    });

    // Explicit click in denied mode surfaces actionable error
    await page.getByTestId('my-attendance-punch-in').click();
    await expect(page.getByTestId('my-attendance-geo-error')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-geo-error-1440.png'),
      fullPage: false,
    });

    // Retry with valid location A -> Active session
    await page.evaluate(() =>
      (window as unknown as { __setTlAttGeoMode: (m: string) => void }).__setTlAttGeoMode('pointA'),
    );
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/attendance/punch-in') && r.status() === 201,
      ),
      page.getByTestId('my-attendance-retry-geo').click(),
    ]);
    await expect(page.getByTestId('my-attendance-punch-out')).toBeVisible({ timeout: 15_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-tl-active-session-1440.png'),
      fullPage: false,
    });

    // Punch Out with fresh location B -> Shift Completed
    await page.evaluate(() =>
      (window as unknown as { __setTlAttGeoMode: (m: string) => void }).__setTlAttGeoMode('pointB'),
    );
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/attendance/punch-out') && r.status() === 201,
      ),
      page.getByTestId('my-attendance-punch-out').click(),
    ]);
    await expect(page.getByTestId('my-attendance-completed-badge')).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-tl-completed-1440.png'),
      fullPage: false,
    });

    // Inspect completed self record with dual punch-in & punch-out coordinate markers
    await page.locator('table tbody tr').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Punch Locations & Accuracy')).toBeVisible();
    await expect(page.getByText(/In:\s*19\.0728/)).toBeVisible();
    await expect(page.getByText(/Out:\s*19\.0731/)).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-valid-location-1440.png'),
      fullPage: false,
    });
    await page.keyboard.press('Escape');

    await context.clearPermissions();
    expect(pageErrors).toHaveLength(0);
  });

  test('3. Organization Admin KPIs, presets, search/role/incomplete filters, missing location, shimmer, 6 viewports & cache isolation', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      let geoCalls = 0;
      (window as unknown as Record<string, unknown>).__oaAttGeoCalls = () => geoCalls;
      if (navigator.geolocation) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...args) => {
          geoCalls += 1;
          return orig(...args);
        };
      }
    });

    await login(page, 'demo.org@gmail.com');

    // Capture initial shimmer skeleton before /attendance resolves
    let delayedOnce = true;
    await page.route('**/api/v1/attendance?*', async (route) => {
      if (delayedOnce) {
        delayedOnce = false;
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue();
    });

    const listPromise = page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/attendance?') &&
        r.request().method() === 'GET' &&
        r.status() === 200,
    );
    await page.goto('/attendance');
    await expect(page.locator('.tm-shimmer').first()).toBeVisible({ timeout: 5_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-shimmer-1440.png'),
      fullPage: false,
    });

    const listRes = await listPromise;
    await page.waitForLoadState('networkidle');
    await page.unroute('**/api/v1/attendance?*');
    const totalAttendance = unwrapPaginatedMetaTotal(await listRes.json());
    expect(totalAttendance).toBeGreaterThan(20);

    await expect(
      page.getByRole('region', { name: 'Attendance analytics summary' }).getByText('Attendance Rate'),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Attendance analytics summary' }).getByText('Recorded vs Missing'),
    ).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-oa-1440.png'),
      fullPage: false,
    });

    // Dynamic pagination check
    const totalPages = Math.ceil(totalAttendance / 20);
    await expect(
      page.getByText(`Page 1 of ${totalPages} (${totalAttendance.toLocaleString('en-US')} total)`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      page.getByText(`Page 2 of ${totalPages} (${totalAttendance.toLocaleString('en-US')} total)`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(
      page.getByText(`Page 1 of ${totalPages} (${totalAttendance.toLocaleString('en-US')} total)`),
    ).toBeVisible();

    // Daily Today preset
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/attendance?') && r.status() === 200),
      page.getByTestId('attendance-preset-today').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-daily-1440.png'),
      fullPage: false,
    });

    // Historical Last 30 Days preset
    await page.locator('#attendance-date-preset').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/attendance?') && r.status() === 200),
      page.getByRole('option', { name: 'Last 30 Days', exact: true }).click(),
    ]);
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-history-1440.png'),
      fullPage: false,
    });

    // Role filter -> Team Leaders vs Field Agents
    await page.getByTestId('attendance-role-filter').click();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/attendance?') &&
          r.url().includes('role=TEAM_LEADER') &&
          r.status() === 200,
      ),
      page.getByRole('option', { name: 'Team Leaders', exact: true }).click(),
    ]);
    await expect(page.locator('table tbody tr').first()).toContainText('Team Leader');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-filters-1440.png'),
      fullPage: false,
    });

    await page.getByTestId('clear-attendance-filters').click();
    await page.waitForLoadState('networkidle');

    // Incomplete Punch-Outs Only filter + missing location drawer inspection
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/attendance?') &&
          r.url().includes('incompleteOnly=true') &&
          r.status() === 200,
      ),
      page.getByTestId('incomplete-filter-toggle').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('table tbody')).toContainText('Incomplete session');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-incomplete-1440.png'),
      fullPage: false,
    });

    // Inspect an enriched non-location incomplete record -> verifies Location Not Recorded state
    await page.getByTestId('attendance-role-filter').click();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/attendance?') &&
          r.url().includes('role=FIELD_AGENT') &&
          r.status() === 200,
      ),
      page.getByRole('option', { name: 'Field Agents', exact: true }).click(),
    ]);
    await page.locator('table tbody tr').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByTestId('attendance-missing-location-state')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-missing-location-1440.png'),
      fullPage: false,
    });
    await page.keyboard.press('Escape');

    await page.getByTestId('clear-attendance-filters').click();
    await page.waitForLoadState('networkidle');

    // Empty state + Clear Filters recovery
    await page.locator('#attendance-search').fill('zzznonexistentagent9999');
    await expect(page.getByText('No matching attendance records')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-empty-1440.png'),
      fullPage: false,
    });
    await page.getByTestId('clear-attendance-filters').click();
    await page.waitForLoadState('networkidle');

    // Collapsed sidebar + 6 viewport widths (1920..390) + tablet screenshot + mobile collapsible filters
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `/attendance overflow at ${vp.width}px`).toBe(false);
      if (vp.width === 768) {
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, 'after-attendance-tablet-768.png'),
          fullPage: false,
        });
      }
    }

    // Mobile filter toggle visibility check at 390px
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId('mobile-attendance-filters-toggle')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-mobile-390.png'),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    // Error state + Retry recovery
    await page.route('**/api/v1/attendance?*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Simulated attendance outage' },
        }),
      }),
    );
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText('Simulated attendance outage')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-attendance-error-1440.png'),
      fullPage: false,
    });
    await page.unroute('**/api/v1/attendance?*');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Attendance Management' }),
    ).toBeVisible();

    const oaGeoCalls = await page.evaluate(
      () => (window as unknown as { __oaAttGeoCalls: () => number }).__oaAttGeoCalls(),
    );
    expect(oaGeoCalls).toBe(0);
    expect(pageErrors).toHaveLength(0);

    // Account switch cache isolation -> SA cannot view /attendance
    await logout(page);
    await login(page, 'viraj@gmail.com');
    await page.goto('/attendance', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
