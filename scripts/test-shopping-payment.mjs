import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

function sourceUrl(path, imports = {}) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}
const { readPayableAmount, isShoppingPaymentConfirmed } = await import(sourceUrl('../src/modules/ecommerce/shoppingPayment.ts', {
  '../../api/servicePaymentStatus': sourceUrl('../src/api/servicePaymentStatus.ts'),
}));

test('the payable amount comes only from the quote, never a fallback', () => {
  assert.equal(readPayableAmount({ payableAmount: 1632 }), 1632);
  assert.equal(readPayableAmount({ data: { summary: { payableAmount: '1497.07' } } }), 1497.07);
  assert.equal(readPayableAmount({ summary: { finalPayable: 0 } }), 0);
  assert.equal(readPayableAmount({ data: { payableAmount: 0 } }), 0);
  for (const response of [undefined, null, {}, { items: [], total: 0 }, { summary: {} }, { payableAmount: '' }, { payableAmount: 'n/a' },
    { payableAmount: -1 }, { payableAmount: Number.NaN }, { summary: { payableAmount: null, finalPayable: undefined } }]) {
    assert.equal(readPayableAmount(response), null, JSON.stringify(response));
  }
});

test('only an explicit paid status for this order confirms payment', () => {
  for (const response of [
    { success: true, data: { payment_status: 'paid' } }, { payment_status: 'captured' }, { success: true, data: { payment_status: 'verified', order_id: 701 } },
    { success: true, verified: true }, { data: { payment_status: 'paid', order_id: 'order_Rz123' } },
  ]) assert.equal(isShoppingPaymentConfirmed(response, 701), true, JSON.stringify(response));
  for (const response of [
    undefined, {}, { success: true }, { success: true, status: 'success' }, { success: true, data: { payment_status: 'pending' } },
    { success: false, data: { payment_status: 'paid' } }, { payment_status: 'failed' }, { data: { payment_status: 'paid', order_id: 999 } },
    { orderId: '702', payment_status: 'paid' }, { verified: false, payment_status: 'paid' },
  ]) assert.equal(isShoppingPaymentConfirmed(response, 701), false, JSON.stringify(response));
});
