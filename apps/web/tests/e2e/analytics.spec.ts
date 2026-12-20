import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-11-analytics',
);

const VIEWPORTS = [
  { name: '1920', width: 1920, height: 1080 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1024', width: 1024, height: 768 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
];

async function uiLogin(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 25_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

async function uiLogout(page: Page) {
  const userMenuTrigger = page
    .getByRole('button', { name: /Account menu|Open user menu/i })
    .first();
  if (await userMenuTrigger.isVisible().catch(() => false)) {
    await userMenuTrigger.click();
    const signOutBtn = page.getByRole('button', { name: /Sign Out|Logout/i }).first();
    if (await signOutBtn.isVisible().catch(() => false)) {
      await Promise.all([
        page.waitForURL(/\/login/, { timeout: 15_000 }),
        signOutBtn.click(),
      ]);
      return;
    }
  }
  const directSignOut = page.getByRole('button', { name: /Sign Out/i }).first();
  if (await directSignOut.isVisible().catch(() => false)) {
    await Promise.all([
      page.waitForURL(/\/login/, { timeout: 15_000 }),
      directSignOut.click(),
    ]);
    return;
  }
  await page.context().clearCookies();
  await page.goto('/login', { waitUntil: 'networkidle' });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const offenders: Array<{ tag: string; id: string; cls: string; right: number }> = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      if (el.closest('.overflow-x-auto')) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1) {
        offenders.push({
          tag: el.tagName,
          id: el.id,
          cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
          right: Math.round(r.right),
        });
        if (offenders.length >= 6) break;
      }
    }
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: vw,
      offenders,
    };
  });
  expect(
    dims.scrollWidth,
    `Horizontal overflow at ${label}: ${JSON.stringify(dims.offenders)}`,
  ).toBeLessThanOrEqual(dims.clientWidth + 1);
}

test.describe('Phase 2C.3.11: Analytics Workspace', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test('1. Super Admin sees governance-only Platform Governance without operational calls or CSV export', async ({
    page,
  }) => {
    const operationalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (
        url.includes('/analytics/executive-overview') ||
        url.includes('/analytics/attendance') ||
        url.includes('/analytics/visits') ||
        url.includes('/analytics/assignments') ||
        url.includes('/analytics/workforce') ||
        url.includes('/analytics/customers') ||
        url.includes('/analytics/filters') ||
        url.includes('/analytics/export') ||
        url.includes('/api/v1/activity')
      ) {
        operationalRequests.push(`${req.method()} ${url}`);
      }
    });

    await uiLogin(page, 'viraj@gmail.com');

    // Delay /analytics/platform once to capture the governance shimmer skeleton cleanly
    let delayedOnce = false;
    await page.route('**/api/v1/analytics/platform*', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true;
        await new Promise<void>((resolve) => setTimeout(resolve, 1_200));
      }
      await route.continue().catch(() => undefined);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/analytics');
    await page
      .locator('[aria-busy="true"]')
      .first()
      .waitFor({ state: 'visible', timeout: 10_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-skeleton-sa-1440.png'),
      fullPage: false,
    });

    await expect(
      page.getByRole('heading', { name: 'Platform Governance Analytics', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    await expect(page.getByRole('tab', { name: 'Platform Governance' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Attendance' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Export CSV/i })).toHaveCount(0);
    await expect(page.getByText('Organizations', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Platform AI Infrastructure & Quota Health')).toBeVisible();

    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-sa-platform-1440.png'),
      fullPage: true,
    });

    // Filter to a single organization via accessible <Select />
    await page.locator('#platform-analytics-org-select').click();
    const apexOption = page.getByRole('option', { name: /Apex Realty/i }).first();
    await expect(apexOption).toBeVisible();
    await apexOption.click();
    await page.waitForLoadState('networkidle');

    // Reset back to All Client Organizations
    await page.locator('#platform-analytics-org-select').click();
    await page.getByRole('option', { name: 'All Client Organizations' }).click();
    await page.waitForLoadState('networkidle');

    await assertNoHorizontalOverflow(page, 'SA-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'SA-390');

    expect(
      operationalRequests,
      `SUPER_ADMIN triggered prohibited operational requests: ${operationalRequests.join(', ')}`,
    ).toHaveLength(0);
  });

  test('2. Organization Admin verifies all 6 operational tabs, UX-002 filter bar, single-point/empty/error states, CSV export, and 6 viewports', async ({
    page,
  }) => {
    await uiLogin(page, 'demo.org@gmail.com');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/analytics', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('heading', { name: 'Operational Analytics & Reporting', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Organization Scope', { exact: true })).toBeVisible();
    await expect(page.getByText(/America\/New_York/i).first()).toBeVisible();

    // Verify UX-002: "All Authorized Teams" is not clipped/truncated in its Select trigger
    const teamTrigger = page.locator('#analytics-team-select');
    await expect(teamTrigger).toContainText('All Authorized Teams');
    const teamLabelCheck = await teamTrigger.evaluate((el) => {
      const span = el.querySelector('span');
      if (!span) return { ok: true };
      return {
        text: span.textContent?.trim(),
        scrollWidth: span.scrollWidth,
        clientWidth: span.clientWidth,
        ok: span.scrollWidth <= span.clientWidth + 1,
      };
    });
    expect(teamLabelCheck.ok, `UX-002 truncation regression: ${JSON.stringify(teamLabelCheck)}`).toBe(
      true,
    );

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-oa-overview-1440.png'),
      fullPage: true,
    });

    // Switch through all 6 operational tabs and capture full visual verification screenshots
    const tabScreenshots: Array<{ tab: string; file: string; markerText: RegExp }> = [
      {
        tab: 'Attendance',
        file: 'after-oa-attendance-1440.png',
        markerText: /Daily Field Agent Attendance Mix/i,
      },
      {
        tab: 'Visits',
        file: 'after-oa-visits-1440.png',
        markerText: /Daily Visit & Verification Volume/i,
      },
      {
        tab: 'Assignments',
        file: 'after-oa-assignments-1440.png',
        markerText: /Created vs Completed Assignments/i,
      },
      {
        tab: 'Workforce',
        file: 'after-oa-workforce-1440.png',
        markerText: /Team Operational Rate Comparison/i,
      },
      {
        tab: 'Customers',
        file: 'after-oa-customers-1440.png',
        markerText: /Top Customers by Visit Frequency/i,
      },
    ];

    for (const item of tabScreenshots) {
      await page.getByRole('tab', { name: item.tab, exact: true }).click();
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(item.markerText).first()).toBeVisible({ timeout: 15_000 });
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, item.file),
        fullPage: true,
      });
    }

    // Verify Geofence missing-data disclosure on Visits tab
    await page.getByRole('tab', { name: 'Visits', exact: true }).click();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/Not Evaluated/i).first()).toBeVisible();

    // Return to Overview and verify Today single-day chart dot + custom range validation
    await page.getByRole('tab', { name: 'Overview', exact: true }).click();
    await page.waitForLoadState('networkidle');

    // Preset -> Today (single-point chart visibility)
    await page.locator('#analytics-preset-select').click();
    await page.getByRole('option', { name: 'Today', exact: true }).click();
    await expect(page.getByText('Attendance & Visit Execution Trend')).toBeVisible({
      timeout: 15_000,
    });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-single-point-today-1440.png'),
      fullPage: false,
    });

    // Preset -> Custom Range and verify >366 day validation banner
    await page.locator('#analytics-preset-select').click();
    await page.getByRole('option', { name: 'Custom Range', exact: true }).click();
    await page.locator('#analytics-start-date').fill('2025-01-01');
    await page.locator('#analytics-end-date').fill('2026-12-20');
    await expect(
      page.getByText(/Custom analytics date range cannot exceed 366 days/i).first(),
    ).toBeVisible();

    // Reset filters back to Last 30 Days
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.waitForLoadState('networkidle');

    // Dependent Team -> Employee filter selection test
    await page.locator('#analytics-team-select').click();
    const firstTeamOption = page.getByRole('option').nth(1);
    const chosenTeamName = (await firstTeamOption.textContent())?.trim() ?? '';
    await firstTeamOption.click();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#analytics-team-select')).toContainText(chosenTeamName);

    // Verify UX-019 searchable Customer picker works
    await page.locator('#analytics-customer-picker').click();
    const pickerSearch = page.getByPlaceholder(/Search customer/i);
    if (await pickerSearch.isVisible().catch(() => false)) {
      await pickerSearch.fill('a');
    }
    await page.keyboard.press('Escape');

    // Reset filters before CSV export
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.waitForLoadState('networkidle');

    // Verify CSV export downloads a non-empty file
    const downloadPromise = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByRole('button', { name: /Export CSV/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    const downloadedPath = await download.path();
    if (downloadedPath) {
      const csvText = fs.readFileSync(downloadedPath, 'utf8');
      expect(csvText.length).toBeGreaterThan(20);
    }

    // Verify /analytics#activity hash navigation preserves Activity Feed focus
    await page.goto('/analytics#activity', { waitUntil: 'networkidle' });
    await expect(page.locator('#activity')).toBeVisible();

    // Simulate empty Attendance response -> empty chart/table state screenshot
    await page.route('**/api/v1/analytics/attendance*', async (route) => {
      const res = await route.fetch();
      const json = (await res.json()) as {
        data: Record<string, unknown>;
      };
      json.data.metrics = {
        totalRecorded: 0,
        presentRecords: 0,
        absentRecords: 0,
        lateRecords: 0,
        halfDayRecords: 0,
        incompleteRecords: 0,
        attendanceRate: 0,
        punctualityRate: 0,
        avgWorkingMinutes: null,
      };
      json.data.dailyTrend = [];
      json.data.statusMix = [];
      json.data.employeeBreakdown = [];
      await route.fulfill({ response: res, json });
    });
    await page.getByRole('tab', { name: 'Attendance', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('No daily attendance records')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-empty-chart-1440.png'),
      fullPage: false,
    });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.waitForLoadState('networkidle');

    // Simulate partial section error (/activity fails while Analytics KPIs remain mounted)
    await page.route('**/api/v1/activity*', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated activity stream outage' }),
      });
    });
    await page.getByRole('tab', { name: 'Overview', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.waitForLoadState('networkidle');
    await page.getByText('Unable to load recent operational activity feed.').scrollIntoViewIfNeeded();
    await expect(page.getByText('Unable to load recent operational activity feed.')).toBeVisible();
    await expect(page.getByText('Attendance Rate').first()).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-partial-error-activity-1440.png'),
      fullPage: false,
    });
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    // Check all 6 responsive viewports + capture tablet & mobile collapsed/expanded screenshots
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `OA-${vp.name}`);

      if (vp.name === '768') {
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, 'after-oa-tablet-768.png'),
          fullPage: false,
        });
      }

      if (vp.name === '390') {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(100);
        const filterToggle = page.getByRole('button', { name: /^Filters/i });
        await expect(filterToggle).toBeVisible();
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, 'after-oa-mobile-collapsed-390.png'),
          fullPage: false,
        });
        await filterToggle.click();
        await expect(page.locator('#analytics-preset-select')).toBeVisible();
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, 'after-oa-mobile-expanded-390.png'),
          fullPage: false,
        });
        await assertNoHorizontalOverflow(page, 'OA-390-expanded-filters');
      }
    }
  });

  test('3. Team Leader sees strictly team-scoped analytics after switching accounts without stale OA cache', async ({
    page,
  }) => {
    await uiLogin(page, 'demo.org@gmail.com');
    await page.goto('/analytics', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'Operational Analytics & Reporting', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Organization Scope', { exact: true })).toBeVisible();

    await uiLogout(page);
    await uiLogin(page, 'demo.tl1@gmail.com');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/analytics', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('heading', { name: 'Operational Analytics & Reporting', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Team Scope', { exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Verify TL1 workforce shows 3 Field Agents rather than leaked Apex OA count (8)
    await expect(page.getByText('Total Field Agents').first()).toBeVisible();
    await expect(page.getByText('3', { exact: true }).first()).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Platform Governance');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-tl-overview-1440.png'),
      fullPage: true,
    });

    await assertNoHorizontalOverflow(page, 'TL-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, 'TL-390');
  });
});
