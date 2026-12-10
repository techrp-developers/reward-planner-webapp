import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { beforeEach, test } from 'node:test';
import axios, { AxiosError, isCancel } from 'axios';

// Use the real interceptors with local adapters and a browser storage stand-in.
function sourceUrl(path, imports = {}) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8')
    .replaceAll('import.meta.env.', '({ VITE_API_URL: "http://fixture.invalid", BASE_URL: "/employee-login/" }).');
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}

const endpoints = sourceUrl('../src/api/endpoints.ts');
const clientUrl = sourceUrl('../src/api/client.ts', {
  axios: import.meta.resolve('axios'),
  './endpoints': endpoints,
  './authStorage': sourceUrl('../src/api/authStorage.ts'),
});
const { api, getApiSession, advanceApiSession } = await import(clientUrl);
const chat = await import(sourceUrl('../src/modules/chat/services/chatApi.ts', {
  axios: import.meta.resolve('axios'),
  '../../../api/client': clientUrl,
  '../../../api/endpoints': endpoints,
  '../voiceRecording': sourceUrl('../src/modules/chat/voiceRecording.ts'),
}));

function storage() {
  const items = new Map();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key) };
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function token(userId, variation) {
  return 'fixture.' + Buffer.from(JSON.stringify({ user_id: userId, variation })).toString('base64url') + '.fixture';
}

function signIn(userId, refresh = true) {
  const accessToken = token(userId, 'initial');
  sessionStorage.setItem('rp_access_token', accessToken);
  if (refresh) sessionStorage.setItem('rp_refresh_token', 'fixture-refresh');
  return accessToken;
}

function unauthorized(config) {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, { status: 401 });
}

const success = (config, data = {}) => ({ config, data, status: 200, headers: {} });

beforeEach(() => {
  advanceApiSession();
  Object.assign(globalThis, { sessionStorage: storage(), localStorage: storage(), window: new EventTarget() });
  delete api.defaults.headers.common.Authorization;
  api.defaults.adapter = axios.defaults.adapter = async () => assert.fail('Unexpected network request');
});

test('chat rejects unauthenticated requests and ignores legacy or cross-account profile data', async () => {
  localStorage.setItem('rp_access_token', token(80));
  sessionStorage.setItem('rp_user_profile', JSON.stringify({ id: 80, name: 'Other account' }));
  assert.equal(chat.getChatWsUrl(), null);
  assert.equal(chat.getCurrentUserId(), null);
  assert.deepEqual(chat.getCurrentUserProfile(), { userId: null, name: '' });
  await assert.rejects(chat.fetchConversations(), isCancel);
  await assert.rejects(chat.fetchChatVoice('/v1/chat/conversations/42/audio/7/a5972ff3-e556-4b7e-8092-2280c3e5c983.webm'), isCancel);

  const access = signIn(7);
  assert.equal(chat.getCurrentUserId(), 7);
  assert.equal(new URL(chat.getChatWsUrl()).searchParams.get('token'), access);
  assert.deepEqual(chat.getCurrentUserProfile(), { userId: 7, name: '' });
  const profile = { user_id: 7, name: 'Authenticated employee', user_image: '/employee.png', reward_points: 0 };
  sessionStorage.setItem('rp_user_profile', JSON.stringify(profile));
  api.defaults.adapter = async (config) => {
    assert.equal(config.headers.get('Authorization'), `Bearer ${access}`);
    return success(config, { data: profile });
  };
  for (const actual of [chat.getCurrentUserProfile(), await chat.fetchCurrentUserProfile()]) {
    assert.equal(actual.name, profile.name);
    assert.equal(actual.userImage, profile.user_image);
    assert.equal(actual.rewardPoints, 0);
  }
});

test('expiry advances the generation before notifying subscribers and rejects pending successes', async () => {
  signIn(7, false);
  sessionStorage.setItem('rp_user_profile', '{}');
  const started = deferred();
  const delayed = deferred();
  const generation = getApiSession();
  let notified = 0;
  window.addEventListener('rp_session_expired', () => {
    notified++;
    assert.equal(getApiSession(), generation + 1);
    assert.equal(sessionStorage.getItem('rp_user_profile'), null);
  });
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/conversations')) {
      started.resolve();
      await delayed.promise;
      return success(config, { data: ['old data'] });
    }
    return unauthorized(config);
  };
  const pending = chat.fetchConversations();
  await started.promise;
  await assert.rejects(chat.fetchChatUsers(), { message: 'Unauthorized' });
  delayed.resolve();
  await assert.rejects(pending, isCancel);
  assert.equal(notified, 1);
  assert.equal(chat.getCurrentUserId(), null);
});

test('simultaneous chat 401s share one refresh, and login 401 does not refresh', async () => {
  const previous = signIn(7);
  const next = token(7, 'refreshed');
  let refreshes = 0;
  const refresh = deferred();
  axios.defaults.adapter = async (config) => {
    refreshes++;
    assert.match(config.url, /\/v1\/auth\/refresh$/);
    await refresh.promise;
    return success(config, { accessToken: next });
  };
  const bothUnauthorized = deferred();
  let count = 0;
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/auth/login')) return unauthorized(config);
    if (config.headers.get('Authorization') === `Bearer ${previous}`) {
      if (++count === 2) bothUnauthorized.resolve();
      return unauthorized(config);
    }
    assert.equal(config.headers.get('Authorization'), `Bearer ${next}`);
    return success(config, { data: [] });
  };
  const pending = Promise.all([chat.fetchConversations(), chat.fetchChatUsers()]);
  await bothUnauthorized.promise;
  refresh.resolve();
  assert.deepEqual(await pending, [[], []]);
  await assert.rejects(api.post('/v1/auth/login', {}), { message: 'Unauthorized' });
  assert.equal(refreshes, 1);
});

test('an old refresh or profile response cannot restore another account’s data', async () => {
  signIn(7);
  const refreshStarted = deferred();
  const refresh = deferred();
  const profileStarted = deferred();
  const profile = deferred();
  axios.defaults.adapter = async (config) => {
    refreshStarted.resolve();
    await refresh.promise;
    return success(config, { accessToken: token(7, 'late') });
  };
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/user-info')) {
      profileStarted.resolve();
      await profile.promise;
      return success(config, { data: { id: 7, name: 'Old account' } });
    }
    return unauthorized(config);
  };
  const pending = Promise.allSettled([chat.fetchCurrentUserProfile(), chat.fetchConversations()]);
  await Promise.all([refreshStarted.promise, profileStarted.promise]);
  advanceApiSession();
  const next = signIn(8);
  refresh.resolve();
  profile.resolve();
  for (const result of await pending) {
    assert.equal(result.status, 'rejected');
    assert(isCancel(result.reason));
  }
  assert.equal(sessionStorage.getItem('rp_access_token'), next);
  assert.deepEqual(chat.getCurrentUserProfile(), { userId: 8, name: '' });
});

test('a rejected refreshed token expires chat without another refresh or edit fallback', async () => {
  signIn(7);
  let refreshes = 0;
  let edits = 0;
  let expirations = 0;
  window.addEventListener('rp_session_expired', () => { expirations++; });
  axios.defaults.adapter = async (config) => {
    refreshes++;
    return success(config, { accessToken: token(7, 'rejected') });
  };
  api.defaults.adapter = async (config) => {
    // The renewed token is also refused by the session check, so the session really is over.
    if (config.url.endsWith('/auth/user-info')) return unauthorized(config);
    assert.equal(config.method, 'patch');
    edits++;
    return unauthorized(config);
  };
  await assert.rejects(chat.editMessageApi(42, 10, 'fixture'), { message: 'Unauthorized' });
  assert.equal(refreshes, 1);
  assert.equal(edits, 2);
  assert.equal(expirations, 1);
  assert.equal(chat.hasChatSession(), false);
});

test('voice upload keeps the document field and conversation scope with protected playback', async () => {
  const access = signIn(7);
  const link = '/v1/chat/conversations/42/audio/7/a5972ff3-e556-4b7e-8092-2280c3e5c983.webm';
  const file = new File([Uint8Array.of(1, 2, 3)], 'voice.webm', { type: 'audio/webm;codecs=opus' });
  api.defaults.adapter = async (config) => {
    assert.equal(config.headers.get('Authorization'), `Bearer ${access}`);
    if (config.url.endsWith('/uploads/documents')) {
      assert.equal(config.params.conversation_id, 42);
      assert.deepEqual([...config.data.keys()], ['document']);
      assert.deepEqual(await config.data.get('document').arrayBuffer(), await file.arrayBuffer());
      return success(config, { data: { attachment_url: link, attachment_name: file.name, attachment_mime_type: 'audio/webm', size: file.size } });
    }
    if (config.method === 'post') {
      const body = JSON.parse(config.data);
      assert.equal(body.message_type, 'file');
      assert.equal(body.attachment_url, link);
      return success(config, { data: { message_id: 12, attachment_url: link } });
    }
    assert.equal(config.url, link);
    return success(config, file);
  };
  const message = await chat.sendVoiceMessageApi(42, { file, duration: '0:01', clientMessageId: 'fixture-id' });
  assert.equal(await chat.fetchChatVoice(message.attachment_url), file);
  await assert.rejects(chat.fetchChatVoice('https://cdn.example.invalid/voice.webm'), /Invalid voice attachment URL/);
});
