import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Header Steps indicator: what it shows for each /v1/dashboard/today-summary response, and that the
// request carries the signed-in employee's token. All responses are fixtures; nothing is written.
//   node scripts/check-header-steps.mjs
const site = (process.env.STEPS_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

const cases = [
  ['backend steps number', { status: 200, json: { success: true, data: { steps: 6842, goal_steps: 8000 } } }, '6,842'],
  ['backend today_steps as text', { status: 200, json: { success: true, data: { today_steps: '1234', goal_steps: 8000 } } }, '1,234'],
  ['backend reports zero steps', { status: 200, json: { success: true, data: { steps: 0, goal_steps: 8000 } } }, '0'],
  ['no step field (goal only)', { status: 200, json: { success: true, data: { goal_steps: 8000 } } }, '—'],
  ['backend error', { status: 500, json: { success: false, message: 'Server error' } }, '—'],
];

try {
  for (const [label, fixture, expected] of cases) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => {
      sessionStorage.setItem('rp_access_token', 'steps-fixture-token');
      localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
    });
    const authorizations = [];
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === origin && route.request().method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
    });
    await context.route(`${api}/**`, (route) => {
      const request = route.request();
      assert.equal(request.method(), 'GET', `write attempted: ${request.url()}`);
      const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
      if (path === '/dashboard/today-summary') { authorizations.push(request.headers().authorization); return route.fulfill(fixture); }
      if (path === '/auth/user-info') return route.fulfill({ json: { success: true, data: { id: 17, name: 'Steps Tester' } } });
      if (path === '/terms/current-status') return route.fulfill({ json: { success: true, data: { terms_accepted: true } } });
      return route.fulfill({ json: { success: true, data: [] } });
    });
    const page = await context.newPage();
    await page.goto(`${site}/`, { waitUntil: 'domcontentloaded' });
    const indicator = page.getByRole('link', { name: /^Your daily activity/ }).first();
    await indicator.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('a[href$="/step-counter"] strong').length > 0);
    await page.waitForTimeout(800);
    const shown = (await indicator.locator('strong').textContent()).trim();
    assert.equal(shown, expected, `${label}: header shows ${shown}`);
    assert.ok(authorizations.length > 0, `${label}: today-summary was requested`);
    assert.ok(authorizations.every((value) => value === 'Bearer steps-fixture-token'), `${label}: employee token sent`);
    console.log(`PASS ${label.padEnd(28)} -> header shows "${shown}" (request carried the employee's Bearer token)`);
    await context.close();
  }
} finally {
  await browser.close();
}
