import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// Shopping Orders listing (/orders/shopping): cards, RP Discount, search, filters, View Details and
// layouts at 390, 820 and 1440 px. Every API call is answered by a GET fixture; anything else outside
// the local dev server is aborted, and any write fails the check. No real order data is read or changed.
//   node scripts/check-shopping-orders-list-ui.mjs
//   SHOPPING_ORDERS_SHOTS=<dir>   saves full-page screenshots
const site = (process.env.SHOPPING_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const photo = 'https://cdn.rewardplanners.com/orders/list-fixture.png';
const shots = process.env.SHOPPING_ORDERS_SHOTS;
if (shots) await mkdir(shots, { recursive: true });

const orders = [
  { order_id: 501, status: 'delivered', payment_status: 'paid', total_amount: '1299.00', created_at: '2026-11-28T10:00:00+05:30',
    summary: { reward_discount: 50 }, items: [{ product_name: 'Wireless Earbuds Pro', image: photo, quantity: 1 }] },
  { order_id: 502, status: 'processing', payment_status: 'pending', total_amount: '649.50', created_at: '2026-11-20T10:00:00+05:30',
    items: [{ product_name: 'Desk Organiser Set', image: photo, quantity: 1 }, { product_name: 'Notebook', image: photo, quantity: 2 }] },
  { order_id: 503, status: 'cancelled', total_amount: '349.00', created_at: '2026-08-02T10:00:00+05:30',
    items: [{ product_name: 'Ceramic Coffee Mug', image: photo, quantity: 1 }] },
];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'shopping-list-fixture');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url() === photo) return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="16" fill="#eee4fb"/><path fill="#5a357c" d="M24 35h48v38H24z"/><path fill="none" stroke="#5a357c" stroke-width="5" d="M36 35V24h24v11"/></svg>' });
    return url.origin === origin && request.method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, (route) => {
    const request = route.request();
    assert.equal(request.method(), 'GET', `write attempted: ${request.method()} ${request.url()}`);
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Shopping Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/orders/orders-history') return ok({ orders });
    if (path === '/orders/order-details/501') return ok({ order: orders[0], items: orders[0].items });
    return ok([]);
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00+05:30'));
  await page.goto(`${site}/orders/shopping`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Shopping Orders', exact: true }).waitFor();
  const card = (name) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const delivered = card('Wireless Earbuds Pro');
  const processing = card('Desk Organiser Set');
  const cancelled = card('Ceramic Coffee Mug');
  await delivered.waitFor();
  assert.equal(await page.getByRole('article').count(), 3);

  // 1. Card content.
  for (const [element, id, date, total, badges] of [
    [delivered, 501, '28 Nov 2026', '₹1,299.00', ['Delivered', 'Payment paid']],
    [processing, 502, '20 Nov 2026', '₹649.50', ['Processing', 'Payment pending']],
    [cancelled, 503, '2 Aug 2026', '₹349.00', ['Cancelled']],
  ]) {
    await element.getByText(`#ORD-${id}`, { exact: true }).waitFor();
    await element.getByText(date, { exact: true }).waitFor();
    await element.getByText(total, { exact: true }).waitFor();
    await element.getByText('Order total', { exact: true }).waitFor();
    for (const badge of badges) await element.getByText(badge, { exact: true }).waitFor();
    assert.equal(await element.locator('img').getAttribute('src'), photo);
    await element.getByRole('link', { name: /^View Details/ }).waitFor();
  }
  await delivered.getByText('₹50 RP Discount', { exact: true }).waitFor();
  assert.equal(await processing.getByText(/RP Discount/).count(), 0);
  await processing.getByText('2 items', { exact: true }).waitFor();
  assert.equal(await cancelled.getByText(/Payment/).count(), 0);
  pass('cards: product, #ORD id, date, item count, status and payment badges, Order total, RP Discount and View Details');

  // 2. Layout at each width.
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    for (const element of [delivered, processing, cancelled]) {
      const box = await element.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}px: card inside the viewport`);
      assert.ok(await element.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), `${width}px: card content fits`);
      const view = await element.getByRole('link', { name: /^View Details/ }).boundingBox();
      assert.ok(view.height >= 44 && view.x >= box.x && view.x + view.width <= box.x + box.width, `${width}px: View Details inside the card, 44px tall`);
    }
    const discount = await delivered.getByText('₹50 RP Discount', { exact: true }).boundingBox();
    assert.ok(discount.x >= 0 && discount.x + discount.width <= width, `${width}px: RP Discount visible`);
    if (shots) await page.screenshot({ path: `${shots}/shopping-orders-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  pass('390, 820 and 1440 px: no horizontal scroll; cards, RP Discount and 44px View Details inside each card');

  // 3. Search.
  await page.setViewportSize({ width: 1440, height: 900 });
  const search = page.getByRole('searchbox', { name: 'Search shopping orders' });
  await search.fill('notebook');
  await processing.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  await search.fill('ORD-503');
  await cancelled.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  assert.equal(new URL(page.url()).searchParams.get('q'), 'ORD-503');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await delivered.waitFor();
  assert.equal(await page.getByRole('article').count(), 3);
  assert.equal(await search.evaluate((input) => input === document.activeElement), true);
  pass('search by product (item name) and order ID; Clear search restores all cards and refocuses the box');

  // 4. Filters.
  const filtersButton = page.getByRole('button', { name: /^Filters/ });
  const dialog = page.getByRole('dialog');
  await filtersButton.click();
  await dialog.getByText('Delivered', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply Filters' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await delivered.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  assert.equal(new URL(page.url()).searchParams.get('status'), 'delivered');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-haspopup') === 'dialog');
  await page.getByLabel('1 active filters').waitFor();
  await filtersButton.click();
  await dialog.getByRole('button', { name: 'Reset' }).click();
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Apply Filters' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await cancelled.waitFor();
  assert.equal(await page.getByRole('article').count(), 3);
  pass('Filters: Delivered shows one card, updates the URL and the active count, returns focus to Filters; Reset restores all');

  // 5. Keyboard: visible focus on View Details; Enter opens the order; Back to the list.
  const view = delivered.getByRole('link', { name: /^View Details/ });
  await view.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await view.evaluate((link) => link === document.activeElement), true);
  assert.notEqual(await view.evaluate((link) => getComputedStyle(link).outlineStyle), 'none', 'visible focus outline');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/orders\/shopping\/501$/);
  await page.getByRole('link', { name: 'Shopping Orders', exact: true }).click();
  await page.waitForURL(/\/orders\/shopping$/);
  await delivered.waitFor();
  pass('View Details: visible keyboard focus, Enter opens /orders/shopping/501, the details back link returns to the list');
} finally {
  await browser.close();
}
