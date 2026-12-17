import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Personal Gmail sign-in checks in a real browser. Every backend call is answered by this script or
// blocked: nothing reaches a real server, no OTP is sent and Google is never contacted (the mocked
// link-start answers with the redirect the backend sends after Google).
//   PG_ON_ORIGIN    dev server with VITE_ENABLE_PERSONAL_GMAIL=true (company SSO off)
//   PG_BOTH_ORIGIN  dev server with VITE_ENABLE_PERSONAL_GMAIL=true and VITE_ENABLE_EMPLOYEE_SSO=true (optional)
//   PG_OFF_ORIGIN   dev server with the default configuration
// Tokens and codes below are fixtures, not credentials.
const onOrigin = process.env.PG_ON_ORIGIN;
const bothOrigin = process.env.PG_BOTH_ORIGIN;
const offOrigin = process.env.PG_OFF_ORIGIN || 'http://localhost:5173/employee-login';
const shots = process.env.PG_SCREENSHOT_DIR;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

const LINK_TOKEN = 'LinkFixture_0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE = 'pgHandoffFixture0123456789abcdefghijklmnop';
const ACCESS = 'fixture-access-token';
const signedIn = { success: true, message: 'Login successful', user: { userId: 1, name: 'Test Employee', email: 'employee@acme.test', phone: '9876543210' }, accessToken: ACCESS, refreshToken: 'fixture-refresh-token' };

async function openPage(origin, path, options = {}) {
  const { config = { success: true, data: { enabled: true } }, verify = { ...signedIn, personalGoogleLink: { linkToken: LINK_TOKEN, expiresInSeconds: 300 } },
    linkStart = 'success', exchange = { json: signedIn }, viewport = { width: 1440, height: 900 } } = options;
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const appOrigin = new URL(origin).origin;
  const log = { config: 0, verify: [], linkStart: [], start: [], pgExchange: [], companyExchange: [], console: [], requests: [] };
  page.on('console', (message) => log.console.push(message.text()));
  page.on('request', (request) => log.requests.push({ url: request.url(), body: request.postData() ?? '' }));
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === appOrigin && !/\/api\/crm\/|\/v1\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route('**/v1/auth/user-info*', (route) => route.fulfill({ json: { success: true, data: { name: 'Test Employee', email: 'employee@acme.test', terms_accepted: true } } }));
  await context.route('**/v1/auth/request-otp', (route) => route.fulfill({ json: { success: true, message: 'If your employee account is eligible, a code has been sent.' } }));
  await context.route('**/v1/auth/verify-otp', (route) => {
    const body = route.request().postDataJSON();
    log.verify.push(body);
    return route.fulfill({ json: body.link_personal_google ? verify : signedIn });
  });
  await context.route('**/v1/auth/sso/personal-google/config', (route) => {
    log.config += 1;
    return config === 'network' ? route.abort() : route.fulfill(typeof config === 'number' ? { status: config, json: { success: false } } : { json: config });
  });
  await context.route('**/v1/auth/sso/personal-google/link/start', (route) => {
    const request = route.request();
    log.linkStart.push({ method: request.method(), navigation: request.isNavigationRequest(), url: request.url(), body: request.postData(), type: request.headers()['content-type'], origin: request.headers().origin });
    // What the backend sends back after Google (success) or when the token is refused.
    const target = linkStart === 'success' ? '/sso/personal-google/linked?status=success' : `/sso/personal-google/linked?status=error&sso_error=${linkStart}`;
    return route.fulfill({ status: 303, headers: { location: `${origin}${target}`, 'cache-control': 'no-store' }, body: '' });
  });
  await context.route('**/v1/auth/sso/personal-google/start*', (route) => {
    log.start.push({ method: route.request().method(), url: route.request().url() });
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Google (fixture)</title><h1>Google (fixture)</h1>' });
  });
  await context.route('**/v1/auth/sso/personal-google/exchange', (route) => {
    log.pgExchange.push(route.request().postDataJSON());
    return exchange === 'network' ? route.abort('connectionreset') : route.fulfill(exchange);
  });
  await context.route('**/v1/auth/sso/exchange', (route) => { log.companyExchange.push(route.request().postDataJSON()); return route.fulfill({ json: signedIn }); });
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
  return { context, page, log };
}

const storedToken = (page) => page.evaluate(() => sessionStorage.getItem('rp_access_token') || localStorage.getItem('rp_access_token'));
const storageHas = (page, value) => page.evaluate((needle) => [localStorage, sessionStorage].some((store) =>
  Object.keys(store).some((key) => key.includes(needle) || String(store.getItem(key)).includes(needle))), value);
// Where a value showed up outside the one request allowed to carry it (empty = nowhere).
const leaks = (log, value, allowedPath) => [
  ...log.requests.filter(({ url, body }) => url.includes(value) || (body.includes(value) && !url.includes(allowedPath))).map(({ url }) => `request ${url}`),
  ...log.console.filter((line) => line.includes(value)).map(() => 'console line'),
];

async function otp(page, { link }) {
  if (link) {
    await page.getByRole('button', { name: 'Link this Gmail now' }).click();
    await page.getByTestId('gmail-link-notice').waitFor();
  }
  await page.getByPlaceholder('Registered Mobile Number or Email').fill('9876543210');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByPlaceholder('Enter OTP').fill('123456');
  await page.getByRole('button', { name: link ? 'Verify & link Gmail' : 'Verify & Login' }).click();
}

try {
  // ── Off (default) ──────────────────────────────────────────────────────────────────────────────
  {
    const { context, page, log } = await openPage(offOrigin, '/login?sso_error=SSO_PERSONAL_NOT_LINKED');
    await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.getByTestId('personal-gmail').count(), 0, 'no Gmail button');
    assert.equal(await page.getByRole('button', { name: /personal Gmail/ }).count(), 0);
    assert.equal(log.config, 0, 'config never requested');
    assert.equal(await page.getByTestId('sso-error').count(), 0, 'no notice');
    await otp(page, { link: false });
    await page.waitForURL((url) => url.pathname === '/employee-login/' || url.pathname === '/employee-login', { timeout: 20000 });
    assert.equal(log.verify.length, 1);
    assert.equal('link_personal_google' in log.verify[0], false, 'OTP request unchanged');
    await page.goto(`${offOrigin}/sso/callback#code=${CODE}&flow=personal-google`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.evaluate(() => location.hash), '', 'code removed from the address');
    await page.waitForTimeout(800);
    assert.equal(log.pgExchange.length + log.companyExchange.length, 0, 'never exchanged while off');
    await context.close();
  }
  {
    const { context, page, log } = await openPage(offOrigin, `/sso/callback#code=${CODE}&flow=personal-google`);
    await page.getByRole('heading', { name: 'Gmail sign-in is not available' }).waitFor();
    await page.goto(`${offOrigin}/sso/personal-google/linked?status=success`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Gmail sign-in is not available' }).waitFor();
    assert.equal(log.pgExchange.length, 0);
    await context.close();
    console.log('PASS off: no Gmail option, config never asked, OTP request unchanged, personal callback never exchanged, result page says unavailable');
  }

  if (!onOrigin) {
    console.log('SKIP personal Gmail on checks (PG_ON_ORIGIN not set)');
  } else {
    // ── Backend config decides visibility ────────────────────────────────────────────────────────
    for (const [label, config] of [['enabled: false', { success: true, data: { enabled: false } }], ['404', 404], ['network failure', 'network'], ['malformed', { success: true, data: { enabled: 'true' } }]]) {
      const { context, page, log } = await openPage(onOrigin, '/login', { config });
      await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
      await page.waitForTimeout(700);
      assert.equal(log.config >= 1, true);
      assert.equal(await page.getByTestId('personal-gmail').count(), 0, `${label}: hidden`);
      await context.close();
    }
    console.log('PASS config: hidden when the backend says off, 404, network failure or an unexpected answer');

    // ── Linking: success ─────────────────────────────────────────────────────────────────────────
    {
      const { context, page, log } = await openPage(onOrigin, '/login?sso_error=SSO_PERSONAL_NOT_LINKED');
      await page.getByRole('button', { name: 'Continue with personal Gmail' }).waitFor();
      assert.equal(await page.getByTestId('gmail-link-notice').count(), 0, 'not linking until the employee asks');
      await otp(page, { link: true });
      await page.waitForURL(/\/sso\/personal-google\/linked\?status=success/, { timeout: 20000 });
      await page.getByRole('heading', { name: 'Your personal Gmail is linked' }).waitFor();
      assert.deepEqual(log.verify, [{ phone: '9876543210', otp: '123456', link_personal_google: true }], 'OTP verified with the explicit link request');
      assert.equal(log.linkStart.length, 1, 'link token submitted once');
      const [submission] = log.linkStart;
      assert.equal(submission.method, 'POST');
      assert.equal(submission.navigation, true, 'top-level form navigation, not fetch');
      assert.match(submission.type, /^application\/x-www-form-urlencoded/);
      assert.equal(submission.body, `link_token=${LINK_TOKEN}`, 'only link_token in the body');
      assert.ok(!submission.url.includes(LINK_TOKEN) && !submission.url.includes('?'), 'no token or query in the address');
      assert.equal(submission.origin, new URL(onOrigin).origin, 'browser sends the app origin (checked by the backend)');
      assert.equal(await storedToken(page), ACCESS, 'signed in by the OTP, session kept across the round trip');
      assert.equal(await storageHas(page, LINK_TOKEN), false, 'token not in localStorage/sessionStorage');
      assert.deepEqual(leaks(log, LINK_TOKEN, '/v1/auth/sso/personal-google/link/start'), [], 'token in no other request, URL or console line');
      assert.equal(await page.evaluate((t) => location.href.includes(t) || document.body.innerHTML.includes(t), LINK_TOKEN), false);
      await page.getByRole('button', { name: 'Continue to dashboard' }).click();
      await page.waitForURL((url) => url.pathname === '/employee-login/' || url.pathname === '/employee-login');
      await context.close();
      console.log('PASS linking: explicit choice, OTP with link_personal_google, one top-level form POST of link_token only (no URL/storage/log), linked page, signed in');
    }

    // ── Linking: refused at verify, expired/replayed token, bad origin ───────────────────────────
    const verifyOutcomes = [
      ['test-account bypass (SSO_LINK_OTP_REQUIRED)', { ...signedIn, personalGoogleLink: { error: 'SSO_LINK_OTP_REQUIRED' } }, /needs a one-time code/],
      ['no link token returned (no personalGoogleLink)', signedIn, /signed in, but your Gmail was not linked.*did not return a Gmail linking token/],
      ['malformed token', { ...signedIn, personalGoogleLink: { linkToken: 'short token' } }, /not available right now/],
    ];
    for (const [label, verify, expected] of verifyOutcomes) {
      const { context, page, log } = await openPage(onOrigin, '/login?sso_error=SSO_PERSONAL_NOT_LINKED', { verify });
      await page.getByRole('button', { name: 'Continue with personal Gmail' }).waitFor();
      await otp(page, { link: true });
      await page.getByRole('heading', { name: 'Your Gmail wasn’t linked' }).waitFor({ timeout: 20000 });
      assert.match(await page.getByTestId('gmail-linked').innerText(), expected, label);
      assert.equal(log.linkStart.length, 0, `${label}: nothing submitted`);
      assert.equal(await storedToken(page), ACCESS, `${label}: the OTP sign-in itself still stands`);
      await context.close();
    }
    for (const [code, expected] of [['SSO_LINK_INVALID', /expired or was already used/], ['SSO_LINK_ORIGIN_INVALID', /could not be verified/], ['SSO_IDENTITY_CONFLICT', /already linked/]]) {
      const { context, page, log } = await openPage(onOrigin, '/login?sso_error=SSO_PERSONAL_NOT_LINKED', { linkStart: code });
      await page.getByRole('button', { name: 'Continue with personal Gmail' }).waitFor();
      await otp(page, { link: true });
      await page.getByRole('heading', { name: 'Your Gmail wasn’t linked' }).waitFor({ timeout: 20000 });
      assert.match(await page.getByTestId('gmail-linked').innerText(), expected, code);
      assert.equal(log.linkStart.length, 1);
      assert.doesNotMatch(await page.locator('body').innerText(), new RegExp(code));
      await context.close();
    }
    console.log('PASS linking failures: bypass code, feature off, malformed token -> nothing submitted; expired/replayed token, wrong origin, conflict -> friendly result page; raw codes never shown');

    {
      const { context, page } = await openPage(onOrigin, '/sso/personal-google/linked?status=error&sso_error=%3Cimg%20src%3Dx%3Ebad');
      await page.getByRole('heading', { name: 'Your Gmail wasn’t linked' }).waitFor();
      assert.match(await page.getByTestId('gmail-linked').innerText(), /could not be linked/);
      assert.equal(await page.locator('img[src="x"]').count(), 0);
      await page.goto(`${onOrigin}/sso/personal-google/linked`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Your Gmail wasn’t linked' }).waitFor();
      await page.getByRole('button', { name: 'Back to sign in' }).click();
      await page.getByPlaceholder('Registered Mobile Number or Email').waitFor();
      await context.close();
      console.log('PASS linked page: unknown or injected codes and missing status get a generic message; signed-out visitors go back to sign-in');
    }

    // ── Cancel linking keeps plain OTP ───────────────────────────────────────────────────────────
    {
      const { context, page, log } = await openPage(onOrigin, '/login?sso_error=SSO_PERSONAL_NOT_LINKED');
      await page.getByRole('button', { name: 'Link this Gmail now' }).click();
      await page.getByRole('button', { name: 'Cancel linking' }).click();
      assert.equal(await page.getByTestId('gmail-link-notice').count(), 0);
      await otp(page, { link: false });
      await page.waitForURL((url) => url.pathname === '/employee-login/' || url.pathname === '/employee-login', { timeout: 20000 });
      assert.equal('link_personal_google' in log.verify[0], false, 'plain OTP after cancelling');
      assert.equal(log.linkStart.length, 0);
      await context.close();
      console.log('PASS cancel linking: plain OTP sign-in, no link request, dashboard');
    }

    // ── Sign in with a linked Gmail ──────────────────────────────────────────────────────────────
    {
      const { context, page, log } = await openPage(onOrigin, '/login');
      await page.getByRole('button', { name: 'Continue with personal Gmail' }).click();
      await page.waitForURL(/\/v1\/auth\/sso\/personal-google\/start/);
      assert.equal(log.start.length, 1);
      assert.equal(log.start[0].method, 'GET');
      assert.equal(new URL(log.start[0].url).search, '', 'no parameters: Google account choice happens at Google');
      await context.close();
    }
    {
      const { context, page, log } = await openPage(onOrigin, `/sso/callback#code=${CODE}&flow=personal-google`);
      assert.equal(await page.evaluate(() => location.hash), '', 'fragment removed at load');
      await page.waitForURL((url) => url.pathname === '/employee-login/' || url.pathname === '/employee-login', { timeout: 20000 });
      await page.waitForTimeout(800);
      assert.deepEqual(log.pgExchange, [{ code: CODE }], 'personal exchange once (StrictMode on)');
      assert.equal(log.companyExchange.length, 0, 'company exchange untouched');
      assert.equal(await storedToken(page), ACCESS);
      assert.equal(await storageHas(page, CODE), false);
      assert.deepEqual(leaks(log, CODE, '/v1/auth/sso/personal-google/exchange'), []);
      await page.goto(`${onOrigin}/sso/callback`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(800);
      assert.equal(log.pgExchange.length, 1, 'replay: never exchanged again');
      await context.close();
      console.log('PASS Gmail sign-in: GET start without parameters; callback flow=personal-google exchanged once on the personal route; session; no replay');
    }
    for (const [label, exchange, expected] of [
      ['used or expired code', { status: 401, json: { success: false, code: 'SSO_HANDOFF_INVALID', message: 'SECRET' } }, /expired or has already been used/],
      ['inactive employee', { status: 403, json: { success: false, code: 'SSO_EMPLOYEE_INACTIVE', message: 'SECRET' } }, /HR team/],
      ['server error', { status: 500, json: { success: false, message: 'SECRET stack' } }, /temporarily unavailable/],
      ['network failure', 'network', /Could not reach/],
    ]) {
      const { context, page, log } = await openPage(onOrigin, `/sso/callback#code=${CODE}&flow=personal-google`, { exchange });
      await page.getByRole('heading', { name: 'We couldn’t sign you in' }).waitFor({ timeout: 20000 });
      const text = await page.getByTestId('sso-callback').innerText();
      assert.match(text, expected, label);
      assert.doesNotMatch(text, /SECRET/);
      assert.equal(log.pgExchange.length, 1);
      assert.equal(await storedToken(page), null, `${label}: signed out`);
      await context.close();
    }
    {
      // An unknown flow is never treated as personal Gmail: the code is dropped. (Company SSO is off on
      // this server, so the page says single sign-on is unavailable; with it on, "no longer valid".)
      const { context, page, log } = await openPage(onOrigin, `/sso/callback#code=${CODE}&flow=unknown`);
      await page.getByRole('heading', { name: /This sign-in link is no longer valid|Single sign-on is not available/ }).waitFor();
      await page.waitForTimeout(500);
      assert.equal(log.pgExchange.length + log.companyExchange.length, 0);
      await context.close();
    }
    console.log('PASS Gmail callback failures (used code, inactive, server error, network) and unknown flow: friendly messages, no backend text, signed out, nothing exchanged for an unknown flow');

    // ── Errors returned to the login page ────────────────────────────────────────────────────────
    for (const [code, expected] of [['SSO_PERSONAL_NOT_LINKED', /isn’t linked.*Link this Gmail now.*one-time code/s], ['SSO_PERSONAL_WORKSPACE_ACCOUNT', /company Google account/], ['SSO_PERSONAL_NOT_GMAIL', /personal Gmail account/]]) {
      const { context, page } = await openPage(onOrigin, `/login?sso_error=${code}`);
      const notice = page.getByTestId('sso-error');
      await notice.waitFor();
      assert.match(await notice.innerText(), expected, code);
      assert.equal(new URL(page.url()).search, '');
      assert.equal(await page.getByPlaceholder('Registered Mobile Number or Email').isEnabled(), true);
      await context.close();
    }
    console.log('PASS login-page notices for SSO_PERSONAL_NOT_LINKED, SSO_PERSONAL_WORKSPACE_ACCOUNT, SSO_PERSONAL_NOT_GMAIL; OTP available');

    // ── Not linked: the notice's own action starts linking (a plain code sign-in never links) ──────
    {
      const { context, page, log } = await openPage(onOrigin, '/?sso_error=SSO_PERSONAL_NOT_LINKED');
      await page.getByTestId('sso-error').waitFor();
      await page.getByRole('button', { name: 'Link this Gmail now' }).click();
      await page.getByTestId('gmail-link-notice').waitFor();
      assert.equal(await page.getByTestId('sso-error').count(), 0, 'notice closes once linking starts');
      await page.getByPlaceholder('Registered Mobile Number or Email').fill('9876543210');
      await page.getByRole('button', { name: 'Send OTP' }).click();
      await page.getByPlaceholder('Enter OTP').fill('123456');
      await page.getByRole('button', { name: 'Verify & link Gmail' }).click();
      await page.waitForURL(/\/sso\/personal-google\/linked\?status=success/, { timeout: 20000 });
      assert.equal(log.verify.length, 1);
      assert.equal(log.verify[0].link_personal_google, true, 'linking intent kept through OTP request and verify');
      assert.equal(log.linkStart.length, 1, 'link token posted once, not interrupted by Home navigation');
      assert.equal(log.linkStart[0].body, `link_token=${LINK_TOKEN}`);
      await context.close();
    }
    {
      // Other notices never offer linking.
      const { context, page } = await openPage(onOrigin, '/login?sso_error=SSO_PERSONAL_NOT_GMAIL');
      await page.getByTestId('sso-error').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Link this Gmail now' }).count(), 0);
      await context.close();
    }
    console.log('PASS not-linked notice: "Link this Gmail now" -> OTP with link_personal_google -> one link_token form POST -> linked page');

    // ── Layout ───────────────────────────────────────────────────────────────────────────────────
    for (const origin of [onOrigin, bothOrigin].filter(Boolean)) {
      for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
        const { context, page } = await openPage(origin, '/login', { viewport: { width, height } });
        await page.getByRole('button', { name: 'Continue with personal Gmail' }).waitFor();
        await page.waitForTimeout(500);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${width}px: no horizontal scroll`);
        assert.equal(await page.locator('.rp-sso-divider').count(), 1, 'one "or continue with" divider');
        assert.equal(await page.getByText('First time with Gmail?').count(), 0, 'no "Link your personal Gmail" row');
        assert.equal(await page.getByRole('button', { name: 'Link your personal Gmail' }).count(), 0);
        if (origin === bothOrigin) {
          // Exactly two provider buttons: the Gmail "G" and Microsoft (no Google Workspace button).
          assert.equal(await page.getByRole('button', { name: 'Continue with Microsoft' }).isVisible(), true, 'Microsoft kept');
          assert.equal(await page.getByRole('button', { name: /Google Workspace/ }).count(), 0, 'no Google Workspace button');
          assert.equal(await page.locator('[data-testid="sso-sign-in"] button:visible').count(), 2, `${width}px: exactly two provider buttons`);
          // The Gmail "G" and the Microsoft icon share one centred row, 12px apart.
          const row = await page.locator('.rp-sso-icons').evaluate((el) => {
            const [g, ms] = [...el.querySelectorAll('button')], a = g.getBoundingClientRect(), b = ms.getBoundingClientRect(), d = document.querySelector('.rp-sso-divider').getBoundingClientRect();
            return { labels: [g.getAttribute('aria-label'), ms.getAttribute('aria-label')], sizes: [`${a.width}x${a.height}`, `${b.width}x${b.height}`], sameRow: a.top === b.top, gap: b.left - a.right,
              centred: Math.abs((a.left + b.right) / 2 - (d.left + d.right) / 2) < 1 };
          });
          assert.deepEqual(row, { labels: ['Continue with personal Gmail', 'Continue with Microsoft'], sizes: ['48x48', '48x48'], sameRow: true, gap: 12, centred: true }, `${width}px: icon row`);
        } else {
          const g = await page.getByRole('button', { name: 'Continue with personal Gmail' }).evaluate((b) => {
            const box = b.getBoundingClientRect(), d = document.querySelector('.rp-sso-divider').getBoundingClientRect();
            return { size: `${box.width}x${box.height}`, centred: Math.abs((box.left + box.right) / 2 - (d.left + d.right) / 2) < 1 };
          });
          assert.deepEqual(g, { size: '48x48', centred: true }, `${width}px: Gmail button alone, centred`);
        }
        const fits = await page.evaluate(() => [...document.querySelectorAll('.rp-sso-btn')].every((b) => b.scrollWidth <= b.clientWidth + 1));
        assert.ok(fits, `${width}px: labels not clipped`);
        if (shots) await page.screenshot({ path: `${shots}/login-${origin === bothOrigin ? 'both' : 'gmail'}-${width}.png`, fullPage: true });
        await context.close();
      }
    }
    console.log(`PASS layout at 390, 820 and 1440px${bothOrigin ? ' (Gmail only, and with company SSO)' : ''}: one divider, no horizontal scroll, labels unclipped`);

    if (bothOrigin) {
      {
        // Both on: the "G" goes to the personal Gmail start route; Microsoft opens the work-email step.
        const { context, page, log } = await openPage(bothOrigin, '/login');
        await page.getByRole('button', { name: 'Continue with Microsoft' }).click();
        await page.waitForFunction(() => document.activeElement?.id === 'sso-email');
        assert.equal(await page.locator('#rp-sso-panel button[type=submit]').innerText(), 'Continue with Microsoft');
        assert.equal(await page.locator('.rp-sso-icons').getByRole('button', { name: 'Continue with Microsoft' }).getAttribute('aria-expanded'), 'true');
        assert.equal(log.start.length, 0, 'Microsoft never goes to the personal Gmail route');
        await page.getByRole('button', { name: 'Cancel' }).click();
        await page.getByRole('button', { name: 'Continue with personal Gmail' }).click();
        await page.waitForURL(/\/v1\/auth\/sso\/personal-google\/start/);
        assert.equal(log.start.length, 1, 'Gmail "G": personal Gmail start');
        await context.close();
      }
      console.log('PASS both on: Gmail "G" -> personal Gmail start; Microsoft -> work-email step');
      const { context, page, log } = await openPage(bothOrigin, `/sso/callback#code=${CODE}`);
      await page.waitForURL((url) => url.pathname === '/employee-login/' || url.pathname === '/employee-login', { timeout: 20000 });
      await page.waitForTimeout(500);
      assert.deepEqual(log.companyExchange, [{ code: CODE }], 'no flow: company exchange');
      assert.equal(log.pgExchange.length, 0);
      await context.close();
      console.log('PASS both on: company SSO callback (no flow) still uses the company exchange');
    }
  }
} finally {
  await browser.close();
}
