import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Product Wishlist end to end against the local dev server. The Wishlist backend is a mock that keeps
// one list per access token; every request is answered here and nothing reaches the real backend.
const origin = process.env.WISHLIST_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const shots = process.env.WISHLIST_SCREENSHOT_DIR;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const variant = (id, price, extra = {}) => ({ variant_id: id, mrp: '3000.00', sale_price: price, stock: 100, images: [], variant_attributes: {}, ...extra });
const products = {
  1606: { product_id: 1606, product_name: "Women's Comfort Flat Sandals - Emrald Green-40", category_id: 7, images: [], variants: [variant(1855, 1599)] },
  2001: { product_id: 2001, product_name: 'Similar Fixture Sandal', category_id: 7, images: [], variants: [variant(2101, 899)] },
  3000: {
    product_id: 3000, product_name: 'Fixture Running Shoe', category_id: 7, images: [],
    variants: [variant(4001, 999, { sku: 'SHOE-40' }), variant(4002, 1099, { sku: 'SHOE-42' })],
  },
};
const lists = new Map([['wishlist-a', new Map()], ['wishlist-b', new Map()]]);
const calls = [];
const fail = { add: 0, remove: 0, list: 0, unreadable: false };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const count = (method, prefix) => calls.filter((call) => call.method === method && call.path.startsWith(prefix)).length;

async function mockApi(context) {
  await context.addInitScript(() => {
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    if (!sessionStorage.getItem('rp_access_token')) sessionStorage.setItem('rp_access_token', 'wishlist-a');
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(origin).origin && route.request().method() === 'GET' ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const method = request.method();
    const token = (request.headers().authorization ?? '').replace('Bearer ', '');
    const body = ['POST', 'PUT'].includes(method) ? request.postDataJSON() : undefined;
    calls.push({ method, path, token, body });
    const json = (status, data) => route.fulfill({ status, json: data });
    const list = lists.get(token);
    if (path.startsWith('/wishlist/')) {
      if (!list) return json(401, { success: false, message: 'Invalid or expired token' });
      if (path === '/wishlist/get-wishlist') {
        if (fail.list > 0) { fail.list--; return json(503, { success: false }); }
        const rows = [...list.values()].map((row, index) => ({ wishlist_id: 90 + index, ...products[row.product_id], ...row }));
        return json(200, fail.unreadable ? { success: true, data: { wishlist: rows } } : { success: true, data: rows });
      }
      if (path === '/wishlist/add-wishlist' && method === 'POST') {
        await wait(250);
        if (fail.add > 0) { fail.add--; return json(fail.add === 0 ? 403 : 503, { success: false, message: 'Rejected by fixture' }); }
        list.set(`${body.product_id}:${body.variant_id}`, { product_id: body.product_id, variant_id: body.variant_id });
        return json(200, { success: true, message: 'Item added to wishlist' });
      }
      const removal = path.match(/^\/wishlist\/remove\/(\d+)\/(\d+)$/);
      if (removal && method === 'DELETE') {
        await wait(250);
        if (fail.remove > 0) { fail.remove--; return json(503, { success: false }); }
        list.delete(`${removal[1]}:${removal[2]}`);
        return json(200, { success: true, message: 'Item removed from wishlist' });
      }
      return json(501, { success: false, message: 'Unexpected Wishlist call' });
    }
    if (path === '/auth/user-info') return json(200, { success: true, data: { id: token === 'wishlist-b' ? 18 : 17, name: 'Fixture Employee', terms_accepted: true } });
    const detail = path.match(/^\/product\/product-details\/(\d+)$/);
    if (detail) return json(200, { success: true, product: { ...products[detail[1]], is_wishlisted: false } });
    if (path === '/product/similar/1606') return json(200, { success: true, data: [products[2001], products[3000]] });
    if (method !== 'GET') return json(501, { success: false, message: 'Writes are blocked by this test' });
    return json(200, { success: true, data: [] });
  });
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await mockApi(context);
  const page = await context.newPage();
  const go = (path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const detailHeart = page.getByRole('button', { name: /(Add to|Remove from) Wishlist$/ }).first();
  const card = (name) => page.locator('div.group.relative').filter({ hasText: name }).getByRole('button', { name: /(Add to|Remove from) Wishlist$/ });
  const pressed = async (locator, value) => {
    await page.waitForFunction(([element, expected]) => element.getAttribute('aria-pressed') === expected,
      [await locator.elementHandle(), String(value)]);
  };
  const listLoaded = () => page.waitForResponse((response) => response.url().endsWith('/wishlist/get-wishlist'));

  // Product 1606 / variant 1855: add once despite a double click, confirmed by the backend.
  let loaded = listLoaded();
  await go('/product/1606');
  await page.getByRole('heading', { name: /Comfort Flat Sandals/ }).first().waitFor();
  await loaded;
  await pressed(detailHeart, false);
  await detailHeart.evaluate((button) => { button.click(); button.click(); });
  assert.equal(await detailHeart.getAttribute('aria-busy'), 'true');
  await pressed(detailHeart, true);
  assert.equal(count('POST', '/wishlist/add-wishlist'), 1);
  assert.deepEqual(calls.find((call) => call.path === '/wishlist/add-wishlist').body, { product_id: 1606, variant_id: 1855 });
  loaded = listLoaded();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await loaded;
  await pressed(detailHeart, true);
  console.log('PASS product 1606 / variant 1855 added once on double click, confirmed, and saved after refresh');

  // A failed removal keeps the saved heart and explains.
  fail.remove = 1;
  await detailHeart.click();
  await page.getByRole('alert').filter({ hasText: 'Could not update your Wishlist. Please try again.' }).waitFor();
  await pressed(detailHeart, true);
  console.log('PASS failed removal leaves the heart saved and shows an error');

  // Product cards add and stay in sync with Product Details.
  const similar = card('Similar Fixture Sandal');
  await pressed(similar, false);
  await similar.click();
  await pressed(similar, true);
  assert.match(page.url(), /\/product\/1606$/, 'The heart does not open the product');
  assert.deepEqual(calls.findLast((call) => call.path === '/wishlist/add-wishlist').body, { product_id: 2001, variant_id: 2101 });
  // A rejected add (403) never shows a saved heart.
  fail.add = 1;
  const shoeCard = card('Fixture Running Shoe');
  await shoeCard.click();
  await page.getByRole('alert').filter({ hasText: 'Could not update your Wishlist' }).waitFor();
  await pressed(shoeCard, false);
  console.log('PASS product cards add with their default variant, and a rejected add never shows saved');

  // Multi-variant product: the heart follows the selected variant.
  loaded = listLoaded();
  await go('/product/3000');
  await loaded;
  await pressed(detailHeart, false);
  await page.getByRole('button', { name: /SHOE-42/ }).click();
  await pressed(detailHeart, false);
  await detailHeart.click();
  await pressed(detailHeart, true);
  assert.deepEqual(calls.findLast((call) => call.path === '/wishlist/add-wishlist').body, { product_id: 3000, variant_id: 4002 });
  await page.getByRole('button', { name: /SHOE-40/ }).click();
  await pressed(detailHeart, false);
  await page.getByRole('button', { name: /SHOE-42/ }).click();
  await pressed(detailHeart, true);
  console.log('PASS multi-variant product saves only the selected variant (3000 / 4002)');

  // Profile: count, saved products, View Product opens the saved variant, Remove updates everything.
  await go('/profile');
  const wishlistRow = page.getByRole('button', { name: /^Wishlist/ });
  await wishlistRow.getByText(/^3\s*saved$/).waitFor();
  await wishlistRow.click();
  const saved = page.getByRole('list', { name: 'Saved products' });
  await saved.getByRole('listitem').nth(2).waitFor();
  assert.equal(await saved.getByRole('listitem').count(), 3);
  await saved.getByText("Women's Comfort Flat Sandals - Emrald Green-40").waitFor();
  await saved.getByText('₹1,599', { exact: true }).waitFor();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
    if (shots) await page.screenshot({ path: `${shots}/wishlist-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await saved.getByRole('listitem').filter({ hasText: 'Fixture Running Shoe' }).getByRole('link', { name: 'View Product' }).click();
  await page.waitForURL((url) => url.pathname.endsWith('/product/3000') && url.search === '?variant=4002');
  await pressed(detailHeart, true);
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^Wishlist/ }).click();
  const sandalRow = saved.getByRole('listitem').filter({ hasText: 'Comfort Flat Sandals' });
  await sandalRow.getByRole('button', { name: /^Remove/ }).click();
  await sandalRow.waitFor({ state: 'detached' });
  assert.equal(count('DELETE', '/wishlist/remove/1606/1855'), 2);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: /^Wishlist/ }).getByText(/^2\s*saved$/).waitFor();
  loaded = listLoaded();
  await go('/product/1606');
  await loaded;
  await pressed(detailHeart, false);
  console.log('PASS Profile count, saved products, View Product opens the saved variant, Remove syncs Product Details');

  // Loading errors retry, and an unrecognised response is an error rather than an empty Wishlist.
  // Fails the Profile page's load and the automatic reload when the dialog opens.
  fail.list = 2;
  await go('/profile');
  await page.getByRole('button', { name: /^Wishlist/ }).click();
  await page.getByText('Your Wishlist could not be loaded.').waitFor();
  await page.getByRole('button', { name: 'Retry' }).click();
  await saved.getByRole('listitem').nth(1).waitFor();
  fail.unreadable = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^Wishlist/ }).click();
  await page.getByText('Your Wishlist could not be loaded.').waitFor();
  assert.equal(await page.getByText('Saved items will appear here').count(), 0);
  fail.unreadable = false;
  console.log('PASS error and retry, and an unreadable response is never shown as empty');

  // Another employee never sees this Wishlist.
  await page.evaluate(() => sessionStorage.setItem('rp_access_token', 'wishlist-b'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^Wishlist/ }).click();
  await page.getByText('Saved items will appear here').waitFor();
  assert.ok(calls.filter((call) => call.token === 'wishlist-b').every((call) => !/^\/wishlist\/(add|remove)/.test(call.path)));
  loaded = listLoaded();
  await go('/product/3000?variant=4002');
  await loaded;
  await pressed(detailHeart, false);
  console.log('PASS a different employee sees only their own (empty) Wishlist');

  // Browser restart: the saved state comes back from the backend.
  const reopened = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await mockApi(reopened);
  const restarted = await reopened.newPage();
  const restartLoaded = restarted.waitForResponse((response) => response.url().endsWith('/wishlist/get-wishlist'));
  await restarted.goto(`${origin}/product/3000?variant=4002`, { waitUntil: 'domcontentloaded' });
  await restartLoaded;
  await restarted.waitForFunction(() => document.querySelector('button[aria-pressed="true"][aria-label="Remove from Wishlist"]'));
  await reopened.close();
  console.log('PASS saved state after a browser restart comes from the backend');

  const unexpected = calls.filter((call) => call.method !== 'GET' && !call.path.startsWith('/wishlist/') && call.path !== '/logistics/check-serviceability');
  assert.deepEqual(unexpected, [], 'No other writes');
  assert.equal(calls.filter((call) => call.path.includes('move-to-cart')).length, 0);
  console.log('PASS only mocked Wishlist writes were made');
} finally {
  await browser.close();
}
