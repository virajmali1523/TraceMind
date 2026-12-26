import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-14-anomalies',
);
const FIXTURES_PATH = process.env.PLAYWRIGHT_FIXTURES_PATH || '';
const DEFAULT_PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';

interface HarnessFixtures {
  orgId: string;
  teamAlphaId: string;
  teamBetaId: string;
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
} {
  if (FIXTURES_PATH && fs.existsSync(FIXTURES_PATH)) {
    const f = JSON.parse(fs.readFileSync(FIXTURES_PATH, 'utf8')) as HarnessFixtures;
    return {
      isHarness: true,
      password: f.password,
      saEmail: f.users.superAdmin.email,
      oaEmail: f.users.orgAdmin.email,
      tlEmail: f.users.teamLeader.email,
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

async function assertA11yFormHygiene(page: Page, label: string) {
  const counts = await page.evaluate(() => {
    const nativeSelects = document.querySelectorAll('select').length;
    const unlabelledInputs = Array.from(document.querySelectorAll('input, select, textarea')).filter(
      (el) => {
        const id = el.getAttribute('id');
        const hasLabel = id && document.querySelector(`label[for="${id}"]`);
        const aria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
        return !hasLabel && !aria;
      },
    ).length;
    return { nativeSelects, unlabelledInputs };
  });
  expect(counts.nativeSelects, `Native <select> found at ${label}`).toBe(0);
  expect(counts.unlabelledInputs, `Unlabelled input/textarea found at ${label}`).toBe(0);
}

test.describe('Phase 2C.3.14: Anomaly Detection Workspace', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test('1. Enforces Super Admin governance block on Anomaly Detection with zero anomaly API calls', async ({
    page,
  }) => {
    const accounts = getAccounts();
    const blockedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/intelligence/anomal')) {
        blockedUrls.push(req.url());
      }
    });

    await uiLogin(page, accounts.saEmail, accounts.password);
    await page.goto('/intelligence?tab=anomalies', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(blockedUrls).toEqual([]);
  });

  test('2. Exercises KPI overview, charts, filters, detail view, lifecycle confirmation, AI explain/discuss, skeletons, and 6 viewports', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const accounts = getAccounts();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('status of 401') && !txt.includes('status of 403')) {
          consoleErrors.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await uiLogin(page, accounts.oaEmail, accounts.password);

    // Delayed response triggers AnomaliesWorkspaceSkeleton
    let delayedOnce = false;
    await page.route('**/intelligence/anomalies?*', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true;
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue();
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/intelligence?tab=anomalies');
    await expect(
      page.getByLabel('Loading anomaly detection workspace').first(),
    ).toBeVisible({ timeout: 5000 });
    await expect(
      page.getByRole('heading', { name: 'Operational Anomaly Detection' }),
    ).toBeVisible({ timeout: 20_000 });
    await page.unroute('**/intelligence/anomalies?*');

    // Verify 4 KPI cards & charts
    await expect(page.getByText('Total Anomalies').first()).toBeVisible();
    await expect(page.getByText('High Severity').first()).toBeVisible();
    await expect(page.getByText('Open & In Review').first()).toBeVisible();
    await expect(page.getByText('Resolved').first()).toBeVisible();
    await expect(page.getByTestId('anomaly-trend-chart')).toBeVisible();
    await expect(page.getByTestId('anomaly-distribution-chart')).toBeVisible();

    // Switch chart distribution tabs (Type -> Severity -> Status -> Type)
    const distGroup = page.getByRole('group', { name: 'Distribution breakdown mode' });
    await distGroup.getByRole('button', { name: 'Severity' }).click();
    await distGroup.getByRole('button', { name: 'Status' }).click();
    await distGroup.getByRole('button', { name: 'Type' }).click();

    // Verify detail sections (Actual vs Expected, Supporting Evidence, Limitations)
    await expect(page.getByText('Observed Findings & Rule Context (Deterministic)')).toBeVisible();
    await expect(page.getByText('Observed vs Expected / Threshold')).toBeVisible();
    await expect(page.getByText('Supporting Evidence')).toBeVisible();
    await expect(page.getByText('Data Limitations & Responsible Use')).toBeVisible();

    // Verify filter & empty state + reset filters
    await page.getByLabel('Status').click();
    await page.getByRole('option', { name: 'Dismissed' }).click();
    await page.getByLabel('Search anomalies by title, rule, entity, or summary').fill('nonexistent-xyz-999');
    await expect(page.getByText('No operational anomalies match these filters.')).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole('button', { name: 'Reset Filters' }).first().click();
    await expect(page.locator('[data-anomaly-item="true"]').first()).toBeVisible({
      timeout: 10_000,
    });

    // Verify More Filters + inverted date validation
    await page.getByRole('button', { name: /More Filters/i }).click();
    await page.locator('#anomalies-filter-start').fill('2026-12-20');
    await page.locator('#anomalies-filter-end').fill('2026-12-10');
    await expect(page.getByText('From date cannot be after To date.')).toBeVisible();
    await page.getByRole('button', { name: 'Reset Filters' }).first().click();
    await page.getByRole('button', { name: /More Filters/i }).click();

    await assertA11yFormHygiene(page, 'OA-1440');

    // In isolated harness mode, test full mutation lifecycle + AI explain + Discuss handoff
    if (accounts.isHarness) {
      // Explain anomaly (Mock AI on :8010)
      await page.getByTestId('explain-anomaly-btn').click();
      await expect(page.getByText(/Grounded explanation for/i).first()).toBeVisible({
        timeout: 15_000,
      });

      // Lifecycle: Acknowledge -> Start Review -> Resolve (via confirmation modal) -> Reopen (via confirmation modal)
      const ackBtn = page.getByRole('button', { name: 'Acknowledge' });
      if (await ackBtn.isVisible()) {
        await ackBtn.click();
        await expect(page.getByText(/Anomaly moved to Acknowledged/i).first()).toBeVisible({
          timeout: 10_000,
        });
      }

      const startReviewBtn = page.getByRole('button', { name: 'Start Review' });
      if (await startReviewBtn.isVisible()) {
        await startReviewBtn.click();
        await expect(page.getByText(/Anomaly moved to Under Review/i).first()).toBeVisible({
          timeout: 10_000,
        });
      }

      await page.getByRole('button', { name: 'Resolve', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Resolve Anomaly' })).toBeVisible();
      await page
        .locator('#confirm-anomaly-review-notes')
        .fill('Confirmed shift schedule adjustment with team lead.');
      await page.getByTestId('confirm-anomaly-status-btn').click();
      await expect(page.getByRole('dialog', { name: 'Resolve Anomaly' })).toBeHidden({
        timeout: 10_000,
      });
      await expect(page.getByText('Review Audit History')).toBeVisible();

      // Reopen via confirmation modal
      await page.getByRole('button', { name: 'Reopen', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Reopen Anomaly' })).toBeVisible();
      await page
        .locator('#confirm-anomaly-review-notes')
        .fill('Reopening to monitor next week punctuality.');
      await page.getByTestId('confirm-anomaly-status-btn').click();
      await expect(page.getByRole('dialog', { name: 'Reopen Anomaly' })).toBeHidden({
        timeout: 10_000,
      });
    } else {
      // Standalone mode: verify Resolve opens confirmation modal cleanly without mutating DB, then cancel
      const resolveBtn = page.getByRole('button', { name: 'Resolve', exact: true });
      if (await resolveBtn.isVisible()) {
        await resolveBtn.click();
        await expect(page.getByRole('dialog', { name: 'Resolve Anomaly' })).toBeVisible();
        await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
        await expect(page.getByRole('dialog')).toBeHidden();
      }
    }

    // Dismiss any visible toast notifications so screenshots are unobstructed
    const dismissToasts = async () => {
      const toasts = page.locator('[aria-label="Dismiss notification"]');
      const count = await toasts.count();
      for (let i = 0; i < count; i++) {
        const btn = toasts.first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click().catch(() => {});
        }
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
    };

    // 6-viewport overflow & screenshot capture (OA)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await dismissToasts();
      await assertNoHorizontalOverflow(page, `OA-${vp.name}`);
      if (vp.name === '1440' || vp.name === '768' || vp.name === '390') {
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, `after-oa-anomalies-${vp.name}.png`),
          fullPage: true,
        });
      }
    }

    // On 390px, verify mobile List <-> Detail toggle works seamlessly
    const toggleBtn = page.getByTestId('toggle-anomaly-view-btn');
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.click();
    await expect(page.getByTestId('discuss-anomaly-btn')).toBeVisible();
    await dismissToasts();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-oa-anomalies-detail-390.png'),
      fullPage: true,
    });

    // Discuss with AI -> Ask TraceMind handoff (harness mode)
    if (accounts.isHarness) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByTestId('discuss-anomaly-btn').click();
      await expect(page).toHaveURL(/tab=chat&conversationId=/, { timeout: 15_000 });
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. Verifies Team Leader scoped anomaly isolation, read-only rules, and responsive viewports', async ({
    page,
  }) => {
    const accounts = getAccounts();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('status of 401') && !txt.includes('status of 403')) {
          consoleErrors.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await uiLogin(page, accounts.tlEmail, accounts.password);
    await page.goto('/intelligence?tab=anomalies', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'Operational Anomaly Detection' }),
    ).toBeVisible({ timeout: 20_000 });

    // Team Leader scope badge visible; Run Detection hidden; View Rules is read-only
    await expect(page.getByText('Team Leader Scope').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run Detection' })).toHaveCount(0);
    await page.getByRole('button', { name: 'View Rules' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Rule' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    if (accounts.isHarness) {
      await expect(page.getByText('Team Beta')).toHaveCount(0);
    }

    await assertA11yFormHygiene(page, 'TL-1440');

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, `TL-${vp.name}`);
      if (vp.name === '1440' || vp.name === '768' || vp.name === '390') {
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, `after-tl-anomalies-${vp.name}.png`),
          fullPage: true,
        });
      }
    }

    await uiLogout(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
