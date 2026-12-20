import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';

interface MinimalCustomerPrisma {
  customer: { findMany: (args: unknown) => Promise<Array<{ id: string }>>; deleteMany: (args: unknown) => Promise<unknown> };
  auditLog: { deleteMany: (args: unknown) => Promise<unknown> };
  $disconnect: () => Promise<void>;
}

function getScopedPrisma(): MinimalCustomerPrisma {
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
  const { PrismaClient } = req('@prisma/client') as { PrismaClient: new () => MinimalCustomerPrisma };
  return new PrismaClient();
}

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-7-customers',
);

const SUFFIX = `${Date.now().toString().slice(-6)}`;
const TEST_CUST_NAME = `E2E Disposable Site ${SUFFIX}`;
const TEST_CUST_EMAIL = `e2e.cust.${SUFFIX}@synthetic.tracemind.local`;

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

test.describe('Phase 2C.3.7 Customers Screen Redesign', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test.afterAll(async () => {
    const prisma = getScopedPrisma();
    try {
      const created = await prisma.customer.findMany({
        where: { email: TEST_CUST_EMAIL },
        select: { id: true },
      });
      const ids = created.map((c) => c.id);
      if (ids.length > 0) {
        await prisma.auditLog.deleteMany({ where: { resourceId: { in: ids } } });
        await prisma.customer.deleteMany({ where: { id: { in: ids } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test('1. Super Admin denied /customers access with zero customer API requests', async ({
    page,
  }) => {
    const customerApiCalls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/customers') || req.url().includes('/api/v1/analytics/customers')) {
        customerApiCalls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, 'viraj@gmail.com');

    await expect(
      page.locator('#sidebar-navigation').getByRole('link', { name: 'Customers', exact: true }),
    ).toHaveCount(0);

    await page.goto('/customers', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(customerApiCalls).toHaveLength(0);
  });

  test('2. Team Leader /customers visibility, write permissions without archive, missing-location drawer & tablet 768px layout', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      let geoCalls = 0;
      (window as unknown as Record<string, unknown>).__custGeoCalls = () => geoCalls;
      if (navigator.geolocation) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...args) => {
          geoCalls += 1;
          return orig(...args);
        };
      }
    });

    await login(page, 'demo.tl1@gmail.com');
    await page.goto('/customers', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { level: 1, name: 'Customers' })).toBeVisible();
    await expect(page.getByTestId('add-customer-button')).toBeVisible();
    await expect(page.locator('[data-testid^="archive-customer-"]')).toHaveCount(0);
    await expect(page.locator('table tbody tr').first()).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-tl-customers-1440.png'),
      fullPage: false,
    });

    // Open first customer detail drawer -> verifies missing-location state gracefully
    await page.locator('table tbody tr').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByTestId('drawer-edit-customer')).toBeVisible();
    await expect(page.getByTestId('drawer-archive-customer')).toHaveCount(0);
    await expect(page.getByTestId('customer-missing-location-state')).toBeVisible();
    await page.keyboard.press('Escape');

    // Tablet 768px overflow check
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(tabletOverflow).toBe(false);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-tablet-768.png'),
      fullPage: false,
    });

    const geoCalls = await page.evaluate(
      () => (window as unknown as { __custGeoCalls: () => number }).__custGeoCalls(),
    );
    expect(geoCalls).toBe(0);
  });

  test('3. Organization Admin full lifecycle, dynamic pagination, filters, valid/missing location, unsaved guard, archive confirmation, shimmer, 6 viewports & cache isolation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      let geoCalls = 0;
      (window as unknown as Record<string, unknown>).__oaCustGeoCalls = () => geoCalls;
      if (navigator.geolocation) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...args) => {
          geoCalls += 1;
          return orig(...args);
        };
      }
    });

    await login(page, 'demo.org@gmail.com');

    // Capture initial shimmer skeleton cleanly before /customers resolves
    let delayedOnce = true;
    await page.route('**/api/v1/customers?*', async (route) => {
      if (delayedOnce) {
        delayedOnce = false;
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue();
    });

    const listPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/customers?') && r.request().method() === 'GET' && r.status() === 200,
    );
    await page.goto('/customers');
    await expect(page.locator('.tm-shimmer').first()).toBeVisible({ timeout: 5_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-shimmer-1440.png'),
      fullPage: false,
    });

    const listRes = await listPromise;
    await page.waitForLoadState('networkidle');
    await page.unroute('**/api/v1/customers?*');
    const totalCustomers = unwrapPaginatedMetaTotal(await listRes.json());
    expect(totalCustomers).toBeGreaterThan(20);

    await expect(page.getByRole('heading', { level: 1, name: 'Customers' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Customer operational summary' }).getByText('Active Customers'),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-oa-customers-1440.png'),
      fullPage: false,
    });

    // Dynamic pagination check across live customer total
    const totalPages = Math.ceil(totalCustomers / 20);
    await expect(
      page.getByText(`Page 1 of ${totalPages} (${totalCustomers.toLocaleString('en-US')} total)`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      page.getByText(`Page 2 of ${totalPages} (${totalCustomers.toLocaleString('en-US')} total)`),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(
      page.getByText(`Page 1 of ${totalPages} (${totalCustomers.toLocaleString('en-US')} total)`),
    ).toBeVisible();

    // Sort filter
    await page.locator('#customers-sort').click();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/customers?') &&
          r.url().includes('sortOrder=asc') &&
          r.status() === 200,
      ),
      page.getByRole('option', { name: 'Created: Oldest first' }).click(),
    ]);
    await expect(page.getByRole('button', { name: 'Clear Filters' })).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-filters-1440.png'),
      fullPage: false,
    });

    // Missing-location detail drawer on existing customer
    const [searchRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/customers?') && r.url().includes('search=Norwalk'),
      ),
      page.locator('#customers-search').fill('Norwalk'),
    ]);
    const norwalkTotal = unwrapPaginatedMetaTotal(await searchRes.json());
    expect(norwalkTotal).toBeGreaterThanOrEqual(1);
    await expect(page.locator('table tbody')).toContainText('Norwalk SoNo Square');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-search-1440.png'),
      fullPage: false,
    });

    await page.locator('table tbody tr').first().click();
    await expect(page.getByTestId('customer-missing-location-state')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-missing-location-1440.png'),
      fullPage: false,
    });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Clear Filters' }).click();

    // Create Customer validation + valid disposable customer creation with coordinates
    await page.getByTestId('add-customer-button').click();
    await page.getByTestId('submit-customer-form').click();
    await expect(page.getByText(/Customer or site name is required/i)).toBeVisible();

    await page.locator('#cust-name').fill(TEST_CUST_NAME);
    await page.locator('#cust-company').fill('E2E Realty Holdings');
    await page.locator('#cust-email').fill(TEST_CUST_EMAIL);
    await page.locator('#cust-phone').fill('+1 555 019 9000');
    await page.locator('#cust-address').fill('450 Pine Street');
    await page.locator('#cust-city').fill('Stamford');
    await page.locator('#cust-state').fill('CT');
    await page.locator('#cust-postal').fill('06901');
    await page.locator('#cust-country').fill('USA');
    await page.locator('#cust-lat').fill('41.0534');
    await page.getByTestId('submit-customer-form').click();
    await expect(
      page.getByText(/Provide both latitude and longitude together/i).first(),
    ).toBeVisible();

    await page.locator('#cust-lng').fill('-73.5387');
    await page.locator('#cust-radius').fill('180');
    await page.locator('#cust-notes').fill('Gate code not required; front desk check-in.');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-create-form-1440.png'),
      fullPage: false,
    });

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/customers') && r.request().method() === 'POST' && r.status() === 201,
      ),
      page.getByTestId('submit-customer-form').click(),
    ]);
    await page.waitForLoadState('networkidle');

    // Find newly created disposable customer and inspect valid location detail drawer
    await page.locator('#customers-search').fill(TEST_CUST_NAME);
    await expect(page.locator('table tbody')).toContainText(TEST_CUST_NAME, { timeout: 10_000 });
    await page.getByRole('button', { name: `Inspect ${TEST_CUST_NAME}` }).click();
    await expect(page.getByRole('dialog')).toContainText('41.05340, -73.53870');
    await expect(page.getByRole('dialog')).toContainText('Location Configured');
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-detail-valid-location-1440.png'),
      fullPage: false,
    });

    // Edit Customer (unsaved guard + coordinate preservation)
    await page.getByTestId('drawer-edit-customer').click();
    await expect(page.locator('#cust-lat')).toHaveValue('41.0534');
    await expect(page.locator('#cust-lng')).toHaveValue('-73.5387');
    await page.locator('#cust-company').fill('E2E Updated Holdings');
    await expect(page.locator('#cust-company')).toHaveValue('E2E Updated Holdings');
    await expect(page.getByText('Unsaved changes')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByText('Discard unsaved customer changes?')).toBeVisible();
    await page.getByRole('button', { name: 'Keep Editing' }).click();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-edit-form-1440.png'),
      fullPage: false,
    });

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/customers/') && r.request().method() === 'PATCH' && r.status() === 200,
      ),
      page.getByTestId('submit-customer-form').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('table tbody')).toContainText('E2E Updated Holdings');

    // Archive Customer Confirmation Dialog
    await page.getByRole('button', { name: `Archive ${TEST_CUST_NAME}` }).click();
    await expect(page.getByTestId('confirm-archive-customer')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-archive-dialog-1440.png'),
      fullPage: false,
    });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/customers/') && r.request().method() === 'DELETE' && r.status() === 200,
      ),
      page.getByTestId('confirm-archive-customer').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('No matching customer sites')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-empty-1440.png'),
      fullPage: false,
    });
    await page.getByRole('button', { name: 'Clear Search' }).click();
    await page.waitForLoadState('networkidle');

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
      expect(overflow, `/customers overflow at ${vp.width}px`).toBe(false);
    }
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-mobile-390.png'),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    // Error state screenshot + Retry recovery
    await page.route('**/api/v1/customers?*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Simulated customer directory error' },
        }),
      }),
    );
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText('Simulated customer directory error')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-customers-error-1440.png'),
      fullPage: false,
    });
    await page.unroute('**/api/v1/customers?*');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Customers' })).toBeVisible();

    const geoCalls = await page.evaluate(
      () => (window as unknown as { __oaCustGeoCalls: () => number }).__oaCustGeoCalls(),
    );
    expect(geoCalls).toBe(0);

    // Account switch cache isolation: SA never sees OA customers
    await logout(page);
    await login(page, 'viraj@gmail.com');
    await page.goto('/customers', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
