import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// BBPS Order Details (/orders/bbps/:id) for Success (with fee and discount), Pending, Failed (reason) and
// Refunded (refund fields) transactions. Every API call is answered by a GET fixture; any write fails the
// check. No real recharge, payment or refund is read or changed.
//   node scripts/check-bbps-order-details-ui.mjs
//   BBPS_DETAILS_SHOTS=<dir>      saves screenshots (details at 390/820/1440 and per status; the list at 1440)
//   BBPS_DETAILS_SNAPSHOT=<file>  writes every visible label, value and status as JSON (compare before/after)
const site = (process.env.BBPS_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const logo = 'https://cdn.rewardplanners.com/bbps/details-fixture.png';
const shots = process.env.BBPS_DETAILS_SHOTS;
const snapshotFile = process.env.BBPS_DETAILS_SNAPSHOT;
if (shots) await mkdir(shots, { recursive: true });

const jio = { operator_name: 'Jio Prepaid', operator_category_name: 'Mobile Prepaid', utility_acc_no: '9123456789', logo_url: logo, sender_name: 'Sample Sender' };
const orders = [
  { ...jio, id: 71, transaction_id: 'TX-71', amount: 299, total_amount: 304, bill_amount: 299, processing_fee: 15, discount_amount: 10,
    final_status: 'SUCCESS', created_at: '2026-12-02T10:00:00+05:30' },
  { id: 72, transaction_id: 'TX-72', operator_name: 'Sample Electricity Board', operator_category_name: 'Electricity', utility_acc_no: '5550001234',
    amount: 1240.5, bbps_status: 'INIT', created_at: '2026-11-29T10:00:00+05:30' },
  { ...jio, id: 73, transaction_id: 'TX-73', amount: 199, final_status: 'FAILED', created_at: '2026-11-25T10:00:00+05:30', failure_reason: 'Sample operator rejection' },
  { id: 74, transaction_id: 'TX-74', operator_name: 'Sample Gas Biller', operator_category_name: 'Gas', utility_acc_no: '7770004321', amount: 850,
    final_status: 'REFUNDED', created_at: '2026-08-10T10:00:00+05:30', refund_reference: 'REF-74', refund_amount: 850, refund_status: 'Completed' },
];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);
const snapshot = {};
let historyReads = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'bbps-details-fixture');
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
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'BBPS Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/bills/order-history') { historyReads += 1; return ok({ orders, total: 4, totalPages: 1, currentPage: 1 }); }
    return ok([]);
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00+05:30'));
  const open = async (id, biller) => {
    await page.goto(`${site}/orders/bbps/${id}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: biller, level: 1 }).waitFor();
  };
  const capture = () => page.locator('h1').evaluate((h1) => h1.closest('div.mx-auto').innerText.replace(/\s+/g, ' ').trim());
  const detail = (label) => page.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('..').locator('dd');

  // 1. Success: overview tiles, biller details, payment summary with real fee and discount.
  await open(71, 'Jio Prepaid');
  for (const text of ['Bill payment details', 'Biller Details', 'Transaction Status', 'Payment Summary']) await page.getByText(text, { exact: true }).waitFor();
  assert.equal(await detail('Reference').textContent(), 'TX-71');
  assert.equal(await detail('Operator').textContent(), 'Jio Prepaid');
  assert.equal(await detail('Service category').textContent(), 'Mobile Prepaid');
  assert.equal(await detail('Sender').textContent(), 'Sample Sender');
  for (const text of await detail('Utility account').allTextContents()) assert.equal(text, '•••• 6789');
  assert.equal(await page.getByText('9123456789', { exact: false }).count(), 0, 'account stays masked');
  assert.equal(await detail('Bill / recharge amount').textContent(), '₹299.00');
  assert.equal(await detail('Processing fees').textContent(), '₹15.00');
  assert.equal(await detail('Discount').textContent(), '−₹10.00');
  for (const text of await detail('Transaction amount').allTextContents()) assert.equal(text, '₹304.00');
  assert.equal(await page.getByText('SUCCESS', { exact: true }).count(), 2, 'status in the overview and the status panel');
  snapshot[71] = await capture();
  pass('Success: reference, date, masked account, operator, category, sender, bill/fee/discount and transaction amount');

  // 2. Layout at each width + Refresh.
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    const refresh = await page.getByRole('button', { name: 'Refresh', exact: true }).boundingBox();
    assert.ok(refresh.height >= 44 && refresh.x >= 0 && refresh.x + refresh.width <= width, `${width}px: Refresh visible, 44px tall`);
    const biller = await page.getByRole('heading', { name: 'Biller Details' }).locator('xpath=ancestor::section[1]').boundingBox();
    const summary = await page.getByRole('heading', { name: 'Payment Summary' }).locator('xpath=ancestor::section[1]').boundingBox();
    for (const box of [biller, summary]) assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}px: sections inside the page`);
    assert.ok(width >= 1024 ? summary.x > biller.x + biller.width - 1 : summary.y > biller.y, `${width}px: ${width >= 1024 ? 'two columns' : 'stacked'}`);
    if (shots) await page.screenshot({ path: `${shots}/bbps-details-71-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const before = historyReads;
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await refresh.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await refresh.evaluate((element) => element === document.activeElement), true);
  assert.notEqual(await refresh.evaluate((element) => getComputedStyle(element).outlineStyle), 'none', 'Refresh: visible focus');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.ok(historyReads > before, 'Refresh re-reads the transaction');
  pass('390, 820 and 1440 px: no horizontal scroll, two columns on desktop and stacked below; Refresh has visible focus and re-reads');

  // 3. Pending, Failed and Refunded.
  await open(72, 'Sample Electricity Board');
  assert.equal(await page.getByText('INIT', { exact: true }).count(), 2);
  for (const text of await detail('Transaction amount').allTextContents()) assert.equal(text, '₹1,240.50');
  assert.equal(await page.getByText('Processing fees').count(), 0, 'no invented fees');
  assert.equal(await page.getByText('Discount', { exact: true }).count(), 0, 'no invented discount');
  snapshot[72] = await capture();
  await open(73, 'Jio Prepaid');
  assert.equal(await page.getByText('FAILED', { exact: true }).count(), 2);
  await page.getByText('Sample operator rejection', { exact: true }).waitFor();
  assert.equal(await page.getByText('Refund status', { exact: true }).count(), 0);
  snapshot[73] = await capture();
  if (shots) await page.screenshot({ path: `${shots}/bbps-details-73-1440.png`, fullPage: true, animations: 'disabled' });
  await open(74, 'Sample Gas Biller');
  assert.equal(await page.getByText('REFUNDED', { exact: true }).count(), 2);
  assert.equal(await detail('Refund reference').textContent(), 'REF-74');
  assert.equal(await detail('Refund amount').textContent(), '₹850.00');
  assert.equal(await detail('Refund status').textContent(), 'Completed');
  snapshot[74] = await capture();
  if (shots) await page.screenshot({ path: `${shots}/bbps-details-74-1440.png`, fullPage: true, animations: 'disabled' });
  pass('Pending (INIT, no invented fees), Failed (reason, no refund fields) and Refunded (reference, amount, status)');

  // 4. Back link: keyboard to the list; list layout unchanged (screenshot for comparison).
  const back = page.getByRole('link', { name: 'BBPS Orders', exact: true });
  await back.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.notEqual(await back.evaluate((element) => getComputedStyle(element).outlineStyle), 'none', 'Back link: visible focus');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'BBPS Orders', exact: true }).waitFor();
  await page.getByRole('article').first().waitFor();
  assert.equal(await page.getByRole('article').count(), 4);
  if (shots) await page.screenshot({ path: `${shots}/bbps-list-1440.png`, fullPage: true, animations: 'disabled' });
  pass('BBPS Orders back link: visible keyboard focus, Enter returns to the list');
  if (snapshotFile) await writeFile(snapshotFile, JSON.stringify(snapshot, null, 2));
} finally {
  await browser.close();
}
