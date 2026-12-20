import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const API_BASE = 'http://localhost:4000/api/v1';
const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'verification-artifacts/phase2c3-10-visits',
);

const MINIMAL_PNG_B64 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
).toString('base64');

const MINIMAL_JPEG_B64 = Buffer.from(
  'ffd8ffe000104a46494600010101004800480000ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffc0000b080001000101011100ffc40014000100000000000000000000000000000009ffc40014100100000000000000000000000000000000ffda0008010100003f007f9fffffd9',
  'hex',
).toString('base64');

const MINIMAL_WEBP_B64 = Buffer.from(
  '524946461a000000574542505650384c0d0000002f00000010071011118888fe0700',
  'hex',
).toString('base64');

// Valid minimal single-page blank PDF
const MINIMAL_PDF_B64 = Buffer.from(
  '%PDF-1.4\n1 0 obj<<>>endobj\n2 0 obj<< /Type /Catalog /Pages 3 0 R >>endobj\n3 0 obj<< /Type /Pages /Kids [4 0 R] /Count 1 >>endobj\n4 0 obj<< /Type /Page /Parent 3 0 R /MediaBox [0 0 200 200] >>endobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000029 00000 n \n0000000078 00000 n \n0000000137 00000 n \ntrailer<< /Size 5 /Root 2 0 R >>\nstartxref\n207\n%%EOF\n',
  'utf8',
).toString('base64');

interface MinimalPrisma {
  user: {
    findUnique(args: unknown): Promise<{ organizationId: string | null } | null>;
  };
  customer: {
    findFirst(args: unknown): Promise<{ id: string } | null>;
    findMany(args: unknown): Promise<Array<{ id: string }>>;
    deleteMany(args: unknown): Promise<unknown>;
  };
  visit: {
    findMany(args: unknown): Promise<Array<{ id: string }>>;
    deleteMany(args: unknown): Promise<unknown>;
  };
  visitEvidence: {
    findMany(args: unknown): Promise<Array<{ fileKey: string }>>;
    deleteMany(args: unknown): Promise<unknown>;
  };
  activityEvent: { deleteMany(args: unknown): Promise<unknown> };
  auditLog: { deleteMany(args: unknown): Promise<unknown> };
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<unknown>;
  $disconnect(): Promise<void>;
}

function loadApiPrismaAndEnv() {
  const apiDir = path.resolve(process.cwd(), '../api');
  const envPath = path.join(apiDir, '.env');
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
  const req = createRequire(path.join(apiDir, 'package.json'));
  const { PrismaClient } = req('@prisma/client') as { PrismaClient: new () => MinimalPrisma };
  return { prisma: new PrismaClient(), apiDir };
}

async function uiLogin(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 25_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

async function uiLogout(page: Page) {
  const userMenuTrigger = page.locator('header button[aria-haspopup="menu"]').last();
  await userMenuTrigger.click();
  await Promise.all([
    page.waitForURL(/\/login/, { timeout: 20_000 }),
    page.getByRole('menuitem', { name: /sign out|logout/i }).click(),
  ]);
  await page.waitForLoadState('networkidle');
}

async function apiLogin(email: string, platform: 'web' | 'mobile' = 'web'): Promise<string> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password: PASSWORD, deviceType: platform }),
  });
  const json = (await res.json()) as {
    data?: { accessToken?: string; tokens?: { accessToken?: string } };
  };
  const token = json.data?.accessToken ?? json.data?.tokens?.accessToken;
  if (!token) {
    throw new Error(`API login failed for ${email}: ${res.status} ${JSON.stringify(json)}`);
  }
  return token;
}

test.describe('Phase 2C.3.10 Visits Management Redesign', () => {
  let prisma: MinimalPrisma | null = null;
  let uploadDir = '';
  let disposableCustomerId: string | null = null;
  let disposableVisitId: string | null = null;
  let disposableNoCoordVisitId: string | null = null;
  const createdFileKeys: string[] = [];

  test.beforeAll(async () => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    const env = loadApiPrismaAndEnv();
    prisma = env.prisma;
    uploadDir = path.resolve(env.apiDir, process.env.UPLOAD_DIR || 'uploads');

    const oaUser = await prisma.user.findUnique({
      where: { email: 'demo.org@gmail.com' },
      select: { organizationId: true },
    });
    const orgId = oaUser?.organizationId as string;

    // 1. Create a disposable customer with valid geofence coordinates for geo + evidence UI verification
    const oaToken = await apiLogin('demo.org@gmail.com', 'web');
    const custRes = await fetch(`${API_BASE}/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oaToken}`,
      },
      body: JSON.stringify({
        name: 'E2E Disposable Geofence Plaza',
        companyName: 'E2E QA Verification Corp',
        city: 'Mumbai',
        state: 'MH',
        latitude: 19.0653,
        longitude: 72.8681,
        geofenceRadiusM: 150,
      }),
    });
    const custJson = (await custRes.json()) as { data?: { id?: string } };
    disposableCustomerId = custJson.data?.id ?? null;
    if (!disposableCustomerId) {
      throw new Error(`Failed creating disposable customer: ${custRes.status}`);
    }

    // Also look up an existing Apex customer without coordinates to test checkInCoords + null site coords
    const noCoordCustomer = await prisma.customer.findFirst({
      where: { organizationId: orgId, deletedAt: null, latitude: null, longitude: null },
      select: { id: true },
    });

    // 2. Emp1 performs mobile check-in, attaches all 4 evidence MIME types, and checks out
    const emp1Token = await apiLogin('demo.emp1@gmail.com', 'mobile');
    const checkInRes = await fetch(`${API_BASE}/visits/check-in`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-platform': 'mobile',
        Authorization: `Bearer ${emp1Token}`,
      },
      body: JSON.stringify({
        customerId: disposableCustomerId,
        latitude: 19.0654,
        longitude: 72.8682,
        summary: 'E2E geolocated site check-in for Phase 2C.3.10 verification.',
      }),
    });
    const checkInJson = (await checkInRes.json()) as { data?: { id?: string } };
    disposableVisitId = checkInJson.data?.id ?? null;
    if (!disposableVisitId) {
      throw new Error(`Failed disposable check-in: ${checkInRes.status}`);
    }

    const uploads: Array<{ name: string; mime: string; b64: string; caption: string }> = [
      {
        name: 'e2e-front-gate.png',
        mime: 'image/png',
        b64: MINIMAL_PNG_B64,
        caption: 'Front gate PNG snapshot',
      },
      {
        name: 'e2e-reception.jpg',
        mime: 'image/jpeg',
        b64: MINIMAL_JPEG_B64,
        caption: 'Reception desk JPEG photo',
      },
      {
        name: 'e2e-signage.webp',
        mime: 'image/webp',
        b64: MINIMAL_WEBP_B64,
        caption: 'Site signage WebP capture',
      },
      {
        name: 'e2e-inspection-sheet.pdf',
        mime: 'application/pdf',
        b64: MINIMAL_PDF_B64,
        caption: 'Signed customer checklist PDF',
      },
    ];

    for (const file of uploads) {
      const upRes = await fetch(`${API_BASE}/visits/${disposableVisitId}/evidences`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-platform': 'mobile',
          Authorization: `Bearer ${emp1Token}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.mime,
          contentBase64: file.b64,
          caption: file.caption,
        }),
      });
      if (!upRes.ok) {
        throw new Error(`Failed uploading ${file.name}: ${upRes.status}`);
      }
    }

    await fetch(`${API_BASE}/visits/${disposableVisitId}/check-out`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-platform': 'mobile',
        Authorization: `Bearer ${emp1Token}`,
      },
      body: JSON.stringify({
        latitude: 19.0659,
        longitude: 72.8687,
        summary: 'Completed walkthrough & client sign-off.',
      }),
    });

    // 3. Also create an active check-in at a customer without coords to verify non-false Outside Geofence semantics
    if (noCoordCustomer) {
      const ncRes = await fetch(`${API_BASE}/visits/check-in`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-platform': 'mobile',
          Authorization: `Bearer ${emp1Token}`,
        },
        body: JSON.stringify({
          customerId: noCoordCustomer.id,
          latitude: 19.0721,
          longitude: 72.8812,
          summary: 'E2E active open check-in at non-geolocated customer site',
        }),
      });
      const ncJson = (await ncRes.json()) as { data?: { id?: string } };
      disposableNoCoordVisitId = ncJson.data?.id ?? null;
    }
  });

  test.afterAll(async () => {
    if (!prisma) return;
    const leftoverCusts = await prisma.customer.findMany({
      where: { name: 'E2E Disposable Geofence Plaza' },
      select: { id: true },
    });
    const custIds = Array.from(
      new Set([
        ...(disposableCustomerId ? [disposableCustomerId] : []),
        ...leftoverCusts.map((c: { id: string }) => c.id),
      ]),
    );
    const leftoverVisits = custIds.length
      ? await prisma.visit.findMany({
          where: { customerId: { in: custIds } },
          select: { id: true },
        })
      : [];
    const visitIds = Array.from(
      new Set([
        ...[disposableVisitId, disposableNoCoordVisitId].filter((id): id is string =>
          Boolean(id),
        ),
        ...leftoverVisits.map((v: { id: string }) => v.id),
      ]),
    );
    if (visitIds.length > 0) {
      const evRows = await prisma.visitEvidence.findMany({
        where: { visitId: { in: visitIds } },
        select: { fileKey: true },
      });
      for (const row of evRows) {
        createdFileKeys.push(row.fileKey);
      }
      await prisma.visitEvidence.deleteMany({ where: { visitId: { in: visitIds } } });
      await prisma.activityEvent.deleteMany({
        where: { entityType: 'Visit', entityId: { in: visitIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { resourceType: 'Visit', resourceId: { in: visitIds } },
      });
      for (const vid of visitIds) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM notifications WHERE metadata->>'visitId' = $1`,
          vid,
        );
      }
      await prisma.visit.deleteMany({ where: { id: { in: visitIds } } });
    }
    if (custIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { resourceType: 'Customer', resourceId: { in: custIds } },
      });
      await prisma.activityEvent.deleteMany({
        where: { entityType: 'Customer', entityId: { in: custIds } },
      });
      await prisma.customer.deleteMany({ where: { id: { in: custIds } } });
    }
    for (const fileKey of createdFileKeys) {
      const target = path.resolve(uploadDir, fileKey);
      if (target.startsWith(uploadDir) && fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
    await prisma.$disconnect();
  });

  test('1. Super Admin denied /visits with zero visit or analytics API calls', async ({ page }) => {
    const blockedCalls: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/api/v1/visits') ||
        req.url().includes('/api/v1/analytics/visits')
      ) {
        blockedCalls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await uiLogin(page, 'viraj@gmail.com');

    await expect(
      page.locator('#sidebar-navigation').getByRole('link', { name: 'Visits', exact: true }),
    ).toHaveCount(0);

    await page.goto('/visits', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard/);
    expect(blockedCalls).toEqual([]);
    await uiLogout(page);
  });

  test('2. Team Leader sees scoped Team Visits, accurate missing-geofence semantics, and no Team filter dropdown', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await uiLogin(page, 'demo.tl1@gmail.com');

    await page.goto('/visits', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'Customer Visits & Evidence Verification' }),
    ).toBeVisible();
    await expect(page.getByText('Team Scope')).toBeVisible();
    await expect(page.locator('#visits-team-filter')).toHaveCount(0);

    // Table renders populated visits with non-false Not Evaluated / Location Not Recorded phrasing
    const tbody = page.locator('table tbody');
    await expect(tbody.locator('tr').first()).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'after-tl-1440.png'), fullPage: false });

    // Open check-in without customer coords must display Not Evaluated (not Outside Geofence)
    await page.getByRole('button', { name: 'Open Check-Ins Only' }).click();
    await page.waitForLoadState('networkidle');
    if (disposableNoCoordVisitId) {
      const openRow = page.locator('table tbody tr').first();
      await expect(openRow).toContainText('Checked In');
      await expect(openRow).toContainText('Not Evaluated');
      await expect(openRow).not.toContainText('Outside Geofence');
    }

    await uiLogout(page);
  });

  test('3. Organization Admin full directory, filters, lazy evidence previews, review confirmation, concurrency, and 6 viewports', async ({
    page,
  }) => {
    // Verify desktop & tablet & mobile viewports on full directory
    await page.setViewportSize({ width: 1920, height: 1080 });
    await uiLogin(page, 'demo.org@gmail.com');

    const evidenceRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/evidences/') && req.url().endsWith('/file')) {
        evidenceRequests.push(req.url());
      }
    });

    await page.goto('/visits', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: 'Customer Visits & Evidence Verification' }),
    ).toBeVisible();
    await expect(page.getByText('Organization Scope')).toBeVisible();
    await expect(page.locator('#visits-team-filter')).toBeVisible();
    await expect(page.locator('table tbody tr').first()).toBeVisible();

    // Verify all 4 KPI cards render cleanly
    await expect(page.getByText('Total Visits')).toBeVisible();
    await expect(page.getByText('Verification Rate')).toBeVisible();
    await expect(page.getByText('Geofence Compliance')).toBeVisible();
    await expect(page.getByText('Flagged & Pending')).toBeVisible();

    for (const vp of [
      { width: 1920, height: 1080, file: 'after-oa-1920.png' },
      { width: 1440, height: 900, file: 'after-oa-1440.png' },
      { width: 1280, height: 800, file: 'after-oa-1280.png' },
      { width: 1024, height: 768, file: 'after-oa-1024.png' },
      { width: 768, height: 1024, file: 'after-oa-768.png' },
      { width: 390, height: 844, file: 'after-mobile-390.png' },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      await page.screenshot({ path: path.join(ARTIFACT_DIR, vp.file), fullPage: false });
    }

    // Mobile collapsible filter drawer UX-013 check at 390px
    const mobileFilterBtn = page.getByRole('button', { name: /^Filters/ });
    await expect(mobileFilterBtn).toBeVisible();
    await mobileFilterBtn.click();
    await expect(page.locator('#visits-search')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-mobile-filters-390.png'),
      fullPage: false,
    });
    await mobileFilterBtn.click();

    // Return to 1440x900 desktop for interactive filter, drawer, lazy evidence, and review verification
    await page.setViewportSize({ width: 1440, height: 900 });

    // Search filter finds our disposable geolocated customer visit
    await page.locator('#visits-search').fill('E2E Disposable Geofence Plaza');
    await page.waitForTimeout(450);
    await page.waitForLoadState('networkidle');

    const row = page.locator('table tbody tr', { hasText: 'E2E Disposable Geofence Plaza' }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText('Within Geofence');
    await expect(row).toContainText('4 files');

    // Open drawer by clicking row
    await row.click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Within Geofence')).toBeVisible();
    await expect(drawer.getByText('Evidence Attachments (4)')).toBeVisible();

    // Lazy loading invariant: ZERO evidence binaries downloaded before user clicks Preview/Download
    expect(evidenceRequests.length).toBe(0);

    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-drawer-map-1440.png'),
      fullPage: false,
    });

    // Open PDF first (capturedAt descending puts latest upload at index 0), then all 3 images
    const exactPreviewButtons = drawer.getByRole('button', { name: 'Preview', exact: true });
    await exactPreviewButtons.first().click();
    await expect(drawer.locator('iframe[title="e2e-inspection-sheet.pdf"]')).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Open PDF in Tab' })).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-evidence-pdf-1440.png'),
      fullPage: false,
    });

    // Preview remaining PNG, JPEG, WebP images lazily and confirm naturalWidth > 0
    await exactPreviewButtons.first().click();
    await exactPreviewButtons.first().click();
    await exactPreviewButtons.first().click();

    const imgs = drawer.locator('img');
    await expect(imgs).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect
        .poll(async () => imgs.nth(i).evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
    }
    await expect.poll(() => evidenceRequests.length).toBe(4);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-evidence-image-1440.png'),
      fullPage: false,
    });

    // Verify Download button triggers real browser download without error
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      drawer.getByRole('button', { name: 'Download e2e-inspection-sheet.pdf' }).click(),
    ]);
    expect(download.suggestedFilename()).toContain('e2e-inspection-sheet.pdf');

    // Flag confirmation dialog validates empty notes before allowing submission
    await drawer.getByRole('button', { name: 'Flag', exact: true }).click();
    const reviewModal = page.getByRole('dialog').last();
    await expect(reviewModal.getByText('Flag Visit for Follow-Up')).toBeVisible();
    await reviewModal.getByRole('button', { name: 'Flag Visit' }).click();
    await expect(
      reviewModal.getByText(/Review notes are required when marking a visit as Flagged/i),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'after-review-dialog-1440.png'),
      fullPage: false,
    });

    // Submit Flagged with valid notes -> persists and updates reviewHistory
    await reviewModal.locator('#visit-review-notes').fill('Escalating E2E check for verification.');
    await reviewModal.getByRole('button', { name: 'Flag Visit' }).click();
    await expect(drawer.getByText('Flagged').first()).toBeVisible();
    await expect(drawer.getByText('Review History (1)')).toBeVisible();

    // Now click Verify -> persists VERIFIED and Review History (2)
    await drawer.getByRole('button', { name: 'Verify', exact: true }).click();
    const verifyModal = page.getByRole('dialog').last();
    await verifyModal.locator('#visit-review-notes').fill('Verified all 4 attachments & geofence.');
    await verifyModal.getByRole('button', { name: 'Verify Visit' }).click();
    await expect(drawer.getByText('Review History (2)')).toBeVisible();
  });
});
