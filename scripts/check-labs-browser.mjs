// Labs row, popup, launch and Back, against a build with Labs on (LABS_BUILD_DIR, made with NODE_ENV=development).
// With LABS_EXPECT=off it checks a production build instead: Labs must be closed there. Everything is mocked: the browser
// cannot resolve any host except this script's server (and Google Fonts), so no request can reach a real backend.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const build = path.resolve(process.env.LABS_BUILD_DIR || '');
const shots = process.env.LABS_SCREENSHOT_DIR;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/employee-login\//, '');
  const send = async (file) => { const body = await readFile(path.join(build, file)); res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(body); };
  try { await send(path.extname(name) ? name : 'index.html'); } catch { res.writeHead(404); res.end(); }
}).listen(0, 'localhost');
await new Promise((resolve) => server.once('listening', resolve));
const origin = `http://localhost:${server.address().port}/employee-login`;

const FAKE = 'FAKE.LAUNCH.TOKEN';
const launch = async (cache) => chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE fonts.googleapis.com, EXCLUDE fonts.gstatic.com'],
  ignoreDefaultArgs: cache ? ['--disable-back-forward-cache'] : [],
});

async function open(browser, { width = 1366, height = 768, user = {}, now } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  if (now) await context.clock.setFixedTime(new Date(now));
  const state = { posts: [], logs: [], answer: null };
  await context.route((url) => /\/(api\/crm|v1)\//.test(url.pathname), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Expose-Headers': 'Retry-After' };
    if (url.pathname.endsWith('/labstack/widget-token')) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      state.posts.push({ method: request.method(), body: request.postData(), auth: request.headers().authorization });
      const answer = state.answer?.(state.posts.length) ?? { json: { success: true, launchUrl: `https://widget.labstack.in/launch/${FAKE}.${state.posts.length}` } };
      if (answer.delay) await new Promise((resolve) => setTimeout(resolve, answer.delay));
      if (answer.abort) return route.abort('failed').catch(() => {});
      return route.fulfill({ status: answer.status || 200, json: answer.json, headers: { ...headers, ...answer.headers } }).catch(() => {});
    }
    assert.ok(!url.pathname.includes('/labstack/'), `unexpected Labs endpoint ${url.pathname}`);
    if (url.pathname.endsWith('/auth/user-info')) return route.fulfill({ headers, json: { success: true, data: { id: 17, name: 'Fixture Employee', email: 'employee@example.test', terms_accepted: true, ...user } } });
    if (url.pathname.endsWith('/auth/refresh')) return route.fulfill({ status: 401, headers, json: {} });
    return route.fulfill({ headers, json: { success: true, data: [] } });
  });
  await context.route('https://widget.labstack.in/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Fake Labs</title><h1>Fake Labs</h1>' }));
  const page = await context.newPage();
  page.on('console', (message) => state.logs.push(message.text()));
  page.on('pageerror', (error) => state.logs.push(`PAGEERROR ${error.message}`));
  await page.goto(`${origin}/favicon.png`);
  await page.evaluate(() => {
    const record = { id: 'fixture-sign-in', startedAt: Date.now(), accessToken: 'fixture-access' };
    localStorage.setItem('rp_auth_session', JSON.stringify(record));
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    sessionStorage.setItem('rp_auth_session_id', record.id);
    sessionStorage.setItem('rp_access_token', record.accessToken);
  });
  const go = (to) => page.goto(origin + to);
  const labs = page.getByRole('navigation', { name: 'Health & Wellness' }).getByRole('button', { name: 'Labs' });
  const dialog = page.getByRole('dialog', { name: 'Labs' });
  return { context, page, state, go, labs, dialog, agree: dialog.getByRole('checkbox', { name: 'I agree' }), openLabs: dialog.getByRole('button', { name: 'Open Labs' }) };
}

const checks = {
  async 'row, popup and consent'(browser) {
    for (const [width, height] of [[1366, 768], [360, 780]]) {
      const { page, state, go, labs, dialog, agree, openLabs } = await open(browser, { width, height });
      await go('/step-counter');
      await labs.waitFor();
      const row = page.getByRole('navigation', { name: 'Health & Wellness' });
      assert.deepEqual((await row.locator('.wellness-item').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()), ['Labs', 'Wellness', 'Gym Coming soon', 'Consultancy Coming soon']);
      assert.equal(await row.locator('button, a').count(), 1);
      assert.equal((await row.locator('[aria-current=page]').innerText()).trim(), 'Wellness');
      const [rowBox, heroBox] = [await row.boundingBox(), await page.getByRole('heading', { name: 'My Step Counter' }).boundingBox()];
      assert.ok(rowBox.y + rowBox.height < heroBox.y);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}`);
      await page.evaluate(() => document.fonts.ready);
      if (shots) await page.screenshot({ path: path.join(shots, `labs-row-${width}.png`) });
      await labs.click();
      assert.equal(await agree.isChecked(), false);
      assert.equal(await openLabs.isDisabled(), true);
      await dialog.getByText('Book lab tests with our partner LabStack.').waitFor();
      await dialog.getByText('To return to Reward Planners, use your browser’s Back button.').waitFor();
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
      if (shots) await page.screenshot({ path: path.join(shots, `labs-popup-${width}.png`) });
      await agree.check();
      assert.equal(await openLabs.isEnabled(), true);
      if (shots) await page.screenshot({ path: path.join(shots, `labs-popup-agreed-${width}.png`) });
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      assert.equal(await dialog.count(), 0);
      await labs.click();
      assert.equal(await agree.isChecked(), false, 'consent is asked again');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.equal(state.posts.length, 0, 'nothing sent before agreeing');
    }
  },
  async 'launch, same tab, and Back'(browser, cache) {
    const { context, page, state, go, labs, dialog, agree, openLabs } = await open(browser);
    await go('/step-counter');
    await page.evaluate(() => addEventListener('pageshow', (event) => { window.__restored = event.persisted; }));
    state.answer = (n) => ({ delay: 300, json: { success: true, launchUrl: `https://widget.labstack.in/launch/${FAKE}.${n}` } });
    for (const round of [1, 2]) {
      await labs.click();
      await agree.check();
      await openLabs.dblclick();
      await dialog.getByRole('button', { name: 'Opening Labs…' }).waitFor();
      await page.waitForURL(`https://widget.labstack.in/launch/${FAKE}.${round}`);
      assert.equal(state.posts.length, round, 'one request per launch, new link each time');
      assert.equal(context.pages().length, 1);
      await page.goBack({ waitUntil: 'commit' }); // a page restored from the cache fires no load event
      await labs.waitFor();
      await dialog.waitFor({ state: 'detached' });
      assert.match(page.url(), /\/step-counter$/);
      assert.equal(await page.getByText('Opening Labs…').count(), 0);
      if (round === 1) console.log(`  restored from the browser's page cache: ${Boolean(await page.evaluate(() => window.__restored))} (cache ${cache ? 'allowed' : 'off'})`);
      const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.body.innerHTML]));
      assert.ok(!stored.includes(FAKE) && !state.logs.join().includes(FAKE), 'link not stored, shown or logged');
    }
    for (const post of state.posts) assert.deepEqual(post, { method: 'POST', body: '{}', auth: 'Bearer fixture-access' });
    assert.deepEqual(state.logs.filter((line) => line.startsWith('PAGEERROR')), []);
  },
  async 'New Year welcome does not return'(browser) {
    const { page, go, labs, agree, openLabs } = await open(browser, { now: '2026-12-31T12:00:00+05:30' });
    await go('/step-counter');
    const seen = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('rp_newyear_welcome:')).length);
    const skip = page.getByRole('button', { name: /skip/i });
    await skip.waitFor({ timeout: 20000 });
    await page.waitForTimeout(1000);
    await page.keyboard.press('Escape');
    await skip.waitFor({ state: 'detached' });
    assert.ok(await seen() > 0);
    await labs.click(); await agree.check(); await openLabs.click();
    await page.waitForURL('https://widget.labstack.in/**');
    await page.goBack();
    await labs.waitFor();
    await page.waitForTimeout(2500);
    assert.equal(await page.locator('.ny-cover').count(), 0);
    assert.equal(await skip.count(), 0);
  },
  async 'errors stay in the popup'(browser) {
    const { page, state, go, labs, dialog, agree, openLabs } = await open(browser);
    await go('/step-counter');
    const attempt = async (answer) => {
      state.answer = () => answer;
      await labs.click(); await agree.check(); await openLabs.click();
      await dialog.getByRole('alert').waitFor();
      return (await dialog.getByRole('alert').innerText()).replace(/\s+/g, ' ').trim();
    };
    const cancel = async () => { await dialog.getByRole('button', { name: 'Cancel' }).click(); await dialog.waitFor({ state: 'detached' }); };
    const retry = dialog.getByRole('button', { name: 'Retry', exact: true });

    assert.equal(await attempt({ status: 503, json: { code: 'LABSTACK_UNREACHABLE', message: 'raw server text' } }), 'Labs is unavailable right now. Please try again.');
    state.answer = null;
    await retry.click();
    await page.waitForURL('https://widget.labstack.in/**');
    await page.goBack(); await labs.waitFor();

    assert.match(await attempt({ json: { launchUrl: 'http://widget.labstack.in/launch/x' } }), /unavailable/); await cancel();
    assert.match(await attempt({ json: { launchUrl: 'javascript:alert(1)' } }), /unavailable/); await cancel();
    assert.match(await attempt({ abort: true }), /couldn’t connect/); await cancel();
    assert.match(await attempt({ status: 403, json: { code: 'USER_INACTIVE' } }), /contact your HR/);
    assert.equal(await retry.count(), 0); await cancel();

    const missing = await attempt({ status: 400, json: { code: 'MEMBER_DETAILS_INCOMPLETE', missingFields: ['mobile'] } });
    assert.equal(missing, 'Your mobile number must be added before Labs can open. Check your profile or contact your HR or support team.');
    if (shots) await page.screenshot({ path: path.join(shots, 'labs-missing-details-1366.png') });
    await dialog.getByRole('link', { name: 'your profile' }).click();
    await page.waitForURL(/\/profile$/);
    await go('/step-counter');

    const sent = state.posts.length;
    await attempt({ status: 429, headers: { 'Retry-After': '3' }, json: { code: 'LABSTACK_RATE_LIMITED' } });
    assert.equal(await dialog.getByRole('button', { name: /^Retry in [123]s$/ }).isDisabled(), true);
    await cancel(); await labs.click(); await agree.check();
    assert.equal(await dialog.getByRole('button', { name: /^Retry in/ }).isDisabled(), true, 'reopening does not skip the wait');
    await openLabs.waitFor({ timeout: 6000 });
    assert.equal(state.posts.length, sent + 1); await cancel();

    // Cancel while waiting: the late answer must not move the page.
    state.answer = () => ({ delay: 800 , json: { launchUrl: 'https://widget.labstack.in/launch/late' } });
    await labs.click(); await agree.check(); await openLabs.click(); await cancel();
    await page.waitForTimeout(1300);
    assert.match(page.url(), /\/step-counter$/);

    // This endpoint refuses the sign-in although the session check still passes.
    assert.match(await attempt({ status: 401, json: { message: 'Invalid or expired token' } }), /session has expired/);
    await dialog.getByRole('button', { name: 'Sign in again' }).click();
    await labs.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => sessionStorage.getItem('rp_access_token')), null);
  },
  async 'Labs not switched on'(browser) {
    const { page, state, go, labs, dialog, agree, openLabs } = await open(browser);
    await go('/step-counter');
    state.answer = () => ({ status: 503, json: { code: 'LABSTACK_NOT_CONFIGURED', message: 'LABSTACK_API_KEY is not configured on the server' } });
    await labs.click(); await agree.check(); await openLabs.click();
    assert.equal(await dialog.getByRole('alert').innerText(), 'Labs is coming soon.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await labs.count(), 0);
    assert.ok(!(await page.content()).includes('LABSTACK_API_KEY'));
  },
  async 'a page that never loads offers Retry'(browser) {
    const { context, page, go, labs, dialog, agree, openLabs } = await open(browser);
    await context.unroute('https://widget.labstack.in/**');
    await context.route('https://widget.labstack.in/**', () => {});
    await go('/step-counter');
    await labs.click(); await agree.check(); await openLabs.click({ noWaitAfter: true });
    await dialog.getByRole('button', { name: 'Retry', exact: true }).waitFor({ timeout: 36000 });
    assert.match(await dialog.getByRole('alert').innerText(), /too long to open/);
  },
  async 'Labs is off'(browser) {
    for (const width of [1366, 360]) {
      const { page, state, go, labs, dialog } = await open(browser, { width });
      await go('/step-counter');
      const row = page.getByRole('navigation', { name: 'Health & Wellness' });
      await row.waitFor();
      assert.deepEqual((await row.locator('.wellness-item').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()), ['Labs Coming soon', 'Wellness', 'Gym Coming soon', 'Consultancy Coming soon']);
      assert.equal(await labs.count(), 0);
      assert.equal(await row.locator('button, a').count(), 0);
      await row.getByText('Labs').click({ force: true });
      await page.waitForTimeout(300);
      assert.equal(await dialog.count(), 0);
      assert.equal(state.posts.length, 0);
      assert.equal((await row.locator('[aria-current=page]').innerText()).trim(), 'Wellness');
      await page.getByRole('heading', { name: 'My Step Counter' }).waitFor();
      if (shots) await page.screenshot({ path: path.join(shots, `labs-off-${width}.png`) });
    }
  },
  async 'dashboard cards, /wellness and profile mobile'(browser) {
    const first = await open(browser);
    await first.go('/wellness');
    await first.page.getByRole('navigation', { name: 'Health & Wellness' }).waitFor();
    assert.match(first.page.url(), /\/step-counter$/);
    const tile = first.page.locator('a.service-shortcut', { hasText: 'Health & Wellness' });
    for (const link of [tile, first.page.getByRole('link', { name: 'Explore Health & Wellness' })]) {
      await first.go('/');
      await link.first().waitFor({ state: 'attached' });
      if (link === tile) {
        assert.equal(await tile.getByText('Coming soon').count(), 0);
        console.log('  dashboard tiles:', (await first.page.locator('.service-shortcut').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ')).join(' | '));
      }
      await link.first().click();
      await first.page.waitForURL(/\/step-counter$/);
    }
    await first.go('/profile');
    await first.page.getByText('Not added', { exact: true }).first().waitFor();
    assert.ok(!(await first.page.locator('body').innerText()).includes('93704'));
    const second = await open(browser, { user: { phone: '9000000001' } });
    await second.go('/profile');
    await second.page.getByText('+91 90000 00001').waitFor();
  },
};

const browsers = [await launch(false), await launch(true)];
const run = async (name, browser, cache) => {
  try { await checks[name](browser, cache); console.log(`PASS ${name}${cache ? ' (page cache allowed)' : ''}`); }
  catch (error) { process.exitCode = 1; console.log(`FAIL ${name}${cache ? ' (page cache allowed)' : ''}\n${error.stack}`); }
};
try {
  const off = process.env.LABS_EXPECT === 'off';
  const offChecks = ['Labs is off', 'dashboard cards, /wellness and profile mobile'];
  const names = off ? offChecks : Object.keys(checks).filter((name) => name !== 'Labs is off');
  const cached = off ? null : run('launch, same tab, and Back', browsers[1], true);
  for (let i = 0; i < names.length; i += 3) await Promise.all(names.slice(i, i + 3).map((name) => run(name, browsers[0], false)));
  await cached;
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  server.close();
}
