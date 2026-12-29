import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Shopping checkout payment hardening (audit items C2, C3, H1), end to end against the local dev
// server. Razorpay is a stub that records each checkout window; every order, payment, verification,
// status, cancellation and cart call is answered by the fixtures below. Nothing reaches the real
// backend and no real payment, order or cancellation is made.
const origin = process.env.SHOP_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const quoteWith = (summary) => ({ success: true, data: { items: [], summary: { productTotal: 1599, shippingTotal: 33, reward: { redeemCoins: 0 }, ...summary } } });
let state;
const reset = (overrides = {}) => {
  state = {
    calls: [], nextOrder: 700, quote: quoteWith({ payableAmount: 1632 }), buyNowQuote: quoteWith({ payableAmount: 1632 }),
    orderExtra: {}, verify: { success: true, data: { payment_status: 'paid' } }, status: new Map(), createOrderFailures: 0,
    ...overrides,
  };
};
reset();
const count = (method, prefix) => state.calls.filter((call) => call.method === method && call.path.startsWith(prefix)).length;
const lastOrder = () => state.nextOrder;

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    if (!sessionStorage.getItem('rp_access_token')) sessionStorage.setItem('rp_access_token', 'shop-payment-test');
    window.__razorpay = [];
    window.Razorpay = class {
      constructor(options) { window.__razorpay.push({ options, handlers: {} }); }
      on(event, handler) { window.__razorpay.at(-1).handlers[event] = handler; }
      open() {}
    };
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(origin).origin && route.request().method() === 'GET' ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/crm/v1', '');
    const method = request.method();
    const body = ['POST', 'PUT', 'PATCH'].includes(method) ? request.postDataJSON?.() ?? null : null;
    state.calls.push({ method, path, body, authorization: request.headers().authorization });
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (!request.headers().authorization) return json({ success: false, message: 'Access token required' }, 401);
    if (path === '/auth/user-info') return json({ success: true, data: { id: 17, name: 'Fixture Employee', terms_accepted: true } });
    if (path === '/auth/addresses') return json({ success: true, data: [{ id: 41, contact_name: 'Fixture Employee', contact_phone: '9000000001', address1: 'Test Road', city: 'Mumbai', state: 'MH', zipcode: '400001', is_default: 1 }] });
    if (path === '/cart/cart-items' && method === 'GET') {
      return json({ success: true, items: [{ id: 501, cart_item_id: 501, product_id: 1606, variant_id: 1855, product_name: 'Fixture Sandals', sale_price: 1599, mrp: 3000, quantity: 1 }] });
    }
    if (path === '/cart/cart-items' && method === 'DELETE') return json({ success: true });
    if (path === '/checkout/get-cart') return json(state.quote);
    if (path === '/checkout/get-buy-now') return json(state.buyNowQuote);
    if (path === '/checkout/cart' || path === '/checkout/buy-now') {
      state.nextOrder += 1;
      return json({ success: true, order_id: state.nextOrder, ...state.orderExtra });
    }
    if (path === '/payment/create-order') {
      if (state.createOrderFailures > 0) { state.createOrderFailures -= 1; return json({ success: false, message: 'Gateway unavailable' }, 503); }
      return json({ success: true, data: { key: 'rzp_test_fixture', orderId: `order_${body.orderId}`, amount: 163200, currency: 'INR' } });
    }
    if (path === '/payment/verify-payment') {
      if (state.verify === 'timeout') return route.abort('timedout');
      return json(state.verify);
    }
    const statusMatch = path.match(/^\/payment\/payment-status\/(\d+)$/);
    if (statusMatch) {
      const value = state.status.get(Number(statusMatch[1])) ?? { success: true, data: { payment_status: 'pending' } };
      if (value === 'timeout') return route.abort('timedout');
      return json(value);
    }
    if (/^\/payment\/cancel-order\/\d+$/.test(path)) return json({ success: true, message: 'Order cancelled' });
    if (method !== 'GET') return json({ success: false, message: 'Unexpected write blocked by test' }, 501);
    return json({ success: true, data: [] });
  });

  const page = await context.newPage();
  const payButton = page.getByRole('button', { name: /& Place Order$/ });
  const openCheckout = async (path = '/checkout') => {
    await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
    await payButton.waitFor({ timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('button')?.isConnected);
  };
  const windows = () => page.evaluate(() => window.__razorpay.length);
  const waitForWindow = (n) => page.waitForFunction((expected) => window.__razorpay.length === expected, n);
  const callback = (index, data) => page.evaluate(([i, payload]) => window.__razorpay[i].options.handler(payload), [index, data]);
  const paid = (orderId) => ({ razorpay_order_id: `order_${orderId}`, razorpay_payment_id: `pay_${orderId}`, razorpay_signature: 'sig_fixture' });
  const atOrder = async (orderId) => page.waitForURL((url) => url.pathname.endsWith(`/orders/shopping/${orderId}`), { waitUntil: 'commit' });
  const cartCleared = () => count('DELETE', '/cart/cart-items');

  // H1: a quote without a valid payable amount stops checkout before any order is created.
  for (const summary of [{}, { payableAmount: 'unavailable' }, { payableAmount: -5 }]) {
    reset({ quote: quoteWith(summary) });
    await openCheckout();
    await payButton.click();
    await page.getByRole('alert').filter({ hasText: 'We could not confirm the final amount for this order.' }).waitFor();
    assert.equal(count('POST', '/checkout/cart'), 0);
    assert.equal(count('POST', '/payment/create-order'), 0);
    assert.equal(await windows(), 0);
    assert.equal(cartCleared(), 0);
    assert.match(page.url(), /\/checkout$/);
  }
  console.log('PASS missing, invalid or negative payable amount blocks checkout before any order');

  // H1: a genuine ₹0 order completes only when the backend quoted 0 and the order agrees.
  reset({ quote: quoteWith({ payableAmount: 0 }) });
  await openCheckout();
  const freeOrder = lastOrder() + 1;
  await payButton.click();
  await atOrder(freeOrder);
  assert.equal(count('POST', '/checkout/cart'), 1);
  assert.equal(state.calls.find((call) => call.path === '/checkout/cart').body.expected_total, 0);
  assert.equal(count('POST', '/payment/create-order'), 0);
  assert.equal(cartCleared(), 1);
  reset({ quote: quoteWith({ payableAmount: 0 }), orderExtra: { data: { payableAmount: 50 } } });
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  assert.equal(cartCleared(), 0);
  console.log('PASS ₹0 order completes only when quote and order both confirm ₹0; otherwise Razorpay opens');

  // C2: verified success, duplicate callbacks, and a double click on Pay.
  reset();
  await openCheckout();
  await payButton.evaluate((button) => { button.click(); button.click(); });
  await waitForWindow(1);
  assert.equal(count('POST', '/checkout/cart'), 1);
  let order = lastOrder();
  state.verify = { success: true, data: { payment_status: 'paid', order_id: order } };
  await page.evaluate((data) => Promise.all([window.__razorpay[0].options.handler(data), window.__razorpay[0].options.handler(data)]), paid(order));
  await atOrder(order);
  assert.equal(count('POST', '/payment/verify-payment'), 1);
  assert.equal(cartCleared(), 1);
  assert.deepEqual(state.calls.find((call) => call.path === '/payment/verify-payment').body,
    { razorpay_order_id: `order_${order}`, razorpay_payment_id: `pay_${order}`, razorpay_signature: 'sig_fixture' });
  console.log('PASS backend-verified payment clears the cart once; double click and duplicate callbacks are ignored');

  // C2: anything short of explicit confirmation keeps the cart and shows the pending order.
  const unconfirmed = [
    ['generic success', { success: true }, { success: true }],
    ['pending status', { success: true, data: { payment_status: 'pending' } }, { success: true, data: { payment_status: 'pending' } }],
    ['failed verification', { success: false, message: 'Signature mismatch' }, { success: true, data: { payment_status: 'failed' } }],
    ['paid for another order', { success: true, data: { payment_status: 'paid', order_id: 999 } }, { success: true, status: 'success' }],
    ['verification and status timeout', 'timeout', 'timeout'],
  ];
  for (const [name, verify, status] of unconfirmed) {
    reset({ verify });
    await openCheckout();
    await payButton.click();
    await waitForWindow(1);
    order = lastOrder();
    state.status.set(order, status);
    await callback(0, paid(order));
    await page.waitForURL((url) => url.pathname.endsWith(`/orders/shopping/${order}`) && url.search.includes('pending'), { waitUntil: 'commit' });
    assert.equal(cartCleared(), 0, `${name}: cart kept`);
    assert.equal(count('POST', '/payment/cancel-order'), 0, `${name}: not cancelled`);
  }
  console.log('PASS generic success, pending, failed, mismatched order and timeouts never clear the cart or show success');

  // C2: a verification timeout followed by a backend-confirmed status is a success.
  reset({ verify: 'timeout' });
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  state.status.set(order, { success: true, data: { payment_status: 'paid' } });
  await callback(0, paid(order));
  await page.waitForURL((url) => url.pathname.endsWith(`/orders/shopping/${order}`) && !url.search.includes('pending'), { waitUntil: 'commit' });
  assert.equal(cartCleared(), 1);
  // A callback for a different Razorpay order is never sent for verification.
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  await callback(0, { ...paid(order), razorpay_order_id: 'order_someone_else' });
  await page.waitForURL((url) => url.search.includes('pending'), { waitUntil: 'commit' });
  assert.equal(count('POST', '/payment/verify-payment'), 0);
  assert.equal(cartCleared(), 0);
  console.log('PASS status confirms after a verification timeout; a mismatched Razorpay order is never verified');

  // C3: a failed attempt does not cancel the order, and a retry in the same window succeeds.
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  await page.evaluate(() => window.__razorpay[0].handlers['payment.failed']({ error: { description: 'Card declined by fixture.' } }));
  await page.getByRole('alert').filter({ hasText: 'Card declined by fixture. You can try again in the payment window.' }).waitFor();
  assert.equal(count('POST', '/payment/cancel-order'), 0);
  state.verify = { success: true, data: { payment_status: 'captured' } };
  await callback(0, paid(order));
  await atOrder(order);
  assert.equal(cartCleared(), 1);
  assert.equal(count('POST', '/payment/cancel-order'), 0);
  console.log('PASS failed attempt keeps the order; retry in the same window is verified and completes');

  // C3: dismissal keeps the order; Retry reuses it (no new order or payment order).
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  await page.evaluate(() => window.__razorpay[0].handlers['payment.failed']({ error: { description: 'Bank timeout.' } }));
  await page.evaluate(() => window.__razorpay[0].options.modal.ondismiss());
  await page.getByRole('alert').filter({ hasText: `Bank timeout. Order #${order} is saved: retry the payment or cancel the order.` }).waitFor();
  assert.equal(count('POST', '/payment/cancel-order'), 0);
  assert.equal(count('GET', `/payment/payment-status/${order}`), 1);
  const retry = page.getByRole('button', { name: `Retry payment for order #${order}` });
  await retry.evaluate((button) => { button.click(); button.click(); });
  await waitForWindow(2);
  assert.equal(count('POST', '/checkout/cart'), 1, 'no second order');
  assert.equal(count('POST', '/payment/create-order'), 1, 'no second payment order');
  assert.equal(await page.evaluate(() => window.__razorpay[1].options.order_id), `order_${order}`);
  await callback(1, paid(order));
  await atOrder(order);
  assert.equal(cartCleared(), 1);
  console.log('PASS dismissal keeps the order; Retry reopens the same Razorpay order without a new order');

  // C3: dismissal after a payment that already went through completes instead of offering retry.
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  state.status.set(order, { success: true, data: { payment_status: 'paid' } });
  await page.evaluate(() => window.__razorpay[0].options.modal.ondismiss());
  await atOrder(order);
  assert.equal(cartCleared(), 1);
  console.log('PASS dismissal checks the backend first and completes an order that was already paid');

  // C3: explicit cancellation, never of a paid order or when the status cannot be checked.
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  await page.evaluate(() => window.__razorpay[0].options.modal.ondismiss());
  const cancel = page.getByRole('button', { name: `Cancel order #${order}` });
  state.status.set(order, 'timeout');
  await cancel.click();
  await page.getByRole('alert').filter({ hasText: `We could not check the payment for order #${order}, so it was not cancelled.` }).waitFor();
  assert.equal(count('POST', '/payment/cancel-order'), 0);
  state.status.set(order, { success: true, data: { payment_status: 'pending' } });
  await cancel.evaluate((button) => { button.click(); button.click(); });
  await page.getByRole('status').filter({ hasText: `Order #${order} was cancelled.` }).waitFor();
  assert.equal(count('POST', `/payment/cancel-order/${order}`), 1);
  await payButton.waitFor();
  assert.equal(cartCleared(), 0);
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  await page.evaluate(() => window.__razorpay[0].options.modal.ondismiss());
  state.status.set(order, { success: true, data: { payment_status: 'paid' } });
  await page.getByRole('button', { name: `Cancel order #${order}` }).click();
  await atOrder(order);
  assert.equal(count('POST', '/payment/cancel-order'), 0);
  console.log('PASS explicit cancellation cancels once, never a paid order or one whose status is unknown');

  // A failed payment-order step keeps the created order; the next attempt pays for it.
  reset({ createOrderFailures: 1 });
  await openCheckout();
  await payButton.click();
  order = lastOrder() + 1;
  await page.getByRole('alert').filter({ hasText: 'Gateway unavailable' }).waitFor();
  await page.getByRole('button', { name: `Retry payment for order #${order}` }).click();
  await waitForWindow(1);
  assert.equal(count('POST', '/checkout/cart'), 1);
  assert.deepEqual(state.calls.filter((call) => call.path === '/payment/create-order').map((call) => call.body.orderId), [order, order]);
  console.log('PASS a failed payment-order step retries the same order instead of placing another');

  // Buy Now: confirmed payment completes without clearing the cart.
  reset();
  await openCheckout('/checkout?mode=buy_now&productId=1606&variantId=1855&qty=1');
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  assert.equal(count('POST', '/checkout/buy-now'), 1);
  await callback(0, paid(order));
  await atOrder(order);
  assert.equal(cartCleared(), 0);
  console.log('PASS Buy Now confirmed payment completes and leaves the cart alone');

  // Session change during payment: the late callback is ignored.
  reset();
  await openCheckout();
  await payButton.click();
  await waitForWindow(1);
  order = lastOrder();
  await page.getByRole('button', { name: 'Open account menu' }).click();
  await page.getByRole('menuitem', { name: /Log\s*out/i }).click();
  await page.waitForFunction(() => !sessionStorage.getItem('rp_access_token'));
  await callback(0, paid(order));
  await page.waitForTimeout(500);
  assert.equal(count('POST', '/payment/verify-payment'), 0);
  assert.equal(cartCleared(), 0);
  assert.doesNotMatch(page.url(), /orders\/shopping/);
  console.log('PASS a payment callback after sign-out is ignored');
} finally {
  await browser.close();
}
