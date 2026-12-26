import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-15-recommendations',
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

test.describe('Phase 2C.3.15: Smart Recommendations Workspace', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test('1. Enforces Super Admin block on Smart Recommendations with zero API calls', async ({
    page,
  }) => {
    const accounts = getAccounts();
    const blockedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/intelligence/recommend')) {
        blockedUrls.push(req.url());
      }
    });

    await uiLogin(page, accounts.saEmail, accounts.password);
    await page.goto('/intelligence?tab=recommendations', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(blockedUrls).toEqual([]);
  });

  test('2. Exercises KPIs, charts, filters, evidence, linked anomaly navigation, lifecycle modal, AI explain/discuss, skeletons, and 6 viewports', async ({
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

    // Delayed response triggers SmartRecommendationsWorkspaceSkeleton
    let delayedOnce = false;
    await page.route('**/intelligence/recommendations?*', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true;
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue().catch(() => {});
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/intelligence?tab=recommendations');
    await expect(
      page.getByLabel('Loading smart recommendations workspace').first(),
    ).toBeVisible({ timeout: 5000 });
    await expect(
      page.getByRole('heading', { name: 'Smart Operational Recommendations' }),
    ).toBeVisible({ timeout: 20_000 });
    await page.unrouteAll({ behavior: 'wait' });

    // Verify 4 KPI cards & charts
    await expect(page.getByText('Total Recommendations').first()).toBeVisible();
    await expect(page.getByText('High Priority Open').first()).toBeVisible();
    await expect(page.getByText('Pending & Actionable').first()).toBeVisible();
    await expect(page.getByText('Implemented').first()).toBeVisible();
    await expect(page.getByTestId('recommendation-trend-chart')).toBeVisible();
    await expect(page.getByTestId('recommendation-distribution-chart')).toBeVisible();

    // Verify Distribution chart breakdown buttons
    const distGroup = page.getByRole('group', { name: 'Recommendation distribution breakdown mode' });
    await distGroup.getByRole('button', { name: 'Priority' }).click();
    await distGroup.getByRole('button', { name: 'Status' }).click();
    await distGroup.getByRole('button', { name: 'Source' }).click();
    await distGroup.getByRole('button', { name: 'Category' }).click();

    // Verify structured detail sections
    await expect(page.getByText('Why This Recommendation Was Generated (Deterministic)')).toBeVisible();
    await expect(page.getByText('Observed vs Expected / Threshold')).toBeVisible();
    await expect(page.getByText('Supporting Operational Evidence')).toBeVisible();
    await expect(page.getByText('Data Limitations & Advisory Scope')).toBeVisible();
    await expect(page.getByText('Recommended Corrective Action')).toBeVisible();
    await expect(page.getByText('Implementation & Outcome Evaluation Status')).toBeVisible();

    // Verify modals: View Rules & Evaluation Runs
    await page.getByRole('button', { name: 'View Rules' }).click();
    await expect(page.getByRole('dialog', { name: 'Deterministic Recommendation Rules' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.getByRole('button', { name: 'Evaluation Runs' }).click();
    await expect(page.getByRole('dialog', { name: 'Recommendation Generation Runs' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Verify search empty state + reset filters
    await page
      .getByLabel('Search recommendations by title, rule, entity, or summary')
      .fill('nonexistent-rec-xyz-999');
    await expect(page.getByText('No recommendations match these filters.')).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole('button', { name: 'Reset Filters' }).first().click();
    await expect(page.locator('[data-recommendation-item="true"]').first()).toBeVisible({
      timeout: 10_000,
    });

    // Verify More Filters + Generation Source + inverted date validation
    await page.getByRole('button', { name: /More Filters/i }).click();
    await page.locator('#recommendations-filter-start').fill('2026-12-20');
    await page.locator('#recommendations-filter-end').fill('2026-12-10');
    await expect(page.getByText('From date cannot be after To date.').first()).toBeVisible();
    await page.getByRole('button', { name: 'Reset Filters' }).first().click();
    await page.getByRole('button', { name: /Fewer Filters/i }).click();

    await assertA11yFormHygiene(page, 'OA-1440');

    // Harness-only: test related anomaly navigation, AI explain, full lifecycle transitions & Discuss with AI
    if (accounts.isHarness) {
      // Ensure anomaly-linked recommendation is selected
      const alphaCard = page.locator('[data-recommendation-item="true"]', {
        hasText: 'Review Repeated Late Attendance',
      });
      if ((await alphaCard.count()) > 0) {
        await alphaCard.first().click();
      }
      await expect(page.getByTestId('inspect-related-anomaly-link')).toBeVisible();

      // Explain recommendation via Mock AI (:8010)
      await page.getByTestId('explain-recommendation-btn').click();
      await expect(page.getByText(/Advisory guidance for/i).first()).toBeVisible({
        timeout: 15_000,
      });

      // Acknowledge -> Start Review -> Confirm Implemented modal -> Reopen modal
      const ackBtn = page.getByRole('button', { name: 'Acknowledge' });
      if (await ackBtn.isVisible()) {
        await ackBtn.click();
        await expect(page.getByText(/Recommendation moved to Acknowledged/i).first()).toBeVisible({
          timeout: 10_000,
        });
      }

      const startBtn = page.getByRole('button', { name: 'Start Review' });
      if (await startBtn.isVisible()) {
        await startBtn.click();
        await expect(page.getByText(/Recommendation moved to In Progress/i).first()).toBeVisible({
          timeout: 10_000,
        });
      }

      await page.getByRole('button', { name: 'Confirm Implemented' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Confirm Recommendation Implemented' }),
      ).toBeVisible();
      await page
        .locator('#confirm-recommendation-review-notes')
        .fill('Adjusted early shift travel buffer with team leader.');
      await page.getByTestId('confirm-recommendation-status-btn').click();
      await expect(
        page.getByRole('dialog', { name: 'Confirm Recommendation Implemented' }),
      ).toBeHidden({ timeout: 10_000 });
      await expect(page.getByText('Lifecycle Audit History')).toBeVisible();

      await page.getByRole('button', { name: 'Reopen', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Reopen Recommendation' })).toBeVisible();
      await page
        .locator('#confirm-recommendation-review-notes')
        .fill('Reopening to monitor attendance compliance.');
      await page.getByTestId('confirm-recommendation-status-btn').click();
      await expect(page.getByRole('dialog', { name: 'Reopen Recommendation' })).toBeHidden({
        timeout: 10_000,
      });
    } else {
      // Standalone mode (AI_ENABLED=false): verify Confirm Implemented modal cancels cleanly without DB mutation
      const implBtn = page.getByRole('button', { name: 'Confirm Implemented' });
      if (await implBtn.isVisible()) {
        await implBtn.click();
        await expect(
          page.getByRole('dialog', { name: 'Confirm Recommendation Implemented' }),
        ).toBeVisible();
        await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
        await expect(page.getByRole('dialog')).toBeHidden();
      }
    }

    const dismissToasts = async () => {
      const toasts = page.locator('[aria-label="Dismiss notification"]');
      const count = await toasts.count();
      for (let i = 0; i < count; i += 1) {
        const btn = toasts.first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click().catch(() => {});
        }
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
    };

    // Ensure mobile pane starts on 'list' before capturing list-pane screenshots
    await page.setViewportSize({ width: 390, height: 844 });
    const backToListBtn = page.getByRole('button', { name: /Recommendation List/i });
    if (await backToListBtn.isVisible().catch(() => false)) {
      await backToListBtn.click();
    }

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await dismissToasts();
      await assertNoHorizontalOverflow(page, `OA-${vp.name}`);
      if (vp.name === '1440' || vp.name === '768' || vp.name === '390') {
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, `after-oa-recommendations-${vp.name}.png`),
          fullPage: true,
        });
      }
    }

    // Mobile list -> detail toggle
    const toggleBtn = page.getByTestId('toggle-recommendation-view-btn');
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.click();
    await expect(page.getByTestId('discuss-recommendation-btn')).toBeVisible();
    await dismissToasts();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-oa-recommendations-detail-390.png'),
      fullPage: true,
    });

    if (accounts.isHarness) {
      await page.setViewportSize({ width: 1440, height: 900 });
      // Related anomaly deep navigation
      const anomalyLink = page.getByTestId('inspect-related-anomaly-link');
      if (await anomalyLink.isVisible()) {
        await anomalyLink.click();
        await expect(page).toHaveURL(/tab=anomalies&anomalyId=/, { timeout: 15_000 });
        await page.getByRole('tab', { name: 'Smart Recommendations' }).click();
        await expect(page.getByTestId('discuss-recommendation-btn')).toBeVisible({
          timeout: 15_000,
        });
      }

      // Discuss with AI handoff
      await page.getByTestId('discuss-recommendation-btn').click();
      await expect(page).toHaveURL(/tab=chat&conversationId=/, { timeout: 15_000 });
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. Verifies Team Leader scoped recommendation isolation and responsive viewports', async ({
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
    await page.goto('/intelligence?tab=recommendations', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'Smart Operational Recommendations' }),
    ).toBeVisible({ timeout: 20_000 });

    await expect(page.getByText('Team Leader Scope').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Evaluate Now' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'View Rules' })).toBeVisible();

    if (accounts.isHarness) {
      await expect(page.getByText('Team Beta')).toHaveCount(0);
    }

    await assertA11yFormHygiene(page, 'TL-1440');

    // Ensure mobile pane starts on 'list' before capturing list-pane screenshots
    await page.setViewportSize({ width: 390, height: 844 });
    const backToListBtn = page.getByRole('button', { name: /Recommendation List/i });
    if (await backToListBtn.isVisible().catch(() => false)) {
      await backToListBtn.click();
    }

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, `TL-${vp.name}`);
      if (vp.name === '1440' || vp.name === '768' || vp.name === '390') {
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, `after-tl-recommendations-${vp.name}.png`),
          fullPage: true,
        });
      }
    }

    await uiLogout(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
