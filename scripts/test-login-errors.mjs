import assert from 'node:assert/strict';
import test from 'node:test';
import { AxiosError } from 'axios';
import {
  getLoginErrorMessage,
  invalidCredentialsMessage,
  loginUnavailableMessage,
  LoginResponseError,
} from '../src/modules/auth/loginErrors.ts';

function httpError(status, data) {
  return new AxiosError('Fixture response', undefined, undefined, undefined, { status, data });
}

test('login shows the authentication denial returned by the API', () => {
  assert.equal(getLoginErrorMessage(httpError(401, {})), invalidCredentialsMessage);
  assert.equal(getLoginErrorMessage(httpError(403, { message: 'User inactive.' })), 'User inactive.');
  assert.equal(getLoginErrorMessage(new LoginResponseError('Account activation required.')), 'Account activation required.');
});

test('login separates request failures from credential denials', () => {
  assert.match(getLoginErrorMessage(new AxiosError('Network error', 'ERR_NETWORK')), /Could not reach/);
  assert.match(getLoginErrorMessage(new AxiosError('Timeout', 'ECONNABORTED')), /timed out/);
  assert.match(getLoginErrorMessage(httpError(429)), /Too many/);
  assert.equal(getLoginErrorMessage(httpError(503, { message: 'Internal details' })), loginUnavailableMessage);
  assert.equal(getLoginErrorMessage(httpError(404, '<html>')), loginUnavailableMessage);
});
