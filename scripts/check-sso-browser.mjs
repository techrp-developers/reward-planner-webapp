import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Employee SSO checks in a real browser. Every backend call is answered by this script or blocked:
// nothing reaches a real server, no OTP is sent and no identity provider is contacted.
//   SSO_ON_ORIGIN   dev server started with VITE_ENABLE_EMPLOYEE_SSO=true
//   SSO_OFF_ORIGIN  dev server with the default configuration (SSO off)
// Tokens and handoff codes below are fixtures, not credentials.
const onOrigin = process.env.SSO_ON_ORIGIN;
const offOrigin = process.env.SSO_OFF_ORIGIN || 'http://localhost:5173/employee-login';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

const CODE = 'fixture-handoff-Code_123.abc';
const FIXTURE_ACCESS = 'fixture-access-token';
// Discovery answers in the backend's real format (data.mode). All addresses share one domain, so any
// difference in the result can only come from the backend, never from the domain.
const discoveries = {
  'none@acme.test': { mode: 'none' },
  'google@acme.test': { mode: 'redirect', provider: 'google', companyId: 12 },
  'microsoft@acme.test': { mode: 'redirect', provider: 'microsoft', companyId: 7 },
  'multi@acme.test': { mode: 'choose', companies: [{ companyId: 12, companyName: 'Acme Ltd', provider: 'google' }, { companyId: 7, companyName: 'Beta Corp', provider: 'microsoft' }] },
};

async function openPage(origin, path, { exchange = { json: { success: true, accessToken: FIXTURE_ACCESS, refreshToken: 'fixture-refresh-token', user: { email: 'employee@acme.test' } } }, discover, viewport = { width: 1440, height: 900 }, reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion });
  const page = await context.newPage();
  const appOrigin = new URL(origin).origin;
  const log = { exchange: [], discover: [], start: [], otp: [], console: [], requests: [] };
  page.on('console', (message) => log.console.push(message.text()));
  page.on('request', (request) => log.requests.push({ url: request.url(), body: request.postData() ?? '' }));
  // Everything that is not the app itself or one of the mocks below is blocked.
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    // App files only (Vite serves modules such as /src/api/client.ts); API paths are never let through.
    const appFile = url.origin === appOrigin && !/\/api\/crm\/|\/v1\//.test(url.pathname);
    return appFile ? route.continue() : route.abort();
  });
  await context.route('**/v1/auth/user-info*', (route) => route.fulfill({ json: { success: true, data: { name: 'Test Employee', email: 'employee@acme.test', terms_accepted: true } } }));
  await context.route('**/v1/auth/request-otp', (route) => { log.otp.push(route.request().postDataJSON()); return route.fulfill({ json: { success: true, message: 'If your employee account is eligible, a code has been sent.' } }); });
  await context.route('**/v1/auth/sso/exchange', (route) => {
    log.exchange.push(route.request().postDataJSON());
    if (exchange === 'network') return route.abort('connectionreset');
    return route.fulfill(exchange);
  });
  await context.route('**/v1/auth/sso/discover', (route) => {
    const body = route.request().postDataJSON();
    log.discover.push(body);
    if (discover) return discover(route, body);
    return route.fulfill({ json: { success: true, data: discoveries[body.email] ?? { mode: 'none' } } });
  });
  await context.route('**/v1/auth/sso/start*', (route) => {
    log.start.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Provider sign-in (fixture)</title><h1>Provider sign-in (fixture)</h1>' });
  });
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
  const hashAtStart = await page.evaluate(() => location.hash);
  return { context, page, log, hashAtStart };
}

const storageHasCode = (page) => page.evaluate((code) => [localStorage, sessionStorage].some((store) =>
  Object.keys(store).some((key) => key.includes(code) || String(store.getItem(key)).includes(code))), CODE);
const codeLeaked = (log) => log.requests.some(({ url, body }) => url.includes(CODE) || (body.includes(CODE) && !url.includes('/v1/auth/sso/exchange')))
  || log.console.some((line) => line.includes(CODE));

try {
  // ── SSO off (default configuration) ────────────────────────────────────────────────────────────
  {
    const { context, page, log, hashAtStart } = await openPage(offOrigin, '/login?sso_error=access_denied');
    await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
    assert.equal(await page.getByTestId('sso-sign-in').count(), 0, 'no SSO buttons');
    assert.equal(await page.getByRole('button', { name: /Continue with (Google|Microsoft)/ }).count(), 0);
    assert.equal(await page.getByTestId('sso-error').count(), 0, 'no SSO notice');
    assert.equal(hashAtStart, '');
    await page.goto(`${offOrigin}/sso/callback#code=${CODE}`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.evaluate(() => location.hash), '', 'code removed from the address even with SSO off');
    await page.getByRole('heading', { name: 'Single sign-on is not available' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(log.exchange.length, 0, 'nothing exchanged while SSO is off');
    assert.equal(await storageHasCode(page), false);
    await page.getByRole('button', { name: 'Back to sign in' }).click();
    await page.getByPlaceholder('Registered Mobile Number or Email').waitFor();
    await context.close();
    console.log('PASS SSO off: login page unchanged (no buttons, no notice); callback code removed from the address, never exchanged');
  }

  if (!onOrigin) {
    console.log('SKIP SSO-on checks (SSO_ON_ORIGIN not set)');
  } else {
    // ── Callback: success ────────────────────────────────────────────────────────────────────────
    {
      const { context, page, log, hashAtStart } = await openPage(onOrigin, `/sso/callback#code=${CODE}`);
      assert.equal(hashAtStart, '', 'fragment removed before the page finished loading');
      await page.waitForURL((url) => url.pathname === '/employee-login/' || url.pathname === '/employee-login', { timeout: 20000 });
      await page.waitForTimeout(1000);
      assert.equal(log.exchange.length, 1, 'exchanged exactly once (React StrictMode is on in dev)');
      assert.deepEqual(log.exchange[0], { code: CODE }, 'exchange body is { code }');
      const session = await page.evaluate(() => ({ token: sessionStorage.getItem('rp_access_token') || localStorage.getItem('rp_access_token') }));
      assert.equal(session.token, FIXTURE_ACCESS, 'session stored through the existing sign-in path');
      assert.equal(await storageHasCode(page), false, 'code not in localStorage or sessionStorage');
      assert.equal(codeLeaked(log), false, 'code not in any URL, other request or console line');
      assert.equal(await page.evaluate(() => location.href.includes('code=')), false);
      await page.goto(`${onOrigin}/sso/callback`, { waitUntil: 'domcontentloaded' });
      await page.waitForURL((url) => !url.pathname.endsWith('/sso/callback'), { timeout: 20000 });
      await page.waitForTimeout(500);
      assert.equal(log.exchange.length, 1, 'revisiting the callback never exchanges again');
      await context.close();
      console.log('PASS callback success: fragment gone at load, one exchange of { code }, session via the OTP path, dashboard, code never stored/logged/sent elsewhere, no re-exchange');
    }

    // ── Callback: failures ───────────────────────────────────────────────────────────────────────
    const failures = [
      ['expired code (401)', { status: 401, json: { success: false, message: 'Handoff expired', stack: 'Error: at sso.controller.js:88' } }, /expired or has already been used/],
      ['server error (500)', { status: 500, json: { message: 'SECRET_INTERNAL relation "sso_handoff" does not exist', stack: 'at pg.js:1' } }, /temporarily unavailable/],
      ['no session in the response', { json: { success: false, message: 'SECRET_INTERNAL decrypt failed' } }, /temporarily unavailable/],
      ['network failure', 'network', /Could not reach/],
    ];
    for (const [label, exchange, expected] of failures) {
      const { context, page, log } = await openPage(onOrigin, `/sso/callback#code=${CODE}`, { exchange });
      await page.getByRole('heading', { name: 'We couldn’t sign you in' }).waitFor({ timeout: 20000 });
      const text = await page.getByTestId('sso-callback').innerText();
      assert.match(text, expected, label);
      assert.doesNotMatch(text, /SECRET_INTERNAL|stack|\.js|Handoff expired|sso_handoff/, `${label}: no backend detail shown`);
      assert.equal(log.exchange.length, 1, `${label}: one exchange`);
      assert.equal(await page.evaluate(() => sessionStorage.getItem('rp_access_token') || localStorage.getItem('rp_access_token')), null, `${label}: signed out`);
      await page.getByRole('button', { name: 'Back to sign in' }).click();
      await page.getByPlaceholder('Registered Mobile Number or Email').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Continue with Microsoft' }).isVisible(), true, `${label}: can retry SSO`);
      await context.close();
    }
    console.log('PASS callback failures (expired, server error, no session, network): friendly message, no backend detail, signed out, back to sign-in with OTP and SSO');

    for (const [label, path] of [['no code', '/sso/callback'], ['malformed code', '/sso/callback#code=%3Cscript%3E'], ['empty code', '/sso/callback#code=']]) {
      const { context, page, log, hashAtStart } = await openPage(onOrigin, path);
      await page.getByRole('heading', { name: 'This sign-in link is no longer valid' }).waitFor();
      assert.equal(hashAtStart, '');
      await page.waitForTimeout(300);
      assert.equal(log.exchange.length, 0, `${label}: nothing sent`);
      await context.close();
    }
    console.log('PASS callback without a usable code (missing, malformed, empty): "link no longer valid", nothing sent');

    // ── ?sso_error= on the login page ────────────────────────────────────────────────────────────
    {
      const { context, page, log } = await openPage(onOrigin, '/login?sso_error=access_denied');
      const notice = page.getByTestId('sso-error');
      await notice.waitFor();
      assert.match(await notice.innerText(), /cancelled.*one-time code/s);
      assert.equal(new URL(page.url()).search, '', 'sso_error removed from the address');
      // OTP sign-in still works right away.
      await page.getByPlaceholder('Registered Mobile Number or Email').fill('9876543210');
      await page.getByRole('button', { name: 'Send OTP' }).click();
      await page.getByPlaceholder('Enter OTP').waitFor();
      assert.deepEqual(log.otp, [{ phone: '9876543210' }]);
      await page.getByRole('button', { name: 'Dismiss' }).click();
      assert.equal(await notice.count(), 0);
      await page.goto(`${onOrigin}/login?sso_error=%3Cimg%20src%3Dx%3Eboom_payload`, { waitUntil: 'domcontentloaded' });
      await notice.waitFor();
      assert.match(await notice.innerText(), /could not be completed/);
      assert.doesNotMatch(await page.locator('body').innerText(), /boom_payload|<img/);
      assert.equal(await page.locator('img[src="x"]').count(), 0);
      await context.close();
      console.log('PASS sso_error: friendly notice, raw value never shown, parameter removed, OTP sign-in unaffected');
    }

    // ── Discovery and start ──────────────────────────────────────────────────────────────────────
    async function discoverWith(email, provider, options) {
      const opened = await openPage(onOrigin, '/login', options);
      await opened.page.getByRole('button', { name: `Continue with ${provider}` }).click();
      await opened.page.locator('#sso-email').fill(email);
      await opened.page.locator('#rp-sso-panel').getByRole('button', { name: `Continue with ${provider}` }).click();
      return opened;
    }
    const startParams = (url) => Object.fromEntries(new URL(url).searchParams);

    {
      const { context, page, log } = await openPage(onOrigin, '/login');
      // Keyboard: the provider button opens the email step with focus in the field.
      await page.getByRole('button', { name: 'Continue with Microsoft' }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'sso-email');
      assert.equal(await page.getByRole('button', { name: 'Continue with Microsoft' }).first().getAttribute('aria-expanded'), 'true');
      for (const bad of ['', 'not-an-email', '9876543210']) {
        await page.locator('#sso-email').fill(bad);
        await page.keyboard.press('Enter');
        await page.getByText('Enter your work email address.').waitFor();
      }
      assert.equal(log.discover.length, 0, 'invalid email never sent');
      await page.getByRole('button', { name: 'Cancel' }).click();
      assert.equal(await page.locator('#sso-email').count(), 0);
      await context.close();
      console.log('PASS discovery input: keyboard opens the email step with focus; invalid email blocked before any request; Cancel closes it');
    }

    {
      const { context, page, log } = await discoverWith('microsoft@acme.test', 'Microsoft');
      await page.waitForURL(/\/v1\/auth\/sso\/start/);
      assert.deepEqual(log.discover, [{ email: 'microsoft@acme.test' }]);
      assert.deepEqual(startParams(log.start[0]), { email: 'microsoft@acme.test', company_id: '7' }, 'mode "redirect" with the chosen provider: straight to start with email + company_id');
      await context.close();
    }
    {
      // There is no Google Workspace entry button: a Workspace company is reached from the Microsoft
      // icon's work-email step, where discovery names the provider and the panel offers it.
      const { context, page, log } = await discoverWith('google@acme.test', 'Microsoft');
      await page.getByText(/Your company signs in with\s*Google Workspace\./).waitFor();
      assert.equal(log.start.length, 0, 'not started while the employee chose the other provider');
      assert.equal(await page.locator('#rp-sso-panel').getByRole('button', { name: /Microsoft/ }).count(), 0);
      await page.locator('#rp-sso-panel').getByRole('button', { name: 'Continue with Google Workspace' }).click();
      await page.waitForURL(/\/v1\/auth\/sso\/start/);
      assert.deepEqual(startParams(log.start[0]), { email: 'google@acme.test', company_id: '12' }, 'mode "redirect" with the other provider: offered, then started');
      await context.close();
    }
    {
      const { context, page, log } = await discoverWith('multi@acme.test', 'Microsoft');
      await page.getByText('Your email belongs to more than one company. Choose one:').waitFor();
      assert.deepEqual(await page.locator('.rp-sso-org-name').allInnerTexts(), ['Acme Ltd', 'Beta Corp']);
      assert.equal(log.start.length, 0, 'mode "choose" never starts on its own');
      assert.equal(await page.getByRole('button', { name: 'Continue to Acme Ltd with Microsoft' }).count(), 0, 'each company shows only the provider the backend gave it');
      assert.equal(await page.locator('.rp-sso-org-actions button').count(), 2, 'one button per company');
      await page.getByRole('button', { name: 'Continue to Acme Ltd with Google Workspace' }).click();
      await page.waitForURL(/\/v1\/auth\/sso\/start/);
      assert.deepEqual(startParams(log.start[0]), { email: 'multi@acme.test', company_id: '12' }, 'chosen company; the backend picks the provider');
      await context.close();
    }
    console.log('PASS discovery (real contract): "redirect" with the chosen provider starts at once; "redirect" with the other provider offers it; "choose" lists companies with their own provider; start sends only email + company_id');

    const discoveryFailures = [
      ['mode "none"', 'none@acme.test', undefined, /not set up for this email/],
      ['invalid email (422)', 'x@acme.test', (route) => route.fulfill({ status: 422, json: { message: 'SECRET_INTERNAL validation' } }), /valid work email/],
      ['route not enabled (404)', 'x@acme.test', (route) => route.fulfill({ status: 404, json: { message: 'CRM route not found' } }), /not set up for this email/],
      ['server error (500)', 'x@acme.test', (route) => route.fulfill({ status: 500, json: { message: 'SECRET_INTERNAL boom', stack: 'at x.js' } }), /not available right now/],
      ['unexpected response', 'x@acme.test', (route) => route.fulfill({ json: { orgs: 'everything' } }), /not available right now/],
      ['unknown mode', 'x@acme.test', (route) => route.fulfill({ json: { success: true, data: { mode: 'auto' } } }), /not available right now/],
      ['success: false', 'x@acme.test', (route) => route.fulfill({ json: { success: false, data: { mode: 'redirect', provider: 'google', companyId: 1 } } }), /not available right now/],
      ['network failure', 'x@acme.test', (route) => route.abort('connectionreset'), /Could not reach/],
    ];
    for (const [label, email, discover, expected] of discoveryFailures) {
      const { context, page, log } = await discoverWith(email, 'Microsoft', { discover });
      const message = page.locator('#sso-message');
      await message.waitFor();
      assert.match(await message.innerText(), expected, label);
      assert.doesNotMatch(await page.locator('.rpl-card').innerText(), /SECRET_INTERNAL|CRM route|stack/, `${label}: no backend detail`);
      assert.equal(log.start.length, 0, `${label}: not started`);
      assert.equal(await page.locator('#sso-email').inputValue(), email, `${label}: email kept for a retry`);
      assert.equal(await page.getByPlaceholder('Registered Mobile Number or Email').isEnabled(), true, `${label}: OTP still available`);
      await context.close();
    }
    console.log('PASS discovery failures (mode "none", invalid email, route not enabled, server error, unexpected response, unknown mode, success false, network): clear message, no backend detail, never started, OTP available');

    // ── Layout with SSO on ───────────────────────────────────────────────────────────────────────
    for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
      const { context, page } = await openPage(onOrigin, '/login', { viewport: { width, height } });
      await page.getByRole('button', { name: 'Continue with Microsoft' }).waitFor();
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${width}px: no horizontal scroll`);
      const inside = await page.evaluate(() => {
        const card = document.querySelector('.rpl-card').getBoundingClientRect();
        return [...document.querySelectorAll('.rp-sso-btn')].every((button) => {
          const box = button.getBoundingClientRect();
          return box.left >= card.left && box.right <= card.right && button.scrollWidth <= button.clientWidth + 1;
        });
      });
      assert.ok(inside, `${width}px: SSO buttons inside the card, labels not clipped`);
      // Microsoft is a 48×48 icon-only button in the centred icon row, and the only entry button
      // (no Google Workspace button; the Gmail "G" is off here because its config is not mocked).
      const ms = await page.locator('.rp-sso-icons').getByRole('button', { name: 'Continue with Microsoft' }).evaluate((b) => {
        const box = b.getBoundingClientRect(), logo = b.querySelector('svg').getBoundingClientRect();
        return { size: `${box.width}x${box.height}`, logo: `${logo.width}x${logo.height}`, text: b.innerText.trim() };
      });
      assert.deepEqual(ms, { size: '48x48', logo: '20x20', text: '' }, `${width}px: Microsoft icon button`);
      assert.equal(await page.getByRole('button', { name: /Google Workspace/ }).count(), 0, `${width}px: no Google Workspace button`);
      assert.equal(await page.locator('[data-testid="sso-sign-in"] button').count(), 1, `${width}px: one entry button`);
      if (process.env.SSO_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SSO_SCREENSHOT_DIR}/login-sso-${width}.png`, fullPage: true });
      await context.close();
    }
    console.log('PASS layout with SSO on at 390, 820 and 1440px: buttons inside the card, labels unclipped, Microsoft 48×48 icon-only and the only entry button, no horizontal scroll');
  }
} finally {
  await browser.close();
}
