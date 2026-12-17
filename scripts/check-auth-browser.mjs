import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// End-to-end sign-in lifecycle against the local dev server. Every API call is answered by the
// fixtures below and every other outbound request is aborted: nothing reaches the real backend.
const origin = process.env.AUTH_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const password = 'fixture-password-1';
const goodOtp = '246810';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const calls = [];
const valid = new Set(['otp-access', 'access-2']);
const refreshes = new Map([['otp-refresh', ['access-2', 'refresh-2']]]);
const count = (suffix) => calls.filter(({ path }) => path.endsWith(suffix)).length;
const otp = { expired: false, rateLimited: false, offline: false };
const shots = process.env.AUTH_SCREENSHOT_DIR;

async function mockApi(context) {
  await context.addInitScript(() => localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]'));
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const local = url.origin === new URL(origin).origin && route.request().method() === 'GET';
    return local ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const method = request.method();
    const authorization = request.headers().authorization ?? '';
    const body = method === 'POST' ? request.postDataJSON() ?? {} : {};
    calls.push({ path, method, authorization, body });
    const json = (status, data) => route.fulfill({ status, json: data });
    const signedIn = valid.has(authorization.replace('Bearer ', ''));
    if (path === '/auth/login') {
      return body.identifier === 'employee@example.test' && body.password === password
        ? json(200, { success: true, data: { accessToken: 'access-1', refreshToken: 'refresh-1' } })
        : json(401, { success: false });
    }
    if (path === '/auth/request-otp') {
      if (otp.offline) return route.abort('internetdisconnected');
      if (otp.rateLimited) return json(429, { success: false, message: 'Too many requests, please try again later.' });
      // Same answer for every identity: the screen must not reveal who is registered.
      return json(200, { success: true, message: 'If your employee account is eligible, a code has been sent.' });
    }
    if (path === '/auth/verify-otp') {
      return body.otp === goodOtp && !otp.expired && body.email === 'employee@example.test'
        ? json(200, { success: true, data: { accessToken: 'otp-access', refreshToken: 'otp-refresh' } })
        : json(400, { success: false, message: 'Invalid or expired OTP' });
    }
    if (path === '/auth/refresh') {
      const next = refreshes.get(body.refreshToken);
      return next ? json(200, { success: true, accessToken: next[0], refreshToken: next[1] }) : json(401, { success: false });
    }
    if (path === '/auth/logout') return json(200, { success: true, message: 'Logged out successfully' });
    if (!signedIn) return json(401, { success: false, message: 'Invalid or expired token' });
    if (path === '/auth/user-info') return json(200, { success: true, data: { id: 17, name: 'Fixture Employee', email: 'employee@example.test', terms_accepted: true } });
    if (method !== 'GET') return json(501, { success: false, message: 'Unexpected write blocked by test' });
    return json(200, { success: true, data: [] });
  });
}

const goto = (page, path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
const signedIn = (page) => page.getByRole('button', { name: 'Open account menu' }).waitFor({ timeout: 20000 });
const loginForm = (page) => page.getByRole('heading', { name: 'Welcome Back!' });
const storedValues = (page) => page.evaluate(() => [localStorage, sessionStorage]
  .flatMap((area) => Object.keys(area).map((key) => `${key}=${area.getItem(key)}`)).join('\n'));

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await mockApi(context);
  const page = await context.newPage();

  // 1–3. OTP-only screen: no password sign-in anywhere.
  const sendOtp = page.getByRole('button', { name: 'Send OTP' });
  const verifyButton = page.getByRole('button', { name: 'Verify & Login' });
  const assertOtpOnly = async () => {
    await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
    await page.getByText('Login securely with your registered mobile number or email.').waitFor();
    assert.equal(await page.locator('input[type="password"]').count(), 0);
    assert.equal(await page.getByRole('button', { name: /^(Password|OTP)$/ }).count(), 0);
    assert.equal(await page.getByRole('group', { name: 'Sign-in method' }).count(), 0);
    assert.equal(await page.getByText(/forgot password/i).count(), 0);
    assert.equal(await page.getByPlaceholder(/password/i).count(), 0);
  };
  for (const path of ['/login', '/', '/services/orders', '/rewards-wallet']) {
    await goto(page, path);
    await assertOtpOnly();
  }
  assert.equal(count('/auth/user-info'), 0);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
    if (shots) await page.screenshot({ path: `${shots}/login-${width}-identify.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  console.log('PASS OTP-only login page on every signed-out route, no password input, switch or forgot-password link');

  // 4. Send OTP: network failure, rate limit, then a single request despite a double click.
  const identity = page.getByPlaceholder('Registered Mobile Number or Email');
  await identity.fill('employee@example.test');
  otp.offline = true;
  await sendOtp.click();
  await page.getByText('Could not reach the sign-in service. Check your connection and try again.').waitFor();
  otp.offline = false;
  otp.rateLimited = true;
  await sendOtp.click();
  await page.getByText('Too many sign-in attempts. Wait a moment and try again.').waitFor();
  assert.equal(await page.getByRole('button', { name: /Send code in \d+s/ }).isDisabled(), true);
  otp.rateLimited = false;
  await goto(page, '/login');
  await identity.fill('employee@example.test');
  const requests = count('/auth/request-otp');
  await sendOtp.evaluate((button) => { button.click(); button.click(); });
  await page.getByText('If your employee account is eligible, a code has been sent.').waitFor();
  assert.equal(count('/auth/request-otp'), requests + 1);
  await page.getByText('employee@example.test', { exact: true }).waitFor();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
    assert.ok(await verifyButton.isVisible());
    if (shots) await page.screenshot({ path: `${shots}/login-${width}-verify.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  console.log('PASS Send OTP, network failure, rate limit and duplicate-request protection');

  // 6–7. Wrong and expired codes are refused and do not sign in.
  const otpField = page.locator('#login-otp');
  await otpField.fill('111111');
  await verifyButton.click();
  await page.getByText('Invalid or expired OTP').waitFor();
  assert.equal(await otpField.inputValue(), '');
  otp.expired = true;
  await otpField.fill(goodOtp);
  await verifyButton.click();
  await page.getByText('Invalid or expired OTP').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Open account menu' }).count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('rp_auth_session')), null);
  otp.expired = false;
  console.log('PASS wrong and expired OTP show an error and leave the employee signed out');

  // Change the mobile number/email returns to the first step.
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await identity.waitFor();
  assert.equal(await otpField.count(), 0);

  // 5. Correct OTP signs in and lands on the Dashboard.
  await identity.fill('employee@example.test');
  await page.getByRole('button', { name: /Send (OTP|code in)/ }).waitFor();
  await page.getByRole('button', { name: 'Send OTP' }).waitFor({ timeout: 35000 });
  await sendOtp.click();
  await otpField.fill(goodOtp);
  const verifications = count('/auth/verify-otp');
  await verifyButton.evaluate((button) => { button.click(); button.click(); });
  await signedIn(page);
  assert.equal(count('/auth/verify-otp'), verifications + 1);
  assert.match(page.url(), /\/employee-login\/?$/);
  const stored = await storedValues(page);
  assert.ok(!stored.includes(goodOtp) && !stored.includes(password), 'OTP and password are never stored');
  assert.ok(!(await page.evaluate(() => document.body.innerText)).includes('otp-refresh'), 'Tokens are not displayed');
  assert.equal(count('/auth/login'), 0, 'Password login is never called');
  console.log('PASS correct OTP signs in once, lands on the Dashboard and stores no OTP');

  // 2–3. Refresh and navigation keep the session.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await signedIn(page);
  for (const path of ['/', '/services', '/store', '/rewards-wallet', '/orders', '/services/orders', '/bbps', '/profile']) {
    await goto(page, path);
    await signedIn(page);
    assert.equal(await loginForm(page).count(), 0, `${path} stays signed in`);
  }
  console.log('PASS refresh and navigation across Dashboard, Services, Store, Wallet, Orders, BBPS and Profile');

  // 4. A second tab shares the sign-in.
  const second = await context.newPage();
  await goto(second, '/services');
  await signedIn(second);
  console.log('PASS new tab is signed in');

  // 5. Browser close and reopen: only persistent storage survives.
  const saved = await context.storageState();
  const reopened = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: saved });
  await mockApi(reopened);
  const restarted = await reopened.newPage();
  await goto(restarted, '/orders');
  await signedIn(restarted);
  await reopened.close();
  console.log('PASS browser restart keeps the session');

  // 6. Expired access token: one refresh, rotated refresh token stored, still signed in.
  valid.delete('otp-access');
  const refreshCount = count('/auth/refresh');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await signedIn(page);
  assert.equal(count('/auth/refresh'), refreshCount + 1);
  const record = JSON.parse(await page.evaluate(() => localStorage.getItem('rp_auth_session')));
  assert.equal(record.accessToken, 'access-2');
  assert.equal(record.refreshToken, 'refresh-2');
  assert.ok(!(await page.evaluate(() => document.body.innerText)).includes('refresh-2'));
  console.log('PASS expired access token renewed once, rotated refresh token kept');

  // 12–13. Logout ends the session everywhere and Back cannot return to signed-in content.
  await goto(page, '/rewards-wallet');
  await signedIn(page);
  await page.getByRole('button', { name: 'Open account menu' }).click();
  await page.getByRole('menuitem', { name: /Log\s*out/i }).click();
  await loginForm(page).waitFor();
  await page.waitForFunction(() => !localStorage.getItem('rp_auth_session') && !sessionStorage.getItem('rp_access_token'));
  const logoutCall = calls.findLast(({ path }) => path === '/auth/logout');
  assert.equal(logoutCall.authorization, 'Bearer access-2');
  assert.deepEqual(logoutCall.body, { refreshToken: 'refresh-2' });
  await page.goBack({ waitUntil: 'commit' });
  await loginForm(page).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Open account menu' }).count(), 0);
  await loginForm(second).waitFor();
  await goto(second, '/services/orders');
  await loginForm(second).waitFor();
  await second.close();
  console.log('PASS logout revokes, clears storage, signs out the other tab, and Back shows the login page');

  // After logout the employee must verify a code again.
  await goto(page, '/');
  await assertOtpOnly();
  await identity.fill('employee@example.test');
  await sendOtp.click();
  await otpField.fill(goodOtp);
  await verifyButton.click();
  await signedIn(page);
  console.log('PASS signing in again after logout requires a new OTP verification');

  // Resend countdown, with a fake clock instead of waiting 30 real seconds.
  const clockContext = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await mockApi(clockContext);
  const clockPage = await clockContext.newPage();
  await clockPage.clock.install();
  await goto(clockPage, '/login');
  await clockPage.getByPlaceholder('Registered Mobile Number or Email').fill('employee@example.test');
  await clockPage.getByRole('button', { name: 'Send OTP' }).click();
  await clockPage.getByRole('button', { name: 'Resend OTP in 30s' }).waitFor();
  assert.equal(await clockPage.getByRole('button', { name: 'Resend OTP in 30s' }).isDisabled(), true);
  await clockPage.clock.runFor(10_000);
  await clockPage.getByRole('button', { name: 'Resend OTP in 20s' }).waitFor();
  await clockPage.clock.runFor(21_000);
  const resendNow = clockPage.getByRole('button', { name: 'Resend OTP', exact: true });
  await resendNow.waitFor();
  const beforeResend = count('/auth/request-otp');
  await resendNow.click();
  await clockPage.getByRole('button', { name: 'Resend OTP in 30s' }).waitFor();
  assert.equal(count('/auth/request-otp'), beforeResend + 1);
  await clockContext.close();
  console.log('PASS resend countdown disables Resend for 30s, then sends once and restarts');

  // 8–9. A rejected refresh with a refused access token ends the session.
  valid.delete('otp-access');
  valid.delete('access-2');
  refreshes.clear();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await loginForm(page).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('rp_auth_session')), null);
  console.log('PASS refused refresh credential and access token end the session');
  await context.close();
} finally {
  await browser.close();
}
