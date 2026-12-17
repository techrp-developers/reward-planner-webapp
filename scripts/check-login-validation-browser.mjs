import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Login field validation (mobile number or email) against the local dev server, with real typing,
// clipboard pastes and keyboard edits. Every API call is answered by a fixture and every other
// outbound request is aborted: nothing reaches the real backend.
//   node scripts/check-login-validation-browser.mjs
const origin = process.env.LOGIN_VALIDATION_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const otpRequests = [];
const pass = (label) => console.log(`PASS ${label}`);

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
  const field = page.getByPlaceholder('Registered Mobile Number or Email');
  const send = page.getByRole('button', { name: 'Send OTP' });
  const message = page.locator('#otp-identifier-msg');
  const sentMessage = page.getByText('If your employee account is eligible, a code has been sent.');

  const open = async () => {
    await page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded' });
    await field.waitFor();
  };
  const reset = async () => { await field.fill(''); await page.locator('body').click({ position: { x: 5, y: 5 } }); await field.fill(''); };
  const typeInto = async (text) => { await field.click(); await field.pressSequentially(text); };
  const paste = async (text) => {
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await field.click();
    await page.keyboard.press('Control+V');
  };
  const blur = () => page.locator('body').click({ position: { x: 5, y: 5 } });
  const shown = async () => ((await message.count()) ? (await message.textContent()).trim() : '');
  // Tries every way to submit: click (forced past the disabled state), Enter, and a scripted requestSubmit().
  const trySubmitAll = async () => {
    await send.click({ force: true }).catch(() => {});
    await field.press('Enter');
    await page.evaluate(() => document.querySelector('#otp-identifier').form.requestSubmit());
    await page.waitForTimeout(300);
  };
  const expectRejected = async (value, expectedMessage, label) => {
    const before = otpRequests.length;
    assert.equal(await field.inputValue(), value, `${label}: field shows ${JSON.stringify(value)}`);
    assert.equal(await send.isDisabled(), true, `${label}: Send OTP disabled`);
    await blur();
    assert.equal(await shown(), expectedMessage, `${label}: inline message`);
    assert.equal(await field.getAttribute('aria-invalid'), 'true', `${label}: aria-invalid`);
    await trySubmitAll();
    assert.equal(otpRequests.length, before, `${label}: no OTP request sent`);
    assert.equal(await sentMessage.count(), 0, `${label}: still on the first step`);
  };

  await open();

  // 1. Initial state is unchanged: no message, button enabled; empty submit shows the existing prompt.
  assert.equal(await shown(), '');
  assert.equal(await send.isDisabled(), false);
  await send.click();
  await page.getByText('Enter your registered mobile number or email.').waitFor();
  assert.equal(otpRequests.length, 0);
  pass('initial state unchanged; empty submit shows the existing prompt and sends nothing');

  // 2. Valid mobile number: typed, enabled, sent exactly once with the 10 digits.
  await typeInto('9876543210');
  assert.equal(await shown(), '');
  assert.equal(await send.isDisabled(), false);
  await send.click();
  await sentMessage.waitFor();
  assert.deepEqual(otpRequests.at(-1), { phone: '9876543210' });
  assert.equal(otpRequests.length, 1);
  await page.getByText('9876543210', { exact: true }).waitFor();
  pass('valid 10-digit mobile number accepted and sent as { phone: "9876543210" }');

  // 3. 9 digits and 11 digits.
  await open();
  await typeInto('987654321');
  assert.equal(await shown(), '', 'no nagging while still typing');
  await expectRejected('987654321', 'Enter all 10 digits of your mobile number (9/10).', '9 digits');
  await reset();
  await typeInto('98765432101');
  assert.equal(await field.inputValue(), '9876543210', 'the 11th digit is not accepted');
  assert.equal(await shown(), 'Mobile numbers have exactly 10 digits.');
  assert.equal(await send.isDisabled(), false, 'the remaining 10 digits are a valid number');
  await reset();
  await paste('98765432101');
  assert.equal(await field.inputValue(), '', 'an over-long pasted number is refused, not cut short');
  assert.equal(await shown(), 'Mobile numbers have exactly 10 digits.');
  pass('9-digit number rejected; 11th typed digit blocked; 11-digit paste refused');

  // 4. Mobile number with letters, spaces and symbols.
  await reset();
  await typeInto('98765 43-210');
  assert.equal(await field.inputValue(), '9876543210', 'spaces and symbols are not entered into a mobile number');
  await reset();
  await typeInto('+');
  assert.equal(await field.inputValue(), '');
  assert.equal(await shown(), 'Mobile numbers can contain digits only.');
  await reset();
  await typeInto('9876543210abc');
  await expectRejected('9876543210abc', 'Mobile numbers can contain digits only. For an email, enter the full address, e.g. name@company.com.', 'mobile + letters');
  await reset();
  await typeInto('98765abcde');
  await expectRejected('98765abcde', 'Mobile numbers can contain digits only. For an email, enter the full address, e.g. name@company.com.', 'digits then letters');
  pass('letters, spaces and symbols never accepted in a mobile number');

  // 5. Invalid prefix: flagged as soon as the first digit is typed.
  for (const number of ['0987654321', '1234567890', '5876543210']) {
    await reset();
    await typeInto(number[0]);
    assert.equal(await shown(), 'Indian mobile numbers start with 6, 7, 8 or 9.', `${number}: flagged at the first digit`);
    await field.pressSequentially(number.slice(1));
    await expectRejected(number, 'Indian mobile numbers start with 6, 7, 8 or 9.', `prefix ${number[0]}`);
  }
  pass('numbers starting 0-5 rejected immediately');

  // 6. Emails: valid ones (longer than 10 characters, starting with digits, trimmed) are sent.
  for (const [typed, sent] of [
    ['first.last@company.com', 'first.last@company.com'],
    ['  priya+hr@mail.example.co.in  ', 'priya+hr@mail.example.co.in'],
    ['9876543210@company.com', '9876543210@company.com'],
  ]) {
    await open();
    await typeInto(typed);
    assert.equal(await field.inputValue(), typed.trimStart(), `${typed}: typing is never blocked (leading spaces are dropped)`);
    assert.equal(await send.isDisabled(), false);
    await send.click();
    await sentMessage.waitFor();
    assert.deepEqual(otpRequests.at(-1), { email: sent });
  }
  pass('valid emails accepted (no 10-character limit, leading digits allowed) and sent trimmed');

  // 7. Malformed emails.
  await open();
  for (const [value, expected] of [
    ['namecompany.com', 'Email address is missing "@", e.g. name@company.com.'],
    ['name@', 'Enter the email domain after "@", e.g. name@company.com.'],
    ['name@company', 'Enter the email domain after "@", e.g. name@company.com.'],
    ['name @company.com', "Email addresses can't contain spaces."],
    ['name@@company.com', 'Enter a valid email address, e.g. name@company.com.'],
    ['name@company..com', 'Enter a valid email address, e.g. name@company.com.'],
    ['@company.com', 'Enter a valid email address, e.g. name@company.com.'],
  ]) {
    await reset();
    await typeInto(value);
    await expectRejected(value, expected, value);
  }
  pass('malformed emails rejected (missing @, missing domain, spaces, double @, bad dots)');

  // 8. Pasting.
  await open();
  await paste('+91 98765 43210');
  assert.equal(await field.inputValue(), '9876543210', 'formatted pasted number cleaned');
  assert.equal(await shown(), '');
  await reset();
  await paste('(987) 654-3210');
  assert.equal(await field.inputValue(), '9876543210');
  await reset();
  await paste('  employee@company.com ');
  assert.equal(await field.inputValue(), '  employee@company.com ', 'pasted email kept as is');
  assert.equal(await send.isDisabled(), false);
  await reset();
  await paste('9876543210abc');
  await expectRejected('9876543210abc', 'Mobile numbers can contain digits only. For an email, enter the full address, e.g. name@company.com.', 'pasted number + letters');
  await reset();
  await paste('not an email');
  await expectRejected('not an email', "Email addresses can't contain spaces.", 'pasted text with spaces');
  pass('paste: +91/space/bracket formatting cleaned, emails kept, junk rejected');

  // 9. Keyboard editing.
  await reset();
  await typeInto('98765432');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  assert.equal(await field.inputValue(), '987654');
  await page.keyboard.press('Home');
  await page.keyboard.press('Delete');
  await page.keyboard.type('7');
  assert.equal(await field.inputValue(), '787654');
  await page.keyboard.press('End');
  await page.keyboard.type('3210');
  assert.equal(await field.inputValue(), '7876543210');
  assert.equal(await send.isDisabled(), false);
  await page.keyboard.press('Home');
  await page.keyboard.type('x');
  assert.equal(await field.inputValue(), 'x7876543210', 'a letter switches to email typing');
  assert.equal(await send.isDisabled(), true);
  await page.keyboard.press('Backspace');
  assert.equal(await field.inputValue(), '7876543210');
  assert.equal(await send.isDisabled(), false);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('5');
  assert.equal(await field.inputValue(), '7876543210', 'an 11th digit inserted mid-number is refused');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('hr@company.com');
  assert.equal(await field.inputValue(), 'hr@company.com', 'select-all and retype switches to email');
  assert.equal(await send.isDisabled(), false);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  assert.equal(await field.inputValue(), '');
  assert.equal(await shown(), '');
  assert.equal(await send.isDisabled(), false);
  pass('keyboard editing: backspace, delete, home/end, mid-insert, select-all retype');

  // 10. Fixing an invalid entry re-enables Send OTP and sends the corrected value only.
  await typeInto('5876543210');
  assert.equal(await send.isDisabled(), true);
  await page.keyboard.press('Home');
  await page.keyboard.press('Delete');
  await page.keyboard.type('9');
  assert.equal(await shown(), '');
  const before = otpRequests.length;
  await field.press('Enter');
  await sentMessage.waitFor();
  assert.equal(otpRequests.length, before + 1);
  assert.deepEqual(otpRequests.at(-1), { phone: '9876543210' });
  pass('corrected input clears the message and submits with Enter');

  // Every request the app made carried a valid phone or email: never malformed input.
  for (const body of otpRequests) {
    const keys = Object.keys(body);
    assert.equal(keys.length, 1);
    assert.ok(body.phone ? /^[6-9]\d{9}$/.test(body.phone) : /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(body.email), JSON.stringify(body));
  }
  pass(`all ${otpRequests.length} OTP requests carried a valid mobile number or email`);
} finally {
  await browser.close();
}
