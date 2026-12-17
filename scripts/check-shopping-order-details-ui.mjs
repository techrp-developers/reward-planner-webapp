import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// Shopping Order Details (/orders/shopping/:id) with three fixture orders: in transit (paid, discounts,
// two items), cancelled (reason) and placed (Cancel Order dialog opened and closed, never submitted).
// Every API call is answered by a GET fixture; any write fails the check.
//   node scripts/check-shopping-order-details-ui.mjs
//   SHOPPING_DETAILS_SHOTS=<dir>      saves full-page screenshots
//   SHOPPING_DETAILS_SNAPSHOT=<file>  writes every visible label, amount and status as JSON (compare before/after)
const site = (process.env.SHOPPING_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const photo = 'https://cdn.rewardplanners.com/orders/details-fixture.png';
const shots = process.env.SHOPPING_DETAILS_SHOTS;
const snapshotFile = process.env.SHOPPING_DETAILS_SNAPSHOT;
if (shots) await mkdir(shots, { recursive: true });

const address = { contact_name: 'Sample Recipient', contact_phone: '0000000000', address1: '42 Sample Road', city: 'Pune', zipcode: '411040' };
const details = {
  601: {
    order: { order_id: 601, status: 'in_transit', payment_status: 'paid', total_amount: '1497.07', created_at: '2026-11-27T10:00:00+05:30', address },
    items: [
      { order_item_id: 1, product_name: 'Wireless Earbuds Pro', image_url: photo, quantity: 1, price: 1299, item_total: 1299 },
      { order_item_id: 2, product_name: 'USB-C Cable', image_url: photo, quantity: 2, price: 163.535, item_total: 327.07 },
    ],
    summary: { item_total: 1626.07, shipping_total: 33, reward_discount: 112, bag_discount: 50, order_total: 1497.07 },
  },
  602: {
    order: { order_id: 602, status: 'cancelled', total_amount: '349.00', created_at: '2026-11-20T10:00:00+05:30', cancellation_reason: 'Sample cancellation reason', address },
    items: [{ order_item_id: 3, product_name: 'Ceramic Coffee Mug', image_url: photo, quantity: 1, price: 349, item_total: 349 }],
    summary: { item_total: 349, shipping_total: 0, reward_discount: 0, bag_discount: 0, order_total: 349 },
  },
  603: {
    order: { order_id: 603, status: 'placed', payment_status: 'paid', total_amount: '899.00', created_at: '2026-12-01T10:00:00+05:30', address },
    items: [{ order_item_id: 4, product_name: 'Desk Lamp', image_url: photo, quantity: 1, price: 899, item_total: 899 }],
    summary: { item_total: 899, shipping_total: 0, reward_discount: 0, bag_discount: 0, order_total: 899 },
  },
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);
const snapshot = {};
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'shopping-details-fixture');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url() === photo) return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="16" fill="#eee4fb"/><path fill="#5a357c" d="M24 35h48v38H24z"/></svg>' });
    return url.origin === origin && request.method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, (route) => {
    const request = route.request();
    assert.equal(request.method(), 'GET', `write attempted: ${request.method()} ${request.url()}`);
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Details Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    const match = path.match(/^\/orders\/order-details\/(\d+)$/);
    if (match && details[match[1]]) return route.fulfill({ json: details[match[1]] });
    if (path === '/orders/cancellation-reasons') return route.fulfill({ json: { reasons: [{ id: 5, reason: 'Ordered by mistake' }] } });
    if (path === '/orders/orders-history') return ok({ orders: Object.values(details).map(({ order, items }) => ({ ...order, items })) });
    return ok([]);
  });
  const page = await context.newPage();
  const open = async (id) => {
    await page.goto(`${site}/orders/shopping/${id}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: `Order #ORD-${id}` }).waitFor();
    await page.getByText(/^Ordered Items/).waitFor();
  };
  const breakdown = (label) => page.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('..').locator('dd');
  // Every visible text in the main content, in order (decorations have no text).
  const capture = () => page.evaluate(() => {
    const root = document.querySelector('h1')?.closest('div.mx-auto');
    return root.innerText.split('\n').map((line) => line.trim()).filter(Boolean);
  });

  // 1. In transit, paid, two items, discounts.
  await open(601);
  for (const text of ['In Transit', 'Payment paid', '27 Nov 2026', 'Sample Recipient', '0000000000']) await page.getByText(text, { exact: true }).first().waitFor();
  await page.getByText('Tracking Progress', { exact: true }).waitFor();
  assert.equal(await page.getByRole('listitem').filter({ hasText: /confirmed$/ }).count(), 3, 'Placed, Processing and Shipped confirmed');
  await page.getByRole('heading', { name: 'Ordered Items (2)' }).waitFor();
  for (const text of ['Qty: 1', 'Qty: 2', '₹1,299.00 per item', '₹163.54 per item']) await page.getByText(text, { exact: true }).waitFor();
  for (const [label, value] of [['Items subtotal', '₹1,626.07'], ['Shipping charges', '₹33.00'], ['RP Coins reward discount', '−₹112.00'],
    ['Bag discount', '−₹50.00'], ['Order total', '₹1,497.07']]) assert.equal(await breakdown(label).textContent(), value, label);
  assert.equal(await breakdown('Payment status').textContent(), 'Payment paid');
  assert.equal(await page.getByText('The reported breakdown differs from the order total.').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Cancel Order' }).count(), 0);
  snapshot[601] = await capture();
  pass('ORD-601: statuses, date, tracking (3 confirmed), 2 items with quantity and prices, address, full breakdown and total');

  // 2. Layout at each width (two columns on desktop, stacked below).
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    const items = await page.getByRole('heading', { name: 'Ordered Items (2)' }).locator('xpath=ancestor::section[1]').boundingBox();
    const pay = await page.getByRole('heading', { name: 'Payment Breakdown' }).locator('xpath=ancestor::section[1]').boundingBox();
    for (const box of [items, pay]) assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}px: sections inside the page`);
    // Desktop: the breakdown sits in the right-hand column (below the address card); otherwise below the items.
    assert.ok(width >= 1024 ? pay.x > items.x + items.width - 1 : pay.y > items.y + items.height - 1,
      `${width}px: ${width >= 1024 ? 'two columns' : 'stacked'}`);
    if (shots) await page.screenshot({ path: `${shots}/details-601-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  pass('390, 820 and 1440 px: no horizontal scroll; two columns on desktop, stacked on tablet and mobile');

  // 3. Cancelled order.
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(602);
  await page.getByText('Cancelled', { exact: true }).first().waitFor();
  await page.getByText('Sample cancellation reason', { exact: true }).waitFor();
  assert.equal(await page.getByText('Tracking Progress').count(), 0);
  assert.equal(await page.getByText('RP Coins reward discount', { exact: true }).count(), 1);
  assert.equal(await breakdown('RP Coins reward discount').textContent(), '₹0.00');
  assert.equal(await breakdown('Order total').textContent(), '₹349.00');
  assert.equal(await page.getByRole('button', { name: 'Cancel Order' }).count(), 0);
  snapshot[602] = await capture();
  if (shots) await page.screenshot({ path: `${shots}/details-602-1440.png`, fullPage: true, animations: 'disabled' });
  pass('ORD-602: cancelled status and reason, no tracking, no Cancel Order, amounts unchanged');

  // 4. Placed order: Cancel Order opens the dialog with reasons; Back closes it. Nothing is submitted.
  await open(603);
  const cancel = page.getByRole('button', { name: 'Cancel Order', exact: true });
  await cancel.focus();
  assert.notEqual(await cancel.evaluate((element) => getComputedStyle(element).outlineStyle), 'none', 'Cancel Order: visible focus');
  await cancel.click();
  await page.getByText('Cancel Order #ORD-603', { exact: true }).waitFor();
  await page.locator('select').filter({ has: page.locator('option', { hasText: 'Ordered by mistake' }) }).waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByText('Cancel Order #ORD-603', { exact: true }).waitFor({ state: 'detached' });
  snapshot[603] = await capture();
  if (shots) await page.screenshot({ path: `${shots}/details-603-390.png`, fullPage: true, animations: 'disabled' });
  pass('ORD-603: Cancel Order has visible focus, opens the reason dialog, Back closes it (no cancellation sent)');

  // 5. Back link: keyboard focus and navigation to the list.
  const back = page.getByRole('link', { name: 'Shopping Orders', exact: true });
  await back.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await back.evaluate((element) => element === document.activeElement), true);
  assert.notEqual(await back.evaluate((element) => getComputedStyle(element).outlineStyle), 'none', 'Back link: visible focus');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/orders\/shopping$/);
  await page.getByRole('heading', { name: 'Shopping Orders', exact: true }).waitFor();
  pass('Shopping Orders back link: visible keyboard focus, Enter returns to the list');
  if (snapshotFile) await writeFile(snapshotFile, JSON.stringify(snapshot, null, 2));
} finally {
  await browser.close();
}
