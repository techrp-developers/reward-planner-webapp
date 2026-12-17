import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Loads the real reader with the real product normalizer and API client modules (no requests made).
function sourceUrl(path, imports = {}) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8')
    .replaceAll('import.meta.env.', '({ VITE_API_URL: "http://fixture.invalid", BASE_URL: "/employee-login/" }).');
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}
const axios = import.meta.resolve('axios');
const endpoints = sourceUrl('../src/api/endpoints.ts');
const client = sourceUrl('../src/api/client.ts', { axios, './endpoints': endpoints, './authStorage': sourceUrl('../src/api/authStorage.ts') });
const normalize = sourceUrl('../src/modules/ecommerce/utils/normalizeProduct.ts', {
  '../../../api/client': client, './wishlistStatus': sourceUrl('../src/modules/ecommerce/utils/wishlistStatus.ts'),
});
const { readWishlistResponse, WishlistResponseError, wishlistKey } = await import(
  sourceUrl('../src/modules/ecommerce/wishlist/wishlistItems.ts', { '../utils/normalizeProduct': normalize }));

const sandal = { product_id: 1606, variant_id: 1855, product_name: "Women's Comfort Flat Sandals - Emrald Green-40", sale_price: 1599, mrp: '3000.00', stock: 100 };

test('reads the documented identity (product_id + variant_id) from flat rows and common envelopes', () => {
  for (const body of [[sandal], { success: true, data: [sandal] }, { data: { items: [sandal] } }, { products: [sandal] }, { success: true, data: { data: [sandal] } }]) {
    const [item] = readWishlistResponse(body);
    assert.equal(item.key, '1606:1855');
    assert.equal(item.productId, 1606);
    assert.equal(item.variantId, 1855);
    assert.equal(item.name, "Women's Comfort Flat Sandals - Emrald Green-40");
    assert.equal(item.price, 1599);
    assert.equal(item.originalPrice, 3000);
    assert.equal(item.stock, 100);
  }
});

test('a wishlist row id is never mistaken for the product id, and no default variant is assumed', () => {
  const [item] = readWishlistResponse([{ ...sandal, id: 77, wishlist_id: 77 }]);
  assert.equal(item.productId, 1606);
  const items = readWishlistResponse([sandal, { product_id: 2001, product_name: 'No variant', variants: [{ variant_id: 9 }] }]);
  assert.deepEqual(items.map((entry) => entry.key), ['1606:1855']);
});

test('the saved variant supplies its own price, stock and options', () => {
  const [item] = readWishlistResponse([{
    product_id: 3000, variant_id: '4002', product_name: 'Fixture Shoe', sale_price: 999,
    variants: [
      { variant_id: 4001, sale_price: 999, mrp: 1200, stock: 5, variant_attributes: { size: '40' } },
      { variant_id: 4002, sale_price: 1099, mrp: 1300, stock: 0, variant_attributes: { size: '42', color: ['Blue'] } },
    ],
  }]);
  assert.equal(item.key, '3000:4002');
  assert.equal(item.price, 1099);
  assert.equal(item.originalPrice, 1300);
  assert.equal(item.stock, 0);
  assert.equal(item.variantLabel, '42 · Blue');
});

test('an empty list is empty, but an unrecognised response is an error, never "empty"', () => {
  assert.deepEqual(readWishlistResponse([]), []);
  assert.deepEqual(readWishlistResponse({ success: true, data: [] }), []);
  for (const body of [{ success: true }, { data: { wishlist: [sandal] } }, 'ok', null, [{ unknown: true }]]) {
    assert.throws(() => readWishlistResponse(body), WishlistResponseError);
  }
});

test('duplicate rows collapse to one item', () => {
  assert.equal(readWishlistResponse([sandal, { ...sandal }]).length, 1);
  assert.equal(wishlistKey('1606', 1855), '1606:1855');
});
