import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkIdentifier,
  emailInvalidMessage,
  emailMissingAtMessage,
  emailMissingDomainMessage,
  emailSpacesMessage,
  emptyMessage,
  identifierKind,
  mobileDigitsOnlyMessage,
  mobileIncompleteMessage,
  mobilePrefixMessage,
  mobileTooLongMessage,
  mobileWithLettersMessage,
  sanitizeIdentifierInput,
} from '../src/modules/auth/loginIdentifier.ts';

// Run: node --experimental-strip-types --test scripts/test-login-identifier.mjs

test('a valid 10-digit Indian mobile number is accepted', () => {
  for (const number of ['9876543210', '8123456789', '7000000000', '6999999999']) {
    assert.deepEqual(checkIdentifier(number), { valid: true, kind: 'mobile', value: number });
  }
  assert.deepEqual(checkIdentifier('  9876543210 '), { valid: true, kind: 'mobile', value: '9876543210' });
});

test('9-digit and 11-digit mobile numbers are rejected', () => {
  assert.deepEqual(checkIdentifier('987654321'), { valid: false, kind: 'mobile', message: mobileIncompleteMessage(9), definite: false });
  assert.deepEqual(checkIdentifier('98765432101'), { valid: false, kind: 'mobile', message: mobileTooLongMessage, definite: true });
});

test('an invalid mobile prefix (0-5) is rejected straight away', () => {
  for (const number of ['0987654321', '1234567890', '5876543210', '5']) {
    const result = checkIdentifier(number);
    assert.equal(result.valid, false);
    assert.equal(result.message, mobilePrefixMessage);
    assert.equal(result.definite, true);
  }
});

test('a mobile number with letters or symbols is never accepted', () => {
  for (const value of ['98765abcde', '9876543210abc', '98765x43210']) {
    const result = checkIdentifier(value);
    assert.equal(result.valid, false, value);
    assert.equal(result.message, mobileWithLettersMessage, value);
  }
  for (const value of ['98765 43210', '98765-43210', '+919876543210']) {
    assert.equal(checkIdentifier(value).valid, false, value);
    assert.equal(checkIdentifier(value).message, mobileDigitsOnlyMessage, value);
  }
});

test('valid email addresses are accepted, trimmed, and not limited to 10 characters', () => {
  for (const email of ['a@b.co', 'first.last@company.com', 'first+tag@mail.example.co.in', '9876543210@company.com', 'priya_s-01@sub.domain.org']) {
    assert.deepEqual(checkIdentifier(email), { valid: true, kind: 'email', value: email });
  }
  assert.deepEqual(checkIdentifier('  name@company.com  '), { valid: true, kind: 'email', value: 'name@company.com' });
  const long = `${'a'.repeat(40)}@${'b'.repeat(40)}.com`;
  assert.equal(checkIdentifier(long).valid, true);
});

test('malformed emails are rejected with a specific message', () => {
  const cases = [
    ['namecompany.com', emailMissingAtMessage],
    ['name@', emailMissingDomainMessage],
    ['name@company', emailMissingDomainMessage],
    ['name @company.com', emailSpacesMessage],
    ['name@comp any.com', emailSpacesMessage],
    ['@company.com', emailInvalidMessage],
    ['name@@company.com', emailInvalidMessage],
    ['name@company..com', emailInvalidMessage],
    ['.name@company.com', emailInvalidMessage],
    ['name.@company.com', emailInvalidMessage],
    ['name@-company.com', emailInvalidMessage],
    ['name@company.c', emailInvalidMessage],
    ['name@company.123', emailInvalidMessage],
  ];
  for (const [value, message] of cases) {
    const result = checkIdentifier(value);
    assert.equal(result.valid, false, value);
    assert.equal(result.message, message, value);
  }
  assert.equal(checkIdentifier(`${'a'.repeat(250)}@b.com`).valid, false, 'over 254 characters');
});

test('empty input is invalid but not flagged as a definite mistake', () => {
  assert.deepEqual(checkIdentifier('   '), { valid: false, kind: 'empty', message: emptyMessage, definite: false });
});

test('the field type is decided without blocking email typing', () => {
  assert.equal(identifierKind(''), 'empty');
  assert.equal(identifierKind('98765'), 'mobile');
  assert.equal(identifierKind('98765a'), 'email');
  assert.equal(identifierKind('n'), 'email');
  assert.equal(identifierKind('9876543210@'), 'email');
});

test('typing: mobile input keeps digits only and stops at 10 digits', () => {
  assert.deepEqual(sanitizeIdentifierInput('98765', '9876', false), { value: '98765', notice: '' });
  assert.deepEqual(sanitizeIdentifierInput('98765 ', '98765', false), { value: '98765', notice: mobileDigitsOnlyMessage });
  assert.deepEqual(sanitizeIdentifierInput('98765-', '98765', false), { value: '98765', notice: mobileDigitsOnlyMessage });
  assert.deepEqual(sanitizeIdentifierInput('+', '', false), { value: '', notice: mobileDigitsOnlyMessage });
  assert.deepEqual(sanitizeIdentifierInput('98765432101', '9876543210', false), { value: '9876543210', notice: mobileTooLongMessage });
  assert.deepEqual(sanitizeIdentifierInput(' ', '', false), { value: '', notice: '' });
});

test('typing: email input is kept exactly as typed, including after leading digits', () => {
  for (const [next, previous] of [['n', ''], ['98765a', '98765'], ['name@company.com', 'name@company.co'], ['a.b_c+d@x.io', 'a.b_c+d@x.i']]) {
    assert.deepEqual(sanitizeIdentifierInput(next, previous, false), { value: next, notice: '' });
  }
  assert.equal(sanitizeIdentifierInput('a'.repeat(255), 'a'.repeat(254), false).value, 'a'.repeat(254));
});

test('pasting: formatted numbers are cleaned, over-long numbers refused, emails untouched', () => {
  assert.deepEqual(sanitizeIdentifierInput('+91 98765 43210', '', true), { value: '9876543210', notice: '' });
  assert.deepEqual(sanitizeIdentifierInput('(987) 654-3210', '', true), { value: '9876543210', notice: '' });
  assert.deepEqual(sanitizeIdentifierInput('9876543210', '', true), { value: '9876543210', notice: '' });
  assert.deepEqual(sanitizeIdentifierInput('98765432101', '', true), { value: '', notice: mobileTooLongMessage });
  assert.deepEqual(sanitizeIdentifierInput('09876543210', '', true), { value: '', notice: mobileTooLongMessage });
  assert.deepEqual(sanitizeIdentifierInput('  name@company.com ', '', true), { value: '  name@company.com ', notice: '' });
  assert.deepEqual(sanitizeIdentifierInput('9876543210abc', '', true), { value: '9876543210abc', notice: '' });
  assert.equal(checkIdentifier('9876543210abc').valid, false, 'pasted number + letters is kept visible but rejected');
});
