import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';

interface MinimalAssignmentPrisma {
  assignment: { findMany: (args: unknown) => Promise<Array<{ id: string }>>; deleteMany: (args: unknown) => Promise<unknown> };
  auditLog: { deleteMany: (args: unknown) => Promise<unknown> };
  $disconnect: () => Promise<void>;
}

function getScopedPrisma(): MinimalAssignmentPrisma {
  const apiDir = path.resolve(process.cwd(), '../api');
  const rootEnv = path.resolve(process.cwd(), '../../.env');
  if (fs.existsSync(rootEnv)) {
    for (const line of fs.readFileSync(rootEnv, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq === -1) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!process.env[k]) process.env[k] = v;
    }
  }
  const req = createRequire(path.join(apiDir, 'package.json'));
  const { PrismaClient } = req('@prisma/client') as { PrismaClient: new () => MinimalAssignmentPrisma };
  return new PrismaClient();
}

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-8-assignments',
);

const SUFFIX = `${Date.now().toString().slice(-6)}`;
const TEST_ASN_TITLE = `E2E Disposable Assignment ${SUFFIX}`;
const TEST_ASN_EDITED_TITLE = `${TEST_ASN_TITLE} Updated`;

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

test.describe('Phase 2C.3.8 Assignments Screen Redesign', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test.afterAll(async () => {
    const prisma = getScopedPrisma();
    try {
      const created = await prisma.assignment.findMany({
        where: { title: { in: [TEST_ASN_TITLE, TEST_ASN_EDITED_TITLE] } },
        select: { id: true },
      });
      const ids = created.map((a) => a.id);
      if (ids.length > 0) {
        await prisma.auditLog.deleteMany({ where: { resourceId: { in: ids } } });
        await prisma.assignment.deleteMany({ where: { id: { in: ids } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test('1. Super Admin denied /assignments access with zero assignment API requests', async ({
    page,
  }) => {
    const blockedApiCalls: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/api/v1/assignments') ||
        req.url().includes('/api/v1/analytics/assignments')
      ) {
        blockedApiCalls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, 'viraj@gmail.com');

    await expect(
      page.locator('#sidebar-navigation').getByRole('link', { name: 'Assignments', exact: true }),
    ).toHaveCount(0);

    await page.goto('/assignments', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(blockedApiCalls).toHaveLength(0);
  });

  test('2. Team Leader /assignments scoping, UX-014 removal, drawer inspection & tablet 768px layout', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      let geoCalls = 0;
      (window as unknown as Record<string, unknown>).__tlAsnGeoCalls = () => geoCalls;
      if (navigator.geolocation) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...args) => {
          geoCalls += 1;
          return orig(...args);
        };
      }
    });

    await login(page, 'demo.tl1@gmail.com');
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const [listRes] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/assignments?') &&
          r.request().method() === 'GET' &&
          r.status() === 200,
      ),
      page.goto('/assignments', { waitUntil: 'networkidle' }),
    ]);
    const tlTotal = unwrapPaginatedMetaTotal(await listRes.json());
    expect(tlTotal).toBeGreaterThan(20);

    await expect(page.getByRole('heading', { level: 1, name: 'Field Assignments' })).toBeVisible();
    await expect(page.getByText(/strictly within your led team/i)).toBeVisible();
    await expect(page.locator('table tbody tr').first()).toBeVisible();

    // UX-014: zero inline <select> inside table body rows
    await expect(page.locator('table tbody select')).toHaveCount(0);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-tl-assignments-1440.png'),
      fullPage: false,
    });

    // Team filter shows only led team(s), never Bravo Team
    await page.locator('#assignments-team-filter').click();
    await expect(page.getByRole('option', { name: /Alpha Field Team/i })).toBeVisible();
    await expect(page.getByRole('option', { name: /Bravo Field Team/i })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Open first assignment detail drawer
    await page.locator('table tbody tr').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Dispatch & Accountability')).toBeVisible();
    await expect(page.getByTestId('drawer-edit-assignment')).toBeVisible();
    await page.keyboard.press('Escape');

    // Tablet 768px overflow check
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(tabletOverflow).toBe(false);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-tablet-768.png'),
      fullPage: false,
    });

    const geoCalls = await page.evaluate(
      () => (window as unknown as { __tlAsnGeoCalls: () => number }).__tlAsnGeoCalls(),
    );
    expect(geoCalls).toBe(0);
    expect(pageErrors).toHaveLength(0);
    expect(consoleErrors).toHaveLength(0);
  });

  test('3. Organization Admin full lifecycle, dynamic pagination, filters, create/edit/reassign, status dialog, shimmer, 6 viewports & cache isolation', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    let expectSimulatedOutage = false;
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      let geoCalls = 0;
      (window as unknown as Record<string, unknown>).__oaAsnGeoCalls = () => geoCalls;
      if (navigator.geolocation) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...args) => {
          geoCalls += 1;
          return orig(...args);
        };
      }
    });

    await login(page, 'demo.org@gmail.com');
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !expectSimulatedOutage) {
        consoleErrors.push(msg.text());
      }
    });

    // Capture initial shimmer skeleton
    let delayedOnce = true;
    await page.route('**/api/v1/assignments?*', async (route) => {
      if (delayedOnce) {
        delayedOnce = false;
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue();
    });

    const listPromise = page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/assignments?') &&
        r.request().method() === 'GET' &&
        r.status() === 200,
    );
    await page.goto('/assignments');
    await expect(page.locator('.tm-shimmer').first()).toBeVisible({ timeout: 5_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-shimmer-1440.png'),
      fullPage: false,
    });

    const listRes = await listPromise;
    await page.waitForLoadState('networkidle');
    await page.unroute('**/api/v1/assignments?*');
    const totalAssignments = unwrapPaginatedMetaTotal(await listRes.json());
    expect(totalAssignments).toBeGreaterThan(20);

    await expect(page.getByRole('heading', { level: 1, name: 'Field Assignments' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Assignment workload summary' }).getByText('Active Backlog'),
    ).toBeVisible();
    await expect(page.locator('table tbody select')).toHaveCount(0);

    // Ensure full 6-column table fits inside 1440px without clipping Actions header
    const tableOverflow1440 = await page.evaluate(() => {
      const table = document.querySelector('table');
      const wrap = table?.parentElement;
      return wrap ? wrap.scrollWidth > wrap.clientWidth + 2 : false;
    });
    expect(tableOverflow1440).toBe(false);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-oa-assignments-1440.png'),
      fullPage: false,
    });

    // Dynamic pagination across live database count
    const totalPages = Math.ceil(totalAssignments / 20);
    await expect(
      page.getByText(`Page 1 of ${totalPages} (${totalAssignments.toLocaleString('en-US')} total)`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      page.getByText(`Page 2 of ${totalPages} (${totalAssignments.toLocaleString('en-US')} total)`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(
      page.getByText(`Page 1 of ${totalPages} (${totalAssignments.toLocaleString('en-US')} total)`),
    ).toBeVisible();

    // Filter interactions (Status + Overdue + Clear Filters)
    await page.locator('#assignments-status-filter').click();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/assignments?') &&
          r.url().includes('status=IN_PROGRESS') &&
          r.status() === 200,
      ),
      page.getByRole('option', { name: 'In Progress', exact: true }).click(),
    ]);
    await expect(page.getByTestId('clear-assignment-filters')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-filters-1440.png'),
      fullPage: false,
    });
    await page.getByTestId('clear-assignment-filters').click();
    await page.waitForLoadState('networkidle');

    // Create Assignment modal + validation + searchable customer picker + creation
    await page.getByTestId('new-assignment-button').click();
    await expect(page.getByRole('dialog')).toBeVisible();

    // Invalid empty submit shows client validation without 400
    await page.getByTestId('save-assignment-button').click();
    await expect(page.getByText(/Assignment title is required/i)).toBeVisible();

    await page.locator('#asnTitle').fill(TEST_ASN_TITLE);
    await page.locator('#asnCustomer').click();
    await page.getByRole('option').first().click();
    await page.locator('#asnEmployee').click();
    await page.getByRole('option').nth(1).click();
    await page.locator('#asnPriority').click();
    await page.getByRole('option', { name: /High/i }).first().click();
    await page.locator('#asnDue').fill('2026-12-28');
    await page.locator('#asnDesc').fill('Verify signage and complete buyer walkthrough.');

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-create-modal-1440.png'),
      fullPage: false,
    });

    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/assignments') &&
          r.request().method() === 'POST' &&
          r.status() === 201,
      ),
      page.getByTestId('save-assignment-button').click(),
    ]);
    await page.waitForLoadState('networkidle');

    // Search for the created assignment
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/assignments?') &&
          r.url().includes('search=') &&
          r.status() === 200,
      ),
      page.locator('#assignments-search').fill(TEST_ASN_TITLE),
    ]);
    await expect(page.locator('table tbody')).toContainText(TEST_ASN_TITLE);

    // Open Detail Drawer on created assignment
    await page.locator('table tbody tr').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Verify signage and complete buyer walkthrough.')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-drawer-1440.png'),
      fullPage: false,
    });

    // Edit & Reassign from Detail Drawer
    await page.getByTestId('drawer-edit-assignment').click();
    await page.locator('#asnTitle').fill(TEST_ASN_EDITED_TITLE);
    await page.locator('#asnPriority').click();
    await page.getByRole('option', { name: /Urgent/i }).first().click();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/assignments/') &&
          r.request().method() === 'PATCH' &&
          r.status() === 200,
      ),
      page.getByTestId('save-assignment-button').click(),
    ]);
    await page.waitForLoadState('networkidle');

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/assignments?') && r.status() === 200,
      ),
      page.locator('#assignments-search').fill(TEST_ASN_EDITED_TITLE),
    ]);
    await expect(page.locator('table tbody')).toContainText(TEST_ASN_EDITED_TITLE);
    await expect(page.locator('table tbody')).toContainText('Urgent');

    // Open Status Confirmation Dialog & cancel disposable assignment
    await page.locator('table tbody tr').first().getByRole('button', { name: /Update status/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator('#assignment-status-select').click();
    await page.getByRole('option', { name: /Cancelled/i }).first().click();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-status-dialog-1440.png'),
      fullPage: false,
    });

    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/status') &&
          r.request().method() === 'PATCH' &&
          r.status() === 200,
      ),
      page.getByTestId('confirm-status-update-button').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('table tbody')).toContainText('Cancelled');

    // Empty state check with impossible query + recovery
    await page.locator('#assignments-search').fill('zzznonexistentassignment9999');
    await expect(page.getByText('No matching assignments')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-empty-1440.png'),
      fullPage: false,
    });
    await page.getByTestId('clear-assignment-filters').click();
    await page.waitForLoadState('networkidle');

    // Dismiss lingering toast alerts before mobile viewport screenshot
    const dismissButtons = page.locator('[aria-label="Dismiss notification"]');
    const dismissCount = await dismissButtons.count();
    for (let i = dismissCount - 1; i >= 0; i -= 1) {
      await dismissButtons.nth(i).click();
    }

    // Collapsed sidebar + 6 viewport widths (1920..390)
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
      expect(overflow, `/assignments overflow at ${vp.width}px`).toBe(false);
    }
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-mobile-390.png'),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    // Error state check + Retry recovery
    expectSimulatedOutage = true;
    await page.route('**/api/v1/assignments?*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Simulated assignments outage' },
        }),
      }),
    );
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText('Simulated assignments outage')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-assignments-error-1440.png'),
      fullPage: false,
    });
    await page.unroute('**/api/v1/assignments?*');
    expectSimulatedOutage = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Field Assignments' })).toBeVisible();

    const geoCalls = await page.evaluate(
      () => (window as unknown as { __oaAsnGeoCalls: () => number }).__oaAsnGeoCalls(),
    );
    expect(geoCalls).toBe(0);
    expect(pageErrors).toHaveLength(0);
    expect(consoleErrors).toHaveLength(0);

    // Account switch cache isolation -> SA cannot view /assignments
    await logout(page);
    await login(page, 'viraj@gmail.com');
    await page.goto('/assignments', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
