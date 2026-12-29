import assert from 'node:assert/strict';
import test from 'node:test';
import { describeLabsError, formatWait, readLaunchUrl, readRetryAfter } from '../src/modules/labs/labsLaunch.ts';

test('only plain https launch links are accepted', () => {
  assert.equal(readLaunchUrl({ launchUrl: 'https://widget.example.test/launch/FAKE' }), 'https://widget.example.test/launch/FAKE');
  for (const launchUrl of ['http://widget.example.test/x', 'javascript:alert(1)', 'data:text/html,x', '//widget.example.test/x', '/launch/x', 'https://user:pw@widget.example.test/', '', null, 5, undefined]) {
    assert.equal(readLaunchUrl({ launchUrl }), null, String(launchUrl));
  }
  for (const body of [null, undefined, '', '<html>', {}]) assert.equal(readLaunchUrl(body), null);
});

test('Retry-After accepts seconds and dates', () => {
  const now = Date.parse('2026-12-29T10:00:00Z');
  assert.equal(readRetryAfter('42', now), 42);
  assert.equal(readRetryAfter('0', now), 1);
  assert.equal(readRetryAfter('Tue, 29 Dec 2026 10:01:30 GMT', now), 90);
  assert.equal(readRetryAfter('Tue, 29 Dec 2026 09:00:00 GMT', now), 1);
  for (const value of [undefined, null, '', 'soon', '-5']) assert.equal(readRetryAfter(value, now), null, String(value));
  assert.equal(formatWait(45), '45s');
  assert.equal(formatWait(300), '5 min');
});

test('rate limits wait for Retry-After, or 60 seconds without it', () => {
  assert.equal(describeLabsError({ status: 429, code: 'LABSTACK_RATE_LIMITED', retryAfter: '12' }).wait, 12);
  assert.equal(describeLabsError({ status: 429 }).wait, 60);
});

test('every error in the guide has its own handling and never echoes the server', () => {
  const cases = [
    [401, undefined, /session has expired/, { signIn: true, retry: false }],
    [401, 'UNAUTHORIZED', /session has expired/, { signIn: true, retry: false }],
    [403, 'USER_INACTIVE', /inactive.*HR/, { retry: false }],
    [403, 'FORBIDDEN_MEMBER_UNIQUE_ID', /your own account/, { retry: false }],
    [400, 'MEMBER_DETAILS_INCOMPLETE', /name and mobile number/, { profile: true, retry: true }],
    [400, 'LABSTACK_BAD_REQUEST', /this profile/, { retry: true }],
    [400, 'INVALID_ADDRESS_ID', /address/, { profile: true }],
    [404, 'ADDRESS_NOT_FOUND', /address/, { profile: true }],
    [404, 'USER_NOT_FOUND', /find your profile/, { retry: false }],
    [400, 'INVALID_MOBILE', /mobile number/, { profile: true }],
    [400, 'INVALID_DATE', /date of birth/, { profile: true }],
    [400, 'INVALID_EMAIL', /email/, { profile: true }],
    [400, 'INVALID_GENDER', /gender/, { profile: true }],
    [400, 'INVALID_DEPENDENTS', /family member/, {}],
    [400, 'INVALID_POLICIES', /policy/, {}],
    [404, 'LABSTACK_NOT_FOUND', /unavailable/, { retry: true }],
    [502, 'LABSTACK_INVALID_RESPONSE', /unavailable/, { retry: true }],
    [502, 'LABSTACK_AUTH_FAILED', /unavailable/, { retry: true }],
    [502, 'LABSTACK_CONFIG_FORBIDDEN', /unavailable/, { retry: true }],
    [503, 'LABSTACK_UNREACHABLE', /unavailable/, { retry: true }],
    [503, 'LABSTACK_UPSTREAM_ERROR', /unavailable/, { retry: true }],
    [504, 'LABSTACK_TIMEOUT', /too long/, { retry: true }],
    [503, 'LABSTACK_NOT_CONFIGURED', /coming soon/, { comingSoon: true, retry: false }],
    [500, 'LABSTACK_CONFIG_INVALID', /unavailable/, { retry: true }],
    [503, 'DATABASE_UNAVAILABLE', /temporarily unavailable/, { retry: true }],
    [500, 'INTERNAL_ERROR', /Something went wrong/, { retry: true }],
    [500, undefined, /Something went wrong/, { retry: true }],
    ...['CONFLICTING_MEMBER_FIELDS', 'INVALID_MEMBER_UNIQUE_IDS', 'INVALID_MEMBER_USER_ID', 'INVALID_CONFIG_ID', 'INVALID_FLAGS', 'INVALID_EXPIRES_IN_SECONDS']
      .map((code) => [400, code, /Something went wrong/, { retry: true }]),
  ];
  for (const [status, code, message, flags] of cases) {
    const failure = describeLabsError({ status, code });
    assert.match(failure.message, message, `${status} ${code}`);
    for (const [flag, value] of Object.entries(flags)) assert.equal(Boolean(failure[flag]), value, `${status} ${code} ${flag}`);
  }
  assert.match(describeLabsError({ status: 503, maintenance: true }).message, /maintenance/);
  assert.match(describeLabsError({ status: 400, code: 'MEMBER_DETAILS_INCOMPLETE', missingFields: ['mobile'] }).message, /^Your mobile number must/);
  assert.match(describeLabsError({ offline: true }).message, /offline/);
  assert.match(describeLabsError({ timedOut: true }).message, /too long/);
  assert.match(describeLabsError({}).message, /connect/);
});
