import { test, expect, Page } from '@playwright/test';

const FARMER_ROUTES = [
  '/dashboard',
  '/farms',
  '/intelligence',
  '/disease-diagnosis',
  '/reports',
  '/soil',
  '/irrigation',
  '/crop-health',
  '/live-market',
  '/equipment-rental',
  '/knowledge',
  '/subsidies',
  '/book-consultation',
  '/operations',
  '/finance',
  '/schedules',
  '/settings',
  '/about',
];

const AGRONOMIST_ROUTES = [
  '/agronomist',
  '/agronomist?tab=consultations',
  '/agronomist?tab=fieldDecisions',
  '/agronomist?tab=soilReports',
  '/yield',
  '/climate',
  '/simulator',
  '/sustainability',
  '/settings',
  '/about',
];

const ADMIN_ROUTES = [
  '/admin',
  '/admin?tab=users',
  '/admin?tab=blockchain',
  '/admin?tab=system',
  '/admin?tab=actuators',
  '/admin?tab=activity',
  '/settings',
];

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

async function assertValidPage(page: Page, route: string) {
  const url = page.url();
  expect(url, `Route ${route} redirected to /404`).not.toMatch(/\/404(?:[/?#]|$)/);
  const notFoundVisible = await page.locator('[data-testid="not-found-page"]').count();
  expect(notFoundVisible, `Route ${route} rendered NotFoundPage`).toBe(0);
  const bodyText = await page.evaluate(() => document.body.innerText || '');
  expect(
    /Page Not Found/i.test(bodyText),
    `Route ${route} rendered "Page Not Found"`
  ).toBe(false);
}

async function assertNoHorizontalOverflow(page: Page, route: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `Horizontal overflow on ${route}: ${overflow.scrollWidth} > ${overflow.clientWidth}`
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

test('New-user public journey: landing, empty login, register, forgot-password honest error', async ({
  page,
}) => {
  const errors = trackConsoleErrors(page);

  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
  await assertNoHorizontalOverflow(page, '/');

  await page.goto('/login');
  await expect(page.locator('#identifier-input')).toHaveValue('');
  await expect(page.locator('#password-input')).toHaveValue('');
  await expect(page.locator('#login-try-demo')).toBeVisible();
  await assertNoHorizontalOverflow(page, '/login');

  await page.goto('/register');
  await expect(page.locator('body')).toBeVisible();
  await assertNoHorizontalOverflow(page, '/register');

  await page.goto('/forgot-password');
  await page.fill('#forgot-identifier-input', 'test@example.com');
  await page.fill('#forgot-code-input', 'TEST-CODE');
  await page.fill('#forgot-newpw-input', 'ValidPass123');
  await page.fill('#forgot-confirmpw-input', 'MismatchPass123');
  await page.click('#forgot-submit');
  await expect(page.locator('[role="alert"]')).toBeVisible({ timeout: 10_000 });
  await assertNoHorizontalOverflow(page, '/forgot-password');

  const unexpectedErrors = errors.filter(
    (e) => !e.includes('status of 501')
  );
  expect(unexpectedErrors, `Console errors:\n${unexpectedErrors.join('\n')}`).toEqual([]);
});

test('Farmer demo journey across all farmer routes', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await page.goto('/login');
  await page.click('#login-role-farmer');
  await page.click('#login-try-demo');
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await expect(page.locator('#demo-mode-banner')).toBeVisible();
  // Verify first-party httpOnly cookie preserves session across full page reload (no localStorage JWT)
  await page.reload();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await expect(page.locator('#demo-mode-banner')).toBeVisible();

  for (const route of FARMER_ROUTES) {
    await page.goto(route);
    await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
    await assertValidPage(page, route);
    await assertNoHorizontalOverflow(page, route);
  }
  expect(errors, `Console errors:\n${errors.join('\n')}`).toEqual([]);
});

test('Agronomist demo journey across all agronomist routes', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await page.goto('/login');
  await page.click('#login-role-agronomist');
  await page.click('#login-try-demo');
  await page.waitForURL(/\/agronomist/, { timeout: 30_000 });
  await expect(page.locator('#demo-mode-banner')).toBeVisible();

  for (const route of AGRONOMIST_ROUTES) {
    await page.goto(route);
    await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
    await assertValidPage(page, route);
    await assertNoHorizontalOverflow(page, route);
  }
  expect(errors, `Console errors:\n${errors.join('\n')}`).toEqual([]);
});

test('Admin journey across all admin routes', async ({ page }) => {
  const email = process.env.PW_ADMIN_EMAIL;
  const password = process.env.PW_ADMIN_PASSWORD;
  test.skip(!email || !password, 'Set PW_ADMIN_EMAIL and PW_ADMIN_PASSWORD to test admin journey.');

  const errors = trackConsoleErrors(page);
  await page.goto('/login');
  await page.fill('#identifier-input', email!);
  await page.fill('#password-input', password!);
  await page.click('#login-submit');
  await page.waitForURL(/\/admin/, { timeout: 30_000 });

  for (const route of ADMIN_ROUTES) {
    await page.goto(route);
    await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
    await assertValidPage(page, route);
    await assertNoHorizontalOverflow(page, route);
  }
  expect(errors, `Console errors:\n${errors.join('\n')}`).toEqual([]);
});
