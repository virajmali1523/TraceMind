import { expect, test, type Page, type Route } from '@playwright/test';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ACCOUNTS = {
  superAdmin: process.env.E2E_SUPER_ADMIN_EMAIL || 'viraj@gmail.com',
  orgAdmin: process.env.E2E_ORG_ADMIN_EMAIL || 'demo.org@gmail.com',
  teamLeader: process.env.E2E_TEAM_LEADER_EMAIL || 'demo.tl1@gmail.com',
};

function createDeferredRoute(page: Page, urlPattern: string) {
  let release!: () => void;
  let captured = false;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handler = async (route: Route) => {
    captured = true;
    await barrier;
    await route.continue().catch(() => {});
  };
  return {
    async attach() {
      await page.route(urlPattern, handler);
    },
    async releaseAndUnroute() {
      if (!captured) {
        await page.waitForTimeout(150);
      }
      release();
      await page.unroute(urlPattern, handler);
    },
  };
}

async function login(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 20_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

test.describe('Phase 2C.3.5 Organizations & Platform Users', () => {
  test('Super Admin /platform/organizations: KPIs, search, sort, lazy detail drawer, provisioning validation, status confirmation, skeletons & errors', async ({
    page,
  }) => {
    const requestedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/')) {
        requestedUrls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.superAdmin);

    const delayedOrgs = createDeferredRoute(page, '**/api/v1/platform/organizations?*');
    await delayedOrgs.attach();

    await page.locator('#sidebar-navigation').getByRole('link', { name: 'Organizations', exact: true }).click();
    await expect(page).toHaveURL(/\/platform\/organizations$/);
    const loadingRegion = page.getByRole('status', { name: 'Loading client organizations' });
    await expect(loadingRegion).toBeVisible();
    await expect(loadingRegion.locator('th[scope="col"]', { hasText: 'Administered Scale' })).toBeVisible();

    await delayedOrgs.releaseAndUnroute();
    await expect(page.getByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Organization governance summary' }).getByText('Total Organizations', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('1 team').first()).toBeVisible();

    // Ensure hierarchy was NOT prematurely fetched during initial page load
    expect(requestedUrls.some((u) => u.includes('/platform/hierarchy'))).toBe(false);

    // Search filter + Clear filters + empty match handling (dynamic expected count from API)
    const [urbanRes] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/v1/platform/organizations') && r.url().includes('search=Urban'),
      ),
      page.getByLabel('Search organizations').fill('Urban'),
    ]);
    const urbanJson = (await urbanRes.json()) as {
      meta?: { total?: number };
      data?: { meta?: { total?: number } } | unknown[];
    };
    const urbanMeta =
      urbanJson.data && !Array.isArray(urbanJson.data) ? urbanJson.data.meta : urbanJson.meta;
    const urbanTotal = urbanMeta?.total ?? 0;
    expect(urbanTotal).toBeGreaterThanOrEqual(1);
    await expect(
      page.getByText(
        `Showing 1–${Math.min(20, urbanTotal)} of ${urbanTotal} ${urbanTotal === 1 ? 'organization' : 'organizations'}`,
      ),
    ).toBeVisible();
    await page.getByLabel('Search organizations').fill('no-such-org-xyz');
    await expect(page.getByText('No matching organizations')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await expect(page.getByText('Summit Property Inspections')).toBeVisible();

    // Sort order server transition
    await page.getByRole('combobox', { name: 'Sort organizations' }).click();
    await page.getByRole('option', { name: 'Created: Oldest first' }).click();
    await expect(page.getByText('UrbanNest Realty').first()).toBeVisible();

    // Lazy detail drawer opens cleanly via row action without premature load
    await page.getByRole('button', { name: 'Inspect details for UrbanNest Realty' }).click();
    const drawer = page.getByRole('dialog', { name: 'UrbanNest Realty — Administrative Details' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Organization Administrators')).toBeVisible();
    await expect(drawer.getByText('Team Structure & Leaders')).toBeVisible();
    expect(requestedUrls.some((u) => u.includes('/platform/hierarchy'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);

    // Provision Organization modal validation + password toggle + intercepted clean submit (preserves live DB counts)
    const provisionBtn = page.getByRole('button', { name: 'Provision Organization' });
    await provisionBtn.click();
    const modal = page.getByRole('dialog', { name: 'Provision Client Organization' });
    await expect(modal).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Organization Details' })).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Organization Preferences' })).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Initial Organization Administrator' })).toBeVisible();

    await modal.getByRole('button', { name: 'Create Organization' }).click();
    await expect(modal.getByText('Organization name must be at least 2 characters')).toBeVisible();

    await modal.locator('#provision-org-name').fill('Disposable Sandbox Tenant');
    await modal.locator('#provision-admin-first').fill('Test');
    await modal.locator('#provision-admin-last').fill('Admin');
    await modal.locator('#provision-admin-email').fill('disposable.admin@example.invalid');
    const pwInput = modal.locator('#provision-admin-password');
    await pwInput.fill('StrongPass123');
    await modal.getByRole('button', { name: 'Show password' }).click();
    await expect(pwInput).toHaveAttribute('type', 'text');

    await page.route('**/api/v1/platform/organizations', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: {
              code: 'CONFLICT',
              message: 'An account with this administrator email already exists',
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await modal.getByRole('button', { name: 'Create Organization' }).click();
    await expect(
      modal.getByRole('alert').getByText('An account with this administrator email already exists'),
    ).toBeVisible();
    await expect(modal.locator('#provision-org-name')).toHaveValue('Disposable Sandbox Tenant');
    await page.unroute('**/api/v1/platform/organizations');
    await modal.getByRole('button', { name: 'Cancel' }).click();
    await expect(modal).toHaveCount(0);
    await expect(provisionBtn).toBeFocused();

    // Suspend confirmation modal opens cleanly and displays real consequences without mutating live enterprise org
    await page.getByRole('button', { name: 'Suspend', exact: true }).first().click();
    const confirmDialog = page.getByRole('dialog', { name: 'Suspend Client Organization' });
    await expect(confirmDialog).toBeVisible();
    await expect(
      confirmDialog.getByText(/revokes all active organization refresh tokens/i),
    ).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmDialog).toHaveCount(0);

    // Ensure zero operational endpoints called during SA governance workflows
    for (const forbidden of [
      '/analytics/executive-overview',
      '/attendance',
      '/visits',
      '/customers',
      '/assignments',
      '/intelligence/conversations',
    ]) {
      expect(
        requestedUrls.some((u) => u.includes(forbidden)),
        `Super Admin organizations flow must not request ${forbidden}`,
      ).toBe(false);
    }

    // Error state + Retry recovery
    await page.route('**/api/v1/platform/organizations?*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'Simulated organizations error' },
        }),
      }),
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Simulated organizations error')).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/api/v1/platform/organizations?*');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Organizations' })).toBeVisible();
  });

  test('Super Admin /platform/users: read-only directory, KPIs, org & role filters, pagination, and responsive viewports (1920..390)', async ({
    page,
  }) => {
    const requestedUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/')) {
        requestedUrls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ACCOUNTS.superAdmin);

    const usersInitPromise = page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/platform/users') &&
        r.request().method() === 'GET' &&
        r.status() === 200,
    );
    const analyticsPromise = page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/platform/analytics') &&
        r.request().method() === 'GET' &&
        r.status() === 200,
    );

    const delayedUsers = createDeferredRoute(page, '**/api/v1/platform/users?*');
    await delayedUsers.attach();

    await page.locator('#sidebar-navigation').getByRole('link', { name: 'Global Users', exact: true }).click();
    await expect(page).toHaveURL(/\/platform\/users$/);
    await expect(page.getByRole('status', { name: 'Loading platform users' })).toBeVisible();

    await delayedUsers.releaseAndUnroute();
    const [usersInitRes, analyticsRes] = await Promise.all([usersInitPromise, analyticsPromise]);
    const usersInitJson = (await usersInitRes.json()) as {
      meta?: { total?: number };
      data?: { meta?: { total?: number } } | unknown[];
    };
    const analyticsJson = (await analyticsRes.json()) as {
      data?: { overview?: { totalUsers?: number } };
      overview?: { totalUsers?: number };
    };
    const usersInitMeta =
      usersInitJson.data && !Array.isArray(usersInitJson.data)
        ? usersInitJson.data.meta
        : usersInitJson.meta;
    const totalUsers = usersInitMeta?.total ?? 0;
    const analyticsTotalUsers =
      analyticsJson.data?.overview?.totalUsers ?? analyticsJson.overview?.totalUsers;
    expect(totalUsers).toBeGreaterThan(20);
    if (typeof analyticsTotalUsers === 'number') {
      expect(totalUsers).toBe(analyticsTotalUsers);
    }

    await expect(page.getByRole('heading', { level: 1, name: 'Platform Users' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Platform user directory summary' }).getByText('Registered Users', { exact: true }),
    ).toBeVisible();

    // Ensure no unauthorized write/impersonation controls exist
    await expect(page.getByRole('button', { name: /create user|delete user|impersonate/i })).toHaveCount(0);

    // Server pagination across live platform accounts (Page 1 -> Page 2)
    await expect(page.getByText(`Showing 1–20 of ${totalUsers} accounts`)).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      page.getByText(`Showing 21–${Math.min(40, totalUsers)} of ${totalUsers} accounts`),
    ).toBeVisible();

    // Dynamic Organization + Role filtering verified against actual API response total and scope
    await page.getByRole('combobox', { name: 'Filter by organization' }).click();
    await page.getByRole('option', { name: /UrbanNest Realty/ }).click();
    const [tlRes] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/platform/users') &&
          r.url().includes('role=TEAM_LEADER') &&
          r.status() === 200,
      ),
      (async () => {
        await page.getByRole('combobox', { name: 'Filter by role' }).click();
        await page.getByRole('option', { name: 'Team Leader', exact: true }).click();
      })(),
    ]);
    const tlJson = (await tlRes.json()) as {
      meta?: { total?: number };
      data?:
        | {
            meta?: { total?: number };
            data?: Array<{ role?: { systemRole?: string }; organization?: { name?: string } }>;
          }
        | Array<{ role?: { systemRole?: string }; organization?: { name?: string } }>;
    };
    const tlPayload =
      tlJson.data && !Array.isArray(tlJson.data)
        ? tlJson.data
        : { meta: tlJson.meta, data: Array.isArray(tlJson.data) ? tlJson.data : [] };
    const tlTotal = tlPayload.meta?.total ?? 0;
    expect(tlTotal).toBeGreaterThanOrEqual(1);
    await expect(
      page.getByText(
        `Showing 1–${Math.min(20, tlTotal)} of ${tlTotal} ${tlTotal === 1 ? 'account' : 'accounts'}`,
      ),
    ).toBeVisible();
    const returnedRows = tlPayload.data ?? [];
    for (const row of returnedRows) {
      expect(row.role?.systemRole).toBe('TEAM_LEADER');
      expect(row.organization?.name).toContain('UrbanNest Realty');
    }

    // Empty filter state + Clear filters restoration
    await page.getByLabel('Search platform users').fill('nonexistent-user-xyz');
    await expect(page.getByText('No matching users')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await expect(page.getByText(`Showing 1–20 of ${totalUsers} accounts`)).toBeVisible();

    // Zero horizontal overflow across collapsed sidebar & all 6 viewports on both platform screens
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
      await page.waitForTimeout(150);
      const usersOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(usersOverflow, `/platform/users overflow at ${vp.width}px`).toBe(false);
    }

    await page.goto('/platform/organizations', { waitUntil: 'networkidle' });
    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(150);
      const orgsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(orgsOverflow, `/platform/organizations overflow at ${vp.width}px`).toBe(false);
    }

    for (const forbidden of [
      '/analytics/executive-overview',
      '/attendance',
      '/visits',
      '/customers',
      '/assignments',
      '/intelligence/conversations',
    ]) {
      expect(
        requestedUrls.some((u) => u.includes(forbidden)),
        `Super Admin users navigation must not call ${forbidden}`,
      ).toBe(false);
    }
  });

  test('Blocks direct navigation to /platform/* for Organization Admin and Team Leader', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await login(page, ACCOUNTS.orgAdmin);
    await page.goto('/platform/organizations', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/platform/users', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole('button', { name: 'User profile menu' }).click();
    await page.getByRole('menuitem', { name: /Sign out/i }).click();
    await page.waitForURL(/\/login/);

    await login(page, ACCOUNTS.teamLeader);
    await page.goto('/platform/users', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
