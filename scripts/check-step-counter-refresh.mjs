import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Step Counter freshness: the header and the Step Counter dashboard must pick up new step totals that
// the mobile app has uploaded, without a manual Refresh. The backend fixture changes 2468 -> 2942 -> 3105
// ("phone uploads more steps"); a fake clock moves time forward. All GET fixtures; nothing is written.
//   node scripts/check-step-counter-refresh.mjs
const site = (process.env.STEPS_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);

let backendSteps = 2468;
let summaryReads = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'steps-refresh-fixture');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin && route.request().method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, (route) => {
    const request = route.request();
    assert.equal(request.method(), 'GET', `write attempted: ${request.url()}`);
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Steps Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/dashboard/today-summary') { summaryReads += 1; return ok({ steps: backendSteps, goal_steps: 8000, distance_km: 1.9, calories: 95, active_minutes: 24 }); }
    if (path === '/dashboard' || path === '/dashboard/') return ok({ today_steps: backendSteps, goal_steps: 8000 });
    if (path === '/dashboard/weekly-progress') return ok([{ date: '2026-12-07', steps: backendSteps }]);
    if (path === '/dashboard/fitness-streak') return ok({ current_streak: 2, longest_streak: 5 });
    if (path === '/stats/today-hourly-stats') return ok([{ time: '09:00', steps: backendSteps }]);
    return ok([]);
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date('2026-12-07T10:00:00+05:30') });
  await page.goto(`${site}/step-counter`, { waitUntil: 'domcontentloaded' });
  const header = page.getByRole('link', { name: /^Your daily activity/ }).first().locator('strong');
  const main = page.locator('main');
  const shows = async (text) => {
    await page.waitForFunction((value) => document.querySelector('a[href$="/step-counter"] strong')?.textContent?.trim() === value, text, { timeout: 15000 });
    await main.getByText(text, { exact: true }).first().waitFor({ timeout: 15000 });
  };
  await shows('2,468');
  pass('initial load: header and Step Counter dashboard show the backend total 2,468');

  // 1. Phone uploads more steps; page stays open and visible -> picked up within a minute, no click.
  backendSteps = 2942;
  await page.clock.runFor(61_000);
  await shows('2,942');
  assert.equal((await header.textContent()).trim(), '2,942');
  pass('visible page: new backend total 2,942 appears in the header and dashboard within 60 s, without Refresh');

  // 2. Hidden tab: no polling.
  const setVisibility = (state) => page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); // like the browser's own event, which reaches window
  }, state);
  await setVisibility('hidden');
  const readsWhileHidden = summaryReads;
  backendSteps = 3105;
  await page.clock.runFor(180_000);
  assert.equal(summaryReads, readsWhileHidden, 'no step requests while the tab is hidden');
  pass('hidden tab: no step requests for 3 minutes');

  // 3. Back to the tab -> refreshed immediately.
  await setVisibility('visible');
  await shows('3,105');
  pass('returning to the tab: new total 3,105 appears immediately');
} finally {
  await browser.close();
}
