import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Module-aware My Profile navigation against the local dev server. All API calls are answered
// with GET-only fixtures; every other outbound request and every write is blocked.
const origin = process.env.PROFILE_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const shots = process.env.PROFILE_SCREENSHOT_DIR;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const writes = [];

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    if (!sessionStorage.getItem('rp_access_token')) sessionStorage.setItem('rp_access_token', 'profile-nav-test');
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(origin).origin && route.request().method() === 'GET' ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    if (request.method() !== 'GET') {
      writes.push(path);
      return route.fulfill({ status: 501, json: { success: false, message: 'Writes are blocked by this test' } });
    }
    if (path === '/auth/user-info') return route.fulfill({ json: { success: true, data: { id: 17, name: 'Fixture Employee', email: 'employee@example.test', terms_accepted: true } } });
    return route.fulfill({ json: { success: true, data: [] } });
  });

  const page = await context.newPage();
  const go = (path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const profileHeading = page.getByRole('heading', { name: 'My Activity' });
  const myOrders = page.getByRole('button', { name: /^My Orders/ });
  const openProfileFromMenu = async () => {
    await page.getByRole('button', { name: 'Open account menu' }).click();
    await page.getByRole('menuitem', { name: /Profile/ }).click();
    await profileHeading.waitFor();
    assert.match(page.url(), /\/employee-login\/profile$/);
  };
  const expectOrders = async (expected) => {
    await myOrders.click();
    await page.waitForURL((url) => url.pathname === `/employee-login${expected}`);
  };

  // Route matrix: originating module → R icon → Profile → My Orders.
  const matrix = [
    ['/product/1606', '/orders/shopping'],
    ['/store?category=7', '/orders/shopping'],
    ['/cart', '/orders/shopping'],
    ['/services', '/services/orders'],
    ['/services/detail/13', '/services/orders'],
    ['/services/cart', '/services/orders'],
    ['/bbps', '/orders/bbps'],
    ['/', '/orders'],
    ['/step-counter', '/orders'],
    ['/rewards-wallet', '/orders'],
    ['/bus', '/orders'],
  ];
  for (const [from, expected] of matrix) {
    await go(from);
    await openProfileFromMenu();
    await expectOrders(expected);
  }
  console.log('PASS route matrix: Products → Shopping, Services → Service, BBPS → BBPS, Dashboard and others → All Orders');

  // The context survives refresh, Back and Forward on the Profile entry.
  await go('/product/1606');
  await openProfileFromMenu();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await profileHeading.waitFor();
  await expectOrders('/orders/shopping');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await profileHeading.waitFor();
  await expectOrders('/orders/shopping');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForURL((url) => url.pathname.endsWith('/product/1606'));
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await profileHeading.waitFor();
  await expectOrders('/orders/shopping');
  // Reopening Profile from the Profile page keeps the original module.
  await go('/services');
  await openProfileFromMenu();
  await openProfileFromMenu();
  await expectOrders('/services/orders');
  console.log('PASS module context survives refresh, Back, Forward and reopening Profile');

  // A direct Profile visit, and a later visit from another module, are not stale.
  await go('/profile');
  await profileHeading.waitFor();
  await expectOrders('/orders');
  await go('/bbps');
  await openProfileFromMenu();
  await expectOrders('/orders/bbps');
  await go('/');
  await openProfileFromMenu();
  await expectOrders('/orders');
  console.log('PASS direct Profile URL uses All Orders and earlier contexts do not leak into later visits');

  // Wishlist keeps its existing destination from every module.
  for (const from of ['/product/1606', '/services', '/bbps', '/']) {
    await go(from);
    await openProfileFromMenu();
    await page.getByRole('button', { name: /^Wishlist/ }).click();
    await page.getByRole('heading', { name: 'Your Wishlist' }).waitFor();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  }
  console.log('PASS Wishlist opens the existing Wishlist from every module');

  await go('/product/1606');
  await openProfileFromMenu();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await myOrders.scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
    if (shots) await page.screenshot({ path: `${shots}/profile-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await expectOrders('/orders/shopping');
  assert.deepEqual(writes, []);
  console.log('PASS 390, 820 and 1440 px layouts, and no writes were attempted');
} finally {
  await browser.close();
}
