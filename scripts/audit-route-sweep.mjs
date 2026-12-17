import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

// Regression sweep: visits every major signed-in route at 390, 820 and 1440 px with ALL API calls
// mocked (GET → empty success, writes → blocked) and records uncaught errors, console errors,
// failed local assets, horizontal overflow and repeated identical API GETs. Empty mock data means
// this finds crashes, layout and request problems, not data-mapping problems.
const origin = process.env.SWEEP_ORIGIN || 'http://localhost:5173/employee-login';
const apiHost = 'https://rewardplanners.com';
const out = process.env.SWEEP_OUT;
const allRoutes = [
  '/', '/store', '/store?category=7', '/deals', '/product/1606', '/cart', '/checkout',
  '/services', '/services/category/1', '/services/detail/13', '/services/cart', '/services/checkout?mode=cart',
  '/services/orders', '/services/orders/ORDER-1', '/bbps', '/orders', '/orders/shopping', '/orders/bbps',
  '/profile', '/rewards-wallet', '/step-counter', '/measurements', '/my-plan', '/fitness', '/games', '/bus',
  '/notifications', '/chat',
];
const routes = process.env.SWEEP_ROUTES ? process.env.SWEEP_ROUTES.split(',') : allRoutes;
const widths = process.env.SWEEP_WIDTHS ? process.env.SWEEP_WIDTHS.split(',').map(Number) : [390, 820, 1440];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const results = [];

try {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    if (!sessionStorage.getItem('rp_access_token')) sessionStorage.setItem('rp_access_token', 'sweep-token');
  });
  let apiCalls = [];
  const writes = [];
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(origin).origin && request.method() === 'GET') return route.continue();
    if (url.origin === apiHost && url.pathname.startsWith('/api/')) {
      if (request.method() !== 'GET') {
        writes.push(`${request.method()} ${url.pathname}`);
        return route.fulfill({ status: 501, json: { success: false, message: 'Blocked by sweep' } });
      }
      apiCalls.push(url.pathname + url.search);
      if (url.pathname.endsWith('/auth/user-info')) {
        return route.fulfill({ json: { success: true, data: { id: 17, name: 'Sweep Employee', terms_accepted: true } } });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    }
    return route.abort();
  });

  for (const width of widths) {
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 900 });
    for (const path of routes) {
      const pageErrors = [];
      const consoleErrors = [];
      const failedAssets = [];
      const onPageError = (error) => pageErrors.push(String(error.message).slice(0, 200));
      const onConsole = (message) => {
        if (message.type() !== 'error') return;
        const text = message.text();
        // Blocked third-party/network requests are expected in this isolated run.
        if (/net::ERR_FAILED|ERR_BLOCKED|Failed to load resource/.test(text)) return;
        consoleErrors.push(text.slice(0, 200));
      };
      const onResponse = (response) => {
        const url = new URL(response.url());
        if (url.origin === new URL(origin).origin && response.status() >= 400) failedAssets.push(`${response.status()} ${url.pathname}`);
      };
      page.on('pageerror', onPageError);
      page.on('console', onConsole);
      page.on('response', onResponse);
      apiCalls = [];
      let navigationError = '';
      try {
        await page.goto(origin + path, { waitUntil: 'load', timeout: 45000 });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        await page.waitForTimeout(600);
      } catch (error) {
        navigationError = String(error.message).split('\n')[0];
      }
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        loginShown: Boolean([...document.querySelectorAll('h2')].find((h) => h.textContent?.includes('Welcome Back!'))),
        bodyText: document.body.innerText.trim().length,
        errorBoundary: /something went wrong|unexpected application error/i.test(document.body.innerText),
      })).catch(() => ({ overflow: null, loginShown: null, bodyText: 0, errorBoundary: null }));
      const counts = apiCalls.reduce((map, call) => map.set(call, (map.get(call) ?? 0) + 1), new Map());
      const duplicates = [...counts].filter(([, n]) => n > 2).map(([call, n]) => `${n}× ${call}`);
      results.push({
        width, path, navigationError, pageErrors: [...new Set(pageErrors)], consoleErrors: [...new Set(consoleErrors)],
        failedAssets: [...new Set(failedAssets)], overflow: layout.overflow, loginShown: layout.loginShown,
        blank: layout.bodyText < 20, errorBoundary: layout.errorBoundary, apiCalls: apiCalls.length, duplicates,
      });
      page.off('pageerror', onPageError);
      page.off('console', onConsole);
      page.off('response', onResponse);
    }
    await page.close();
  }

  const problems = results.filter((r) => r.navigationError || r.pageErrors.length || r.consoleErrors.length || r.failedAssets.length ||
    r.overflow > 1 || r.loginShown || r.blank || r.errorBoundary || r.duplicates.length);
  for (const r of problems) {
    const parts = [
      r.navigationError && `navigation: ${r.navigationError}`,
      r.pageErrors.length && `uncaught: ${r.pageErrors.join(' | ')}`,
      r.consoleErrors.length && `console: ${r.consoleErrors.join(' | ')}`,
      r.failedAssets.length && `assets: ${r.failedAssets.join(', ')}`,
      r.overflow > 1 && `overflow: ${r.overflow}px`,
      r.loginShown && 'login page shown (signed out)',
      r.blank && 'blank page',
      r.errorBoundary && 'error screen',
      r.duplicates.length && `repeated GETs: ${r.duplicates.join(', ')}`,
    ].filter(Boolean);
    console.log(`ISSUE ${r.width}px ${r.path} — ${parts.join(' ; ')}`);
  }
  console.log(`SUMMARY ${results.length} page loads, ${problems.length} with findings, writes attempted: ${writes.length ? [...new Set(writes)].join(', ') : 'none'}`);
  if (out) writeFileSync(out, JSON.stringify({ results, writes }, null, 1));
} finally {
  await browser.close();
}
