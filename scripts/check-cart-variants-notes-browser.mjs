import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Audit fixes H2 (cart variant ids) and H4 (sticky notes per employee), end to end against the
// local dev server. Every API call is answered by the fixtures below; cart writes go only to the
// mock. Nothing reaches the real backend.
const origin = process.env.CART_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const variant = (id, price, extra = {}) => ({ variant_id: id, mrp: '3000.00', sale_price: price, stock: 100, images: [], variant_attributes: {}, ...extra });
const products = {
  1606: { product_id: 1606, product_name: "Women's Comfort Flat Sandals - Emrald Green-40", category_id: 7, images: [], variants: [variant(1855, 1599)] },
  2001: { product_id: 2001, product_name: 'Similar Fixture Sandal', category_id: 7, images: [], variants: [variant(2101, 899)] },
  3000: { product_id: 3000, product_name: 'Fixture Running Shoe', category_id: 7, images: [], variants: [variant(4001, 999, { sku: 'SHOE-40' }), variant(4002, 1099, { sku: 'SHOE-42' })] },
  5000: { product_id: 5000, product_name: 'No Option Fixture', category_id: 7, images: [], variants: [] },
};
const employees = { 'emp-a': { id: 17, name: 'Employee A' }, 'emp-b': { id: 18, name: 'Employee B' } };
const employeeKey = (prefix, id) => {
  let hash = 0x811c9dc5;
  for (const char of String(id)) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return `${prefix}${hash.toString(36)}`;
};
const cartPosts = [];
let rejectAdd = false;

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('rp_access_token') && !sessionStorage.getItem('rp_test_signed_out')) {
      sessionStorage.setItem('rp_access_token', 'emp-a');
    }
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
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (path === '/auth/logout') return json({ success: true });
    const employee = employees[token];
    if (!employee) return json({ success: false, message: 'Access token required' }, 401);
    if (path === '/auth/user-info') return json({ success: true, data: { ...employee, terms_accepted: true } });
    if (path === '/cart/cart-item' && method === 'POST') {
      const body = request.postDataJSON();
      cartPosts.push(body);
      return rejectAdd ? json({ success: false, message: 'Only 0 left in stock' }) : json({ success: true });
    }
    const detail = path.match(/^\/product\/product-details\/(\d+)$/);
    if (detail) return json({ success: true, product: { ...products[detail[1]], is_wishlisted: false } });
    if (path === '/product/similar/1606') return json({ success: true, data: [products[2001], products[5000]] });
    if (path === '/wishlist/get-wishlist') return json({ success: true, data: [{ product_id: 3000, variant_id: 4002, ...products[3000] }] });
    if (method !== 'GET') return json({ success: false, message: 'Writes are blocked by this test' }, 501);
    return json({ success: true, data: [] });
  });

  const page = await context.newPage();
  const go = (path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const addToCart = page.getByRole('button', { name: 'Add to Cart', exact: true });
  const lastPost = () => cartPosts.at(-1);
  // A successful add opens the cart drawer; close it before the next interaction.
  const drawerBackdrop = page.locator('div.fixed.inset-0.z-50 > div.fixed.inset-0');
  const added = async () => {
    await drawerBackdrop.first().waitFor({ timeout: 5000 }).catch(() => undefined);
    if (await drawerBackdrop.count()) await drawerBackdrop.first().click({ position: { x: 10, y: 10 } });
    await drawerBackdrop.first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  };
  const cardQuickAdd = (name) => page.locator('div.group.relative').filter({ hasText: name }).getByRole('button', { name: /Quick Add|Adding/ });

  // H2: single-variant product sends its own variant, never the product id.
  await go('/product/1606');
  await page.getByRole('heading', { name: /Comfort Flat Sandals/ }).first().waitFor();
  await addToCart.click();
  await added();
  assert.deepEqual(lastPost(), { product_id: 1606, variant_id: 1855, quantity: 1 });
  // Product cards add their default variant; a card without any option is blocked with an error.
  await cardQuickAdd('Similar Fixture Sandal').click();
  await added();
  assert.deepEqual(lastPost(), { product_id: 2001, variant_id: 2101, quantity: 1 });
  const before = cartPosts.length;
  await cardQuickAdd('No Option Fixture').click();
  await page.locator('div.group.relative').filter({ hasText: 'No Option Fixture' }).getByRole('alert')
    .filter({ hasText: 'Choose a product option before adding it to your cart.' }).waitFor();
  assert.equal(cartPosts.length, before);
  console.log('PASS single-variant and card adds send product and variant separately; a card without options is blocked');

  // Multi-variant: the selected option is added, including when opened from the Wishlist link.
  await go('/product/3000');
  await page.getByRole('button', { name: /SHOE-42/ }).click();
  await addToCart.click();
  await added();
  assert.deepEqual(lastPost(), { product_id: 3000, variant_id: 4002, quantity: 1 });
  await page.getByRole('button', { name: /SHOE-40/ }).click();
  await addToCart.click();
  await added();
  assert.deepEqual(lastPost(), { product_id: 3000, variant_id: 4001, quantity: 1 });
  await go('/profile');
  await page.getByRole('button', { name: /^Wishlist/ }).click();
  await page.getByRole('list', { name: 'Saved products' }).getByRole('link', { name: 'View Product' }).click();
  await page.waitForURL((url) => url.pathname.endsWith('/product/3000') && url.search === '?variant=4002', { waitUntil: 'commit' });
  await addToCart.click();
  await added();
  assert.deepEqual(lastPost(), { product_id: 3000, variant_id: 4002, quantity: 1 });
  console.log('PASS multi-variant adds the selected option, also after Wishlist → Product Details');

  // A product without any option: Add to Cart and Buy Now are blocked with a clear error.
  const beforeNoOption = cartPosts.length;
  await go('/product/5000');
  await page.getByRole('heading', { name: 'No Option Fixture' }).first().waitFor();
  await addToCart.click();
  await page.getByRole('alert').filter({ hasText: 'Choose a product option before adding it to your cart.' }).waitFor();
  await page.getByRole('button', { name: /Buy Now/ }).click();
  await page.waitForTimeout(300);
  assert.match(page.url(), /\/product\/5000$/);
  assert.equal(cartPosts.length, beforeNoOption);
  // A backend rejection is shown, not swallowed.
  rejectAdd = true;
  await go('/product/1606');
  await addToCart.click();
  await page.getByRole('alert').filter({ hasText: 'Only 0 left in stock' }).waitFor();
  rejectAdd = false;
  console.log('PASS products without options and rejected adds show an error instead of guessing an id');

  // Cart page "Move to Cart": the cart line id is never sent as a product id.
  // Saved items are stored per employee (Employee A is id 17; same hash as src/utils/employeeKeys.ts).
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify([
    { cart_item_id: 9001, id: 9001, product_id: 1606, variant_id: 1855, product_name: 'Saved Sandal', price: 1599, quantity: 1 },
    { cart_item_id: 9002, id: 9002, product_name: 'Saved Without Ids', price: 10, quantity: 1 },
  ])), employeeKey('rp_saved_for_later_v2_', 17));
  await go('/cart');
  const moveButtons = page.getByRole('button', { name: 'MOVE TO CART' });
  await moveButtons.first().waitFor();
  const beforeMove = cartPosts.length;
  await page.locator('div').filter({ hasText: /^Saved Without Ids/ }).first().waitFor();
  await moveButtons.nth(1).click();
  await page.getByRole('alert').filter({ hasText: 'Choose a product option before adding it to your cart.' }).waitFor();
  assert.equal(cartPosts.length, beforeMove);
  await moveButtons.first().click();
  await added();
  assert.deepEqual(lastPost(), { product_id: 1606, variant_id: 1855, quantity: 1 });
  assert.ok(cartPosts.every((post) => post.product_id !== 9001 && post.product_id !== 9002 && post.variant_id !== post.product_id));
  console.log('PASS Move to Cart keeps product and variant ids and keeps an item that cannot be added');

  // H4: notes belong to one employee. A legacy shared note is never shown.
  await page.evaluate(() => localStorage.setItem('rp_sticky_notes_data_v1', JSON.stringify([{
    id: 'legacy', contentHtml: 'Legacy shared note', colorTheme: 'dark-gold', position: { x: 40, y: 120 }, size: { width: 320, height: 340 },
    isOpen: true, zIndex: 9991, createdAt: 1, updatedAt: 1,
  }])));
  await go('/');
  await page.getByRole('button', { name: 'Open account menu' }).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('[contenteditable]').count(), 0, 'Welcome note starts closed and the legacy note is not shown');
  assert.equal(await page.getByText('Legacy shared note').count(), 0);
  await page.getByRole('button', { name: 'Sticky Notes', exact: true }).click();
  await page.getByRole('button', { name: /Add New Sticky Note/ }).click();
  const editor = page.locator('[contenteditable]').first();
  await editor.click();
  await page.keyboard.type('Alpha private note');
  await page.waitForFunction(() => Object.keys(localStorage).some((key) => key.startsWith('rp_sticky_notes_v2_') && localStorage.getItem(key).includes('Alpha private note')));
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('rp_sticky_notes_v2_')));
  assert.equal(keys.length, 1);
  assert.ok(keys.every((key) => !key.includes('17')), 'The storage key does not contain the employee id');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Alpha private note').waitFor();
  console.log('PASS welcome note starts closed, legacy shared notes stay hidden, and an employee note persists after refresh');

  // Another employee on the same browser never sees it.
  await page.evaluate(() => { sessionStorage.setItem('rp_access_token', 'emp-b'); sessionStorage.removeItem('rp_user_profile'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Open account menu' }).waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.getByText('Alpha private note').count(), 0);
  await page.getByRole('button', { name: 'Sticky Notes', exact: true }).click();
  await page.getByRole('button', { name: /Add New Sticky Note/ }).click();
  await page.locator('[contenteditable]').first().click();
  await page.keyboard.type('Bravo note');
  await page.waitForFunction(() => Object.keys(localStorage).filter((key) => key.startsWith('rp_sticky_notes_v2_')).length === 2);
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('rp_sticky_notes_v2_')).map((key) => localStorage.getItem(key)));
  assert.equal(stored.filter((value) => value.includes('Alpha private note')).length, 1);
  assert.equal(stored.filter((value) => value.includes('Bravo note')).length, 1);
  assert.ok(stored.every((value) => !(value.includes('Alpha private note') && value.includes('Bravo note'))));
  console.log('PASS a second employee sees none of the first employee’s notes, and each is stored separately');

  // Logout clears notes from the session; signed-out visitors have none; Employee A gets theirs back.
  await page.getByRole('button', { name: 'Open account menu' }).click();
  await page.getByRole('menuitem', { name: /Log\s*out/i }).click();
  await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
  assert.equal(await page.getByText('Bravo note').count(), 0);
  assert.equal(await page.locator('[contenteditable]').count(), 0);
  await page.evaluate(() => sessionStorage.setItem('rp_test_signed_out', '1'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
  assert.equal(await page.getByText(/Alpha private note|Bravo note|Legacy shared note/).count(), 0);
  await page.evaluate(() => { sessionStorage.removeItem('rp_test_signed_out'); sessionStorage.setItem('rp_access_token', 'emp-a'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Alpha private note').waitFor();
  assert.equal(await page.getByText('Bravo note').count(), 0);
  assert.ok(await page.evaluate(() => localStorage.getItem('rp_sticky_notes_data_v1')?.includes('Legacy shared note')), 'Legacy data is left untouched');
  console.log('PASS logout clears notes from the session, signed-out visitors see none, and Employee A gets their notes back');
} finally {
  await browser.close();
}
