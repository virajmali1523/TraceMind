import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-17-settings',
);
const DEFAULT_PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';

async function uiLogin(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 25_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

async function uiLogout(page: Page) {
  const trigger = page.locator('header button[aria-haspopup="menu"]').last();
  await trigger.click();
  await Promise.all([
    page.waitForURL(/\/login/, { timeout: 20_000 }),
    page.getByRole('menuitem', { name: /sign out|logout/i }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dims.scrollWidth, `${label} overflow`).toBeLessThanOrEqual(dims.clientWidth);
}

test.describe('Phase 2C.3.17 — Settings & Notifications E2E', () => {
  test('Organization Admin settings navigation, neutral h1, zero native selects, Notification Center, Bell sync, and 6-viewport responsive check', async ({
    page,
  }) => {
    const afterDir = path.join(ARTIFACT_DIR, 'after');
    fs.mkdirSync(afterDir, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await uiLogin(page, 'demo.org@gmail.com', DEFAULT_PASSWORD);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings', { waitUntil: 'networkidle' });

    const h1 = page.getByRole('heading', { name: 'Settings & Notifications' });
    await expect(h1).toBeVisible();
    // UX-015: neutral #1E242B heading (not crimson)
    const h1Color = await h1.evaluate((el) => getComputedStyle(el).color);
    expect(h1Color).toBe('rgb(30, 36, 43)');

    // Zero native <select> elements (UX-027)
    expect(await page.locator('select').count()).toBe(0);

    // Organization Settings tab visible & dirty-button disabled initially
    await expect(page.getByTestId('save-org-settings-btn')).toBeDisabled();

    // Switch to My Profile
    await page.getByTestId('settings-nav-profile').click();
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    await expect(page.getByTestId('save-profile-btn')).toBeDisabled();

    // Switch to Account Security
    await page.getByTestId('settings-nav-security').click();
    await expect(page.getByRole('heading', { name: 'Change Password' })).toBeVisible();
    await expect(page.getByTestId('logout-other-sessions-btn')).toBeVisible();

    // Switch to Notifications Center
    await page.getByTestId('settings-nav-notifications').click();
    await expect(page.getByRole('heading', { name: /Notification Center/ })).toBeVisible();

    // Notification Bell dropdown opens & has "View all notifications"
    const bellBtn = page.locator('header').getByRole('button', { name: /Notifications/ });
    await bellBtn.click();
    await expect(page.getByText('View all notifications')).toBeVisible();
    await page.keyboard.press('Escape');

    // Back to Organization Settings for 6-viewport responsive check & screenshots
    await page.getByTestId('settings-nav-organization').click();
    for (const vp of [
      { name: '1920', width: 1920, height: 1080 },
      { name: '1440', width: 1440, height: 900 },
      { name: '1280', width: 1280, height: 800 },
      { name: '1024', width: 1024, height: 768 },
      { name: '768', width: 768, height: 1024 },
      { name: '390', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, `OA settings ${vp.name}px`);
      if (['1440', '768', '390'].includes(vp.name)) {
        await page.screenshot({
          path: path.join(afterDir, `after-oa-settings-${vp.name}.png`),
          fullPage: true,
        });
      }
    }

    await uiLogout(page);
    expect(errors).toEqual([]);
  });

  test('Team Leader personal settings, restricted org settings, notifications, and responsive screenshots', async ({
    page,
  }) => {
    const afterDir = path.join(ARTIFACT_DIR, 'after');
    fs.mkdirSync(afterDir, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await uiLogin(page, 'demo.tl1@gmail.com', DEFAULT_PASSWORD);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.waitForURL(/\/settings/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'Settings & Notifications' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    // TL should NOT see Organization Settings
    await expect(page.getByTestId('settings-nav-organization')).toHaveCount(0);

    for (const vp of [
      { name: '1440', width: 1440, height: 900 },
      { name: '768', width: 768, height: 1024 },
      { name: '390', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, `TL settings ${vp.name}px`);
      await page.screenshot({
        path: path.join(afterDir, `after-tl-settings-${vp.name}.png`),
        fullPage: true,
      });
    }

    await uiLogout(page);
    expect(errors).toEqual([]);
  });
});
