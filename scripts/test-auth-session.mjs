import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';
import axios, { AxiosError, isCancel } from 'axios';

// Runs the real client interceptors, session storage and auth API against local adapters.
// No request leaves the process; time is advanced by replacing Date.now.
function sourceUrl(path, imports = {}) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8')
    .replaceAll('import.meta.env.', '({ VITE_API_URL: "http://fixture.invalid", BASE_URL: "/employee-login/" }).');
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}

const endpoints = sourceUrl('../src/api/endpoints.ts');
const storageUrl = sourceUrl('../src/api/authStorage.ts');
const clientUrl = sourceUrl('../src/api/client.ts', { axios: import.meta.resolve('axios'), './endpoints': endpoints, './authStorage': storageUrl });
const { api, getApiSession, advanceApiSession } = await import(clientUrl);
const session = await import(storageUrl);
const authApi = await import(sourceUrl('../src/api/authApi.ts', { axios: import.meta.resolve('axios'), './client': clientUrl, './endpoints': endpoints }));

const day = 24 * 60 * 60 * 1000;
const realNow = Date.now;
let now = Date.UTC(2026, 10, 1);

function storage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key), keys: () => [...items.keys()],
  };
}
const unauthorized = (config, status = 401) => {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, { status, data: { success: false } });
};
const networkDown = (config) => { throw new AxiosError('Network Error', 'ERR_NETWORK', config); };
const ok = (config, data = {}) => ({ config, data, status: 200, headers: {} });
const bearer = (config) => config.headers.get?.('Authorization') ?? config.headers.Authorization;
const pathOf = (config) => new URL(config.url, 'http://fixture.invalid').pathname;

let expirations = 0;
beforeEach(() => {
  advanceApiSession();
  now = Date.UTC(2026, 10, 1);
  Date.now = () => now;
  expirations = 0;
  const window = new EventTarget();
  window.addEventListener('rp_session_expired', () => { expirations++; });
  Object.assign(globalThis, { sessionStorage: storage(), localStorage: storage(), window });
  delete api.defaults.headers.common.Authorization;
  api.defaults.adapter = axios.defaults.adapter = async () => assert.fail('Unexpected network request');
});
afterEach(() => { Date.now = realNow; });

test('a sign-in survives a browser restart and new tabs, and legacy loose tokens are never trusted', () => {
  session.persistSignIn('access-1', 'refresh-1');
  assert.equal(localStorage.getItem('rp_access_token'), null);
  // Browser restart / new tab: sessionStorage is empty, the shared record remains.
  globalThis.sessionStorage = storage();
  assert.equal(session.restoreStoredSession(), 'access-1');
  assert.equal(session.readRefreshToken(), 'refresh-1');

  localStorage.removeItem('rp_auth_session');
  globalThis.sessionStorage = storage();
  localStorage.setItem('rp_access_token', 'legacy-token');
  assert.equal(session.restoreStoredSession(), null);
  assert.equal(localStorage.getItem('rp_access_token'), null);
});

test('the session ends at the 30-day boundary on restore and on the next request', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  now += 30 * day - 1;
  globalThis.sessionStorage = storage();
  assert.equal(session.restoreStoredSession(), 'access-1');
  assert.equal(session.isSessionPastMaxAge(), false);

  api.defaults.adapter = async (config) => ok(config, { data: 'ok' });
  assert.equal((await api.get('/v1/wallet')).data.data, 'ok');

  now += 1;
  assert.equal(session.isSessionPastMaxAge(), true);
  api.defaults.adapter = async () => assert.fail('No request after the 30-day limit');
  await assert.rejects(api.get('/v1/wallet'), isCancel);
  assert.equal(expirations, 1);
  assert.equal(session.readAccessToken(), null);
  assert.equal(localStorage.getItem('rp_auth_session'), null);

  session.persistSignIn('access-2', 'refresh-2');
  now += 31 * day;
  globalThis.sessionStorage = storage();
  assert.equal(session.restoreStoredSession(), null);
});

test('renewal keeps the original sign-in time, so refreshing never extends the 30-day limit', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  now += 29 * day;
  axios.defaults.adapter = async (config) => ok(config, { accessToken: 'access-2' });
  api.defaults.adapter = async (config) => (bearer(config) === 'Bearer access-1' ? unauthorized(config) : ok(config));
  await api.get('/v1/wallet');
  now += day;
  assert.equal(session.isSessionPastMaxAge(), true);
});

test('simultaneous 401s from an expired access token share one refresh and store a rotated refresh token', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  let refreshes = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  axios.defaults.adapter = async (config) => {
    refreshes++;
    assert.equal(pathOf(config), '/v1/auth/refresh');
    assert.deepEqual(JSON.parse(config.data), { refreshToken: 'refresh-1' });
    assert.equal(config.withCredentials, true);
    await gate;
    return ok(config, { data: { accessToken: 'access-2', refreshToken: 'refresh-2' } });
  };
  let unauthorizedCount = 0;
  api.defaults.adapter = async (config) => {
    if (bearer(config) === 'Bearer access-1') {
      if (++unauthorizedCount === 3) release();
      return unauthorized(config);
    }
    assert.equal(bearer(config), 'Bearer access-2');
    return ok(config, { path: pathOf(config) });
  };
  const results = await Promise.all(['/v1/wallet', '/v1/service-orders/my-orders', '/v1/bbps/history'].map((path) => api.get(path)));
  assert.deepEqual(results.map((result) => result.data.path), ['/v1/wallet', '/v1/service-orders/my-orders', '/v1/bbps/history']);
  assert.equal(refreshes, 1);
  assert.equal(expirations, 0);
  assert.equal(session.readRefreshToken(), 'refresh-2');
  assert.equal(JSON.parse(localStorage.getItem('rp_auth_session')).refreshToken, 'refresh-2');
});

test('a temporary network failure during refresh keeps the session and does not retry endlessly', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  let refreshes = 0;
  axios.defaults.adapter = async (config) => { refreshes++; return networkDown(config); };
  let calls = 0;
  api.defaults.adapter = async (config) => { calls++; return unauthorized(config); };
  await assert.rejects(api.get('/v1/wallet'), (error) => error.response?.status === 401);
  assert.equal(refreshes, 1);
  assert.equal(calls, 1);
  assert.equal(expirations, 0);
  assert.equal(session.readAccessToken(), 'access-1');
  assert.ok(localStorage.getItem('rp_auth_session'));

  // A server error from the refresh endpoint is not a rejection of the session either.
  axios.defaults.adapter = async (config) => unauthorized(config, 503);
  await assert.rejects(api.get('/v1/wallet'));
  assert.equal(expirations, 0);
});

for (const [name, status] of [['expired refresh credential', 401], ['revoked session', 403]]) {
  test(`a ${name} ends the session once the access token is also refused`, async () => {
    session.persistSignIn('access-1', 'refresh-1');
    let refreshes = 0;
    axios.defaults.adapter = async (config) => { refreshes++; return unauthorized(config, status); };
    const checks = [];
    api.defaults.adapter = async (config) => {
      if (pathOf(config) === '/v1/auth/user-info') checks.push(bearer(config));
      return unauthorized(config);
    };
    const generation = getApiSession();
    const results = await Promise.allSettled([api.get('/v1/wallet'), api.get('/v1/profile')]);
    assert.ok(results.every((result) => result.status === 'rejected'));
    assert.equal(refreshes, 1);
    assert.deepEqual(checks, ['Bearer access-1']);
    assert.equal(expirations, 1);
    assert.equal(getApiSession(), generation + 1);
    assert.equal(session.readAccessToken(), null);
    assert.equal(localStorage.getItem('rp_auth_session'), null);
  });
}

test('a 403 or a one-off 401 from an unrelated endpoint never signs the employee out', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  let refreshes = 0;
  axios.defaults.adapter = async (config) => { refreshes++; return ok(config, { accessToken: 'access-2' }); };
  api.defaults.adapter = async (config) => {
    if (pathOf(config) === '/v1/admin/reports') return unauthorized(config, 403);
    if (pathOf(config) === '/v1/auth/user-info') return ok(config, { data: { id: 7 } });
    return unauthorized(config);
  };
  await assert.rejects(api.get('/v1/admin/reports'), (error) => error.response?.status === 403);
  assert.equal(refreshes, 0);
  // Renewed, still refused by this endpoint, but /user-info accepts the session: stay signed in.
  await assert.rejects(api.get('/v1/partner/legacy'), (error) => error.response?.status === 401);
  assert.equal(refreshes, 1);
  assert.equal(expirations, 0);
  assert.equal(session.readAccessToken(), 'access-2');
});

test('without a refresh token, a 401 ends the session only if /user-info also refuses the token', async () => {
  session.persistSignIn('access-1');
  let accepted = true;
  api.defaults.adapter = async (config) => {
    if (pathOf(config) === '/v1/auth/user-info') return accepted ? ok(config, { data: { id: 7 } }) : unauthorized(config);
    return unauthorized(config);
  };
  await assert.rejects(api.get('/v1/games/score'), (error) => error.response?.status === 401);
  assert.equal(expirations, 0);
  accepted = false;
  await assert.rejects(api.get('/v1/games/score'), (error) => error.response?.status === 401);
  assert.equal(expirations, 1);
});

test('tabs share renewal, sign-out and account switches through the stored record', async () => {
  const tabA = storage();
  const tabB = storage();
  globalThis.sessionStorage = tabA;
  session.persistSignIn('access-1', 'refresh-1');
  globalThis.sessionStorage = tabB;
  assert.equal(session.restoreStoredSession(), 'access-1');

  // Tab A renews and rotates the refresh token.
  globalThis.sessionStorage = tabA;
  axios.defaults.adapter = async (config) => ok(config, { accessToken: 'access-2', refreshToken: 'refresh-2' });
  api.defaults.adapter = async (config) => (bearer(config) === 'Bearer access-1' ? unauthorized(config) : ok(config));
  await api.get('/v1/wallet');

  // Tab B has not seen the storage event yet: its old refresh token is refused, but it adopts
  // the renewed tokens instead of signing out.
  globalThis.sessionStorage = tabB;
  axios.defaults.adapter = async (config) => {
    assert.deepEqual(JSON.parse(config.data), { refreshToken: 'refresh-1' });
    return unauthorized(config);
  };
  await api.get('/v1/service-orders/my-orders');
  assert.equal(session.readAccessToken(), 'access-2');
  assert.equal(expirations, 0);
  assert.equal(session.syncStoredSession(), null);

  // A different account signs in in tab A, then signs out.
  globalThis.sessionStorage = tabA;
  session.persistSignIn('other-access', 'other-refresh');
  globalThis.sessionStorage = tabB;
  assert.equal(session.syncStoredSession(), 'switched');
  assert.equal(session.readAccessToken(), 'other-access');
  globalThis.sessionStorage = tabA;
  session.clearStoredSession();
  globalThis.sessionStorage = tabB;
  assert.equal(session.syncStoredSession(), 'signed-out');
  assert.equal(session.readAccessToken(), null);
});

test('a refresh that finishes after sign-out cannot restore the old session', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  axios.defaults.adapter = async (config) => { await gate; return ok(config, { accessToken: 'late-access', refreshToken: 'late-refresh' }); };
  api.defaults.adapter = async (config) => unauthorized(config);
  const pending = api.get('/v1/wallet');
  await new Promise((resolve) => setTimeout(resolve, 0));
  // Logout: local state is cleared first.
  advanceApiSession();
  session.clearStoredSession();
  release();
  await assert.rejects(pending, isCancel);
  assert.equal(session.readAccessToken(), null);
  assert.equal(localStorage.getItem('rp_auth_session'), null);
});

test('logout revocation uses the signed-out token outside the shared interceptors', async () => {
  let sent;
  axios.defaults.adapter = async (config) => { sent = config; return ok(config, { success: true }); };
  await authApi.revokeSession('access-1', 'refresh-1');
  assert.equal(pathOf(sent), '/v1/auth/logout');
  // Published AuthLogoutRequest contract: the refresh token identifies the session to revoke.
  assert.deepEqual(JSON.parse(sent.data), { refreshToken: 'refresh-1' });
  assert.equal(sent.method, 'post');
  assert.equal(sent.withCredentials, true);
  assert.equal(bearer(sent), 'Bearer access-1');
});

test('OTP sign-in sends only the identity and code, and a refused code never triggers a refresh', async () => {
  session.persistSignIn('access-1', 'refresh-1');
  const sent = [];
  axios.defaults.adapter = async () => assert.fail('An OTP failure must not refresh the session');
  api.defaults.adapter = async (config) => {
    sent.push([pathOf(config), JSON.parse(config.data)]);
    if (pathOf(config) === '/v1/auth/verify-otp') {
      throw new AxiosError('Bad Request', 'ERR_BAD_REQUEST', config, undefined, { status: 400, data: { success: false, message: 'Invalid or expired OTP' } });
    }
    return ok(config, { success: true, message: 'If your employee account is eligible, a code has been sent.' });
  };
  await authApi.requestLoginOtp(' employee@example.test ');
  await authApi.requestLoginOtp('9876543210');
  await assert.rejects(authApi.verifyLoginOtp('employee@example.test', '123456'), (error) => error.response?.status === 400);
  assert.deepEqual(sent, [
    ['/v1/auth/request-otp', { email: 'employee@example.test' }],
    ['/v1/auth/request-otp', { phone: '9876543210' }],
    ['/v1/auth/verify-otp', { email: 'employee@example.test', otp: '123456' }],
  ]);
  assert.equal(expirations, 0);
  // Nothing about the OTP is stored.
  assert.ok([...localStorage.keys(), ...sessionStorage.keys()].every((key) => !/otp/i.test(key)));
});
