import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'pass@123';
const ACCOUNTS = {
  superAdmin: process.env.E2E_SUPER_ADMIN_EMAIL || 'viraj@gmail.com',
  orgAdmin: process.env.E2E_ORG_ADMIN_EMAIL || 'demo.org@gmail.com',
  teamLeader: process.env.E2E_TEAM_LEADER_EMAIL || 'demo.TL1@gmail.com',
  fieldAgent: process.env.E2E_FIELD_AGENT_EMAIL || 'demo.emp1@gmail.com',
};

async function loginAndVerifyDashboard(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/dashboard/, { timeout: 15_000 }),
    page.getByRole('button', { name: 'Sign in to TraceMind' }).click(),
  ]);
  await expect(page.locator('#main-content')).toBeVisible();
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('Phase 2C.3.3 Authentication Screen Regressions & UX-016', () => {
  test('UX-016 & Validation: Password visibility toggles, aria-describedby errors, and double-submit guard on /login', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    const passwordInput = page.locator('#password');
    const toggleBtn = page.getByRole('button', { name: 'Show password' });

    await expect(passwordInput).toHaveAttribute('type', 'password');
    await expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
    await passwordInput.fill('SampleSecret123');
    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(passwordInput).toHaveValue('SampleSecret123');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    // Clear and trigger required validation
    await passwordInput.fill('');
    await page.getByRole('button', { name: 'Sign in to TraceMind' }).click();
    await expect(page.locator('#email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#email')).toHaveAttribute('aria-describedby', 'login-email-error');
    await expect(page.locator('#login-email-error')).toBeVisible();
    await expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#login-password-error')).toBeVisible();

    // Non-existent user wrong credentials -> single request + accessible alert
    let loginRequests = 0;
    page.on('request', (req) => {
      if (req.url().includes('/auth/login') && req.method() === 'POST') {
        loginRequests += 1;
      }
    });
    await page.locator('#email').fill('nonexistent-ux-check@example.invalid');
    await passwordInput.fill('WrongPassword123');
    const submitBtn = page.getByRole('button', { name: 'Sign in to TraceMind' });
    await submitBtn.dblclick();
    const alert = page.locator('form [role="alert"]');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/invalid email or password/i);
    expect(loginRequests).toBe(1);
  });

  test('Role-based web login: Super Admin, Org Admin, Team Leader succeed; FIELD_AGENT blocked', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. FIELD_AGENT rejected cleanly
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('#email').fill(ACCOUNTS.fieldAgent);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in to TraceMind' }).click();
    await expect(page.locator('form [role="alert"]')).toContainText(
      /do not have access to the web portal/i,
    );
    await expect(page).toHaveURL(/\/login/);

    // 2. Super Admin
    await loginAndVerifyDashboard(page, ACCOUNTS.superAdmin);
    await page.getByRole('button', { name: 'User profile menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);

    // 3. Organization Admin
    await loginAndVerifyDashboard(page, ACCOUNTS.orgAdmin);
    await page.getByRole('button', { name: 'User profile menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);

    // 4. Team Leader
    await loginAndVerifyDashboard(page, ACCOUNTS.teamLeader);
  });

  test('/register, /forgot-password, and /reset-password validation, toggles, and token errors', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // /register password toggle + required fields
    await page.goto('/register', { waitUntil: 'networkidle' });
    const regPw = page.locator('#password');
    await expect(regPw).toHaveAttribute('autocomplete', 'new-password');
    await regPw.fill('ValidPass123');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(regPw).toHaveAttribute('type', 'text');
    await expect(page.locator('#register-password-rules')).toContainText('10 to 128 characters');

    // /forgot-password generic anti-enumeration response
    await page.goto('/forgot-password', { waitUntil: 'networkidle' });
    await page.locator('#email').fill('nonexistent-recovery@example.invalid');
    await page.getByRole('button', { name: 'Send Reset Instructions' }).click();
    await expect(page.getByRole('status')).toContainText(
      /If an account exists for this email address, password reset instructions will be sent/i,
    );

    // /reset-password token masking, mismatch check, and rejected token guidance
    await page.goto('/reset-password', { waitUntil: 'networkidle' });
    await expect(page.locator('#token')).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show reset token' }).click();
    await expect(page.locator('#token')).toHaveAttribute('type', 'text');
    await page.locator('#token').fill('invalid-reset-token-1234567890');
    await page.locator('#newPassword').fill('ValidReset123');
    await page.locator('#confirmPassword').fill('Mismatch123');
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.locator('#reset-confirm-error')).toContainText(/Passwords do not match/i);

    await page.locator('#confirmPassword').fill('ValidReset123');
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.locator('form [role="alert"]')).toContainText(/invalid or expired/i);
    await expect(page.getByRole('link', { name: 'Request a new reset link' })).toBeVisible();
  });

  test('Responsive auth check across 1920, 1440, 1280, 1024, 768, 390, and short mobile 390x600', async ({
    page,
  }) => {
    const viewports = [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 390, height: 600 },
    ];

    for (const route of ['/login', '/register', '/forgot-password', '/reset-password']) {
      await page.goto(route, { waitUntil: 'networkidle' });
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(hasOverflow, `Overflow detected on ${route} at ${viewport.width}x${viewport.height}`).toBe(
          false,
        );
      }
    }
  });
});
