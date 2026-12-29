// Checkout, bill payments and profile never use made-up contact details; plus the Services checkout quote
// and the New Year banner. Runs against a finished build (CONTACT_BUILD_DIR). Everything is mocked: the browser cannot
// resolve any host except this script's server (and Google Fonts), so nothing reaches a real backend or Razorpay.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const build = path.resolve(process.env.CONTACT_BUILD_DIR || '');
const shots = process.env.CONTACT_SCREENSHOT_DIR;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/employee-login\//, '');
  const send = async (file) => { const body = await readFile(path.join(build, file)); res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(body); };
  try { await send(path.extname(name) ? name : 'index.html'); } catch { res.writeHead(404); res.end(); }
}).listen(0, 'localhost');
await new Promise((resolve) => server.once('listening', resolve));
const origin = `http://localhost:${server.address().port}/employee-login`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE fonts.googleapis.com, EXCLUDE fonts.gstatic.com'],
});
const SAMPLE = /98765\s?43210|9999999999|93704/;

async function open({ user = {}, answer = () => undefined, storage = {}, now, width = 1280 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  if (now) await context.clock.setFixedTime(new Date(now));
  await context.addInitScript(() => {
    window.__razorpay = [];
    window.Razorpay = class { constructor(options) { window.__razorpay.push(options); } on() {} open() {} };
  });
  const calls = [];
  const reads = [];
  await context.route((url) => /\/(api\/crm|v1)\//.test(url.pathname), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const at = url.pathname.replace(/^.*?\/v1/, '');
    const method = request.method();
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let body = null;
    try { body = request.postDataJSON(); } catch { /* not JSON */ }
    if (method !== 'GET') calls.push({ method, path: at, body });
    else reads.push({ path: at, query: Object.fromEntries(url.searchParams) });
    const reply = answer(at, method, body, url);
    if (reply?.status) return route.fulfill({ headers, status: reply.status, json: reply.json });
    if (reply) return route.fulfill({ headers, json: reply });
    if (at === '/auth/user-info') return route.fulfill({ headers, json: { success: true, data: { id: 17, terms_accepted: true, ...user } } });
    if (method !== 'GET') return route.fulfill({ headers, status: 501, json: { success: false, message: 'Unexpected write blocked by test' } });
    return route.fulfill({ headers, json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  await page.goto(`${origin}/favicon.png`);
  await page.evaluate((extra) => {
    localStorage.setItem('rp_auth_session', JSON.stringify({ id: 'fixture', startedAt: Date.now(), accessToken: 'fixture-access' }));
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    sessionStorage.setItem('rp_auth_session_id', 'fixture');
    sessionStorage.setItem('rp_access_token', 'fixture-access');
    for (const [key, value] of Object.entries(extra)) localStorage.setItem(key, value);
  }, storage);
  return { context, page, calls, reads, go: (to) => page.goto(origin + to), sent: (method, at) => calls.filter((call) => call.method === method && call.path === at) };
}
const shot = (page, name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
const clean = (calls) => assert.doesNotMatch(JSON.stringify(calls), SAMPLE, 'no sample number was sent');

const shopping = (addresses, saveFails = () => false) => (at, method, body) => {
  if (at === '/auth/addresses') return addresses === 'fail' ? { status: 500, json: { success: false } } : { success: true, data: addresses };
  if (at.startsWith('/auth/address/') && method === 'PUT') return saveFails() ? { status: 500, json: { success: false } } : { success: true };
  if (at === '/cart/cart-items' && method === 'GET') return { success: true, items: [{ id: 501, cart_item_id: 501, product_id: 1606, variant_id: 1855, product_name: 'Fixture Sandals', sale_price: 1599, mrp: 3000, quantity: 1 }] };
  if (at === '/checkout/get-cart') return { success: true, data: { items: [], summary: { productTotal: 1599, shippingTotal: 33, payableAmount: 1632, reward: { redeemCoins: 0 } } } };
  if (at === '/checkout/cart') return { success: true, order_id: 701 };
  if (at === '/payment/create-order') return { success: true, data: { key: 'rzp_test_fixture', orderId: 'order_701', amount: 163200, currency: 'INR' } };
};
const address = { id: 41, contact_name: 'Fixture Employee', address1: 'Test Road', city: 'Mumbai', state: 'Maharashtra', zipcode: '400001', is_default: 1 };
const payButton = (page) => page.getByRole('button', { name: /& Place Order$/ });

const checks = {
  async 'shopping checkout asks for a mobile number and blocks payment'() {
    let fail = true;
    const { page, calls, go, sent } = await open({ answer: shopping([address], () => fail) });
    await go('/checkout');
    const input = page.getByLabel('Your mobile number');
    await input.waitFor();
    assert.equal(await payButton(page).isDisabled(), true);
    const save = page.getByRole('button', { name: 'Save', exact: true });
    for (const bad of ['', '12345', '5000000001', '9876543210', '9999999999']) {
      await input.fill(bad); await save.click();
      await page.getByText('Enter a valid 10-digit mobile number').waitFor();
    }
    await shot(page, 'checkout-mobile');
    assert.equal(calls.length, 0);
    await input.fill('9000000001'); await save.click();
    await page.getByText('We could not save your mobile number.').waitFor();
    assert.equal(await payButton(page).isDisabled(), true, 'a failed save keeps payment blocked');
    fail = false;
    await save.click();
    await input.waitFor({ state: 'detached' });
    assert.deepEqual(sent('PUT', '/auth/address/41').at(-1).body, { contact_phone: '9000000001' });
    await payButton(page).click();
    await page.waitForFunction(() => window.__razorpay.length === 1);
    assert.equal(await page.evaluate(() => window.__razorpay[0].prefill.contact), '9000000001');
    clean(calls);
  },
  async 'shopping checkout never uses a made-up address or a saved sample number'() {
    const old = JSON.stringify([{ id: 1, address_id: 1, contact_name: 'Corporate Employee', contact_phone: '9876543210', address1: 'Main Corporate Office, Business Bay', city: 'Pune', zipcode: '411013' }]);
    const storage = { rp_saved_addresses_v1: old, rp_selected_delivery_address: old.slice(1, -1) };
    for (const [list, text] of [[[], 'No delivery address found.'], ['fail', 'We could not load your saved addresses.']]) {
      const { page, calls, go } = await open({ answer: shopping(list), storage });
      await go('/checkout');
      await page.getByText(text).waitFor();
      assert.doesNotMatch(await page.locator('body').innerText(), /Business Bay|98765/);
      await payButton(page).click();
      await page.getByRole('alert').filter({ hasText: 'Please select or enter a delivery address' }).waitFor();
      assert.equal(calls.length, 0);
    }
    const sample = await open({ user: { phone: '9000000002' }, answer: shopping([{ ...address, contact_phone: '9876543210' }]) });
    await sample.go('/checkout');
    const input = sample.page.getByLabel('Your mobile number');
    await input.waitFor();
    assert.equal(await input.inputValue(), '9000000002', 'offers the number from the profile');
    assert.equal(await payButton(sample.page).isDisabled(), true);
    const good = await open({ answer: shopping([{ ...address, contact_phone: '+91 90000 00003' }]) });
    await good.go('/checkout');
    await payButton(good.page).waitFor();
    assert.equal(await payButton(good.page).isEnabled(), true);
    assert.equal(await good.page.getByLabel('Your mobile number').count(), 0);
  },
  async 'bill payment asks for a mobile number'() {
    const answer = (at) => {
      if (at === '/bills/categories') return { success: true, data: [{ operator_category_id: 8, operator_category_name: 'Electricity' }] };
      if (at === '/bills/operators') return { success: true, data: [{ operator_id: 22, name: 'Fixture Power', operator_category: 8 }] };
      if (at === '/bills/operator/22') return { success: true, operator_id: 22, operator_name: 'Fixture Power', fetchBill: 1, data: [{ param_name: 'utility_acc_no', param_label: 'Consumer Number', param_type: 'Numeric', regex: '^[0-9]{6,12}$' }] };
      if (at === '/bills/fetch-bill') return { success: true, billFetchId: 'bf1', customer: { customerName: 'Fixture', consumerNumber: '123456789' }, bill: { amount: '450' } };
      if (at === '/bill-pay/create-order') return { success: true, data: { orderId: 'order_b1', key: 'rzp_test_fixture', amount: 45000, transaction_id: 5 } };
    };
    for (const phone of [undefined, '9000000004']) {
      const { page, calls, go, sent } = await open({ user: phone ? { phone } : {}, answer });
      await go('/bbps');
      await page.getByText('Electricity').first().click();
      await page.getByText('Fixture Power').first().click();
      await page.getByLabel(/Consumer Number/).fill('123456789');
      const input = page.getByLabel(/Your mobile number/);
      const fetchBill = page.getByRole('button', { name: 'Fetch Bill' });
      if (!phone) {
        for (const bad of ['', '12345', '9999999999']) {
          await input.fill(bad); await fetchBill.click();
          await page.getByText('Enter a valid 10-digit mobile number.').first().waitFor();
        }
        await shot(page, 'bill-mobile');
        assert.equal(sent('POST', '/bills/fetch-bill').length, 0);
        await input.fill('9000000005');
      } else assert.equal(await input.count(), 0);
      await fetchBill.click();
      await page.getByRole('heading', { name: 'Confirm Bill Payment' }).waitFor();
      assert.equal(sent('POST', '/bills/fetch-bill')[0].body.confirmation_mobile_no, phone || '9000000005');
      await page.getByRole('button', { name: /^(Proceed|Pay)/ }).last().click();
      await page.waitForFunction(() => window.__razorpay.length === 1);
      assert.equal(await page.evaluate(() => window.__razorpay[0].prefill.contact), phone || '9000000005');
      clean(calls);
    }
  },
  async 'coins wait for the real wallet balance'() {
    let release;
    const loaded = new Promise((resolve) => { release = resolve; });
    for (const mode of ['fails', 'empty', 'slow']) {
      const shop = shopping([{ ...address, contact_phone: '9000000009' }]);
      const { page, reads, sent, go, context } = await open({ user: { reward_points: 900, coins: 900 }, answer: shop });
      if (mode !== 'empty') {
        await context.route('**/v1/wallet/balance*', async (route) => {
          if (mode === 'slow') await loaded;
          return route.fulfill(mode === 'fails' ? { status: 500, json: { success: false } } : { json: { success: true, data: { balance: '1250' } } });
        });
      }
      await go('/checkout');
      await page.getByText('Balance unavailable').waitFor();
      const box = page.getByRole('checkbox', { name: /Apply Corporate RP Coins/ });
      assert.equal(await box.isDisabled(), true);
      assert.equal(await box.isChecked(), false);
      assert.doesNotMatch(await page.locator('main').innerText(), /\b(500|900) Coins/);
      const quotes = () => reads.filter((read) => read.path === '/checkout/get-cart');
      await page.waitForFunction(() => /1,632/.test(document.body.innerText));
      assert.ok(quotes().length && quotes().every((read) => read.query.use_rewards === 'false'));
      if (mode === 'fails') await shot(page, 'checkout-coins');
      if (mode === 'slow') {
        release();
        await page.getByText('Wallet Balance: 1,250 Coins').waitFor();
        assert.equal(await box.isChecked(), true);
        await page.waitForTimeout(300);
        assert.equal(quotes().at(-1).query.use_rewards, 'true');
      }
      await payButton(page).click();
      await page.waitForFunction(() => window.__razorpay.length === 1);
      assert.equal(sent('POST', '/checkout/cart')[0].body.use_rewards, mode === 'slow');
      await context.close();
    }
  },
  async 'no invented colleagues in stories, chat or games'() {
    const { page, go } = await open({ user: { name: 'Asha Rao', company_name: 'Fixture Co' } });
    await go('/');
    await page.getByText('No stories from your colleagues yet.').waitFor();
    await page.getByText('No stories from your colleagues yet.').scrollIntoViewIfNeeded();
    await shot(page, 'stories-empty');
    await go('/chat');
    await page.getByText('No chats yet').waitFor();
    await shot(page, 'chat-empty');
    await go('/games/leaderboard');
    await page.getByText('No quiz scores to show yet.').waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /450 PTS|#1\b/);
    await shot(page, 'leaderboard-empty');
    await page.getByRole('button', { name: 'Sudoku Challenge' }).click();
    await page.getByText('No Sudoku scores to show yet.').waitFor();
  },
  async 'stories still come from the signed-in API'() {
    const answer = (at) => (/status.*feed|feed.*status/i.test(at) ? { success: true, data: [{ user: { id: 88, name: 'Fixture Colleague' }, has_unviewed: true, statuses: [{ id: 5, type: 'text', text: 'Hello', user: { id: 88, name: 'Fixture Colleague' }, viewed: false, liked: false, created_at: '2026-12-29T05:00:00Z', expires_at: '2027-12-29T05:00:00Z' }] }] } : undefined);
    const { page, go } = await open({ user: { name: 'Asha Rao', company_name: 'Fixture Co' }, answer });
    await go('/');
    await page.getByLabel('Employee Stories').getByText('Fixture Colleague').waitFor();
    assert.equal(await page.getByText('No stories from your colleagues yet.').count(), 0);
  },
  async 'profile shows Not added'() {
    const empty = await open();
    await empty.go('/profile');
    await empty.page.getByRole('heading', { name: 'My Profile' }).waitFor();
    await empty.page.getByText('Not added').first().waitFor();
    const text = await empty.page.locator('main').innerText();
    assert.doesNotMatch(text, /Sakshi|Chavan|gmail|2,964|17 March 2025|MPS Global|Software Engineer|00037|98765|93704/);
    console.log(`  "Not added" shown ${text.match(/Not added/g).length} times on an empty profile`);
    await shot(empty.page, 'profile-empty');
    const full = await open({ user: { name: 'Asha Rao', email: 'asha@example.test', phone: '9000000007', points: 0, created_at: '2024-05-02', role: 'Analyst', department: 'Finance', company_name: 'Fixture Co' } });
    await full.go('/profile');
    for (const value of ['Asha Rao', 'asha@example.test', '+91 90000 00007', '2 May 2024', 'Analyst', 'Finance', 'Fixture Co', '#RP-00017']) await full.page.getByText(value, { exact: true }).first().waitFor();
    assert.ok(!(await full.page.locator('main').innerText()).includes('Not added'));
  },
  async 'Services checkout shows the backend quote'() {
    const answer = (at) => {
      if (at === '/auth/addresses') return { success: true, data: [{ ...address, contact_phone: '9000000008' }] };
      if (/^\/service-checkout\/.*preview$/.test(at)) return { success: true, data: { individual_items: [{ id: 1, service_id: 13, variant_id: 2, service_name: 'Fixture PAN', price: 300 }], items: [{ id: 1, service_id: 13, variant_id: 2, service_name: 'Fixture PAN', price: 300 }], summary: { item_total: 300, discount: 0, final_payable_amount: 274.2, wallet_capabilities: { redemption_enabled: false, max_redeem_coins: 0 } } } };
    };
    const { page, go } = await open({ answer });
    await go('/services/checkout?mode=cart');
    await page.getByText(/274\.20/).first().waitFor();
  },
  async 'New Year banner on Services'() {
    const { page, go } = await open({ now: '2026-12-31T12:00:00+05:30' });
    await go('/services');
    await page.waitForFunction(() => [...document.images].some((image) => /new-year-services-banner/.test(image.currentSrc) && image.naturalWidth > 0));
  },
};

try {
  const names = Object.keys(checks);
  for (let i = 0; i < names.length; i += 4) {
    await Promise.all(names.slice(i, i + 4).map(async (name) => {
      try { await checks[name](); console.log(`PASS ${name}`); } catch (error) { process.exitCode = 1; console.log(`FAIL ${name}\n${error.stack}`); }
    }));
  }
} finally {
  await browser.close();
  server.close();
}
