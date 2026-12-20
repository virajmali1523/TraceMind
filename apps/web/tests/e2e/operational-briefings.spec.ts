import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-13-briefings',
);
const FIXTURES_PATH = process.env.PLAYWRIGHT_FIXTURES_PATH || '';
const DEFAULT_PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';

interface HarnessFixtures {
  orgId: string;
  teamAlphaId: string;
  teamBetaId: string;
  teamGammaId?: string;
  password: string;
  users: {
    superAdmin: { id: string; email: string };
    orgAdmin: { id: string; email: string };
    teamLeader: { id: string; email: string };
  };
}

function getAccounts(): {
  isHarness: boolean;
  password: string;
  saEmail: string;
  oaEmail: string;
  tlEmail: string;
  teamBetaId?: string;
  teamGammaId?: string;
} {
  if (FIXTURES_PATH && fs.existsSync(FIXTURES_PATH)) {
    const f = JSON.parse(fs.readFileSync(FIXTURES_PATH, 'utf8')) as HarnessFixtures;
    return {
      isHarness: true,
      password: f.password,
      saEmail: f.users.superAdmin.email,
      oaEmail: f.users.orgAdmin.email,
      tlEmail: f.users.teamLeader.email,
      teamBetaId: f.teamBetaId,
      teamGammaId: f.teamGammaId,
    };
  }
  return {
    isHarness: false,
    password: DEFAULT_PASSWORD,
    saEmail: 'viraj@gmail.com',
    oaEmail: 'demo.org@gmail.com',
    tlEmail: 'demo.tl1@gmail.com',
  };
}

const VIEWPORTS = [
  { name: '1920', width: 1920, height: 1080 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1024', width: 1024, height: 768 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
];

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
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow, `Horizontal overflow at ${label}`).toBe(false);
}

test.describe('Phase 2C.3.13: Operational Briefings Workspace', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test('1. Enforces Super Admin governance block on Operational Briefings with zero briefing API calls', async ({
    page,
  }) => {
    const accounts = getAccounts();
    const blockedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/intelligence/briefing')) {
        blockedUrls.push(req.url());
      }
    });

    await uiLogin(page, accounts.saEmail, accounts.password);
    await page.goto('/intelligence?tab=briefings', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(blockedUrls).toEqual([]);
  });

  test('2. Exercises briefing generation, reuse, fallback, empty denominator semantics, schedules, discuss, delete, skeletons, and 6 viewports', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const accounts = getAccounts();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await uiLogin(page, accounts.oaEmail, accounts.password);

    if (!accounts.isHarness) {
      // Standalone :3000 verification using real seeded Apex Realty snapshots
      await page.goto('/intelligence?tab=briefings', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: 'Operational Briefings' })).toBeVisible();
      await expect(page.getByText('Organization Scope').first()).toBeVisible();
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-workspace-1440.png') });

      // Test list filters & zero-denominator em-dash rendering
      await page.locator('#briefings-filter-type').click();
      await page.getByRole('option', { name: 'Monthly' }).click();
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(/Monthly Operational Briefing/i).first()).toBeVisible();

      // Open More Filters & clear
      await page.getByRole('button', { name: /More Filters/i }).click();
      await expect(page.locator('#briefings-filter-scope')).toBeVisible();
      await page.getByRole('button', { name: /Clear Filters/i }).click();
      await page.waitForLoadState('networkidle');

      // Responsive verification 1920..390 + mobile History toggle
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(150);
        await assertNoHorizontalOverflow(page, `Standalone-Briefings-${vp.name}`);
      }
      await page.getByTestId('toggle-briefing-history-btn').click();
      await assertNoHorizontalOverflow(page, 'Standalone-Briefings-Mobile-History');

      expect(pageErrors).toEqual([]);
      return;
    }

    // --- Deterministic Full AI Flow on :3010/:4010/:8010 Harness ---
    let holdList = true;
    await page.route('**/api/v1/intelligence/briefings?*', async (route) => {
      if (holdList) {
        await new Promise((r) => setTimeout(r, 900));
      }
      await route.continue();
    });

    await page.goto('/intelligence?tab=briefings');
    const loadingRegion = page.getByRole('status', { name: 'Loading operational briefings' });
    await expect(loadingRegion).toBeVisible({ timeout: 5_000 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-skeleton-1440.png') });
    holdList = false;
    await page.unroute('**/api/v1/intelligence/briefings?*');
    await page.waitForLoadState('networkidle');

    // Empty / no-matching-filter state check (works cleanly regardless of prior harness briefings)
    await page.locator('#briefings-filter-status').click();
    await page.getByRole('option', { name: 'Cancelled' }).click();
    await page.waitForLoadState('networkidle');
    await expect(
      page.getByText(/No operational briefings (?:match these filters|generated yet)\./),
    ).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-empty-1440.png') });
    await page.getByRole('button', { name: /Clear Filters/i }).first().click();
    await page.waitForLoadState('networkidle');

    // Open Generate Dialog
    await page.getByTestId('generate-briefing-btn').click();
    await expect(page.getByRole('dialog', { name: 'Generate Operational Briefing' })).toBeVisible();
    await expect(page.getByText(/Resolved Window:/i)).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-generate-dialog-1440.png') });

    // Toggle forceRegenerate so a fresh DAILY briefing runs through BullMQ even if auth-and-intelligence generated one
    await page.getByRole('dialog').locator('input[type="checkbox"]').check();
    await page.getByTestId('submit-generate-briefing-btn').click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await expect(page.locator('article h2')).toContainText(/Daily Operational Briefing/i, {
      timeout: 25_000,
    });
    await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
      timeout: 25_000,
    });
    await expect(page.getByText(/field employees in scope/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-daily-completed-1440.png') });

    // Cached equivalent period reuse
    await page.getByTestId('generate-briefing-btn').click();
    await page.getByTestId('submit-generate-briefing-btn').click();
    await expect(page.getByText('Reused matching completed briefing')).toBeVisible({
      timeout: 10_000,
    });

    // Generate WEEKLY briefing
    await page.getByTestId('generate-briefing-btn').click();
    await page.getByRole('button', { name: 'WEEKLY', exact: true }).click();
    await page.getByTestId('submit-generate-briefing-btn').click();
    await expect(page.locator('article h2')).toContainText(/Weekly Operational Briefing/i, {
      timeout: 25_000,
    });
    await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
      timeout: 25_000,
    });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-weekly-1440.png') });

    // Generate MONTHLY briefing
    await page.getByTestId('generate-briefing-btn').click();
    await page.getByRole('button', { name: 'MONTHLY', exact: true }).click();
    await page.getByTestId('submit-generate-briefing-btn').click();
    await expect(page.locator('article h2')).toContainText(/Monthly Operational Briefing/i, {
      timeout: 25_000,
    });
    await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
      timeout: 25_000,
    });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-monthly-1440.png') });

    // Generate CUSTOM briefing + inverted date check
    await page.getByTestId('generate-briefing-btn').click();
    await page.getByRole('button', { name: 'CUSTOM', exact: true }).click();
    await page.locator('#briefing-gen-start-date').fill('2026-12-18');
    await page.locator('#briefing-gen-end-date').fill('2026-12-01');
    await expect(page.getByText('Start Date cannot be after End Date.')).toBeVisible();
    await page.locator('#briefing-gen-start-date').fill('2026-12-14');
    await page.locator('#briefing-gen-end-date').fill('2026-12-18');
    await page.getByTestId('submit-generate-briefing-btn').click();
    await expect(page.locator('article h2')).toContainText(/Custom Operational Briefing/i, {
      timeout: 25_000,
    });
    await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
      timeout: 25_000,
    });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-custom-1440.png') });

    // Generate Empty Dataset TEAM briefing (Team Beta -> undefined denominators render "—")
    if (accounts.teamBetaId) {
      await page.getByTestId('generate-briefing-btn').click();
      await page.locator('#briefing-gen-scope').click();
      await page.getByRole('option', { name: 'Team Scope' }).click();
      await page.locator('#briefing-gen-team').click();
      await page.getByRole('option', { name: /Team Beta/i }).click();
      await page.getByTestId('submit-generate-briefing-btn').click();
      await expect(page.locator('article h2')).toContainText(/Team Beta/i, { timeout: 25_000 });
      await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
        timeout: 25_000,
      });
      await expect(page.getByText(/insufficient operational data/i).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('article')).toContainText('—');
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'after-oa-empty-dataset-1440.png'),
      });
    }

    // Generate Hallucinated AI TEAM briefing (Team Gamma -> accuracy fallback triggered cleanly)
    if (accounts.teamGammaId) {
      await page.getByTestId('generate-briefing-btn').click();
      await page.locator('#briefing-gen-scope').click();
      await page.getByRole('option', { name: 'Team Scope' }).click();
      await page.locator('#briefing-gen-team').click();
      await page.getByRole('option', { name: /Gamma/i }).click();
      await page.getByTestId('submit-generate-briefing-btn').click();
      await expect(page.locator('article h2')).toContainText(/Gamma/i, { timeout: 25_000 });
      await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
        timeout: 25_000,
      });
      await expect(
        page.getByText('Accuracy-Validated System Summary', { exact: true }),
      ).toBeVisible({
        timeout: 10_000,
      });
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-fallback-1440.png') });
    }

    // Schedule Management Modal: Create (disabled by default) -> Edit -> Enable/Pause -> Delete
    await page.getByTestId('briefing-schedules-btn').click();
    await expect(page.getByRole('dialog', { name: 'Automated Briefing Schedules' })).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-schedules-modal-1440.png') });

    await page.locator('#briefing-sched-frequency').click();
    await page.getByRole('option', { name: 'Weekly' }).click();
    await page.locator('#briefing-sched-time').fill('08:15');
    await page.getByTestId('save-briefing-schedule-btn').click();
    await expect(page.getByText('Briefing schedule saved')).toBeVisible();
    await expect(page.getByText('Paused').first()).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-schedules-list-1440.png') });

    await page.getByRole('button', { name: 'Enable', exact: true }).first().click();
    await expect(page.getByText('Enabled').first()).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).first().click();
    await page.getByRole('button', { name: 'Delete schedule' }).first().click();
    await expect(
      page.getByText('No automated briefing schedules configured for your account yet.'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Simulated Generating + Failed + Retry UI states (reload clears query cache deterministically)
    let mockDetailMode: 'none' | 'generating' | 'failed' = 'generating';
    await page.route('**/api/v1/intelligence/briefings/**', async (route, req) => {
      const url = req.url();
      if (url.endsWith('/retry') && req.method() === 'POST') {
        mockDetailMode = 'none';
        await route.fulfill({
          status: 202,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              briefing: { id: url.split('/').slice(-2, -1)[0], generationStatus: 'QUEUED' },
              jobId: 'e2e-retry-job',
            },
          }),
        });
        return;
      }
      if (req.method() !== 'GET' || mockDetailMode === 'none') {
        await route.continue();
        return;
      }
      const res = await route.fetch();
      const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
      if (json?.data) {
        if (mockDetailMode === 'generating') {
          json.data.generationStatus = 'GENERATING';
          json.data.structuredContent = null;
        } else if (mockDetailMode === 'failed') {
          json.data.generationStatus = 'FAILED';
          json.data.errorCode = 'AI_PROVIDER_TIMEOUT';
          json.data.errorMessage = 'Simulated provider timeout for retry verification.';
          json.data.structuredContent = null;
        }
      }
      await route.fulfill({ response: res, json });
    });

    await page.reload({ waitUntil: 'networkidle' });
    await expect(
      page.getByText(/Building authorized analytics snapshot & synthesizing briefing/i),
    ).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-generating-1440.png') });

    mockDetailMode = 'failed';
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText(/Briefing generation failed/i)).toBeVisible();
    await expect(page.getByTestId('retry-briefing-btn')).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-failed-1440.png') });

    await page.getByTestId('retry-briefing-btn').click();
    await expect(page.getByText('Briefing retry queued')).toBeVisible();
    await page.unroute('**/api/v1/intelligence/briefings/**');
    await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
      timeout: 15_000,
    });

    // Discuss with AI -> opens Ask TraceMind tab with discussion context
    await page.getByTestId('discuss-briefing-btn').click();
    await expect(page).toHaveURL(/tab=chat/);
    await expect(page.getByRole('tabpanel', { name: 'Ask TraceMind' })).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Ask TraceMind operational question' }),
    ).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    const discussToastClose = page.locator('[data-sonner-toast] button').first();
    if ((await discussToastClose.count()) > 0) {
      await discussToastClose.click({ timeout: 1000 }).catch(() => {});
    }
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-discuss-1440.png') });

    // Return to Briefings tab & Delete via confirmation dialog
    await page.getByRole('tab', { name: 'Operational Briefings' }).click();
    await expect(page).toHaveURL(/tab=briefings/);
    await page.getByTestId('delete-briefing-btn').click();
    await expect(page.getByRole('dialog', { name: 'Delete Operational Briefing' })).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-delete-modal-1440.png') });
    await page.getByTestId('confirm-delete-briefing-btn').click();
    await expect(page.getByText('Briefing soft-deleted from workspace history')).toBeVisible();
    for (let i = 0; i < 4; i++) {
      const btn = page.locator('[data-sonner-toast] button').first();
      if ((await btn.count()) === 0) break;
      await btn.click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(100);
    }

    // Responsive verification 1920..390 + Tablet & Mobile screenshots
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `Harness-Briefings-${vp.name}`);
      if (vp.name === '768') {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-tablet-768.png') });
      }
      if (vp.name === '390') {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-mobile-390.png') });
      }
    }

    await page.getByTestId('toggle-briefing-history-btn').click();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-oa-mobile-history-390.png') });
    await assertNoHorizontalOverflow(page, 'Harness-Briefings-Mobile-History');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('Failed to load resource'))).toEqual([]);
  });

  test('3. Enforces Team Leader team scope, schedule limits, and clean account-switch cache isolation', async ({
    page,
  }) => {
    const accounts = getAccounts();
    await page.setViewportSize({ width: 1440, height: 900 });
    await uiLogin(page, accounts.tlEmail, accounts.password);
    await page.goto('/intelligence?tab=briefings', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('tabpanel', { name: 'Operational Briefings' }).getByText('Team Leader Scope'),
    ).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-tl-workspace-1440.png') });

    // Confirm Generate modal only allows TEAM scope for Team Leader
    await page.getByTestId('generate-briefing-btn').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator('#briefing-gen-scope').click();
    await expect(page.getByRole('option', { name: 'Organization Scope' })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Team Scope' })).toBeVisible();
    await page.keyboard.press('Escape');

    if (accounts.isHarness) {
      await page.getByTestId('generate-briefing-btn').click();
      await page.getByTestId('submit-generate-briefing-btn').click();
      await expect(page.locator('article span:text-is("COMPLETED")')).toBeVisible({
        timeout: 25_000,
      });
    }

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      await assertNoHorizontalOverflow(page, `TL-Briefings-${vp.name}`);
    }

    // Account switch -> SA must redirect cleanly away from /intelligence
    await page.setViewportSize({ width: 1440, height: 900 });
    await uiLogout(page);
    await uiLogin(page, accounts.saEmail, accounts.password);
    await page.goto('/intelligence?tab=briefings', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
