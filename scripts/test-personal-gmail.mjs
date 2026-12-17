import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { AxiosError } from 'axios';

// Unit tests for personal Gmail sign-in helpers: backend config, the link outcome from verify-otp,
// the top-level link form, the linked-result page parameters, the callback flow and error wording.
// Nothing leaves the process. Tokens below are fixtures.
function sourceUrl(path, imports = {}, env = '{ BASE_URL: "/employee-login/", VITE_ENABLE_PERSONAL_GMAIL: "true" }') {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('import.meta.env.', `(${env}).`);
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}

const pg = await import(sourceUrl('../src/modules/auth/sso/personalGmail.ts'));
const pgOff = await import(sourceUrl('../src/modules/auth/sso/personalGmail.ts', {}, '{ BASE_URL: "/employee-login/" }'));
const contractUrl = sourceUrl('../src/modules/auth/sso/ssoContract.ts');
const contract = await import(contractUrl);
const messages = await import(sourceUrl('../src/modules/auth/sso/ssoMessages.ts', { axios: import.meta.resolve('axios'), './ssoContract': contractUrl }));
const freshHandoff = () => import(sourceUrl('../src/modules/auth/sso/ssoHandoff.ts', { './ssoContract': contractUrl }) + `#${Math.random()}`);

const TOKEN = 'Abc_DEF-0123456789abcdefghijklmnopqrstuvwxyz';

test('feature flag: off unless VITE_ENABLE_PERSONAL_GMAIL is exactly "true"', () => {
  assert.equal(pg.PERSONAL_GMAIL_ENABLED, true);
  assert.equal(pgOff.PERSONAL_GMAIL_ENABLED, false);
});

test('config: shown only for { success: true, data: { enabled: true } }', () => {
  assert.equal(pg.parsePersonalGoogleConfig({ success: true, data: { enabled: true } }), true);
  for (const body of [null, {}, { success: true, data: { enabled: false } }, { success: true, data: { enabled: 'true' } },
    { success: false, data: { enabled: true } }, { data: { enabled: true } }, { success: true, enabled: true }]) {
    assert.equal(pg.parsePersonalGoogleConfig(body), false, JSON.stringify(body));
  }
});

test('link token: same rule as the backend (40-128 of A-Z a-z 0-9 _ -)', () => {
  assert.equal(pg.isLinkToken(TOKEN), true);
  for (const value of ['short', 'x'.repeat(39), 'x'.repeat(129), `${TOKEN}?`, `${TOKEN}=`, `${TOKEN} `, null, 42]) {
    assert.equal(pg.isLinkToken(value), false, String(value));
  }
});

test('verify-otp link outcome', () => {
  assert.deepEqual(pg.readLinkOutcome({ success: true, accessToken: 'a', personalGoogleLink: { linkToken: TOKEN, expiresInSeconds: 300 } }), { linkToken: TOKEN });
  assert.deepEqual(pg.readLinkOutcome({ personalGoogleLink: { error: 'SSO_LINK_OTP_REQUIRED' } }), { linkError: 'SSO_LINK_OTP_REQUIRED' });
  assert.deepEqual(pg.readLinkOutcome({ success: true, accessToken: 'a' }), { linkError: 'SSO_LINK_TOKEN_MISSING' }, 'no personalGoogleLink: no token returned');
  assert.deepEqual(pg.readLinkOutcome({ personalGoogleLink: { linkToken: 'bad token' } }), { linkError: 'SSO_LINK_UNAVAILABLE' });
  assert.deepEqual(pg.readLinkOutcome({ personalGoogleLink: { error: '<b>x</b>' } }), { linkError: 'SSO_LINK_UNAVAILABLE' });
  assert.deepEqual(pg.readLinkOutcome(null), { linkError: 'SSO_LINK_TOKEN_MISSING' });
});

function fakeDocument() {
  const created = [];
  const element = (tag) => {
    const node = { tag, children: [], attributes: {}, style: {}, submitted: 0,
      appendChild(child) { this.children.push(child); }, setAttribute(name, value) { this.attributes[name] = value; },
      submit() { this.submitted += 1; } };
    created.push(node);
    return node;
  };
  const body = { children: [], appendChild(child) { this.children.push(child); } };
  return { doc: { createElement: element, body }, created, body };
}

test('link form: a top-level POST with only link_token, submitted once', () => {
  const { doc, body } = fakeDocument();
  pg.submitLinkToken('https://api.test/api/crm/v1/auth/sso/personal-google/link/start', TOKEN, doc);
  assert.equal(body.children.length, 1);
  const form = body.children[0];
  assert.equal(form.tag, 'form');
  assert.equal(form.method, 'post');
  assert.equal(form.action, 'https://api.test/api/crm/v1/auth/sso/personal-google/link/start');
  assert.equal(form.target, '_self');
  assert.equal(form.enctype, 'application/x-www-form-urlencoded');
  assert.equal(form.submitted, 1);
  assert.deepEqual(form.children.map((input) => [input.tag, input.type, input.name, input.value]), [['input', 'hidden', 'link_token', TOKEN]]);
  assert.ok(!form.action.includes(TOKEN), 'token never in the address');
});

test('link form: a malformed token is never submitted', () => {
  const { doc, created } = fakeDocument();
  assert.throws(() => pg.submitLinkToken('https://api.test/x', 'not a token', doc));
  assert.equal(created.length, 0);
});

test('linked page parameters', () => {
  assert.deepEqual(pg.readLinkResult('?status=success'), { status: 'success' });
  assert.deepEqual(pg.readLinkResult('?status=error&sso_error=SSO_LINK_INVALID'), { status: 'error', code: 'SSO_LINK_INVALID' });
  assert.deepEqual(pg.readLinkResult('?status=error&sso_error=%3Cscript%3E'), { status: 'error', code: null });
  assert.deepEqual(pg.readLinkResult('?status=error'), { status: 'error', code: null });
  assert.equal(pg.readLinkResult(''), null);
  assert.equal(pg.readLinkResult('?status=maybe'), null);
});

function fakeBrowser(href) {
  const url = new URL(href);
  const calls = [];
  return { location: { pathname: url.pathname, search: url.search, hash: url.hash }, history: { state: null, replaceState: (_s, _t, next) => calls.push(next) }, calls };
}

test('callback: flow=personal-google is recognised; unknown flows are dropped', async () => {
  const CODE = 'h'.repeat(43);
  let handoff = await freshHandoff();
  let browser = fakeBrowser(`https://app.test/employee-login/sso/callback#code=${CODE}&flow=personal-google`);
  handoff.captureSsoHandoff(browser.location, browser.history, '/employee-login/');
  assert.deepEqual(browser.calls, ['/employee-login/sso/callback']);
  assert.equal(handoff.getHandoffFlow(), 'personal-google');
  assert.equal(handoff.takeHandoffCode(), CODE);

  handoff = await freshHandoff();
  browser = fakeBrowser(`https://app.test/employee-login/sso/callback#code=${CODE}`);
  handoff.captureSsoHandoff(browser.location, browser.history, '/employee-login/');
  assert.equal(handoff.getHandoffFlow(), 'company', 'no flow: company SSO, unchanged');
  assert.equal(handoff.takeHandoffCode(), CODE);

  handoff = await freshHandoff();
  browser = fakeBrowser(`https://app.test/employee-login/sso/callback#code=${CODE}&flow=other`);
  handoff.captureSsoHandoff(browser.location, browser.history, '/employee-login/');
  assert.equal(browser.calls.length, 1, 'fragment still removed');
  assert.equal(handoff.takeHandoffCode(), null, 'unknown flow: code dropped');
});

test('sso_error messages for personal Gmail codes: specific, safe, case-insensitive', () => {
  const codes = ['SSO_PERSONAL_NOT_LINKED', 'SSO_PERSONAL_WORKSPACE_ACCOUNT', 'SSO_PERSONAL_NOT_GMAIL', 'SSO_LINK_INVALID', 'SSO_LINK_ORIGIN_INVALID', 'SSO_LINK_OTP_REQUIRED', 'SSO_LINK_TOKEN_MISSING'];
  const seen = new Set();
  for (const code of codes) {
    const message = contract.ssoErrorMessage(code);
    assert.notEqual(message, contract.SSO_ERROR_GENERIC, code);
    assert.ok(!message.includes(code));
    assert.equal(contract.ssoErrorMessage(code.toLowerCase()), message);
    seen.add(message);
  }
  assert.equal(seen.size, codes.length, 'each code has its own message');
  assert.match(contract.ssoErrorMessage('SSO_PERSONAL_NOT_LINKED'), /Link this Gmail now.*one-time code/);
  assert.match(contract.ssoErrorMessage('SSO_LINK_INVALID'), /expired/);
  for (const odd of ['constructor', 'CONSTRUCTOR', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(contract.ssoErrorMessage(odd), contract.SSO_ERROR_GENERIC, odd);
  }
  assert.match(contract.ssoErrorMessage('access_denied'), /cancelled/, 'existing company SSO mapping kept');
});

test('exchange errors: backend codes needing other advice; never backend text', () => {
  const withCode = (status, code) => new AxiosError('x', 'ERR_BAD_RESPONSE', {}, {}, { status, data: { success: false, code, message: 'SECRET backend text' }, headers: {}, config: {}, statusText: '' });
  assert.match(messages.exchangeErrorMessage(withCode(403, 'SSO_EMPLOYEE_INACTIVE')), /HR team/);
  assert.match(messages.exchangeErrorMessage(withCode(403, 'SSO_ACCOUNT_NOT_ACTIVATED')), /activated/);
  assert.match(messages.exchangeErrorMessage(withCode(404, 'SSO_PERSONAL_GOOGLE_DISABLED')), /Gmail sign-in is not available/);
  assert.match(messages.exchangeErrorMessage(withCode(401, 'SSO_HANDOFF_INVALID')), /expired or has already been used/);
  assert.match(messages.exchangeErrorMessage(withCode(401, 'constructor')), /expired or has already been used/);
  assert.doesNotMatch(messages.exchangeErrorMessage(withCode(500, 'X')), /SECRET/);
});
