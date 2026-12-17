import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Email typo suggestions on the OTP sign-in form ("Did you mean ...?"), against the local dev
// server. Every API call is answered by a fixture and every other outbound request is aborted:
// no OTP is ever requested from the real backend.
//   node scripts/check-login-email-typo-browser.mjs
//   EMAIL_TYPO_SCREENSHOT_DIR=<dir> also saves screenshots of the warning.
const origin = process.env.EMAIL_TYPO_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const shots = process.env.EMAIL_TYPO_SCREENSHOT_DIR;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const otpRequests = [];
const pass = (label) => console.log(`PASS ${label}`);

async function newPage(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(origin).origin });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(origin).origin && route.request().method() === 'GET' ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/crm/v1', '');
    if (path === '/auth/request-otp') {
      otpRequests.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, json: { success: true, message: 'If your employee account is eligible, a code has been sent.' } });
    }
    return route.fulfill({ status: 401, json: { success: false, message: 'Invalid or expired token' } });
  });
  const page = await context.newPage();
  return { context, page };
}

try {
  const { page } = await newPage();
  const field = page.getByPlaceholder('Registered Mobile Number or Email');
  const send = page.getByRole('button', { name: 'Send OTP' });
  const useSuggested = page.getByRole('button', { name: 'Use suggested email' });
  const useAnyway = page.getByRole('button', { name: 'Use this email anyway' });
  const warning = page.locator('#otp-identifier-typo');
  const sent = page.getByText('If your employee account is eligible, a code has been sent.');
  const open = async () => { await page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded' }); await field.waitFor(); };
  const blur = () => page.locator('body').click({ position: { x: 5, y: 5 } });
  const warningText = async () => ((await warning.count()) ? (await warning.textContent()).replace(/\s+/g, ' ').trim() : '');
  const trySubmitAll = async () => {
    await send.click({ force: true }).catch(() => {});
    await field.press('Enter');
    await page.evaluate(() => document.querySelector('#otp-identifier').form.requestSubmit());
    await page.waitForTimeout(300);
  };

  // 1. Common typos: warning with the exact wording, nothing sent, field never changed silently.
  await open();
  for (const [typed, suggestion] of [
    ['employee@gmai.com', 'employee@gmail.com'],
    ['employee@gmial.com', 'employee@gmail.com'],
    ['employee@gmail.con', 'employee@gmail.com'],
    ['employee@yahooo.com', 'employee@yahoo.com'],
    ['employee@outlok.com', 'employee@outlook.com'],
    ['employee@hotmial.com', 'employee@hotmail.com'],
  ]) {
    await field.fill('');
    await blur();
    await field.click();
    await field.pressSequentially(typed);
    assert.equal(await send.isDisabled(), true, `${typed}: Send OTP disabled`);
    await field.press('Enter');
    assert.equal(await warningText(), `Did you mean ${suggestion}?`, `${typed}: warning`);
    assert.equal(await field.getAttribute('aria-describedby'), 'otp-identifier-typo');
    assert.equal(await useSuggested.isVisible() && await useAnyway.isVisible(), true);
    await trySubmitAll();
    assert.equal(otpRequests.length, 0, `${typed}: no OTP request`);
    assert.equal(await field.inputValue(), typed, `${typed}: field not modified`);
  }
  pass('common typos (gmai, gmial, gmail.con, yahooo, outlok, hotmial) warn, block sending and leave the field as typed');

  // 2. "Use suggested email" replaces the field and allows sending the corrected address.
  await field.fill('');
  await field.pressSequentially('employee@gmai.com');
  await blur();
  await useSuggested.click();
  assert.equal(await field.inputValue(), 'employee@gmail.com');
  assert.equal(await warning.count(), 0);
  assert.equal(await send.isDisabled(), false);
  await send.click();
  await sent.waitFor();
  assert.deepEqual(otpRequests, [{ email: 'employee@gmail.com' }]);
  pass('"Use suggested email" fills employee@gmail.com and the request uses it');

  // 3. "Use this email anyway" keeps exactly what was typed.
  await open();
  await field.pressSequentially('employee@gmial.com');
  await blur();
  await useAnyway.click();
  assert.equal(await field.inputValue(), 'employee@gmial.com');
  assert.equal(await warning.count(), 0);
  assert.equal(await send.isDisabled(), false);
  await field.press('Enter');
  await sent.waitFor();
  assert.deepEqual(otpRequests.at(-1), { email: 'employee@gmial.com' });
  pass('"Use this email anyway" sends the address exactly as typed');

  // 4. Revalidation after editing and pasting.
  await open();
  await field.pressSequentially('employee@gmial.com');
  await blur();
  await useAnyway.click();
  await field.press('End');
  await field.press('Backspace');
  await field.press('Backspace');
  await field.pressSequentially('on');
  assert.equal(await field.inputValue(), 'employee@gmial.con');
  assert.equal(await warningText(), 'Did you mean employee@gmail.com?', 'editing a kept address asks again');
  assert.equal(await send.isDisabled(), true);
  await field.press('Control+A');
  await page.evaluate(() => navigator.clipboard.writeText('employee@yaho.com'));
  await field.press('Control+V');
  assert.equal(await field.inputValue(), 'employee@yaho.com');
  assert.equal(await warningText(), 'Did you mean employee@yahoo.com?', 'pasted typo is checked');
  await field.press('Control+A');
  await page.evaluate(() => navigator.clipboard.writeText('employee@yahoo.com'));
  await field.press('Control+V');
  assert.equal(await warning.count(), 0, 'pasting the correct address clears the warning');
  assert.equal(await send.isDisabled(), false);
  await field.press('Control+A');
  await field.pressSequentially('employee@gmail.co');
  assert.equal(await warningText(), 'Did you mean employee@gmail.com?');
  await field.pressSequentially('m');
  assert.equal(await warning.count(), 0, 'finishing the address clears the warning');
  assert.equal(await send.isDisabled(), false);
  pass('editing and pasting re-check the address; a kept address is asked about again once changed');

  // 5. Corporate and other valid addresses are never questioned.
  for (const email of ['employee@rewardplanners.com', 'employee@gail.co.in', 'employee@hotmart.com', 'employee@infosys.com', 'employee@yahoo.co.in', 'employee@company.co']) {
    await open();
    await field.pressSequentially(email);
    await blur();
    assert.equal(await warning.count(), 0, `${email}: no warning`);
    assert.equal(await send.isDisabled(), false, `${email}: Send OTP enabled`);
    await send.click();
    await sent.waitFor();
    assert.deepEqual(otpRequests.at(-1), { email });
  }
  pass('corporate and correct addresses (rewardplanners.com, gail.co.in, hotmart.com, ...) send without a warning');

  // 6. Earlier validation still applies: malformed email and mobile messages unchanged.
  await open();
  await field.pressSequentially('employee@gmai');
  await blur();
  assert.equal(await page.locator('#otp-identifier-msg').textContent(), 'Enter the email domain after "@", e.g. name@company.com.');
  assert.equal(await warning.count(), 0, 'no suggestion for an incomplete address');
  await field.fill('');
  await field.pressSequentially('5876543210');
  assert.equal(await page.locator('#otp-identifier-msg').textContent(), 'Indian mobile numbers start with 6, 7, 8 or 9.');
  await field.fill('');
  await field.pressSequentially('9876543210');
  await send.click();
  await sent.waitFor();
  assert.deepEqual(otpRequests.at(-1), { phone: '9876543210' });
  pass('existing mobile and email validation unchanged');

  // 7. Resend after keeping an address: same address, no new question.
  const clocked = await newPage();
  await clocked.page.clock.install();
  await clocked.page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded' });
  const clockField = clocked.page.getByPlaceholder('Registered Mobile Number or Email');
  await clockField.pressSequentially('employee@gmial.com');
  await clocked.page.locator('body').click({ position: { x: 5, y: 5 } });
  await clocked.page.getByRole('button', { name: 'Use this email anyway' }).click();
  await clocked.page.getByRole('button', { name: 'Send OTP' }).click();
  await clocked.page.getByText('employee@gmial.com', { exact: true }).waitFor();
  await clocked.page.getByRole('button', { name: 'Resend OTP in 30s' }).waitFor();
  const before = otpRequests.length;
  await clocked.page.clock.runFor(10_000);
  await clocked.page.getByRole('button', { name: 'Resend OTP in 20s' }).waitFor();
  await clocked.page.clock.runFor(21_000);
  await clocked.page.getByRole('button', { name: 'Resend OTP', exact: true }).click();
  await clocked.page.waitForTimeout(300);
  assert.equal(otpRequests.length, before + 1);
  assert.deepEqual(otpRequests.at(-1), { email: 'employee@gmial.com' });
  await clocked.context.close();
  pass('resend timer and Resend OTP unchanged for a kept address');

  // 8. Layout: the warning fits at every width without horizontal scroll.
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    const { context, page: p } = await newPage({ width, height });
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(`${origin}/login`, { waitUntil: 'networkidle' });
    const f = p.getByPlaceholder('Registered Mobile Number or Email');
    await f.pressSequentially('a.very.long.employee.name@gmai.com');
    await f.press('Enter');
    await p.locator('#otp-identifier-typo').waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    const card = await p.locator('.rpl-card').boundingBox();
    for (const name of ['Use suggested email', 'Use this email anyway']) {
      const box = await p.getByRole('button', { name }).boundingBox();
      assert.ok(box.x >= card.x && box.x + box.width <= card.x + card.width, `${width}px: "${name}" inside the card`);
    }
    if (shots) await p.locator('.rpl-panel').screenshot({ path: `${shots}/email-typo-${width}.png` });
    await context.close();
  }
  pass('warning and both actions fit inside the card at 390, 820 and 1440px');

  for (const body of otpRequests) assert.equal(Object.keys(body).length, 1);
  pass(`all ${otpRequests.length} OTP requests went to the test fixture only`);
} finally {
  await browser.close();
}
