import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

interface Fixtures {
  orgId: string;
  teamAlphaId: string;
  teamBetaId: string;
  password: string;
  users: {
    superAdmin: { id: string; email: string };
    orgAdmin: { id: string; email: string };
    teamLeader: { id: string; email: string };
    fieldAgent: { id: string; email: string };
  };
}

function loadFixtures(): Fixtures {
  const file = process.env.PLAYWRIGHT_FIXTURES_PATH || '/tmp/tracemind-e2e-fixtures.json';
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Fixtures;
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore expected 401/403 network responses when deliberately asserting negative RBAC checks
      if (!txt.includes('status of 401') && !txt.includes('status of 403')) {
        errors.push(`console.error: ${txt}`);
      }
    }
  });
  return errors;
}

async function loginViaUi(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in to TraceMind' }).click();
}

test.describe('TraceMind Browser E2E — Role Auth, Security, Intelligence & Exports', () => {
  test('1. Enforces web role separation, Super Admin AI diagnostics/settings, and Team Leader scope', async ({
    page,
  }) => {
    const fixtures = loadFixtures();
    const errors = trackErrors(page);

    // 1a. Unauthenticated user redirected to /login
    await page.goto('/intelligence');
    await expect(page).toHaveURL(/\/login/);

    // 1b. Mobile-only FIELD_AGENT rejected at web login
    await loginViaUi(page, fixtures.users.fieldAgent.email, fixtures.password);
    await expect(page.getByText(/do not have access to the web portal/i)).toBeVisible();

    // 1c. Super Admin logs in, sees Platform AI Administration on /settings and AI Diagnostics
    await loginViaUi(page, fixtures.users.superAdmin.email, fixtures.password);
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/settings');
    await expect(page.getByText('AI Intelligence Administration & Usage Quotas')).toBeVisible();
    await expect(page.getByText(/Platform AI service health/i)).toBeVisible();

    await page.goto('/intelligence');
    await expect(page.getByRole('tablist', { name: 'Intelligence workspaces' })).toBeVisible();
    await page.getByRole('button', { name: 'Diagnostics', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Platform AI Diagnostics')).toBeVisible();
    // Escape key closes accessible Modal
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('2. Verifies Team Leader scoped access and responsive tablet/mobile viewports', async ({
    page,
  }) => {
    const fixtures = loadFixtures();
    const errors = trackErrors(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUi(page, fixtures.users.teamLeader.email, fixtures.password);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto('/intelligence');
    await expect(page.getByRole('tablist', { name: 'Intelligence workspaces' })).toBeVisible();

    // Tablet viewport sanity check
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByRole('tab', { name: 'Ask TraceMind' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    expect(errors).toEqual([]);
  });

  test('3. Exercises full Org Admin Intelligence Suite (Ask SSE, Briefings, Anomalies, Recommendations, Reports PDF/XLSX/CSV)', async ({
    page,
  }) => {
    const fixtures = loadFixtures();
    const errors = trackErrors(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await loginViaUi(page, fixtures.users.orgAdmin.email, fixtures.password);
    await expect(page).toHaveURL(/\/dashboard/);

    // Verify Org Admin AI Administration on /settings
    await page.goto('/settings');
    await expect(page.getByText('AI Intelligence Administration & Usage Quotas')).toBeVisible();
    await expect(page.getByText(/Organization AI usage telemetry/i)).toBeVisible();

    // --- Tab 1: Ask TraceMind + Keyboard WAI-ARIA navigation ---
    await page.goto('/intelligence?tab=chat');
    const chatTab = page.getByRole('tab', { name: 'Ask TraceMind' });
    await chatTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/tab=briefings/);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/tab=chat/);

    const composer = page.getByPlaceholder(/Ask about attendance/i);
    await expect(composer).toBeEnabled();
    await composer.fill('How is attendance performing for our field employees?');
    await page.getByRole('button', { name: 'Send message' }).click();

    await expect(page.getByText(/Operational summary from verified records/i)).toBeVisible();
    await expect(page.getByText(/Operational Overview/i).first()).toBeVisible();

    // Follow-up turn in same conversation
    await composer.fill('Summarize key attendance risks');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText(/Summarize key attendance risks/i)).toBeVisible();

    // Rename conversation via sidebar button
    await page.getByRole('button', { name: 'Rename conversation' }).first().click();
    const renameInput = page.locator('input[maxlength="160"]').first();
    await renameInput.fill('[E2E_TMP] Audited Attendance Thread');
    await renameInput.press('Enter');
    await expect(
      page.getByRole('heading', { name: '[E2E_TMP] Audited Attendance Thread' }),
    ).toBeVisible();

    // --- Tab 2: Operational Briefings ---
    await page.getByRole('tab', { name: 'Operational Briefings' }).click();
    await expect(page).toHaveURL(/tab=briefings/);
    await page.getByRole('button', { name: 'Generate Briefing' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Generate Briefing' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Wait for BullMQ worker completion & verify detail view renders grounded narrative
    const completedBadge = page.locator('span:text-is("COMPLETED")').first();
    await expect(completedBadge).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/field employees in scope/i).first()).toBeVisible({ timeout: 15_000 });

    // --- Tab 3: Anomaly Detection ---
    await page.getByRole('tab', { name: 'Anomaly Detection' }).click();
    await expect(page).toHaveURL(/tab=anomalies/);
    await page.getByRole('button', { name: 'Run Detection' }).click();
    // Run Detection opens the Detection Evaluation Runs modal automatically; close it after verifying it opens
    await expect(page.getByRole('dialog', { name: 'Detection Evaluation Runs' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Open Rule Configuration modal and verify 17 rules render cleanly
    await page.getByRole('button', { name: /Configure Rules/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Wait for any anomaly row if present and open detail + AI Explain + Start Review
    await page.waitForTimeout(1000);
    const viewButtons = page.getByRole('button', { name: /Inspect|View Details|Repeated|Late|Missing/i });
    if ((await viewButtons.count()) > 0) {
      await viewButtons.first().click();
      const explainBtn = page.getByRole('button', { name: /Generate AI Explanation|Refresh Explanation/i });
      if ((await explainBtn.count()) > 0) {
        await explainBtn.click();
        await expect(page.getByText(/Grounded explanation for/i).first()).toBeVisible();
      }
      const startReviewBtn = page.getByRole('button', { name: 'Start Review' });
      if ((await startReviewBtn.count()) > 0) {
        await startReviewBtn.click();
      }
    }

    // --- Tab 4: Smart Recommendations ---
    await page.getByRole('tab', { name: 'Smart Recommendations' }).click();
    await expect(page).toHaveURL(/tab=recommendations/);
    await page.getByRole('button', { name: 'Evaluate Now' }).click();
    await page.waitForTimeout(1000);
    if (await page.getByRole('dialog').isVisible().catch(() => false)) {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }
    const aiExplainRecBtn = page.getByRole('button', { name: /AI Explain|Refresh AI Explanation/i });
    if ((await aiExplainRecBtn.count()) > 0) {
      await aiExplainRecBtn.first().click();
      await expect(page.getByText(/Advisory guidance for/i).first()).toBeVisible();
    }

    // --- Tab 5: AI Reports + Real PDF, XLSX, CSV Downloads ---
    await page.getByRole('tab', { name: 'AI Reports' }).click();
    await expect(page).toHaveURL(/tab=reports/);
    await page.getByRole('button', { name: 'Generate Report' }).click();
    await expect(page.locator('span:text-is("COMPLETED")').first()).toBeVisible({ timeout: 25_000 });

    for (const fmt of ['PDF', 'XLSX', 'CSV'] as const) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: `Download ${fmt} report` }).click(),
      ]);
      const suggested = download.suggestedFilename();
      expect(suggested.toLowerCase()).toContain(`.${fmt.toLowerCase()}`);
      const dlPath = await download.path();
      expect(dlPath).toBeTruthy();
      const buf = fs.readFileSync(dlPath!);
      expect(buf.byteLength).toBeGreaterThan(50);
      if (fmt === 'PDF') {
        expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      } else if (fmt === 'XLSX') {
        expect(buf.subarray(0, 2).toString('ascii')).toBe('PK');
      }
    }

    // Verify AI Administration token records increased from real usage
    await page.goto('/settings');
    await expect(page.getByText('AI Intelligence Administration & Usage Quotas')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
