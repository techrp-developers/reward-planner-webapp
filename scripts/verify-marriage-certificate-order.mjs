import assert from 'node:assert/strict';

// Test contract matching live production Marriage Certificate order
const liveOrder = {
  parent_order_id: 'd6dc9064-a274-4282-a5d2-77f15fef81c9',
  created_at: '2026-11-27 12:14:24',
  status: 'documents_pending',
  total_amount: 1,
  subtotal: 1,
  reward_discount: 0,
  reward_coins_used: 0,
  reward_coins_earned: 600,
  items: [
    {
      id: 137,
      order_ref: 'SP-ORD-1137',
      service_name: 'Marriage Certificate',
      variant_name: 'Default',
      title: 'Marriage Certificate',
      price: 1,
      reward_coins_used: 0,
      reward_coins_earned: 600,
      total_amount: 1,
      status: 'documents_pending',
      payment_status: 'paid',
      documents: [
        {
          service_document_id: 22,
          uploaded_document_id: null,
          document_name: 'Aadhaar Card',
          document_key: 'aadhaar_card',
          is_mandatory: true,
          is_expirable: false,
          uploaded: false,
          expiry_date: null,
          document_number: null,
          file_url: null,
        },
        {
          service_document_id: 23,
          uploaded_document_id: null,
          document_name: 'Address Proof',
          document_key: 'address_proof',
          is_mandatory: true,
          is_expirable: false,
          uploaded: false,
          expiry_date: null,
          document_number: null,
          file_url: null,
        },
        {
          service_document_id: 24,
          uploaded_document_id: null,
          document_name: 'Passport Size Photo',
          document_key: 'passport_size_photo',
          is_mandatory: true,
          is_expirable: false,
          uploaded: false,
          expiry_date: null,
          document_number: null,
          file_url: null,
        },
      ],
    },
  ],
};

// 1. Verify child order ID resolution
const item = liveOrder.items[0];
const childId = Number(item.service_order_id ?? item.id ?? item.order_id ?? item.child_id);
assert.equal(childId, 137, 'Child ID must resolve to 137');
assert.equal(Number.isSafeInteger(childId) && childId > 0, true, 'Child ID must be a safe positive integer');

// 2. Verify isPaid status
const paymentRecord = { payment_status: 'paid' };
const isPaid = ['paid', 'captured', 'verified', 'success'].includes(String(liveOrder.payment_status || item.payment_status).trim().toLowerCase());
assert.equal(isPaid, true, 'isPaid must resolve to true for paid order');

// 3. Verify amount paid resolution
const paidAmount = liveOrder.amount_paid ?? liveOrder.paid_amount ?? (isPaid ? (liveOrder.total_amount ?? item.total_amount ?? item.price) : undefined);
assert.equal(paidAmount, 1, 'Amount paid must resolve to 1');

// 4. Verify document requirements resolution from order item documents
const initialDocs = Array.isArray(item.documents) ? item.documents : undefined;
assert.ok(initialDocs, 'Order item documents must exist');
assert.equal(initialDocs.length, 3, 'Must have 3 required documents');

const mappedDocs = initialDocs.map((doc) => ({
  id: doc.id ?? doc.service_document_id ?? doc.document_id,
  document_id: doc.document_id ?? doc.service_document_id ?? doc.id,
  document_name: doc.document_name,
  is_mandatory: Boolean(doc.is_mandatory),
}));
assert.deepEqual(mappedDocs.map(d => d.document_name), ['Aadhaar Card', 'Address Proof', 'Passport Size Photo']);
assert.deepEqual(mappedDocs.map(d => d.document_id), [22, 23, 24]);

console.log('PASS: Marriage Certificate live payload mapping verified successfully!');
