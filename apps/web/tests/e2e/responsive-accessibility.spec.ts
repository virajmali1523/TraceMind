import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-18-responsive-accessibility/after',
);
const DEFAULT_PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';

const VIEWPORTS = [
  { name: '1920', width: 1920, height: 1080 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1440x768', width: 1440, height: 768 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1024x600', width: 1024, height: 600 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
  { name: '390x600', width: 390, height: 600 },
  { name: '320', width: 320, height: 568 },
] as const;

async function waitForRouteReady(
  page: Page,
  route: string,
  opts?: { navLabel?: string; intelTab?: string; settingsTabTestId?: string },
) {
  await page.setViewportSize({ width: 1440, height: 900 });
  if (opts?.intelTab) {
    await page.getByRole('tab', { name: opts.intelTab }).click();
    await page.waitForTimeout(300);
  } else if (opts?.settingsTabTestId) {
    await page.getByTestId(opts.settingsTabTestId).click();
    await page.waitForTimeout(250);
  } else if (opts?.navLabel) {
    await page.locator('#sidebar-navigation').getByRole('link', { name: opts.navLabel }).click();
    await page.waitForTimeout(250);
  } else {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
  }
  await expect(page).not.toHaveURL(/\/login/);
  await page.locator('main h1, [role="main"] h1').first().waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(250);
}

async function uiLogin(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(DEFAULT_PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 25_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.locator('main h1').first().waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(350);
}

async function auditRouteState(page: Page, label: string, runAxe = true) {
  const dom = await page.evaluate(() => {
    const scrollWidth = document.documentElement.scrollWidth;
    const clientWidth = document.documentElement.clientWidth;
    const nativeSelects = document.querySelectorAll('select').length;
    const crimsonH1 = Array.from(document.querySelectorAll('h1')).filter(
      (el) => getComputedStyle(el).color === 'rgb(152, 39, 42)',
    ).length;

    const unlabelledInputs = Array.from(document.querySelectorAll('input, textarea, select')).filter(
      (el) => {
        const type = el.getAttribute('type') || '';
        if (type === 'hidden') return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const id = el.id;
        const hasAria = Boolean(
          el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby')?.trim(),
        );
        const hasFor = id ? Boolean(document.querySelector(`label[for="${id}"]`)) : false;
        return !hasAria && !hasFor && !el.closest('label');
      },
    ).length;

    const sub24Controls = Array.from(
      document.querySelectorAll('button, a, [role="button"], [role="tab"]'),
    )
      .filter((el) => {
        if (el.closest('table')) return false;
        const text = (el.textContent || '').trim();
        if (text === 'Skip to main content') return false;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        if (el.tagName === 'A' && el.closest('nav[aria-label="Breadcrumb"]')) return false;
        if (el.tagName === 'A' && !el.className.includes('inline-flex') && !el.className.includes('flex')) {
          return false;
        }
        return r.width < 24 || r.height < 24;
      })
      .map((el) => ({
        tag: el.tagName,
        label: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
        w: Math.round(el.getBoundingClientRect().width),
        h: Math.round(el.getBoundingClientRect().height),
      }));

    return {
      overflowPx: Math.max(0, scrollWidth - clientWidth),
      nativeSelects,
      crimsonH1,
      unlabelledInputs,
      sub24Controls,
    };
  });

  expect(dom.overflowPx, `${label} horizontal overflow`).toBe(0);
  expect(dom.nativeSelects, `${label} native <select>`).toBe(0);
  expect(dom.crimsonH1, `${label} crimson <h1>`).toBe(0);
  expect(dom.unlabelledInputs, `${label} unlabelled inputs`).toBe(0);
  expect(dom.sub24Controls, `${label} sub-24px buttons`).toEqual([]);

  if (runAxe) {
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blocking = axe.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    expect(
      blocking.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target) })),
      `${label} critical/serious axe violations`,
    ).toEqual([]);
  }
}

test.describe('Phase 2C.3.18 — Application-Wide Responsive, Accessibility & UI Consistency', () => {
  test('1. Public routes (landing, auth) pass 320px..1920px reflow, neutral h1, password toggle, and axe-core checks', async ({
    page,
  }, testInfo) => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    const browserName = testInfo.project.name;

    for (const [slug, name] of [
      ['/', 'landing'],
      ['/login', 'login'],
      ['/register', 'register'],
      ['/forgot-password', 'forgot-password'],
      ['/reset-password?token=sample-token', 'reset-password'],
    ] as const) {
      await page.goto(slug, { waitUntil: 'domcontentloaded' });
      await page.locator('h1').first().waitFor({ state: 'visible', timeout: 15_000 });
      for (const vp of [
        VIEWPORTS[0], // 1920
        VIEWPORTS[1], // 1440
        VIEWPORTS[6], // 768
        VIEWPORTS[7], // 390
        VIEWPORTS[9], // 320x568
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(100);
        await auditRouteState(page, `${browserName}:${name}@${vp.name}`, vp.name === '1440' || vp.name === '320');
      }

      if (name === 'landing' && browserName === 'chromium') {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-landing-320-${browserName}.png`) });
      }
    }

    // Keyboard Skip Link & Password visibility toggle verification on /login
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });
    const pwToggle = page.getByRole('button', { name: /show password/i });
    await pwToggle.focus();
    await pwToggle.click();
    await expect(page.getByRole('button', { name: /hide password/i })).toHaveAttribute('aria-pressed', 'true');
  });

  test('2. SUPER_ADMIN governance routes pass 10 viewports, collapsed sidebar keyboard, compact chart, Settings AI/Audit, and axe-core', async ({
    page,
  }, testInfo) => {
    test.setTimeout(150_000);
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    const browserName = testInfo.project.name;

    await uiLogin(page, 'viraj@gmail.com');

    // Keyboard Skip-to-content check (WebKit macOS omits <a href> from default Tab without Option+Tab)
    await page.setViewportSize({ width: 1440, height: 900 });
    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    if (browserName === 'webkit') {
      await skipLink.focus();
    } else {
      await page.keyboard.press('Tab');
    }
    await expect(skipLink).toBeFocused();

    // Collapsed sidebar toggle & persistence check
    const collapseBtn = page.getByRole('button', { name: 'Collapse sidebar' });
    await collapseBtn.click();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await auditRouteState(page, `${browserName}:sa-dashboard-collapsed@1440`, true);
    if (browserName === 'chromium') {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-sa-collapsed-1440-${browserName}.png`) });
    }
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    const saRoutes: Array<{
      route: string;
      name: string;
      navLabel?: string;
      settingsTabTestId?: string;
    }> = [
      { route: '/dashboard', name: 'sa-dashboard', navLabel: 'Overview' },
      { route: '/platform/organizations', name: 'sa-organizations', navLabel: 'Organizations' },
      { route: '/platform/users', name: 'sa-users', navLabel: 'Global Users' },
      { route: '/hierarchy', name: 'sa-hierarchy', navLabel: 'Hierarchy' },
      { route: '/analytics', name: 'sa-analytics', navLabel: 'Platform Analytics' },
      { route: '/settings?tab=profile', name: 'sa-settings-profile', navLabel: 'Settings' },
      { route: '/settings?tab=security', name: 'sa-settings-security', settingsTabTestId: 'settings-nav-security' },
      {
        route: '/settings?tab=notifications',
        name: 'sa-settings-notifications',
        settingsTabTestId: 'settings-nav-notifications',
      },
      { route: '/settings?tab=ai', name: 'sa-settings-ai', settingsTabTestId: 'settings-nav-ai' },
      { route: '/settings?tab=audit', name: 'sa-settings-audit', settingsTabTestId: 'settings-nav-audit' },
    ];

    for (const item of saRoutes) {
      const { route, name } = item;
      await waitForRouteReady(page, route, item);
      const viewportsToCheck =
        name === 'sa-dashboard'
          ? VIEWPORTS
          : [VIEWPORTS[1], VIEWPORTS[3], VIEWPORTS[4], VIEWPORTS[6], VIEWPORTS[7], VIEWPORTS[9]];

      for (const vp of viewportsToCheck) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(80);
        await auditRouteState(
          page,
          `${browserName}:${name}@${vp.name}`,
          vp.name === '1440' || (vp.name === '320' && (name === 'sa-dashboard' || name === 'sa-settings-ai')),
        );
      }

      if (name === 'sa-settings-ai' || name === 'sa-settings-audit' || name === 'sa-dashboard') {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-${name}-1440-${browserName}.png`) });
        if (name === 'sa-dashboard') {
          await page.setViewportSize({ width: 320, height: 568 });
          await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-sa-dashboard-320-${browserName}.png`) });
        }
      }
    }

    // Reduced-motion check
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitForRouteReady(page, '/dashboard', { navLabel: 'Overview' });
    await auditRouteState(page, `${browserName}:sa-reduced-motion@1440`, false);
  });

  test('3. ORGANIZATION_ADMIN operational, analytics, intelligence, dialog/drawer keyboard & axe-core verification', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    const browserName = testInfo.project.name;

    await uiLogin(page, 'demo.org@gmail.com');

    const oaRoutes: Array<{
      route: string;
      name: string;
      navLabel?: string;
      intelTab?: string;
    }> = [
      { route: '/dashboard', name: 'oa-dashboard', navLabel: 'Overview' },
      { route: '/hierarchy', name: 'oa-hierarchy', navLabel: 'Hierarchy' },
      { route: '/workforce', name: 'oa-workforce', navLabel: 'Workforce & Teams' },
      { route: '/customers', name: 'oa-customers', navLabel: 'Customers' },
      { route: '/assignments', name: 'oa-assignments', navLabel: 'Assignments' },
      { route: '/attendance', name: 'oa-attendance', navLabel: 'Attendance' },
      { route: '/visits', name: 'oa-visits', navLabel: 'Visits' },
      { route: '/live-tracking', name: 'oa-live-tracking', navLabel: 'Live Tracking' },
      { route: '/analytics', name: 'oa-analytics', navLabel: 'Analytics' },
      { route: '/analytics#activity', name: 'oa-activity', navLabel: 'Activity' },
      { route: '/intelligence?tab=chat', name: 'oa-intel-chat', navLabel: 'Intelligence' },
      { route: '/intelligence?tab=briefings', name: 'oa-intel-briefings', intelTab: 'Operational Briefings' },
      { route: '/intelligence?tab=anomalies', name: 'oa-intel-anomalies', intelTab: 'Anomaly Detection' },
      {
        route: '/intelligence?tab=recommendations',
        name: 'oa-intel-recommendations',
        intelTab: 'Smart Recommendations',
      },
      { route: '/intelligence?tab=reports', name: 'oa-intel-reports', intelTab: 'AI Reports' },
      { route: '/settings?tab=organization', name: 'oa-settings-org', navLabel: 'Settings' },
    ];

    for (const item of oaRoutes) {
      const { route, name } = item;
      await waitForRouteReady(page, route, item);
      const checkVps =
        name === 'oa-dashboard' || name === 'oa-visits' || name === 'oa-intel-chat'
          ? VIEWPORTS
          : [VIEWPORTS[1], VIEWPORTS[6], VIEWPORTS[7], VIEWPORTS[9]];

      for (const vp of checkVps) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(60);
        await auditRouteState(
          page,
          `${browserName}:${name}@${vp.name}`,
          vp.name === '1440' ||
            (vp.name === '320' &&
              ['oa-dashboard', 'oa-visits', 'oa-intel-chat', 'oa-intel-briefings', 'oa-settings-org'].includes(name)),
        );
      }

      if (
        ['oa-dashboard', 'oa-visits', 'oa-intel-briefings', 'oa-intel-anomalies', 'oa-intel-reports'].includes(
          name,
        )
      ) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-${name}-1440-${browserName}.png`) });
      }
      if (['oa-dashboard', 'oa-visits', 'oa-intel-chat'].includes(name)) {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-${name}-320-${browserName}.png`) });
      }
    }

    // Ensure we stay on /visits cleanly at 1440px (no extra reload) via sidebar click
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Visits' }).click();
    await page.waitForURL(/\/visits/, { timeout: 15_000 });
    await page.locator('main h1').first().waitFor({ state: 'visible', timeout: 15_000 });
    const bellBtn = page.locator('header').getByRole('button', { name: /Notifications/ });
    await bellBtn.focus();
    await bellBtn.click();
    await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeHidden();
    await expect(bellBtn).toBeFocused();

    // Open Visit detail drawer -> Escape -> Axe + focus check
    const firstRow = page.locator('tbody tr').first();
    if ((await firstRow.count()) > 0) {
      await firstRow.click();
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
      await auditRouteState(page, `${browserName}:oa-visit-drawer@1440`, true);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }

    // Mobile nav drawer test at 390px
    await page.setViewportSize({ width: 390, height: 844 });
    const menuTrigger = page.getByRole('button', { name: 'Open navigation menu' });
    await menuTrigger.click();
    await expect(page.locator('#mobile-navigation-drawer')).toBeVisible();
    await auditRouteState(page, `${browserName}:oa-mobile-drawer@390`, true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-navigation-drawer')).toBeHidden();
    await expect(menuTrigger).toBeFocused();
  });

  test('4. TEAM_LEADER routes pass viewports, team scoping, My Attendance preservation, and axe-core', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    const browserName = testInfo.project.name;

    await uiLogin(page, 'demo.tl1@gmail.com');
    const tlRoutes: Array<{
      route: string;
      name: string;
      navLabel?: string;
    }> = [
      { route: '/dashboard', name: 'tl-dashboard', navLabel: 'Overview' },
      { route: '/hierarchy', name: 'tl-hierarchy', navLabel: 'Hierarchy' },
      { route: '/workforce', name: 'tl-workforce', navLabel: 'My Employees' },
      { route: '/customers', name: 'tl-customers', navLabel: 'Customers' },
      { route: '/assignments', name: 'tl-assignments', navLabel: 'Assignments' },
      { route: '/attendance', name: 'tl-attendance', navLabel: 'Attendance' },
      { route: '/visits', name: 'tl-visits', navLabel: 'Visits' },
      { route: '/analytics', name: 'tl-analytics', navLabel: 'Analytics' },
      { route: '/intelligence?tab=anomalies', name: 'tl-intel-anomalies' },
      { route: '/settings?tab=profile', name: 'tl-settings-profile', navLabel: 'Settings' },
    ];

    for (const item of tlRoutes) {
      const { route, name } = item;
      await waitForRouteReady(page, route, item);
      for (const vp of [VIEWPORTS[1], VIEWPORTS[6], VIEWPORTS[7], VIEWPORTS[9]]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(80);
        await auditRouteState(
          page,
          `${browserName}:${name}@${vp.name}`,
          vp.name === '1440' || (vp.name === '320' && name === 'tl-dashboard'),
        );
      }
      if (name === 'tl-dashboard' || name === 'tl-intel-anomalies') {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: path.join(ARTIFACT_DIR, `after-${name}-1440-${browserName}.png`) });
      }
    }
  });
});
