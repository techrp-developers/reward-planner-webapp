import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Per-employee data (Saved for Later, local game scores) and Games identity, end to end against the
// local dev server. Every API call is answered here; cart writes go only to the mock.
const origin = process.env.ISOLATION_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

// Same hash as src/utils/employeeKeys.ts, to seed one employee's own local data.
const employeeKey = (prefix, id) => {
  let hash = 0x811c9dc5;
  for (const char of String(id)) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return `${prefix}${hash.toString(36)}`;
};
const employees = {
  'emp-a': { profile: { id: 17, name: 'Employee A' }, cart: { id: 601, product_id: 1606, variant_id: 1855, product_name: 'Alpha Sandal', sale_price: 1599 } },
  'emp-b': { profile: { id: 18, name: 'Employee B' }, cart: { id: 602, product_id: 2001, variant_id: 2101, product_name: 'Bravo Sandal', sale_price: 899 } },
  'emp-noid': { profile: { name: 'Unconfirmed Employee' }, cart: { id: 603, product_id: 3000, variant_id: 4001, product_name: 'Charlie Shoe', sale_price: 999 } },
};
const quizPlayers = [
  { user_id: 101, name: 'Employee A', score: 99, points: 99, total_games: 9, streak: 2 },
  { user_id: 17, name: 'Employee A', score: 41, points: 41, total_games: 3, streak: 1 },
  { user_id: 18, name: 'Employee B', score: 23, points: 23, total_games: 2, streak: 0 },
];
const writes = [];
let delayLeaderboardFor = null;

async function mockApi(context, token) {
  await context.addInitScript((initial) => {
    if (!sessionStorage.getItem('rp_access_token') && !sessionStorage.getItem('rp_test_signed_out')) {
      sessionStorage.setItem('rp_access_token', initial);
    }
  }, token);
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(origin).origin && route.request().method() === 'GET' ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const method = request.method();
    const bearer = (request.headers().authorization ?? '').replace('Bearer ', '');
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (path === '/auth/logout') return json({ success: true });
    const employee = employees[bearer];
    if (!employee) return json({ success: false, message: 'Access token required' }, 401);
    if (method !== 'GET') writes.push({ method, path, bearer, body: request.postDataJSON?.() ?? null });
    if (path === '/auth/user-info') return json({ success: true, data: { ...employee.profile, terms_accepted: true } });
    if (path === '/cart/cart-items' && method === 'GET') {
      return json({ success: true, items: [{ cart_item_id: employee.cart.id, quantity: 1, mrp: 3000, ...employee.cart }] });
    }
    if (path === '/quiz/leaderboard') {
      if (delayLeaderboardFor === bearer) await new Promise((resolve) => setTimeout(resolve, 2500));
      return json({ success: true, data: { players: quizPlayers, rules: {} } });
    }
    if (path === '/sudoku/leaderboard') return json({ success: true, leaderboard: [] });
    if (method === 'POST' || method === 'DELETE') return json({ success: true });
    return json({ success: true, data: [] });
  });
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await mockApi(context, 'emp-a');
  const page = await context.newPage();
  const go = (path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const saveForLater = page.getByRole('button', { name: /SAVE FOR LATER/ });
  const moveToCart = page.getByRole('button', { name: 'MOVE TO CART' });
  const signInAs = async (token) => {
    await page.evaluate((next) => {
      sessionStorage.removeItem('rp_test_signed_out');
      sessionStorage.setItem('rp_access_token', next);
      sessionStorage.removeItem('rp_user_profile');
    }, token);
  };

  // Legacy shared Saved for Later data is never shown to anyone.
  await go('/cart');
  await page.evaluate(() => localStorage.setItem('rp_saved_for_later_v1', JSON.stringify([
    { cart_item_id: 9999, product_id: 1, variant_id: 2, product_name: 'Legacy Saved Item', price: 1, quantity: 1 },
  ])));

  // Employee A saves an item; it persists after refresh.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Alpha Sandal').first().waitFor();
  await saveForLater.first().click();
  await moveToCart.first().waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await moveToCart.first().waitFor();
  assert.equal(await page.getByText('Legacy Saved Item').count(), 0);
  const storedKeys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('rp_saved_for_later_v2_')));
  assert.deepEqual(storedKeys, [employeeKey('rp_saved_for_later_v2_', 17)]);
  console.log('PASS Employee A’s saved item persists after refresh under A’s own key; legacy shared items stay hidden');

  // Employee B on the same browser sees none of it.
  await signInAs('emp-b');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Bravo Sandal').first().waitFor();
  await page.waitForTimeout(500);
  assert.equal(await moveToCart.count(), 0, 'Employee B has no saved items');
  assert.equal(await page.getByText('Alpha Sandal').count(), 0);
  console.log('PASS Employee B sees none of Employee A’s saved items');

  // Logout clears the list from the screen; A gets it back after signing in again.
  await page.getByRole('button', { name: 'Open account menu' }).click();
  await page.getByRole('menuitem', { name: /Log\s*out/i }).click();
  await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
  assert.equal(await page.getByText(/Alpha Sandal|Bravo Sandal/).count(), 0);
  await signInAs('emp-a');
  await go('/cart');
  await moveToCart.first().waitFor();
  // Move to Cart sends the saved item's own product and variant ids.
  await moveToCart.first().click();
  await page.waitForFunction(() => !document.body.innerText.includes('MOVE TO CART'));
  const moved = writes.findLast((call) => call.path === '/cart/cart-item' && call.method === 'POST');
  assert.deepEqual(moved.body, { product_id: 1606, variant_id: 1855, quantity: 1 });
  assert.equal(moved.bearer, 'emp-a');
  console.log('PASS logout clears saved items from the screen; after sign-in A’s item is back and Move to Cart sends its own ids');

  // Browser restart keeps A's saved items (saved again first).
  await page.getByText('Alpha Sandal').first().waitFor();
  await saveForLater.first().click();
  await moveToCart.first().waitFor();
  const state = await context.storageState();
  const reopened = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: state });
  await mockApi(reopened, 'emp-a');
  const restarted = await reopened.newPage();
  await restarted.goto(`${origin}/cart`, { waitUntil: 'domcontentloaded' });
  await restarted.getByRole('button', { name: 'MOVE TO CART' }).first().waitFor();
  await reopened.close();
  console.log('PASS Employee A’s saved items survive a browser restart');

  // A profile without a confirmed id cannot save items anywhere and sees no one's saved items.
  await signInAs('emp-noid');
  await go('/cart');
  await page.getByText('Charlie Shoe').first().waitFor();
  await page.waitForTimeout(500);
  assert.equal(await saveForLater.first().isDisabled(), true);
  assert.equal(await moveToCart.count(), 0);
  console.log('PASS without a confirmed employee id, Save for Later is unavailable and no saved items are shown');

  // Games with a confirmed id: the employee's own row by id, not a same-named colleague.
  await signInAs('emp-a');
  await go('/games/leaderboard');
  await page.getByText('41 PTS', { exact: true }).first().waitFor();
  assert.equal(await page.getByText('We couldn’t confirm your employee profile', { exact: false }).count(), 0);
  // The personal stat is the employee's own (id 17: 41 points), not the same-named colleague's (99).
  // Games without a confirmed id: a notice and no personal stats.
  await signInAs('emp-noid');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('We couldn’t confirm your employee profile', { exact: false }).waitFor();
  await page.getByText('— PTS', { exact: true }).first().waitFor();
  // Personal stats show "—" instead of anyone's numbers.
  await go('/games/quiz');
  await page.getByText('We couldn’t confirm your employee profile', { exact: false }).waitFor();
  await go('/games/sudoku');
  await page.getByText('We couldn’t confirm your employee profile', { exact: false }).waitFor();
  console.log('PASS Games show the verified employee’s own stats, and a notice with no stats when the id is missing');

  // Account switch while a leaderboard request is still running: A's data never reaches B's screen.
  await signInAs('emp-a');
  await page.evaluate(([key]) => localStorage.setItem(key, JSON.stringify([
    { user_id: 17, name: 'Alpha Local Only', score: 77, points: 77, total_games: 1, streak: 0 },
  ])), [employeeKey('rp_quiz_dynamic_leaderboard_v2_', 17)]);
  delayLeaderboardFor = 'emp-a';
  await go('/games/leaderboard');
  await page.waitForFunction(() => document.body.innerText.length > 50);
  const other = await context.newPage();
  await other.goto(`${origin}/policies/terms`, { waitUntil: 'domcontentloaded' });
  await other.evaluate(() => localStorage.setItem('rp_auth_session', JSON.stringify({ id: 'switch-to-b', startedAt: Date.now(), accessToken: 'emp-b' })));
  await page.getByText('23 PTS', { exact: true }).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500);
  assert.equal(await page.getByText('Alpha Local Only').count(), 0);
  assert.equal(await page.getByText('77 PTS', { exact: true }).count(), 0);
  await page.getByText('23 PTS', { exact: true }).first().waitFor();
  await other.close();
  delayLeaderboardFor = null;
  console.log('PASS an account switch during a leaderboard request never shows the previous employee’s data');

  // Opening the Sudoku page starts a game (mocked); no score was submitted without a confirmed id.
  assert.ok(writes.every((call) => call.path.startsWith('/cart/') || call.path === '/auth/logout' || call.path === '/sudoku/start'),
    `Unexpected writes: ${JSON.stringify(writes.map((call) => call.path))}`);
  assert.equal(writes.filter((call) => call.path === '/sudoku/complete').length, 0);
  console.log('PASS only mocked cart writes and Sudoku game starts were made');
} finally {
  await browser.close();
}
