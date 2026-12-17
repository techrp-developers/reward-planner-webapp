import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// BBPS Orders listing (/orders/bbps) with Success, Pending, Failed and Refunded transactions over two
// pages. Every API call is answered by a GET fixture; any write fails the check. No real transaction,
// payment or refund is read or changed.
//   node scripts/check-bbps-orders-list-ui.mjs
//   BBPS_LIST_SHOTS=<dir>      saves screenshots (list at 390/820/1440, one details page at 1440)
//   BBPS_LIST_SNAPSHOT=<file>  writes the visible list and details text as JSON (compare before/after)
const site = (process.env.BBPS_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const logo = 'https://cdn.rewardplanners.com/bbps/list-fixture.png';
const shots = process.env.BBPS_LIST_SHOTS;
const snapshotFile = process.env.BBPS_LIST_SNAPSHOT;
if (shots) await mkdir(shots, { recursive: true });

const jio = { operator_name: 'Jio Prepaid', operator_category_name: 'Mobile Prepaid', utility_acc_no: '9123456789', logo_url: logo };
const pageOne = [
  { ...jio, id: 91, transaction_id: 'TX-91', amount: 299, final_status: 'SUCCESS', created_at: '2026-12-02T10:00:00+05:30', bill_amount: 299, processing_fee: 0 },
  { id: 92, transaction_id: 'TX-92', operator_name: 'Sample Electricity Board', operator_category_name: 'Electricity', utility_acc_no: '5550001234',
    amount: 1240.5, bbps_status: 'INIT', created_at: '2026-11-29T10:00:00+05:30' },
  { ...jio, id: 93, transaction_id: 'TX-93', amount: 199, final_status: 'FAILED', created_at: '2026-11-25T10:00:00+05:30', failure_reason: 'Sample operator rejection' },
  { id: 94, transaction_id: 'TX-94', operator_name: 'Sample Gas Biller', operator_category_name: 'Gas', utility_acc_no: '7770004321',
    amount: 850, final_status: 'REFUNDED', created_at: '2026-08-10T10:00:00+05:30', refund_reference: 'REF-94', refund_amount: 850, refund_status: 'Completed' },
];
const pageTwo = [{ id: 95, transaction_id: 'TX-95', operator_name: 'Sample Water Board', amount: 410, final_status: 'SUCCESS', created_at: '2026-07-01T10:00:00+05:30' }];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);
const snapshot = {};
let historyReads = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'bbps-list-fixture');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url() === logo) return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="18" fill="#e8f0ff"/><circle cx="48" cy="48" r="22" fill="#1d4ed8"/></svg>' });
    return url.origin === origin && request.method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, (route) => {
    const request = route.request();
    assert.equal(request.method(), 'GET', `write attempted: ${request.method()} ${request.url()}`);
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/crm/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'BBPS Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/bills/order-history') {
      historyReads += 1;
      const page = Number(url.searchParams.get('page') || 1);
      return route.fulfill({ json: { success: true, data: { orders: page === 2 ? pageTwo : pageOne, total: 5, totalPages: 2, currentPage: page } } });
    }
    return ok([]);
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00+05:30'));
  await page.goto(`${site}/orders/bbps`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'BBPS Orders', exact: true }).waitFor();
  const card = (reference) => page.getByRole('article').filter({ hasText: `Ref ${reference}` });
  const [success, pending, failed, refunded] = ['TX-91', 'TX-92', 'TX-93', 'TX-94'].map(card);
  await success.waitFor();
  assert.equal(await page.getByRole('article').count(), 4);
  const listText = () => page.getByRole('article').evaluateAll((cards) => cards.map((element) => element.innerText.replace(/\s+/g, ' ').trim()));

  // 1. Cards: biller, masked account, reference, status, amount, logo/fallback icon, View Details.
  for (const [element, biller, account, status, amount] of [
    [success, 'Jio Prepaid', '•••• 6789', 'SUCCESS', '₹299.00'],
    [pending, 'Sample Electricity Board', '•••• 1234', 'INIT', '₹1,240.50'], // raw status shown; grouped as Pending
    [failed, 'Jio Prepaid', '•••• 6789', 'FAILED', '₹199.00'],
    [refunded, 'Sample Gas Biller', '•••• 4321', 'REFUNDED', '₹850.00'],
  ]) {
    await element.getByRole('heading', { name: biller, exact: true }).waitFor();
    await element.getByText(`Account ${account}`, { exact: true }).waitFor();
    await element.getByText(new RegExp(`^${status}$`, 'i')).waitFor();
    await element.getByText(amount, { exact: true }).waitFor();
    await element.getByRole('link', { name: /^View Details/ }).waitFor();
  }
  assert.equal(await success.locator('img').getAttribute('src'), logo);
  assert.equal(await pending.locator('img').count(), 0, 'no logo: category icon instead');
  assert.equal(await page.getByText('9123456789', { exact: false }).count(), 0, 'account numbers stay masked');
  snapshot.list = await listText();
  pass('cards: biller, masked account, Ref, Success/Pending/Failed/Refunded status, amount, logo or category icon, View Details');

  // 2. Layout at each width.
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    for (const element of [success, pending, failed, refunded]) {
      const box = await element.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}px: card inside the viewport`);
      assert.ok(await element.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), `${width}px: card content fits`);
      const view = await element.getByRole('link', { name: /^View Details/ }).boundingBox();
      assert.ok(view.height >= 44 && view.x >= box.x && view.x + view.width <= box.x + box.width, `${width}px: View Details inside the card, 44px tall`);
    }
    for (const name of ['Refresh', 'Next']) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox();
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `${width}px: ${name} visible and 44px tall`);
    }
    if (shots) await page.screenshot({ path: `${shots}/bbps-orders-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  pass('390, 820 and 1440 px: no horizontal scroll; cards, 44px View Details, Refresh and pagination inside the page');

  // 3. Search (biller, account, reference) and Clear.
  await page.setViewportSize({ width: 1440, height: 900 });
  const search = page.getByRole('textbox', { name: 'Search bill payments' });
  await search.fill('electricity');
  await pending.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  await search.fill('4321');
  await refunded.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  await search.fill('TX-93');
  await failed.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await success.waitFor();
  assert.equal(await page.getByRole('article').count(), 4);
  pass('search by biller, account digits and reference; Clear search restores all cards');

  // 4. Filters: Failed only; focus returns to Filters; Reset restores.
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await dialog.getByText('Failed', { exact: true }).click();
  if (shots) await page.screenshot({ path: `${shots}/bbps-filters-1440.png`, animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Apply Filters' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await failed.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  assert.equal(new URL(page.url()).searchParams.get('status'), 'FAILED');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-haspopup') === 'dialog');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await dialog.getByRole('button', { name: 'Reset', exact: true }).click();
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Apply Filters' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await success.waitFor();
  assert.equal(await page.getByRole('article').count(), 4);
  pass('Filters: Failed shows one card and updates the URL, focus returns to Filters; Reset restores all');

  // 5. Refresh and pagination.
  const before = historyReads;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('button[disabled]')?.textContent?.includes('Refresh'));
  assert.ok(historyReads > before, 'Refresh re-reads the history');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await card('TX-95').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('page'), '2');
  await page.getByText('Page 2', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await success.waitFor();
  pass('Refresh re-reads the history; Next/Previous switch pages and update the URL');

  // 6. Keyboard: View Details with visible focus opens details; the back link returns to the list.
  const view = refunded.getByRole('link', { name: /^View Details/ });
  await view.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await view.evaluate((link) => link === document.activeElement), true);
  assert.notEqual(await view.evaluate((link) => getComputedStyle(link).outlineStyle), 'none', 'visible focus outline');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/orders\/bbps\/94/);
  await page.getByRole('heading', { name: 'Sample Gas Biller', level: 1 }).waitFor();
  await page.getByText('Refund reference', { exact: true }).waitFor();
  snapshot.details = (await page.locator('h1').evaluate((h1) => h1.closest('div.mx-auto').innerText)).replace(/\s+/g, ' ').trim();
  if (shots) await page.screenshot({ path: `${shots}/bbps-details-94-1440.png`, fullPage: true, animations: 'disabled' });
  await page.getByRole('link', { name: 'BBPS Orders', exact: true }).click();
  await page.getByRole('heading', { name: 'BBPS Orders', exact: true }).waitFor();
  await success.waitFor();
  pass('View Details: visible keyboard focus, Enter opens the transaction details, the back link returns to the list');
  if (snapshotFile) await writeFile(snapshotFile, JSON.stringify(snapshot, null, 2));
} finally {
  await browser.close();
}
