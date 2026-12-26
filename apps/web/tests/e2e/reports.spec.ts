import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-16-reports',
);
const FIXTURES_PATH = process.env.PLAYWRIGHT_FIXTURES_PATH || '';
const DEFAULT_PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';

interface HarnessFixtures {
  orgId: string;
  teamAlphaId: string;
  teamBetaId: string;
  failedTeamAlphaReportId?: string;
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
  oaEmail: string;
  tlEmail: string;
  failedReportId?: string;
} {
  if (FIXTURES_PATH && fs.existsSync(FIXTURES_PATH)) {
    const f = JSON.parse(fs.readFileSync(FIXTURES_PATH, 'utf8')) as HarnessFixtures;
    return {
      isHarness: true,
      password: f.password,
      oaEmail: f.users.orgAdmin.email,
      tlEmail: f.users.teamLeader.email,
      failedReportId: f.failedTeamAlphaReportId,
    };
  }
  return {
    isHarness: false,
    password: DEFAULT_PASSWORD,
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
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dims.scrollWidth, `${label} overflow`).toBeLessThanOrEqual(dims.clientWidth);
}

test.describe('Phase 2C.3.16 — AI Reports Workspace E2E', () => {
  test('Organization Admin workspace, UX-006 direct downloads, filters, retry/delete lifecycle, Discuss with AI, and 6-viewport responsive check', async ({
    page,
  }) => {
    const accounts = getAccounts();
    const afterDir = path.join(ARTIFACT_DIR, 'after');
    fs.mkdirSync(afterDir, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await uiLogin(page, accounts.oaEmail, accounts.password);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/intelligence?tab=reports', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'AI Operational Reports & Exports' })).toBeVisible();
    // Zero native <select> elements
    expect(await page.locator('select').count()).toBe(0);

    // KPI overview strip visible
    await expect(page.getByText('Total Reports')).toBeVisible();
    await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible();

    // Generate a fresh report in harness mode OR verify seeded report in standalone mode
    if (accounts.isHarness) {
      await page.getByRole('button', { name: 'Generate Report' }).click();
      await expect(page.locator('span:text-is("COMPLETED")').first()).toBeVisible({
        timeout: 25_000,
      });
    } else {
      await expect(page.locator('span:text-is("COMPLETED")').first()).toBeVisible({
        timeout: 15_000,
      });
    }

    // Verify UX-006: clicking PDF download does NOT call POST /intelligence/reports/:id/export when PDF already exists
    let exportCallsDuringPdfDownload = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/intelligence/reports/') && req.url().endsWith('/export')) {
        exportCallsDuringPdfDownload += 1;
      }
    });

    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PDF report' }).click(),
    ]);
    const pdfPath = await pdfDownload.path();
    expect(pdfPath).toBeTruthy();
    const pdfBuf = fs.readFileSync(pdfPath!);
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(exportCallsDuringPdfDownload).toBe(0);

    // Filter + Reset empty filtered state
    await page.getByTestId('report-search-input').fill('__nonexistent_report_query_xyz__');
    await expect(page.getByText('No reports match current filters')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('reset-report-filters-btn').click();
    await expect(page.locator('span:text-is("COMPLETED")').first()).toBeVisible({ timeout: 10_000 });

    // Schedules modal uses shared <Select /> without native <select>
    await page.getByTestId('open-report-schedules-btn').click();
    await expect(page.getByRole('heading', { name: 'Recurring Report Schedules' })).toBeVisible();
    expect(await page.locator('select').count()).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Recurring Report Schedules' })).not.toBeVisible();

    if (accounts.isHarness) {
      // Export XLSX + verify PK zip header & CSV formula-safe download
      for (const fmt of ['XLSX', 'CSV'] as const) {
        const [dl] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: `Download ${fmt} report` }).click(),
        ]);
        const dlPath = await dl.path();
        const buf = fs.readFileSync(dlPath!);
        expect(buf.byteLength).toBeGreaterThan(50);
        if (fmt === 'XLSX') {
          expect(buf.subarray(0, 2).toString('ascii')).toBe('PK');
        } else {
          expect(buf.toString('utf8')).toContain('Report Title');
        }
      }

      // Discuss with AI context handoff
      await page.getByTestId('discuss-report-btn').click();
      await expect(page).toHaveURL(/tab=chat&conversationId=/);
      await page.goto('/intelligence?tab=reports', { waitUntil: 'networkidle' });

      // Retry FAILED seeded harness report and verify completion
      if (accounts.failedReportId) {
        const failedItem = page.getByTestId(`report-list-item-${accounts.failedReportId}`);
        await failedItem.click();
        await expect(page.getByTestId('retry-report-btn')).toBeVisible();
        await page.getByTestId('retry-report-btn').click();
        await expect(page.locator('span:text-is("COMPLETED")').first()).toBeVisible({
          timeout: 25_000,
        });

        // Delete confirmation dialog flow
        await page.getByTestId('delete-report-btn').click();
        await expect(page.getByRole('heading', { name: 'Delete Intelligence Report' })).toBeVisible();
        await page.getByTestId('confirm-delete-report-btn').click();
        await expect(failedItem).not.toBeVisible({ timeout: 10_000 });
      }
    }

    // Multi-viewport layout checks & After screenshots (OA)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, `OA reports ${vp.name}px`);
      if (vp.width < 1280) {
        await expect(page.getByTestId('toggle-report-view-btn')).toBeVisible();
      }
      if (['1440', '768', '390'].includes(vp.name)) {
        await page.screenshot({
          path: path.join(afterDir, `after-oa-reports-${vp.name}.png`),
          fullPage: true,
        });
      }
    }

    expect(errors).toEqual([]);
  });

  test('Team Leader scoped reports, <xl single-pane navigation, empty or team-only list, and screenshots', async ({
    page,
  }) => {
    const accounts = getAccounts();
    const afterDir = path.join(ARTIFACT_DIR, 'after');
    fs.mkdirSync(afterDir, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await uiLogin(page, accounts.tlEmail, accounts.password);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/intelligence?tab=reports', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'AI Operational Reports & Exports' })).toBeVisible();
    await expect(page.getByText('Team Scope').first()).toBeVisible();
    expect(await page.locator('select').count()).toBe(0);

    // Team Leader should never see Organization-wide reports created by Org Admin
    if (accounts.isHarness) {
      await expect(page.getByText('Organization-Wide')).toHaveCount(0);
      await expect(
        page.getByText(/Executive Performance Report — \[E2E_TMP\] Browser Realty/),
      ).toHaveCount(0);
      // Team Leader can generate a team-scoped report directly
      await page.getByRole('button', { name: 'Generate Report' }).click();
      await expect(page.locator('span:text-is("COMPLETED")').first()).toBeVisible({
        timeout: 25_000,
      });
    }

    for (const vp of [
      { name: '1440', width: 1440, height: 900 },
      { name: '768', width: 768, height: 1024 },
      { name: '390', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, `TL reports ${vp.name}px`);
      await page.screenshot({
        path: path.join(afterDir, `after-tl-reports-${vp.name}.png`),
        fullPage: true,
      });
    }

    // Mobile list/detail toggle verification at 390px when items exist
    await page.setViewportSize({ width: 390, height: 844 });
    const toggleBtn = page.getByTestId('toggle-report-view-btn');
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.click();
    await assertNoHorizontalOverflow(page, 'TL reports 390px toggled');

    await uiLogout(page);
    expect(errors).toEqual([]);
  });
});
