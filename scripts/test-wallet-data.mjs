import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getExpiryInformation,
  getTotalEarnedPoints,
  parseWalletNumber,
} from '../src/modules/wallet/walletData.ts';

test('total earned remains unavailable when no supported field is returned', () => {
  assert.equal(getTotalEarnedPoints({ balance: 500 }), null);
  assert.equal(getTotalEarnedPoints(null), null);
});

test('total earned preserves a genuine zero and prefers the canonical field', () => {
  assert.equal(getTotalEarnedPoints({ total_earned_points: 0 }), 0);
  assert.equal(getTotalEarnedPoints({ total_earned_points: '75' }), 75);
});

test('numeric API strings parse without using balance or unsupported aliases', () => {
  assert.equal(parseWalletNumber('2,500'), null);
  assert.equal(parseWalletNumber('2500'), 2500);
  assert.equal(parseWalletNumber('  '), null);
  assert.equal(getTotalEarnedPoints({ balance: 500 }), null);
});

test('expiry information distinguishes explicit zero, valid expiry, and missing values', () => {
  assert.deepEqual(getExpiryInformation({ expiring_coins: 0, expiry_date: null }), { status: 'none' });
  assert.deepEqual(
    getExpiryInformation({ expiring_coins: '5', expiry_date: '2028-04-02 12:30:00' }),
    { status: 'expiring', coins: 5, expiryDate: '2028-04-02T12:30:00' },
  );
  assert.deepEqual(getExpiryInformation({ expiry_date: null }), { status: 'unavailable' });
  assert.deepEqual(getExpiryInformation({ expiring_coins: null, expiry_date: null }), { status: 'unavailable' });
  assert.deepEqual(
    getExpiryInformation({ expiring_coins: 5, expiry_date: null }),
    { status: 'unavailable' },
  );
  assert.deepEqual(
    getExpiryInformation({ expiring_coins: 5, expiry_date: 'not-a-date' }),
    { status: 'unavailable' },
  );
});
