import assert from 'node:assert/strict';
import test from 'node:test';
import { readMobile } from '../src/utils/mobileNumber.ts';

test('real numbers are read in the common formats', () => {
  for (const value of ['9000000001', '+91 90000 00001', '919000000001', '09000000001', 9000000001]) assert.equal(readMobile(value), '9000000001', String(value));
  assert.equal(readMobile('9100000001'), '9100000001');
});

test('missing, malformed and sample numbers are refused', () => {
  for (const value of [undefined, null, '', 'null', '12345', '5000000001', '90000000012', '9876543210', '+91 98765 43210', '9999999999', '919999999999']) assert.equal(readMobile(value), '', String(value));
});
