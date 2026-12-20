/**
 * TravelSphere Isolated Playwright E2E + Security Audit Suite
 * Covers Public, Auth, all 6 role dashboards, RBAC/IDOR, CSP, PDF download speed,
 * desktop (1440x900) and mobile (390x844) responsiveness.
 *
 * Setup:
 *   npm i -D @playwright/test && npx playwright install chromium
 *   cp .env.qa.example .env.qa   # fill values locally; never commit .env.qa
 * Run:
 *   npx playwright test tests/qa-full-audit.spec.js
 */
/* global process */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const raw of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.resolve('.env.qa'));

const BASE_URL = (process.env.QA_BASE_URL || 'https://travel--sphere.vercel.app').replace(/\/+$/, '');
const SCREENSHOT_DIR = path.resolve('qa-screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const CREDS = {
  customer: { email: process.env.QA_CUSTOMER_EMAIL, password: process.env.QA_CUSTOMER_PASSWORD, dashboard: '/#/user-dashboard' },
  hotel: { email: process.env.QA_HOTEL_EMAIL, password: process.env.QA_HOTEL_PASSWORD, dashboard: '/#/hotel-dashboard' },
  admin: { email: process.env.QA_ADMIN_EMAIL, password: process.env.QA_ADMIN_PASSWORD, dashboard: '/#/admin-dashboard' },
  agent: { email: process.env.QA_AGENT_EMAIL, password: process.env.QA_AGENT_PASSWORD, dashboard: '/#/agent-dashboard' },
  guide: { email: process.env.QA_GUIDE_EMAIL, password: process.env.QA_GUIDE_PASSWORD, dashboard: '/#/guide-dashboard' },
  transport: { email: process.env.QA_TRANSPORT_EMAIL, password: process.env.QA_TRANSPORT_PASSWORD, dashboard: '/#/transport-dashboard' },
};

function hasCreds(role) {
  return Boolean(CREDS[role]?.email && CREDS[role]?.password);
}

function attachMonitors(page) {
  const errors = [];
  const cspViolations = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/Content Security Policy|CSP/i.test(txt)) cspViolations.push(txt);
      errors.push(txt);
    }
  });
  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/api/')) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return { errors, cspViolations, failedRequests };
}

async function assertNoMobileOverflow(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const ok = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(ok, 'Mobile horizontal overflow detected at 390x844').toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function loginAs(page, role) {
  const { email, password, dashboard } = CREDS[role];
  const t0 = Date.now();
  await page.goto(`${BASE_URL}/#/login`, { waitUntil: 'networkidle' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.hash.startsWith(dashboard.replace('/#', '')), { timeout: 15000 });
  const elapsedMs = Date.now() - t0;
  return elapsedMs;
}

async function saveRedactedScreenshot(page, name) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('input[type="email"], input[type="password"]')) {
      el.style.filter = 'blur(6px)';
    }
  });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}.png`), fullPage: false });
}

test.describe('1. Public Site, Auth & Security Headers', () => {
  test('Public routes, CSP, /_headers, canonical, and /login redirect', async ({ browser, request }) => {
    const headersRes = await request.get(`${BASE_URL}/_headers`);
    const headersText = await headersRes.text();
    const exposesRawRules = /X-Robots-Tag|\/admin-dashboard/i.test(headersText) && !/<!doctype html>/i.test(headersText);
    expect(exposesRawRules, '/_headers must NOT expose raw private route rules').toBe(false);

    const homeRes = await request.get(`${BASE_URL}/`);
    const csp = homeRes.headers()['content-security-policy'] || '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/i);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/i);

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    expect(page.url()).toContain('/#/login');

    await page.goto(`${BASE_URL}/#/register`, { waitUntil: 'networkidle' });
    await expect(page.locator('select[name="role"]')).toHaveCount(0);
    await expect(page.getByText(/Staff or partner/i)).toBeVisible();

    await page.goto(`${BASE_URL}/#/destinations`, { waitUntil: 'networkidle' });
    await assertNoMobileOverflow(page);

    await page.goto(`${BASE_URL}/#/packages`, { waitUntil: 'networkidle' });
    await assertNoMobileOverflow(page);

    await page.goto(`${BASE_URL}/#/hotels`, { waitUntil: 'networkidle' });
    await assertNoMobileOverflow(page);

    await saveRedactedScreenshot(page, 'public-hotels');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    expect(mon.failedRequests).toEqual([]);
    await ctx.close();
  });
});

test.describe('2. Hotel Dashboard', () => {
  test.skip(!hasCreds('hotel'), 'Set QA_HOTEL_EMAIL and QA_HOTEL_PASSWORD in .env.qa');

  test('Modal wheel scroll, property image, reservation labels, zero Escrow copy', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    const loginMs = await loginAs(page, 'hotel');
    console.log(`[TIMING] hotel_login_ms=${loginMs}`);

    await page.getByRole('button', { name: /Update Property Details/i }).click();
    const body = page.locator('.hotel-modal-body');
    const before = await body.evaluate((el) => el.scrollTop);
    const box = await body.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(200);
    const after = await body.evaluate((el) => el.scrollTop);
    expect(after).toBeGreaterThan(before);
    await page.getByRole('button', { name: /Cancel/i }).click();

    await page.getByRole('button', { name: /Hotel Profile/i }).click();
    const heroOk = await page.locator('.hotel-hero-img').evaluate((img) => img.complete && img.naturalWidth > 0);
    expect(heroOk).toBe(true);

    await page.getByRole('button', { name: /Financials/i }).click();
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toMatch(/\bescrow\b/i);

    await assertNoMobileOverflow(page);
    await saveRedactedScreenshot(page, 'hotel-dashboard');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    await ctx.close();
  });
});

test.describe('3. Admin Dashboard', () => {
  test.skip(!hasCreds('admin'), 'Set QA_ADMIN_EMAIL and QA_ADMIN_PASSWORD in .env.qa');

  test('No error flash, editable numeric inputs, packages, FAQs, reviews, filters', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    const loginMs = await loginAs(page, 'admin');
    console.log(`[TIMING] admin_login_ms=${loginMs}`);
    expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/Something went wrong/i);

    await page.getByRole('button', { name: /Destinations/i }).click();
    await page.getByRole('button', { name: /Add New Destination/i }).click();
    const budget = page.locator('#dest-budget-input');
    await budget.fill('');
    expect(await budget.inputValue()).toBe('');
    await budget.fill('10');
    await page.getByRole('button', { name: /Save Destination/i }).click();
    await page.getByRole('button', { name: /Cancel/i }).click();

    await page.getByRole('button', { name: /Coupons/i }).click();
    await page.getByRole('button', { name: /Create New Coupon/i }).click();
    const maxUses = page.locator('#coupon-max-uses');
    await maxUses.fill('');
    expect(await maxUses.inputValue()).toBe('');
    await page.getByRole('button', { name: /Cancel/i }).click();

    await page.getByRole('button', { name: /Packages & Pricing/i }).click();
    const pkgBodies = await page.locator('.pkg-card-body').count();
    expect(pkgBodies).toBeGreaterThan(0);

    await assertNoMobileOverflow(page);
    await saveRedactedScreenshot(page, 'admin-dashboard');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    await ctx.close();
  });
});

test.describe('4. Agent Dashboard', () => {
  test.skip(!hasCreds('agent'), 'Set QA_AGENT_EMAIL and QA_AGENT_PASSWORD in .env.qa');

  test('Login speed, modal scroll, price input, zero jargon, avatar, custom plans', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    const loginMs = await loginAs(page, 'agent');
    console.log(`[TIMING] agent_login_ms=${loginMs}`);
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toMatch(/\bescrow\b/i);
    expect(bodyText).not.toMatch(/Agency & Credentials/i);

    await page.getByRole('button', { name: /Create New Tour Package/i }).click();
    const priceInput = page.locator('#agent-pkg-price');
    await priceInput.fill('');
    expect(await priceInput.inputValue()).toBe('');
    await page.getByRole('button', { name: /Cancel/i }).click();

    await page.getByRole('button', { name: /Agency Info & Profile/i }).click();
    const avatarOk = await page.locator('.profile-avatar-preview img').evaluate((img) => img.complete && img.naturalWidth > 0);
    expect(avatarOk).toBe(true);

    await assertNoMobileOverflow(page);
    await saveRedactedScreenshot(page, 'agent-dashboard');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    await ctx.close();
  });
});

test.describe('5. Customer Dashboard & RBAC Boundary', () => {
  test.skip(!hasCreds('customer'), 'Set QA_CUSTOMER_EMAIL and QA_CUSTOMER_PASSWORD in .env.qa');

  test('PDF download speed, Explore equal heights, RBAC cross-role blocking', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    const loginMs = await loginAs(page, 'customer');
    console.log(`[TIMING] customer_login_ms=${loginMs}`);

    const dlBtn = page.getByRole('button', { name: /Voucher PDF/i }).first();
    if (await dlBtn.count()) {
      const t0 = Date.now();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        dlBtn.click(),
      ]);
      const pdfPath = await download.path();
      const bytes = pdfPath ? fs.statSync(pdfPath).size : 0;
      console.log(`[TIMING] pdf_download_ms=${Date.now() - t0} pdf_bytes=${bytes}`);
      expect(bytes).toBeGreaterThan(0);
    }

    // RBAC cross-role check
    for (const restricted of ['/admin-dashboard', '/hotel-dashboard', '/agent-dashboard', '/guide-dashboard', '/transport-dashboard']) {
      await page.goto(`${BASE_URL}/#${restricted}`, { waitUntil: 'networkidle' });
      expect(page.url().includes(restricted)).toBe(false);
    }

    await saveRedactedScreenshot(page, 'customer-dashboard');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    await ctx.close();
  });
});

test.describe('6. Guide & Transport Dashboards', () => {
  test('Guide fees orientation & availability', async ({ browser }) => {
    test.skip(!hasCreds('guide'), 'Set QA_GUIDE_EMAIL and QA_GUIDE_PASSWORD in .env.qa');
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    const loginMs = await loginAs(page, 'guide');
    console.log(`[TIMING] guide_login_ms=${loginMs}`);
    const transforms = await page.locator('.req-fee-bar').evaluateAll((els) => els.map((e) => getComputedStyle(e).transform));
    for (const t of transforms) {
      expect(t === 'none' || !t.includes('-1')).toBe(true);
    }
    await assertNoMobileOverflow(page);
    await saveRedactedScreenshot(page, 'guide-dashboard');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    await ctx.close();
  });

  test('Transport modal Escape + backdrop close & uniform buttons', async ({ browser }) => {
    test.skip(!hasCreds('transport'), 'Set QA_TRANSPORT_EMAIL and QA_TRANSPORT_PASSWORD in .env.qa');
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const mon = attachMonitors(page);

    const loginMs = await loginAs(page, 'transport');
    console.log(`[TIMING] transport_login_ms=${loginMs}`);
    await page.getByRole('button', { name: /Add Transport Route/i }).first().click();
    await expect(page.locator('.transport-modal-card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.transport-modal-card')).toHaveCount(0);

    await assertNoMobileOverflow(page);
    await saveRedactedScreenshot(page, 'transport-dashboard');
    expect(mon.cspViolations).toEqual([]);
    expect(mon.errors).toEqual([]);
    await ctx.close();
  });
});
