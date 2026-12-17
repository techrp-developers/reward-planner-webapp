import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { AxiosError } from 'axios';

// Unit tests for the employee SSO helpers: contract parsing, sso_error messages, the handoff-code
// capture (fragment removed at once, code kept only in memory) and the exchange-once guard.
// Nothing leaves the process.
function sourceUrl(path, imports = {}) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8')
    .replaceAll('import.meta.env.', '({ BASE_URL: "/employee-login/" }).');
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}

const contractUrl = sourceUrl('../src/modules/auth/sso/ssoContract.ts');
const contract = await import(contractUrl);
const messages = await import(sourceUrl('../src/modules/auth/sso/ssoMessages.ts', { axios: import.meta.resolve('axios'), './ssoContract': contractUrl }));
const freshHandoff = () => import(sourceUrl('../src/modules/auth/sso/ssoHandoff.ts', { './ssoContract': contractUrl }) + `#${Math.random()}`);

const httpError = (status) => new AxiosError('failed', 'ERR_BAD_RESPONSE', {}, {}, { status, data: { message: 'internal detail', stack: 'Error at db.js:1' }, headers: {}, config: {}, statusText: '' });
const networkError = () => new AxiosError('Network Error', 'ERR_NETWORK', {}, {});

test('discovery: the three backend answers', () => {
  assert.deepEqual(contract.parseDiscovery({ success: true, data: { mode: 'none' } }), { mode: 'none' });
  assert.deepEqual(contract.parseDiscovery({ success: true, data: { mode: 'redirect', provider: 'microsoft', companyId: 42 } }),
    { mode: 'redirect', provider: 'microsoft', companyId: 42 });
  assert.deepEqual(contract.parseDiscovery({ success: true, data: { mode: 'choose', companies: [
    { companyId: 12, companyName: ' Acme Ltd ', provider: 'google' },
    { companyId: 7, companyName: 'Beta Corp', provider: 'microsoft' },
    { companyId: 7, companyName: 'Beta Corp again', provider: 'google' },
    { companyId: '9', companyName: 'String id', provider: 'google' },
    { companyId: 0, companyName: 'Zero id', provider: 'google' },
    { companyId: 5, companyName: 'Unknown provider', provider: 'okta' },
    { companyId: 6, companyName: '', provider: 'google' },
  ] } }), { mode: 'choose', companies: [
    { companyId: 12, companyName: 'Acme Ltd', provider: 'google' },
    { companyId: 7, companyName: 'Beta Corp', provider: 'microsoft' },
  ] }, 'invalid entries dropped; a repeated company keeps its first entry');
  assert.deepEqual(contract.discoveryRequest('a@b.co'), { email: 'a@b.co' });
});

test('discovery: anything else fails closed (null = SSO unavailable)', () => {
  for (const body of [
    null, 'ok', [], {}, { data: { mode: 'none' } }, { success: false, data: { mode: 'none' } }, { success: 'true', data: { mode: 'none' } },
    { success: true }, { success: true, data: { mode: 'unknown' } }, { mode: 'none' },
    { success: true, data: { mode: 'redirect', provider: 'okta', companyId: 1 } },
    { success: true, data: { mode: 'redirect', provider: 'google', companyId: '1' } },
    { success: true, data: { mode: 'redirect', provider: 'google' } },
    { success: true, data: { mode: 'choose', companies: [] } },
    { success: true, data: { mode: 'choose', companies: [{ companyId: 1, companyName: 'X', provider: 'okta' }] } },
    { success: true, data: { mode: 'choose' } },
  ]) {
    assert.equal(contract.parseDiscovery(body), null, JSON.stringify(body));
  }
});

test('start URL: email and company_id only; the backend picks the provider', () => {
  const url = new URL(contract.buildStartUrl('https://example.test/api/crm/', '/v1/auth/sso/start', 'first.last+sso@acme.co.in', 42));
  assert.equal(url.origin + url.pathname, 'https://example.test/api/crm/v1/auth/sso/start');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['company_id', 'email']);
  assert.equal(url.searchParams.get('email'), 'first.last+sso@acme.co.in', 'email encoded and decoded intact (including +)');
  assert.match(url.search, /email=first\.last%2Bsso%40acme\.co\.in/);
  assert.equal(url.searchParams.get('company_id'), '42');
  assert.doesNotMatch(url.search, /provider|organization|state|nonce|code_challenge|secret|client/i);
  const relative = new URL(contract.buildStartUrl('/api/crm', '/v1/auth/sso/start', 'a@b.co', 12, 'http://localhost:5173/employee-login/login'));
  assert.equal(relative.href, 'http://localhost:5173/api/crm/v1/auth/sso/start?email=a%40b.co&company_id=12', 'relative API base resolved against the page');
});

test('sso_error: friendly text only, the raw value is never shown', () => {
  assert.match(contract.ssoErrorMessage('access_denied'), /cancelled/);
  assert.match(contract.ssoErrorMessage('ACCESS_DENIED'), /cancelled/);
  for (const raw of ['server_error', '<script>alert(1)</script>', 'x'.repeat(200), '']) {
    const message = contract.ssoErrorMessage(raw);
    assert.equal(message, contract.SSO_ERROR_GENERIC);
    if (raw) assert.ok(!message.includes(raw));
  }
});

// Every code the backend can send (ssoController.js, ssoService.js, personalGoogleController.js and
// personalGoogleService.js, checked 2026-12-14). SSO_SESSION is a cookie-name prefix, not an error.
const BACKEND_SSO_CODES = ['SSO_STATE_INVALID', 'SSO_TOKEN_INVALID', 'SSO_EMPLOYEE_INACTIVE', 'SSO_WRONG_COMPANY',
  'SSO_IDENTITY_CONFLICT', 'SSO_PERSONAL_GOOGLE_DISABLED', 'SSO_LINK_INVALID', 'SSO_WRONG_ORGANIZATION', 'SSO_HANDOFF_INVALID',
  'SSO_PROVIDER_UNAVAILABLE', 'SSO_NOT_CONFIGURED', 'SSO_EMPLOYEE_NOT_FOUND', 'SSO_EMAIL_UNVERIFIED', 'SSO_ACCOUNT_NOT_ACTIVATED',
  'SSO_PERSONAL_NOT_LINKED', 'SSO_PROVIDER_DENIED', 'SSO_LINK_OTP_REQUIRED', 'SSO_EMAIL_MISSING', 'SSO_PERSONAL_WORKSPACE_ACCOUNT',
  'SSO_PERSONAL_NOT_GMAIL', 'SSO_INVALID_EMAIL', 'SSO_DOMAIN_AMBIGUOUS', 'SSO_COMPANY_MISMATCH', 'SSO_LINK_UNAVAILABLE',
  'SSO_LINK_ORIGIN_INVALID', 'SSO_INVALID_REQUEST', 'SSO_ACCOUNT_AMBIGUOUS'];

test('sso_error: every backend code has its own message (none falls back to the generic text)', () => {
  for (const code of BACKEND_SSO_CODES) {
    const message = contract.ssoErrorMessage(code);
    assert.notEqual(message, contract.SSO_ERROR_GENERIC, code);
    assert.ok(!message.includes(code), `${code}: raw code not shown`);
  }
  assert.match(contract.ssoErrorMessage('SSO_EMPLOYEE_NOT_FOUND'), /HR team/);
  assert.match(contract.ssoErrorMessage('SSO_WRONG_ORGANIZATION'), /company work account/);
  assert.equal(contract.knownSsoErrorMessage('SSO_SOMETHING_NEW'), null);
});

test('exchange: backend codes in the error body get their own advice', () => {
  const coded = (status, code) => new AxiosError('failed', 'ERR_BAD_RESPONSE', {}, {}, { status, data: { success: false, code, message: 'internal detail' }, headers: {}, config: {}, statusText: '' });
  assert.match(messages.exchangeErrorMessage(coded(401, 'SSO_HANDOFF_INVALID')), /expired or has already been used/);
  assert.match(messages.exchangeErrorMessage(coded(404, 'SSO_EMPLOYEE_NOT_FOUND')), /couldn’t find an employee account/);
  assert.match(messages.exchangeErrorMessage(coded(409, 'SSO_IDENTITY_CONFLICT')), /contact support/);
  assert.match(messages.exchangeErrorMessage(coded(403, 'SSO_EMPLOYEE_INACTIVE')), /HR team/);
  assert.match(messages.exchangeErrorMessage(coded(500, 'NOT_A_REAL_CODE')), /temporarily unavailable/);
});

test('error messages never include backend text', () => {
  for (const status of [400, 401, 403, 404, 410, 422, 429, 500, 502]) {
    for (const message of [messages.discoveryErrorMessage(httpError(status)), messages.exchangeErrorMessage(httpError(status))]) {
      assert.doesNotMatch(message, /internal detail|db\.js|stack/);
    }
  }
  assert.match(messages.exchangeErrorMessage(httpError(401)), /expired or has already been used/);
  assert.match(messages.exchangeErrorMessage(httpError(500)), /temporarily unavailable/);
  assert.match(messages.exchangeErrorMessage(networkError()), /Could not reach/);
  assert.match(messages.discoveryErrorMessage(httpError(422)), /valid work email/);
  assert.match(messages.discoveryErrorMessage(httpError(404)), /not set up/);
  assert.match(messages.discoveryErrorMessage(httpError(503)), /not available right now/);
  assert.match(messages.discoveryErrorMessage(networkError()), /Could not reach/);
  assert.match(messages.exchangeErrorMessage(new Error('anything')), /temporarily unavailable/);
});

function fakeBrowser(href) {
  const url = new URL(href);
  const calls = [];
  const location = { pathname: url.pathname, search: url.search, hash: url.hash };
  const history = { state: { idx: 0 }, replaceState: (state, _title, next) => calls.push({ state, next }) };
  return { location, history, calls };
}

test('capture: removes the fragment at once and keeps the code only in memory, once', async () => {
  const handoff = await freshHandoff();
  const browser = fakeBrowser('https://app.test/employee-login/sso/callback?x=1#code=Abc_123-def.456');
  handoff.captureSsoHandoff(browser.location, browser.history, '/employee-login/');
  assert.deepEqual(browser.calls, [{ state: { idx: 0 }, next: '/employee-login/sso/callback?x=1' }], 'fragment replaced, query and router state kept');
  assert.equal(handoff.takeHandoffCode(), 'Abc_123-def.456');
  assert.equal(handoff.takeHandoffCode(), null, 'the code is handed over only once');
});

test('capture: other pages are untouched; malformed codes are dropped but still removed', async () => {
  const handoff = await freshHandoff();
  const elsewhere = fakeBrowser('https://app.test/employee-login/login#code=Abc_123-def.456');
  handoff.captureSsoHandoff(elsewhere.location, elsewhere.history, '/employee-login/');
  assert.deepEqual(elsewhere.calls, []);
  assert.equal(handoff.takeHandoffCode(), null);

  const bad = fakeBrowser('https://app.test/employee-login/sso/callback/#code=%3Cscript%3E');
  handoff.captureSsoHandoff(bad.location, bad.history, '/employee-login/');
  assert.equal(bad.calls.length, 1, 'fragment removed even when the code is unusable');
  assert.equal(handoff.takeHandoffCode(), null);

  const none = fakeBrowser('https://app.test/employee-login/sso/callback');
  handoff.captureSsoHandoff(none.location, none.history, '/employee-login/');
  assert.deepEqual(none.calls, []);
});

test('exchange runs once even when started twice (React StrictMode)', async () => {
  const handoff = await freshHandoff();
  let runs = 0;
  let resolve;
  const run = () => { runs += 1; return new Promise((done) => { resolve = done; }); };
  const seen = [];
  const stop = handoff.subscribeExchange(() => seen.push(handoff.getExchangeState().status));
  handoff.beginExchange(run, () => 'failed');
  handoff.beginExchange(run, () => 'failed');
  assert.equal(runs, 1);
  assert.equal(handoff.getExchangeState().status, 'pending');
  resolve();
  await new Promise((done) => setImmediate(done));
  assert.equal(handoff.getExchangeState().status, 'success');
  handoff.beginExchange(run, () => 'failed');
  assert.equal(runs, 1, 'never again in the same page load');
  stop();
  assert.deepEqual(seen, ['pending', 'success']);
});

test('a failed exchange reports a message, not the error', async () => {
  const handoff = await freshHandoff();
  handoff.beginExchange(() => Promise.reject(httpError(401)), messages.exchangeErrorMessage);
  await new Promise((done) => setImmediate(done));
  const state = handoff.getExchangeState();
  assert.equal(state.status, 'error');
  assert.match(state.message, /expired or has already been used/);
  assert.deepEqual(Object.keys(state).sort(), ['message', 'status']);
});
