import assert from 'node:assert/strict';
import test from 'node:test';
import { isWishlistedFlag, readWishlisted } from '../src/modules/ecommerce/utils/wishlistStatus.ts';

test('only explicit backend values mark an item as saved', () => {
  for (const value of [true, 1, '1', 'true', 'YES', ' y ']) assert.equal(isWishlistedFlag(value), true, String(value));
  for (const value of [false, 0, '0', 'false', 'no', '', null, undefined, 2, {}]) assert.equal(isWishlistedFlag(value), false, String(value));
});

test('the product flag takes precedence over the legacy field', () => {
  assert.equal(readWishlisted({ is_wishlisted: '0', is_wishlist: '1' }), false);
  assert.equal(readWishlisted({ is_wishlist: 1 }), true);
  assert.equal(readWishlisted(null), false);
});
