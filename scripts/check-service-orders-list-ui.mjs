import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// Service Orders listing (/services/orders) with Paid, Pending and Failed payment cards.
// Every API call is answered by a fixture; anything else outside the local dev server is aborted,
// and only GET requests are allowed. No real order data is read or changed.
//   node scripts/check-service-orders-list-ui.mjs
//   SERVICE_ORDERS_SHOTS=<dir>   saves full-page screenshots at 390, 820 and 1440 px (and the open Filters dialog)
//   SERVICE_ORDERS_SNAPSHOT=<file> writes the visible card text as JSON (compare before/after a visual change)
const site = (process.env.SERVICES_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const image = 'https://cdn.rewardplanners.com/services/list-fixture.png';
const shots = process.env.SERVICE_ORDERS_SHOTS;
if (shots) await mkdir(shots, { recursive: true });

const order = (id, ref, name, payment, status, total, extra = {}) => ({
  parent_order_id: id, order_number: ref, payment_status: payment, status, total_amount: total, created_at: '2026-11-30T10:00:00+05:30',
  reward_coins_earned: 0, items: [{ id: Number(id.replace(/\D/g, '')) || 1, service_name: name, order_ref: ref, image_url: image, payment_status: payment, status, price: total }],
  ...extra,
});
const orders = [
  order('LIST-PAID', 'SP-ORD-2001', 'Marriage Certificate', 'paid', 'in_progress', 1499, { reward_coins_earned: 75, reward_coins_used: 120 }),
  order('LIST-PENDING', 'SP-ORD-2002', 'Passport Assistance', 'pending', 'pending_payment', 2499.5),
  order('LIST-FAILED', 'SP-ORD-2003', 'PAN Card Correction', 'failed', 'pending_payment', 349, { created_at: '2026-08-01T10:00:00+05:30' }),
];
const details = { ...orders[0], items: orders[0].items.map((item) => ({ ...item, documents: [], timeline: [{ status: 'Order Confirmed', completed: true }] })) };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'service-orders-list-fixture');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url() === image) return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="18" fill="#efe6fb"/><path fill="#5a2d8c" d="M30 22h28l10 10v42H30z"/><path fill="#fff" d="M38 44h22v4H38zm0 10h22v4H38zm0 10h14v4H38z"/></svg>' });
    return url.origin === origin && request.method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, (route) => {
    const request = route.request();
    assert.equal(request.method(), 'GET', `unexpected ${request.method()} ${request.url()}`);
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'List Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/service-orders/my-orders') return ok({ orders });
    if (path === '/service-orders/order-details/LIST-PAID') return ok(details);
    if (path === '/service-orders/payment-status/LIST-PAID') return ok({ payment_status: 'paid', payment_method: 'online' });
    return ok([]);
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00+05:30'));
  await page.goto(`${site}/services/orders`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Service Orders', exact: true }).waitFor();
  const card = (name) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const paid = card('Marriage Certificate');
  const pending = card('Passport Assistance');
  const failed = card('PAN Card Correction');
  await paid.waitFor();
  assert.equal(await page.getByRole('article').count(), 3);

  // 1. Card content per payment status (values come straight from the fixture).
  for (const [element, ref, total, payment, tone] of [
    [paid, 'SP-ORD-2001', '₹1,499.00', /Payment paid/i, /bg-emerald/],
    [pending, 'SP-ORD-2002', '₹2,499.50', /Payment pending/i, /bg-amber/],
    [failed, 'SP-ORD-2003', '₹349.00', /Payment failed/i, /bg-rose/],
  ]) {
    await element.getByText(ref, { exact: true }).waitFor();
    await element.getByText(`Order total ${total}`, { exact: true }).waitFor();
    assert.match(await element.getByText(payment).getAttribute('class'), tone);
    assert.equal(await element.locator('img').getAttribute('src'), image);
    await element.getByRole('link', { name: 'View order' }).waitFor();
  }
  assert.match(await paid.getByText('in progress', { exact: true }).locator('..').getAttribute('class'), /bg-blue/);
  await paid.getByText('+75 RP Coins earned', { exact: true }).waitFor();
  await paid.getByText('120 RP Coins used', { exact: true }).waitFor();
  await pending.getByText('0 RP Coins earned', { exact: true }).waitFor();
  assert.equal(await pending.getByText(/RP Coins used/).count(), 0);
  if (process.env.SERVICE_ORDERS_SNAPSHOT) await writeFile(process.env.SERVICE_ORDERS_SNAPSHOT, JSON.stringify(
    await page.getByRole('article').evaluateAll((cards) => cards.map((card) => card.innerText.replace(/\s+/g, ' ').trim())), null, 2));
  pass('Paid, Pending and Failed cards: reference, amount, status and payment badges (tones), thumbnail, RP Coins and View order');

  // 2. Layout at every width: no horizontal scroll, cards inside the viewport, readable buttons.
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    for (const element of [paid, pending, failed]) {
      const box = await element.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}px: card inside the viewport`);
      assert.ok(await element.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), `${width}px: card content fits`);
      const view = await element.getByRole('link', { name: 'View order' }).boundingBox();
      assert.ok(view.height >= 44 && view.x >= box.x && view.x + view.width <= box.x + box.width, `${width}px: View order inside the card, 44px tall`);
      const amount = await element.getByText(/^Order total ₹/).boundingBox();
      assert.ok(amount.x >= box.x && amount.x + amount.width <= box.x + box.width, `${width}px: amount inside the card`);
    }
    if (shots) await page.screenshot({ path: `${shots}/service-orders-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  pass('390, 820 and 1440 px: no horizontal scroll; cards, amounts and 44px View order buttons inside each card');

  // 3. Search.
  await page.setViewportSize({ width: 1440, height: 900 });
  const search = page.getByRole('searchbox', { name: 'Search service orders' });
  await search.fill('passport');
  await pending.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  await search.fill('SP-ORD-2003');
  await failed.waitFor();
  assert.equal(await page.getByRole('article').count(), 1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  assert.equal(await page.getByRole('article').count(), 3);
  assert.equal(await search.evaluate((input) => input === document.activeElement), true, 'focus returns to the search box');
  pass('search by name and reference, Clear search restores all cards and refocuses the box');

  // 4. Filters: last 30 days hides the August order; Reset brings it back.
  const dialog = page.getByRole('dialog', { name: 'Filter Orders' });
  await page.getByRole('button', { name: /^Filters/ }).click();
  await dialog.getByText('Last 30 days', { exact: true }).click();
  if (shots) await page.screenshot({ path: `${shots}/service-orders-filters-1440.png`, animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Apply Filters' }).click();
  await failed.waitFor({ state: 'detached' });
  await dialog.waitFor({ state: 'hidden' });
  await paid.waitFor();
  assert.equal(await page.getByRole('article').count(), 2);
  assert.equal(new URL(page.url()).searchParams.get('time'), '30d');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await dialog.getByRole('button', { name: 'Reset' }).click();
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Apply Filters' }).click();
  await failed.waitFor();
  assert.equal(await page.getByRole('article').count(), 3);
  pass('Filters: Last 30 days hides the older order and updates the URL; Reset restores all cards');

  // 5. Keyboard: visible focus on View order, Enter opens the order details.
  const view = paid.getByRole('link', { name: 'View order' });
  await view.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await view.evaluate((link) => link === document.activeElement), true);
  assert.notEqual(await view.evaluate((link) => getComputedStyle(link).outlineStyle), 'none', 'visible focus outline');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/services\/orders\/LIST-PAID$/);
  await page.getByRole('heading', { name: 'Service Order Confirmed' }).waitFor();
  await page.goBack();
  await paid.waitFor();
  pass('View order: visible keyboard focus, Enter opens /services/orders/LIST-PAID details, Back returns to the list');
} finally {
  await browser.close();
}
