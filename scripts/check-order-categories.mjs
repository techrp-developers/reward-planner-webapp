import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { bbpsCutoff, bbpsMoney, bbpsStatus, bbpsStatusGroup, maskBbpsAccount } from '../src/modules/profile/bbpsOrderData.ts';
import {
  normalizeShoppingOrder, shipmentStage, shoppingAmount, shoppingBreakdownMatchesTotal, shoppingDateCutoff, shoppingItemTotal, shoppingOrderTotal, shoppingPaymentStatus,
} from '../src/modules/profile/shoppingOrderData.ts';

assert.equal(normalizeShoppingOrder({ data: { order: { id: 163 }, items: [{ product_name: 'Desk Lamp' }] } }).items.length, 1);
assert.equal(normalizeShoppingOrder({ data: { order: { id: 163 } } }).items, undefined);
assert.deepEqual(normalizeShoppingOrder({ data: { order: { id: 163, items: [] } } }).items, []);
assert.deepEqual(normalizeShoppingOrder({ data: { order: { id: 163, items: [null] }, items: [{ product_name: 'Desk Lamp' }] } }).items,
  [{ product_name: 'Desk Lamp' }]);
assert.equal(shipmentStage('cancelled'), -1);
assert.equal(shipmentStage('pending_payment'), -1);
assert.equal(shipmentStage('completed'), 3);
assert.equal(bbpsStatusGroup(bbpsStatus({ final_status: ' refunded ', bbps_status: 'PAID' })), 'REFUNDED');
assert.equal(bbpsStatusGroup(bbpsStatus({ bbps_status: 'INIT' })), 'PENDING');
assert.equal(maskBbpsAccount('9123456789'), '•••• 6789');
assert.equal(maskBbpsAccount('1234'), '••••');
assert.equal(bbpsMoney('0'), '₹0.00');
assert.equal(bbpsMoney(null), undefined);
assert.equal(bbpsCutoff('3m', new Date(2027, 4, 31)), new Date(2027, 1, 28).getTime());
assert.equal(shoppingAmount(null, false, ' ', 'unavailable'), undefined);
assert.equal(shoppingOrderTotal({ total_amount: 'unavailable', total: 0 }, { total_amount: 1497.07 }), 0);
assert.equal(shoppingOrderTotal({ total_amount: null }, { total_amount: '1497.07' }), 1497.07);
assert.equal(normalizeShoppingOrder({ data: { order: { id: 163, total_amount: null }, total_amount: '1497.07' } }).total_amount, 1497.07);
assert.equal(shoppingPaymentStatus({ total_amount: 1497.07, status: 'cancelled' }), undefined);
assert.equal(shoppingItemTotal({ price: 0, quantity: 2 }), 0);
assert.equal(shoppingItemTotal({ quantity: 2 }), undefined);
assert.equal(shoppingItemTotal({ item_total: 0, total_amount: 100, quantity: 1, price: 100 }), 0);
assert.equal(shoppingDateCutoff('3m', new Date(2027, 4, 31)), new Date(2027, 1, 28).getTime());

const origin = 'http://localhost:5173';
const site = origin + '/employee-login';
const api = 'https://rewardplanners.com/api/crm/v1';
const screenshots = '.services-validation/all-orders';
const shoppingScreenshots = '.services-validation/shopping-orders';
const bbpsScreenshots = '.services-validation/bbps-orders';
await mkdir(screenshots, { recursive: true });
await mkdir(shoppingScreenshots, { recursive: true });
await mkdir(bbpsScreenshots, { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const photo = 'https://cdn.rewardplanners.com/orders/fixture-product.png';
const trimmer = 'Intimate Body Trimmer With Charging Base, Display and Light';
const shopping = [
  null,
  { order_id: 163, status: 'cancelled', total_amount: 'unavailable', created_at: '2026-11-27T10:00:00Z', items: [{ product_name: trimmer }] },
  { order_id: 165, status: 'in_transit', total_amount: '0.00', payment_status: 'paid', created_at: '2026-09-14T10:00:00Z',
    items: [{ product_name: 'Desk Lamp', image: photo, quantity: 1, price: 0, reward_coins_used: 162 }, { product_name: 'USB Cable', quantity: 2, price: 0 }] },
  { order_id: 166, status: 'processing', total: '650.00', payment_status: 'pending', created_at: '2026-07-14T10:00:00Z',
    summary: { reward_discount: '25.50' }, items: [{ product_name: 'Keyboard', image: photo }] },
  { order_id: 167, status: 'delivered', total_amount: 225, created_at: '2026-04-01T10:00:00Z',
    summary: { reward_discount: 0 }, reward_discount: 162, items: [{ product_name: 'Notebook', image: photo }] },
  ...Array.from({ length: 20 }, (_, index) => ({ order_id: 200 + index, status: 'placed', created_at: '2026-02-14T10:00:00Z' })),
];
const trimmerDetails = {
  order: { order_id: 163, status: 'cancelled', total_amount: '1497.07', created_at: '2026-11-27T10:00:00Z', cancellation_reason: 'Sample cancellation reason' },
  items: [{
    order_item_id: 217, product_name: trimmer, image_url: photo, quantity: 1, price: 1626.07,
    item_total: 1464.07, reward_discount: 162, reward_coins_used: 162,
  }],
  summary: {
    item_total: 1626.07, shipping_total: 33, reward_discount: 162, reward_coins_used: 0,
    reward_coins_earned: 0, reward_coins_potential: 73, bag_discount: 0, order_total: 1497.07,
  },
};
for (const response of [trimmerDetails, { data: trimmerDetails }]) {
  const order = normalizeShoppingOrder(response);
  assert.equal(order.product_total, 1626.07);
  assert.equal(order.shipping_total, 33);
  assert.equal(order.reward_discount, 162);
  assert.equal(order.summary_reward_discount, 162);
  assert.equal(order.bag_discount, 0);
  assert.equal(shoppingItemTotal(order.items[0]), 1464.07);
  assert.equal(shoppingOrderTotal(order), 1497.07);
  assert.equal(shoppingBreakdownMatchesTotal(order), true);
}
const mismatch = normalizeShoppingOrder({ order: { order_id: 166, total_amount: 650 }, summary: {
  item_total: 640, shipping_total: 0, reward_discount: 0, bag_discount: 0, order_total: 640,
} });
assert.equal(shoppingBreakdownMatchesTotal(mismatch), false);
assert.equal(shoppingOrderTotal(mismatch), 650);
const partial = normalizeShoppingOrder({ order: { order_id: 1, total_amount: 'unavailable', shipping_total: 0 }, summary: {
  item_total: null, reward_discount: 'invalid', shipping_total: 'invalid', order_total: '4.50',
}, items: [{ reward_discount: 10, reward_coins_used: 10 }, { reward_discount: 20, reward_coins_used: 20 }] });
assert.equal(shoppingOrderTotal(partial), 4.5);
assert.equal(partial.shipping_total, 0);
assert.equal(partial.product_total, undefined);
assert.equal(partial.reward_discount, undefined);
assert.equal(shoppingBreakdownMatchesTotal(partial), undefined);
const legacyDiscount = normalizeShoppingOrder({ order: { order_id: 2, reward_discount: 35 } });
assert.equal(legacyDiscount.reward_discount, 35);
assert.equal(legacyDiscount.summary_reward_discount, undefined);
const service = { parent_order_id: 'TEST-PAID-ORDER', total_amount: 1, amount_paid: 1, payment_status: 'paid', status: 'documents_pending',
  items: [{ id: 1137, service_order_id: 1137, service_id: 8, service_name: 'Marriage Certificate', variant_name: 'Default',
    price: 1, status: 'documents_pending', order_ref: 'SP-ORD-TEST' }] };
const bill = { id: 'TEST-BILL', operator_name: 'Test Electricity', amount: 250, final_status: 'SUCCESS', created_at: '2026-11-27' };
const jio = { operator_name: 'Jio Prepaid', operator_category_name: 'Mobile Prepaid', utility_acc_no: '9123456789', logo_url: photo };
const bbpsOrders = [
  { ...jio, id: 81, transaction_id: 'TX-81', amount: 198, final_status: 'FAILED', created_at: '2026-11-27', failure_reason: 'Sample operator rejection' },
  { ...jio, id: 80, transaction_id: 'TX-80', amount: 579, final_status: 'FAILED', created_at: '2026-09-10' },
  { ...jio, id: 78, transaction_id: 'TX-78', amount: 77, final_status: 'REFUNDED', created_at: '2026-11-20',
    bill_amount: 77, processing_fee: 0, refund_reference: 'REF-78', refund_amount: 77, refund_status: 'Pending' },
  { ...jio, id: 79, transaction_id: 'TX-79', amount: 77, final_status: 'REFUNDED', created_at: '2026-11-20' },
  { id: 77, transaction_id: 'TX-77', operator_name: 'Sample Gas Biller', amount: 250, bbps_status: 'RETRYING', created_at: '2026-07-01' },
];
const calls = [];
let bbpsUnavailable = true;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'isolated-order-categories');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url() === photo && request.method() === 'GET') return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="16" fill="#eee4fb"/><path fill="#5a357c" d="M24 35h48v38H24z"/><path fill="none" stroke="#5a357c" stroke-width="5" d="M36 35V24h24v11"/></svg>',
    });
    return url.origin === origin && request.method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname)
      ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/crm/v1', '');
    assert.equal(request.method(), 'GET', `Unexpected write to ${path}`);
    calls.push(path);
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Order Tester', email: 'test@example.test' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/orders/orders-history') return ok({ orders: shopping });
    if (path === '/orders/order-details/163') return route.fulfill({ json: trimmerDetails });
    if (path === '/orders/order-details/164') return ok({ order: { order_id: 164, status: 'pending_payment', total_amount: 99 } });
    if (path === '/orders/order-details/165') return ok({
      ...shopping.find((entry) => entry?.order_id === 165), product_total: 0, shipping_total: 0,
      address: { name: 'Sample Recipient', address1: '42 Sample Road', city: 'Pune' },
    });
    if (path === '/orders/order-details/166') return ok({
      order: { order_id: 166, status: 'processing', total_amount: 650 },
      summary: { item_total: 640, shipping_total: 0, reward_discount: 0, bag_discount: 0, order_total: 640 },
    });
    if (path === '/service-orders/my-orders') return ok({ orders: [service] });
    if (path === '/service-orders/order-details/TEST-PAID-ORDER') return ok(service);
    if (path === '/service-orders/payment-status/TEST-PAID-ORDER') return ok({ payment_status: 'paid' });
    if (path === '/service-order-documents/documents/1137') return ok({ uploaded_documents: [] });
    if (path === '/service-order-documents/required-documents/1137') return ok([{ id: 22, document_name: 'Aadhaar Card', is_mandatory: 1 }]);
    if (path === '/bills/order-history') {
      if (bbpsUnavailable) return route.fulfill({ status: 503, json: { success: false } });
      assert.equal(url.searchParams.get('limit'), '50');
      return ok({ orders: url.searchParams.get('page') === '2' ? [bill] : bbpsOrders, totalPages: 2, total: bbpsOrders.length + 1 });
    }
    return ok([]);
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-11-28T10:00:00Z'));
  const go = (path) => page.goto(site + path, { waitUntil: 'domcontentloaded' });
  await go('/profile');
  await page.getByRole('button', { name: /My Orders/ }).click();
  const landing = page.getByRole('heading', { name: 'One place for every order', exact: true });
  await landing.waitFor();
  assert.ok(!calls.includes('/orders/orders-history'));
  const profile = page.getByRole('link', { name: 'Back to Profile', exact: true });
  await profile.click();
  await page.getByRole('button', { name: /My Orders/ }).waitFor();
  await page.goBack({ waitUntil: 'commit' });
  await landing.waitFor();
  const categories = page.getByRole('navigation', { name: 'Order categories' });
  assert.equal(await categories.getByRole('link').count(), 3);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 1200 : 900 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const layout = await categories.getByRole('link').evaluateAll((cards) =>
      cards.map((card) => ({ y: card.offsetTop, height: card.offsetHeight, fits: card.scrollWidth <= card.clientWidth })));
    assert.ok(layout.every(({ height, fits }) => fits && height >= 44));
    assert.ok(width === 390 ? layout[0].y < layout[1].y && layout[1].y < layout[2].y :
      layout.every(({ y }) => y === layout[0].y));
    await page.screenshot({ path: `${screenshots}/all-orders-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await profile.focus();
  await page.keyboard.press('Tab');
  const shoppingLink = categories.getByRole('link', { name: /Shopping Orders/ });
  assert.ok(await shoppingLink.evaluate((link) => link === document.activeElement && getComputedStyle(link).outlineStyle !== 'none'));
  await page.keyboard.press('Enter');
  const shoppingHeading = page.getByRole('heading', { name: 'Shopping Orders', exact: true });
  await shoppingHeading.waitFor();
  const card = (name) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const cancelled = card(trimmer);
  await cancelled.getByText('₹1,497.07', { exact: true }).waitFor();
  await cancelled.getByText('Cancelled', { exact: true }).waitFor();
  await cancelled.getByText('₹162 RP Discount', { exact: true }).waitFor();
  assert.equal(await cancelled.locator('img').getAttribute('src'), photo);
  assert.equal(await cancelled.getByText(/Payment paid/i).count(), 0);
  const multi = card('Desk Lamp');
  await multi.getByText('2 items', { exact: true }).waitFor();
  await multi.getByText('₹0.00', { exact: true }).waitFor();
  await multi.getByText(/Payment paid/i).waitFor();
  await card('Keyboard').getByText('₹25.50 RP Discount', { exact: true }).waitFor();
  await card('Notebook').waitFor();
  assert.equal(await multi.getByText(/RP Discount/).count(), 0);
  assert.equal(await card('Notebook').getByText(/RP Discount/).count(), 0);
  for (const id of [165, 166, 167, 219]) assert.ok(!calls.includes(`/orders/order-details/${id}`));
  assert.equal(calls.filter((path) => path === '/orders/order-details/163').length, 1);

  const shoppingSearch = page.getByRole('searchbox', { name: 'Search shopping orders' });
  const openFilters = page.getByRole('button', { name: /^Filters/ });
  const shoppingFilters = page.getByRole('dialog', { name: 'Filter Orders' });
  const pick = (name) => shoppingFilters.getByText(name, { exact: true }).click();
  const apply = async () => {
    await shoppingFilters.getByRole('button', { name: 'Apply Filters' }).click();
    await shoppingFilters.waitFor({ state: 'hidden' });
  };
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const discountBadge = await cancelled.getByText('₹162 RP Discount', { exact: true }).boundingBox();
    assert.ok(discountBadge.x >= 0 && discountBadge.x + discountBadge.width <= width);
    await page.screenshot({ path: `${shoppingScreenshots}/list-${width}.png`, animations: 'disabled' });
    await openFilters.click();
    await shoppingFilters.waitFor();
    assert.ok(await shoppingFilters.getByRole('radio', { name: 'All time', exact: true }).isChecked());
    assert.ok(await shoppingFilters.getByRole('radio', { name: 'All', exact: true }).isChecked());
    const bounds = await shoppingFilters.boundingBox();
    assert.ok(width === 390 ? bounds.width === width && Math.abs(bounds.y + bounds.height - 900) < 2 : bounds.width <= 560 && bounds.x > 0);
    await page.screenshot({ path: `${shoppingScreenshots}/filters-${width}.png`, animations: 'disabled' });
    if (width === 390) {
      await page.setViewportSize({ width, height: 390 });
      await shoppingFilters.getByText('Payment Pending', { exact: true }).scrollIntoViewIfNeeded();
      const applyPosition = await shoppingFilters.getByRole('button', { name: 'Apply Filters' }).boundingBox();
      assert.ok(applyPosition.y + applyPosition.height <= 390);
      await page.setViewportSize({ width, height: 900 });
    }
    if (width === 820) await page.mouse.click(8, 8);
    else await page.keyboard.press('Escape');
    await shoppingFilters.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-haspopup') === 'dialog');
  }
  const changeFilters = async (time, status) => {
    await openFilters.click();
    await pick(time);
    await pick(status);
    await apply();
  };
  await changeFilters('Last 30 days', 'All');
  await cancelled.waitFor();
  assert.equal(await multi.count(), 0);
  await changeFilters('Last 3 months', 'In Transit');
  await multi.waitFor();
  assert.equal(await cancelled.count(), 0);
  await changeFilters('Last 6 months', 'Processing');
  await card('Keyboard').waitFor();
  await openFilters.click();
  await shoppingFilters.getByRole('button', { name: 'Reset', exact: true }).click();
  assert.ok(await shoppingFilters.getByRole('radio', { name: 'All time', exact: true }).isChecked());
  await apply();
  await card('Notebook').waitFor();
  await shoppingSearch.fill('USB Cable');
  await page.waitForURL((url) => url.searchParams.get('q') === 'USB Cable');
  await multi.waitFor();
  assert.equal(await cancelled.count(), 0);
  await multi.getByRole('link', { name: /View Details/ }).click();
  await page.getByRole('heading', { name: 'Ordered Items (2)', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'USB Cable', exact: true }).waitFor();
  await page.getByText('Sample Recipient', { exact: true }).waitFor();
  const breakdownAmount = (label) => page.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('..').locator('dd');
  assert.equal(await breakdownAmount('Shipping charges').textContent(), '₹0.00');
  assert.equal(await page.getByText('RP Coins reward discount', { exact: true }).count(), 0);
  await page.goBack({ waitUntil: 'commit' });
  await shoppingHeading.waitFor();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await shoppingSearch.fill('Marriage');
  await page.getByText('No shopping orders match these filters.').waitFor();
  await changeFilters('Last 30 days', 'Cancelled');
  await shoppingSearch.fill('163');
  await page.waitForURL((url) => url.searchParams.get('q') === '163');
  await page.getByLabel('2 active filters').waitFor();
  await cancelled.getByText('₹162 RP Discount', { exact: true }).waitFor();
  assert.equal(calls.filter((path) => path === '/orders/order-details/163').length, 1);
  await cancelled.getByRole('link', { name: /View Details/ }).click();
  await page.getByText('Ordered Items (1)').waitFor();
  assert.equal(await page.getByText('Tracking Progress').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Cancel Order', exact: true }).count(), 0);
  await page.getByText('Sample cancellation reason', { exact: true }).waitFor();
  for (const [label, value] of [
    ['Items subtotal', '₹1,626.07'],
    ['Shipping charges', '₹33.00'],
    ['RP Coins reward discount', '−₹162.00'],
    ['Bag discount', '₹0.00'],
    ['Order total', '₹1,497.07'],
  ]) assert.equal(await breakdownAmount(label).textContent(), value);
  assert.equal(await page.getByText('−₹162.00', { exact: true }).count(), 1);
  assert.equal(await page.getByText('RP Coins Redeemed', { exact: true }).count(), 0);
  assert.equal(await page.getByText('The reported breakdown differs from the order total.').count(), 0);
  await page.getByText('₹1,464.07', { exact: false }).waitFor();
  assert.equal(await page.getByText('Payment status', { exact: true }).count(), 0);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 1100 : 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `${shoppingScreenshots}/details-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Order #ORD-163' }).waitFor();
  await page.getByText('Ordered Items (1)').waitFor();
  await page.goBack({ waitUntil: 'commit' });
  await shoppingHeading.waitFor();
  assert.equal(new URL(page.url()).searchParams.get('status'), 'cancelled');
  assert.equal(new URL(page.url()).searchParams.get('time'), '30d');
  assert.equal(new URL(page.url()).searchParams.get('q'), '163');
  await cancelled.getByText('₹1,497.07', { exact: true }).waitFor();
  await cancelled.getByText('₹162 RP Discount', { exact: true }).waitFor();
  await page.goBack({ waitUntil: 'commit' });
  await landing.waitFor();
  assert.ok(!calls.includes('/service-orders/my-orders'));
  await go('/profile?tab=orders&orderId=164&status=pending');
  await page.getByText('The order response does not include item details.').waitFor();
  assert.match(page.url(), /\/orders\/shopping\/164\?status=pending$/);
  assert.equal(await page.getByText('Tracking Progress').count(), 0);
  await page.getByRole('button', { name: 'Cancel Order', exact: true }).waitFor();
  assert.equal(await page.getByText('Shipping charges', { exact: true }).count(), 0);
  await go('/orders/shopping/166');
  await page.getByText('The reported breakdown differs from the order total.').waitFor();
  assert.equal(await breakdownAmount('Order total').textContent(), '₹650.00');
  console.log('PASS category navigation, ORD-163 amount and cancellation, image, zero total, multi-item orders, date/status filters, responsive layouts, refresh and Back');

  await page.setViewportSize({ width: 390, height: 900 });
  await go('/orders');
  await categories.getByRole('link', { name: /Service Orders/ }).click();
  await page.getByText('Marriage Certificate', { exact: true }).waitFor();
  await page.getByRole('searchbox', { name: 'Search service orders' }).fill('Marriage');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const filters = page.getByRole('dialog', { name: 'Filter Orders' });
  await filters.getByText('Pending', { exact: true }).click();
  await filters.getByRole('button', { name: 'Apply Filters' }).click();
  await page.getByRole('link', { name: 'View order' }).click();
  await page.getByRole('heading', { name: 'Service Order Confirmed' }).waitFor();
  await page.getByRole('heading', { name: 'Required documents' }).waitFor();
  await page.getByRole('button', { name: 'Upload', exact: true }).waitFor();
  assert.match(page.url(), /\/services\/orders\/TEST-PAID-ORDER$/);
  console.log('PASS Service history, paid Marriage Certificate fixture, existing Service details route and upload control');

  await page.setViewportSize({ width: 1440, height: 900 });
  await go('/orders');
  await categories.getByRole('link', { name: /BBPS Orders/ }).click();
  await page.getByRole('alert').getByText('Bill payment history is unavailable.').waitFor();
  bbpsUnavailable = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  const bbpsHeading = page.getByRole('heading', { name: 'BBPS Orders', exact: true });
  const bbpsSearch = page.getByRole('textbox', { name: 'Search bill payments' });
  const bbpsFilterButton = page.getByRole('button', { name: /^Filters/ });
  const bbpsDialog = page.getByRole('dialog', { name: 'Filter Orders' });
  const bbpsCard = (reference) => page.getByRole('article').filter({ hasText: `Ref ${reference}` });
  const checkNoReceipt = async () => assert.equal(await page.getByRole('link', { name: /download|receipt/i }).count() +
    await page.getByRole('button', { name: /download|receipt/i }).count(), 0);
  await bbpsCard('TX-78').getByText('₹77.00', { exact: true }).waitFor();
  await bbpsCard('TX-79').getByText('₹77.00', { exact: true }).waitFor();
  await bbpsCard('TX-81').getByText('₹198.00', { exact: true }).waitFor();
  await bbpsCard('TX-80').getByText('₹579.00', { exact: true }).waitFor();
  assert.equal(await bbpsCard('TX-78').locator('img').getAttribute('src'), photo);
  await bbpsCard('TX-78').getByText('Account •••• 6789', { exact: true }).waitFor();
  assert.equal(await page.getByText('9123456789', { exact: false }).count(), 0);
  const bbpsApply = async () => {
    await bbpsDialog.getByRole('button', { name: 'Apply Filters' }).click();
    await bbpsDialog.waitFor({ state: 'hidden' });
  };
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `${bbpsScreenshots}/list-${width}.png`, fullPage: true, animations: 'disabled' });
    await bbpsFilterButton.click();
    await bbpsDialog.waitFor();
    const bounds = await bbpsDialog.boundingBox();
    assert.ok(width === 390 ? bounds.width === width && Math.abs(bounds.y + bounds.height - 900) < 2 : bounds.width <= 560 && bounds.x > 0);
    assert.ok(await bbpsDialog.getByRole('radio', { name: 'All time', exact: true }).isChecked());
    await page.screenshot({ path: `${bbpsScreenshots}/filters-${width}.png`, animations: 'disabled' });
    if (width === 820) await page.mouse.click(8, 8);
    else await page.keyboard.press('Escape');
    await bbpsDialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-haspopup') === 'dialog');
  }
  const selectBbpsFilters = async (time, status) => {
    await bbpsFilterButton.click();
    await bbpsDialog.getByText(time, { exact: true }).click();
    await bbpsDialog.getByText(status, { exact: true }).click();
    await bbpsApply();
  };
  await selectBbpsFilters('Last 30 days', 'Failed');
  await bbpsCard('TX-81').waitFor();
  assert.equal(await bbpsCard('TX-80').count(), 0);
  await selectBbpsFilters('Last 3 months', 'Failed');
  await bbpsCard('TX-80').waitFor();
  await selectBbpsFilters('Last 6 months', 'Pending');
  await bbpsCard('TX-77').getByText('RETRYING', { exact: true }).waitFor();
  await bbpsFilterButton.click();
  await bbpsDialog.getByRole('button', { name: 'Reset', exact: true }).click();
  assert.ok(await bbpsDialog.getByRole('radio', { name: 'All time' }).isChecked());
  await bbpsApply();
  await bbpsSearch.fill('9123456789');
  await bbpsCard('TX-78').waitFor();
  assert.equal(await bbpsCard('TX-77').count(), 0);
  assert.equal(new URL(page.url()).search.includes('9123456789'), false);
  await bbpsSearch.fill('unknown biller');
  await page.getByText('No payment records found').waitFor();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await selectBbpsFilters('All time', 'Refunded');
  await bbpsSearch.fill('TX-79');
  await bbpsCard('TX-79').getByRole('link', { name: /View Details/ }).click();
  await page.getByRole('heading', { name: 'Transaction Status' }).waitFor();
  assert.equal(new URL(page.url()).pathname.endsWith('/orders/bbps/79'), true);
  assert.equal(await page.getByText('Refund status', { exact: true }).count(), 0);
  await checkNoReceipt();
  await page.goBack({ waitUntil: 'commit' });
  await bbpsHeading.waitFor();
  assert.equal(await bbpsSearch.inputValue(), 'TX-79');
  assert.equal(new URL(page.url()).searchParams.get('status'), 'REFUNDED');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await bbpsCard('TX-78').getByRole('link', { name: /View Details/ }).click();
  await page.getByText('REF-78', { exact: true }).waitFor();
  await page.getByText('Pending', { exact: true }).waitFor();
  await checkNoReceipt();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 1340 : 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `${bbpsScreenshots}/details-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await go('/orders/bbps/78');
  await page.getByText('REF-78', { exact: true }).waitFor();
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/bills/order-history?')),
    page.getByRole('button', { name: 'Refresh', exact: true }).click(),
  ]);
  await go('/orders/bbps/81');
  await page.getByText('Sample operator rejection', { exact: true }).waitFor();
  assert.equal(await page.getByText('Refund status', { exact: true }).count(), 0);
  await go('/orders/bbps');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get('page') === '2');
  await bbpsCard('TEST-BILL').waitFor();
  await bbpsSearch.fill('Electricity');
  await selectBbpsFilters('All time', 'Success');
  await bbpsCard('TEST-BILL').getByRole('link', { name: /View Details/ }).click();
  await page.getByText('₹250.00', { exact: true }).first().waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Test Electricity' }).waitFor();
  assert.match(new URL(page.url()).pathname, /\/orders\/bbps\/TEST-BILL$/);
  assert.equal(new URL(page.url()).searchParams.get('page'), '2');
  assert.equal(await page.getByText('Marriage Certificate').count(), 0);
  assert.equal(await page.getByText('Desk Lamp').count(), 0);
  console.log('PASS BBPS retry, search and filters, masking, distinct refunds, settlement status, scrolling, pagination, refresh and Back');
} finally {
  await browser.close();
}
