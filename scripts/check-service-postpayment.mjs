import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.SERVICES_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const apiRoot = 'https://rewardplanners.com/api/crm/v1';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const pan = { service_order_id: 61, service_id: 1, service_name: 'PAN Service', variant_name: 'Standard PAN', price: '150.50', status: 'in_progress' };
const tax = { service_order_id: 62, service_id: 7, service_name: 'Tax Service', variant_name: 'Standard Tax', price: '200.00', status: 'completed' };
const fresh = { parent_order_id: 'ORDER-123', order_number: 'REF-123', total_amount: '150.50', amount_paid: '150.50', status: 'processing', items: [pan] };
const multi = { parent_order_id: 'ORDER-MULTI', total_amount: '350.50', amount_paid: '350.50', status: 'processing', items: [pan, tax] };
const status = new Map([['ORDER-123', 'paid'], ['ORDER-MULTI', 'paid'], ['ORDER-PENDING', 'pending'], ['ORDER-FAILED', 'failed'], ['ORDER-CANCELLED', 'cancelled']]);
status.set('ORDER-RESUME', 'pending');
status.set('ORDER-RACE', 'pending');
status.set('MARRIAGE-FIXTURE', 'paid');
const marriage = {
  parent_order_id: 'MARRIAGE-FIXTURE', total_amount: 1, payment_status: 'paid', status: 'pending_payment',
  created_at: '2026-11-27T10:00:00+05:30', item_total: 1, delivery_fee: 0, reward_discount: 0, payment_method: 'online', redeem_coins: 0,
  address: { address1: 'Fixture Street', city: 'Test City' },
  items: [{ service_order_id: 137, service_id: 8, variant_id: 22, service_name: 'Marriage Certificate',
    variant_name: 'Default', price: 1, order_ref: 'SP-ORD-1137', status: 'pending_payment', documents_submitted: 1 }],
};
const marriageRequirements = [
  { id: 22, document_name: 'Aadhaar Card', is_mandatory: 1 },
  { id: 23, document_name: 'Address Proof', is_mandatory: 1 },
  { id: 24, document_name: 'Passport Size Photo', is_mandatory: 1 },
];
const liveOrderFixture = {
  status: 'pending_payment',
  total_amount: 1,
  items: [{
    id: 137,
    order_ref: 'SP-ORD-1137',
    status: 'documents_uploaded',
    payment_status: 'paid',
    documents: marriageRequirements.map(({ id }) => ({ service_document_id: id, uploaded: true })),
    timeline: [
      { status: 'Order Confirmed', completed: true },
      { status: 'Documents Submitted', completed: true },
      { status: 'In Progress', completed: false },
      { status: 'Completed', completed: false },
    ],
  }],
};
const documentScenarios = [
  { parent: 'SUBMISSION-FROM-DOCUMENTS', child: 138, submitted: true, source: 'documents' },
  { parent: 'SUBMISSION-FROM-ORDER', child: 139, submitted: true, source: 'order' },
  { parent: 'UPLOAD-ONLY', child: 140, submitted: false },
];
const uploads = new Map([[62, [{ id: 19, document_id: 8, file_name: 'test-tax.pdf', status: 'approved', remarks: 'Reviewed by test staff', file_url: 'https://files.example.test/test-tax.pdf' }]]]);
const documentLists = new Map([[61, [{ id: 2, document_name: 'Identity proof', is_mandatory: 1 }]], [62, [{ id: 8, document_name: 'Tax statement', is_mandatory: 1 }]]]);
documentLists.get(62).push({ id: 9, document_name: 'Tax attachment', is_mandatory: 1 });
documentLists.set(137, marriageRequirements);
uploads.set(137, marriageRequirements.map((doc) => ({ document_id: doc.id, file_name: `synthetic-${doc.id}.pdf`, status: 'submitted' })));
const calls = [];
let rejectUpload = true;
let rejectSubmission = true;
let refreshAllowed = true;
let verifyStatus = { success: true, payment_status: 'paid' };
let verificationTimesOut = false;
let checkoutPricingFixture;

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
    if (!sessionStorage.getItem('rp_access_token')) sessionStorage.setItem('rp_access_token', 'services-expired-test');
    if (!sessionStorage.getItem('rp_refresh_token')) sessionStorage.setItem('rp_refresh_token', 'services-refresh-test');
    window.__razorpay = [];
    window.Razorpay = class {
      constructor(options) { window.__razorpay.push({ options }); }
      on(event, handler) { window.__razorpay.at(-1)[event] = handler; }
      open() {}
    };
  });
  // Every upstream request is intercepted. No write can reach the payment or Services backend.
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const localAsset = url.origin === new URL(origin).origin && request.method() === 'GET' &&
      !/^\/(?:api|v1)(?:\/|$)/.test(url.pathname);
    return localAsset ? route.continue() : route.abort();
  });
  await context.route(`${apiRoot}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    const id = path.split('/').at(-1);
    const method = request.method();
    const authorization = request.headers().authorization;
    calls.push({ path, method, authorization });
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    const reject = (code, message) => route.fulfill({ status: code, json: { success: false, message } });
    if (path === '/auth/refresh') {
      assert.equal(method, 'POST');
      assert.deepEqual(request.postDataJSON(), { refreshToken: 'services-refresh-test' });
      return refreshAllowed ? ok({ accessToken: 'services-fresh-test' }) : reject(401, 'Refresh rejected');
    }
    if (authorization === 'Bearer services-expired-test') return reject(401, 'Invalid or expired token');
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Service Tester', email: 'service@example.test' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path.endsWith('/addresses')) return ok([{ id: 41, contact_name: 'Service Tester', address1: 'Test Road', city: 'Mumbai', zipcode: '400001', is_default: 1 }]);
    if (checkoutPricingFixture && path.startsWith('/service-checkout/') && path.endsWith('-preview')) {
      return ok({ items: [pan], summary: checkoutPricingFixture.summary });
    }
    if (checkoutPricingFixture && method === 'POST' && /^\/service-checkout\/(buy-now|buy-now-bundle|cart)$/.test(path)) {
      return ok({ parent_order_id: 'ORDER-123', ...checkoutPricingFixture.order });
    }
    if (path.endsWith('/buy-now-preview')) return ok({ items: [{ service_id: 1, service_name: 'PAN Service', variant_name: 'Standard PAN', price: 150.50 }], summary: { subtotal: 150.50, final_payable_amount: 150.50 } });
    if (path.endsWith('/checkout-preview')) return ok({ items: [pan, tax], summary: { subtotal: 350.50, final_payable_amount: 350.50 } });
    if (path.endsWith('/service-checkout/buy-now')) return ok({ parent_order_id: 'ORDER-123' });
    if (path.endsWith('/service-checkout/cart')) return ok({ parent_order_id: 'ORDER-MULTI' });
    if (path.endsWith('/service-orders/create-order')) {
      const { parent_order_id: parent } = request.postDataJSON();
      assert.ok(['ORDER-123', 'ORDER-MULTI', 'ORDER-RESUME', 'ORDER-RACE'].includes(parent));
      if (checkoutPricingFixture) return ok({ key: 'test-key', order_id: 'provider-id', amount: checkoutPricingFixture.providerAmount, currency: checkoutPricingFixture.currency || 'INR' });
      if (parent === 'ORDER-RACE') status.set(parent, 'paid');
      if (parent !== 'ORDER-123') return ok({ key: 'test-key', order_id: `provider-${parent}`, amount: parent === 'ORDER-MULTI' ? 35050 : 1200, currency: 'INR', parent_order_id: parent });
      return ok({ key: 'test-key', order_id: 'provider-id', amount: 15050, currency: 'INR' });
    }
    if (path.endsWith('/verify-payment')) {
      if (verificationTimesOut || request.postDataJSON().razorpay_order_id === 'provider-ORDER-MULTI') {
        return route.abort('timedout');
      }
      if (request.postDataJSON().razorpay_order_id === 'provider-ORDER-RESUME') {
        assert.equal(request.postDataJSON().razorpay_signature, 'test-signature');
        status.set('ORDER-RESUME', 'paid');
        return ok({ payment_status: 'paid' });
      }
      return route.fulfill({ json: verifyStatus });
    }
    if (path.includes('/payment-status/')) {
      if (id === 'LIVE-TIMELINE' || id === 'MULTI-TIMELINE') return ok({ payment_status: 'pending' });
      const scenario = documentScenarios.find((item) => item.parent === id);
      if (scenario) {
        return ok({ payment_status: 'paid', amount_paid: ' ', ...(scenario.source === 'documents' && { paid_amount: '1.00' }) });
      }
      return ok({ payment_status: status.get(id), ...(id === marriage.parent_order_id && { amount_paid: 1 }) });
    }
    if (path.endsWith('/service-orders/my-orders')) return ok({ orders: [fresh, multi].map((order) => ({ ...order, payment_status: 'paid' })) });
    if (path.includes('/order-details/')) {
      if (id === 'ORDER-PRIVATE') return reject(403, 'Not permitted');
      if (id === fresh.parent_order_id && checkoutPricingFixture) return ok({ parent_order_id: id, ...checkoutPricingFixture.details });
      if (id === fresh.parent_order_id) return ok(fresh);
      if (id === multi.parent_order_id) return ok(multi);
      if (id === marriage.parent_order_id) return ok(marriage);
      if (id === 'LIVE-TIMELINE') return route.fulfill({ json: { data: liveOrderFixture } });
      if (id === 'MULTI-TIMELINE') {
        const [child] = liveOrderFixture.items;
        return ok({
          ...liveOrderFixture, timeline: child.timeline,
          items: [
            { ...child, id: 141, service_id: 8, service_name: 'First service' },
            {
              ...child, id: 142, order_ref: 'SECOND-SERVICE', service_name: 'Second service',
              documents: marriageRequirements.map((doc) => ({ ...doc, uploaded: true })),
              timeline: child.timeline.map((event) => ({
                ...event, completed: ['Order Confirmed', 'In Progress'].includes(event.status),
              })),
            },
          ],
        });
      }
      const scenario = documentScenarios.find((item) => item.parent === id);
      if (scenario) {
        const { documents_submitted, ...item } = marriage.items[0];
        const order = {
          ...marriage, parent_order_id: id, status: 'documents_uploaded',
          items: [{ ...item, service_order_id: scenario.child, status: 'documents_uploaded' }],
        };
        const metadata = scenario.source === 'order' ? { documents_submitted_at: '2026-11-27T10:00:00+05:30', paid_amount: 0 } : {};
        return ok({ order, ...metadata });
      }
      return ok({ parent_order_id: id, items: [] });
    }
    if (path.includes('/required-documents/')) {
      if (id === '61') return reject(404, 'Route not found');
      if (['137', '141', '142'].includes(id)) return reject(404, 'CRM route not found');
      if (documentScenarios.some((item) => item.child === Number(id))) return ok(marriageRequirements);
      return ok(documentLists.get(Number(id)) ?? []);
    }
    if (path === '/service-document/find/1') return ok(documentLists.get(61));
    if (path === '/service-document/find/8') return ok(marriageRequirements);
    if (path.includes('/service-order-documents/documents/')) {
      const scenario = documentScenarios.find((item) => item.child === Number(id));
      if (scenario) {
        const documents = marriageRequirements.map((doc) => ({ document_id: doc.id, status: 'uploaded' }));
        if (scenario.source === 'documents') {
          documents[0] = { ...documents[0], status: 'pending_review', remarks: 'Synthetic review note' };
          return route.fulfill({ json: { success: true, documents_submitted: true, data: { uploaded_documents: documents } } });
        }
        return ok({ status: 'documents_uploaded', uploaded_documents: documents });
      }
      if (id === '137' || id === '142') {
        return ok({ uploaded_documents: marriageRequirements.map((doc) => ({
          service_document_id: doc.id, document_name: doc.document_name, status: 'uploaded',
        })) });
      }
      return ok({ uploaded_documents: uploads.get(Number(id)) ?? [] });
    }
    if (path.includes('/upload-document/')) {
      assert.equal(id, '61');
      assert.equal(method, 'POST');
      assert.match(request.headers()['content-type'], /multipart\/form-data; boundary=/);
      assert.match(request.postData(), /name="document_id"\r\n\r\n2\r\n/);
      assert.match(request.postData(), /name="file"; filename="test-identity.pdf"/);
      if (rejectUpload) return reject(422, 'Test upload rejected');
      uploads.set(61, [{ id: 20, document_id: 2, file_name: 'test-identity.pdf', status: 'pending_review' }]);
      return ok({});
    }
    if (path.includes('/submit-documents/')) {
      assert.equal(method, 'POST');
      assert.equal(id, '61');
      if (rejectSubmission) return reject(422, 'Test submission rejected');
      uploads.get(61)[0].status = 'submitted';
      return route.fulfill({ json: { success: true, message: 'Documents received for review' } });
    }
    if (path.endsWith('/issue-types')) return route.fulfill({ json: { success: true, reasons: [{ issue_id: 3, issue_text: 'Status not updated' }] } });
    if (path.endsWith('/cancellation-reasons')) return route.fulfill({ json: { success: true, reasons: [{ reason_id: 8, reason_text: 'Other' }] } });
    if (path.endsWith('/order-help')) {
      assert.equal(method, 'POST');
      assert.match(request.postData(), /name="service_order_id"\r\n\r\n61\r\n/);
      assert.match(request.postData(), /name="issue_id"\r\n\r\n3\r\n/);
      return route.fulfill({ json: { success: true, message: 'Support request recorded' } });
    }
    if (path.endsWith('/cancel-order-request')) {
      assert.equal(method, 'POST');
      assert.deepEqual(request.postDataJSON(), { service_order_id: 61, reason_id: 8 });
      return route.fulfill({ json: { success: true, message: 'Cancellation request recorded' } });
    }
    if (method !== 'GET') return reject(501, 'Unexpected write blocked by test');
    return ok([]);
  });

  const page = await context.newPage();
  const go = async (path) => {
    await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
    const closeNote = page.getByTitle('Close Note', { exact: true });
    if (await closeNote.isVisible()) await closeNote.first().click();
  };
  const confirmed = page.getByRole('heading', { name: 'Service Order Confirmed', exact: true });
  const count = (suffix) => calls.filter(({ path }) => path.endsWith(suffix)).length;
  const pay = page.getByRole('button', { name: /via Razorpay/ });
  const checkout = '/services/checkout?mode=buy_now&serviceId=1&variantId=101';
  const paymentDialog = page.getByRole('dialog', { name: 'Payment Successful!' });
  const orderHistory = page.getByRole('heading', { name: 'Service Orders', exact: true });
  const newOrderCard = page.getByRole('article').filter({ hasText: 'New order' });
  await go('/orders');
  await page.getByRole('heading', { name: 'One place for every order' }).waitFor();
  await go(checkout);
  await pay.waitFor();
  assert.equal(count('/auth/refresh'), 1);
  assert.ok(calls.some(({ authorization }) => authorization === 'Bearer services-fresh-test'));
  await pay.evaluate((button) => { button.click(); button.click(); });
  await page.waitForFunction(() => window.__razorpay.length === 1);
  assert.equal(await paymentDialog.count(), 0);
  await page.evaluate(async () => {
    window.__razorpay[0]['payment.failed']({ error: { description: 'Retry within the provider' } });
    const { handler } = window.__razorpay[0].options;
    const data = { razorpay_order_id: 'provider-id', razorpay_payment_id: 'test-payment', razorpay_signature: 'test-signature' };
    await Promise.all([handler(data), handler(data)]);
    await handler(data);
  });
  await paymentDialog.waitFor();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await paymentDialog.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await paymentDialog.getByText('Your service order has been placed. You can now upload the required documents and track its progress.', { exact: true }).waitFor();
  assert.match(page.url(), /\/services\/checkout\?/);
  const viewServiceOrder = paymentDialog.getByRole('button', { name: 'View Service Order' });
  assert.equal(await viewServiceOrder.evaluate((button) => button === document.activeElement), true);
  await viewServiceOrder.click();
  await orderHistory.waitFor();
  assert.match(page.url(), /\/services\/orders$/);
  await newOrderCard.getByText('REF-123', { exact: true }).waitFor();
  assert.equal(count('/service-checkout/buy-now'), 1);
  assert.equal(count('/verify-payment'), 1);
  const recentFallback = page.getByRole('region', { name: 'Recently placed service order' });
  assert.equal(await recentFallback.count(), 0);
  assert.equal(await newOrderCard.count(), 1);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('searchbox', { name: 'Search service orders' }).fill('no-such-order');
  await recentFallback.getByRole('link', { name: 'View order' }).waitFor();
  assert.equal(await recentFallback.getByRole('link', { name: 'View order' }).getAttribute('href'), '/employee-login/services/orders/ORDER-123');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await newOrderCard.getByText('REF-123', { exact: true }).waitFor();
  assert.equal(await recentFallback.count(), 0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await newOrderCard.getByText('REF-123', { exact: true }).waitFor();
  // A verified order that history has not returned yet gets a link, never an invented card.
  await page.evaluate(() => history.replaceState({ ...history.state, usr: { recentServiceOrderId: 'ORDER-LAGGING' } }, ''));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await recentFallback.getByRole('link', { name: 'View order' }).waitFor();
  assert.equal(await recentFallback.getByRole('link', { name: 'View order' }).getAttribute('href'), '/employee-login/services/orders/ORDER-LAGGING');
  assert.equal(await newOrderCard.count(), 0);
  assert.equal(await page.getByRole('article').count(), 2);
  await page.evaluate(() => history.replaceState({ ...history.state, usr: { recentServiceOrderId: 'ORDER-123' } }, ''));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await newOrderCard.getByText('REF-123', { exact: true }).waitFor();
  await page.goBack({ waitUntil: 'commit' });
  await page.getByRole('heading', { name: 'One place for every order' }).waitFor();
  await page.goForward({ waitUntil: 'commit' });
  await newOrderCard.getByRole('link', { name: 'View order' }).click();
  await confirmed.waitFor();
  assert.match(page.url(), /\/services\/orders\/ORDER-123$/);
  await page.getByRole('heading', { name: 'Required documents' }).waitFor();
  await page.getByRole('button', { name: 'Upload', exact: true }).waitFor();
  await page.getByText('₹150.50', { exact: true }).first().waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await confirmed.waitFor();
  await page.getByText('Standard PAN', { exact: true }).waitFor();
  console.log('PASS verified handoff, backend amount, owner refresh, duplicate payment callback and shared refresh interceptor');

  await go('/services/checkout?mode=cart');
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 1);
  const multiVerificationCount = count('/verify-payment');
  await page.evaluate(async () => {
    const { handler } = window.__razorpay[0].options;
    const data = { razorpay_order_id: 'provider-ORDER-MULTI', razorpay_payment_id: 'cart-payment', razorpay_signature: 'test-signature' };
    await Promise.all([handler(data), handler(data)]);
  });
  await paymentDialog.waitFor();
  assert.equal(count('/verify-payment'), multiVerificationCount + 1);
  assert.equal(count('/service-checkout/cart'), 1);
  await orderHistory.waitFor();
  await newOrderCard.getByText('2 services', { exact: true }).waitFor();
  await newOrderCard.getByRole('link', { name: 'View order' }).click();
  await confirmed.waitFor();
  assert.match(page.url(), /\/services\/orders\/ORDER-MULTI$/);
  console.log('PASS automatic redirect after cart payment verification timeout and confirmed parent status');
  const panPanel = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'PAN Service' }) });
  const taxPanel = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Tax Service' }) });
  await panPanel.getByText('No upload on record').waitFor();
  await panPanel.getByText('0 of 1 mandatory documents uploaded').waitFor();
  const submitDocs = panPanel.getByRole('button', { name: 'Submit documents for review' });
  assert.ok(await submitDocs.isDisabled());
  await panPanel.getByRole('heading', { name: 'Service tracking' }).waitFor();
  await panPanel.getByRole('list', { name: 'Service progress' }).locator('[aria-current="step"]').getByText('In Progress').waitFor();
  await taxPanel.getByText('test-tax.pdf').waitFor();
  await taxPanel.getByText('approved', { exact: true }).waitFor();
  await taxPanel.getByText('1 of 2 mandatory documents uploaded').waitFor();
  await taxPanel.getByText('completed', { exact: true }).waitFor();
  await panPanel.getByText('in progress', { exact: true }).waitFor();
  await taxPanel.getByText('Reviewed by test staff').waitFor();
  assert.equal(await taxPanel.getByRole('link', { name: 'Open uploaded document' }).getAttribute('href'), 'https://files.example.test/test-tax.pdf');
  await panPanel.getByLabel('Choose Identity proof').setInputFiles({ name: 'test-identity.pdf', mimeType: 'application/pdf', buffer: Buffer.from('isolated fixture file') });
  await panPanel.getByRole('link', { name: 'Preview selected file' }).waitFor();
  await panPanel.getByRole('button', { name: 'Upload', exact: true }).click();
  await panPanel.getByText('Test upload rejected').waitFor();
  assert.equal(await panPanel.getByText('Upload on record', { exact: true }).count(), 0);
  rejectUpload = false;
  await panPanel.getByRole('button', { name: 'Upload', exact: true }).click();
  await panPanel.getByText('pending review', { exact: true }).waitFor();
  await panPanel.getByText('1 of 1 mandatory documents uploaded').waitFor();
  await submitDocs.click();
  await panPanel.getByText('Test submission rejected').waitFor();
  const submittedDialog = page.getByRole('dialog', { name: 'Documents Submitted Successfully' });
  assert.equal(await submittedDialog.count(), 0);
  rejectSubmission = false;
  const readsBeforeSubmit = count('/order-details/ORDER-MULTI');
  await submitDocs.evaluate((button) => { button.click(); button.click(); });
  await submittedDialog.waitFor();
  await submittedDialog.getByRole('button', { name: 'View Service Order' }).click();
  await submittedDialog.waitFor({ state: 'hidden' });
  assert.match(page.url(), /\/services\/orders\/ORDER-MULTI$/);
  await panPanel.getByText('submitted', { exact: true }).waitFor();
  await panPanel.getByText('Documents received for review', { exact: true }).waitFor();
  assert.equal(count('/submit-documents/61'), 2);
  assert.ok(count('/order-details/ORDER-MULTI') > readsBeforeSubmit);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await panPanel.getByText('test-identity.pdf').waitFor();
  await panPanel.getByText('Documents submitted for review.', { exact: true }).waitFor();
  assert.equal(await submitDocs.count(), 0);
  assert.equal(await submittedDialog.count(), 0);
  await taxPanel.getByText('test-tax.pdf').waitFor();
  assert.equal(count('/upload-document/62'), 0);
  await panPanel.getByRole('button', { name: 'Get order help' }).click();
  await panPanel.getByLabel('Issue', { exact: true }).selectOption('3');
  await panPanel.getByRole('button', { name: 'Send request', exact: true }).click();
  await panPanel.getByText('Support request recorded').waitFor();
  await panPanel.getByRole('button', { name: 'Request cancellation', exact: true }).click();
  await panPanel.getByLabel('Cancellation reason').selectOption('8');
  await panPanel.getByRole('button', { name: 'Send request', exact: true }).click();
  await panPanel.getByText('Cancellation request recorded').waitFor();
  assert.equal(await panPanel.getByRole('button', { name: 'Request cancellation', exact: true }).count(), 0);
  console.log('PASS multi-service requirements, uploaded statuses, failed upload and retry, submission and reload');

  const payNow = page.getByRole('button', { name: 'Pay Now', exact: true });
  const paymentCreates = count('/service-orders/create-order');
  await go('/services/orders/MARRIAGE-FIXTURE');
  await confirmed.waitFor();
  await page.getByText('3 of 3 mandatory documents uploaded').waitFor();
  const documentsOverview = page.getByRole('region', { name: 'Documents overview' });
  await documentsOverview.getByText('3 of 3 documents uploaded').waitFor();
  await documentsOverview.getByText('Complete', { exact: true }).waitFor();
  assert.equal(await documentsOverview.getByRole('link', { name: 'View documents' }).getAttribute('href'), '#service-documents-137');
  await page.getByRole('region', { name: 'Order progress' }).getByText(/0 of 1/).waitFor();
  await page.getByRole('list', { name: 'Service progress' }).getByText(/Documents Submitted confirmed/i).waitFor();
  await page.getByText('Documents submitted for review.', { exact: true }).waitFor();
  await page.getByText('Awaiting a processing update', { exact: true }).first().waitFor();
  await page.getByRole('heading', { name: 'Delivery details' }).waitFor();
  const paymentSummary = page.getByRole('region', { name: 'Payment summary' });
  await paymentSummary.getByText('Order total', { exact: true }).locator('..').getByText('₹1.00', { exact: true }).waitFor();
  await paymentSummary.getByText('₹0.00', { exact: true }).nth(1).waitFor();
  await paymentSummary.getByText('Online', { exact: true }).waitFor();
  assert.equal(await paymentSummary.getByText('Amount paid', { exact: true }).count(), 0);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.equal(await payNow.count(), 0);
  assert.equal(await submittedDialog.count(), 0);
  assert.equal(count('/service-orders/create-order'), paymentCreates);
  const requestOffset = calls.length;
  for (const scenario of documentScenarios) {
    await go(`/services/orders/${scenario.parent}`);
    await page.getByText('3 of 3 mandatory documents uploaded').waitFor();
    const progress = page.getByRole('list', { name: 'Service progress' });
    const submit = page.getByRole('button', { name: 'Submit documents for review', exact: true });
    if (scenario.submitted) {
      await page.getByText('Documents submitted for review.', { exact: true }).waitFor();
      await progress.getByText(/Documents Submitted confirmed/i).waitFor();
      assert.equal(await submit.count(), 0);
    } else {
      await progress.getByText(/Documents Submitted no update recorded/i).waitFor();
      await submit.waitFor();
      assert.equal(await submit.isEnabled(), true);
    }
    await progress.getByText(/In Progress no update recorded/i).waitFor();
    if (scenario.source === 'documents') {
      await page.getByText('pending review', { exact: true }).waitFor();
      await page.getByText('Synthetic review note', { exact: true }).waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await progress.getByText(/Documents Submitted confirmed/i).waitFor();
      assert.equal(await submit.count(), 0);
    }
    assert.equal(await paymentSummary.getByText('Amount paid', { exact: true }).count(), 0);
    assert.equal(await submittedDialog.count(), 0);
  }
  assert.ok(calls.slice(requestOffset).every(({ method }) => method === 'GET'));
  console.log('PASS submission envelope metadata, uploaded-only state, reload and review details');
  const timelineOffset = calls.length;
  const submitDocuments = page.getByRole('button', { name: 'Submit documents for review', exact: true });
  const liveProgress = page.getByRole('list', { name: 'Service progress' });
  await go('/services/orders/LIVE-TIMELINE');
  for (const reload of [false, true]) {
    if (reload) await page.reload({ waitUntil: 'domcontentloaded' });
    await confirmed.waitFor();
    await liveProgress.getByText(/Order Confirmed confirmed/i).waitFor();
    await liveProgress.getByText(/Documents Submitted confirmed/i).waitFor();
    await liveProgress.getByText(/In Progress no update recorded/i).waitFor();
    await liveProgress.getByText(/Completed no update recorded/i).waitFor();
    await page.getByText('Documents submitted for review.', { exact: true }).waitFor();
    await page.getByRole('region', { name: 'Documents overview' }).getByText('3 of 3 documents uploaded').waitFor();
    for (const { document_name } of marriageRequirements) {
      await page.getByText(document_name, { exact: true }).waitFor();
    }
    assert.equal(await paymentSummary.getByText('Amount paid', { exact: true }).count(), 0);
    assert.equal(await submitDocuments.count(), 0);
    assert.equal(await payNow.count(), 0);
  }
  await go('/services/orders/MULTI-TIMELINE');
  const firstPanel = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'First service', exact: true }) });
  const secondPanel = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Second service', exact: true }) });
  await firstPanel.getByText(/Documents Submitted confirmed/i).waitFor();
  await firstPanel.getByText('3 of 3 mandatory documents uploaded').waitFor();
  await firstPanel.getByText('Aadhaar Card', { exact: true }).waitFor();
  assert.equal(await firstPanel.getByText(/In Progress no update recorded/i).count(), 1);
  assert.equal(await firstPanel.getByRole('button', { name: 'Submit documents for review' }).count(), 0);
  await secondPanel.getByText(/Documents Submitted no update recorded/i).waitFor();
  await secondPanel.getByText(/In Progress confirmed/i).waitFor();
  await secondPanel.getByRole('button', { name: 'Submit documents for review' }).waitFor();
  assert.equal(await secondPanel.getByRole('button', { name: 'Submit documents for review' }).isEnabled(), true);
  const timelineCalls = calls.slice(timelineOffset);
  assert.ok(timelineCalls.every(({ path }) => !path.includes('/required-documents/')));
  assert.equal(timelineCalls.filter(({ path }) => path === '/service-document/find/8').length, 1);
  assert.ok(timelineCalls.every(({ method }) => method === 'GET'));
  console.log('PASS live-shape child timeline, paid state, reload, three uploaded documents, independent timelines and no required-documents 404');
  await go('/services/orders/ORDER-RESUME');
  await payNow.evaluate((button) => { button.click(); button.click(); });
  await page.waitForFunction(() => window.__razorpay.length === 1);
  assert.equal(count('/service-orders/create-order'), paymentCreates + 1);
  assert.equal(count('/service-checkout/buy-now'), 1);
  await page.evaluate(async () => {
    const { handler } = window.__razorpay[0].options;
    const data = { razorpay_order_id: 'provider-ORDER-RESUME', razorpay_payment_id: 'resumed-payment', razorpay_signature: 'test-signature' };
    await Promise.all([handler(data), handler(data)]);
  });
  await confirmed.waitFor();
  assert.equal(await payNow.count(), 0);
  await go('/services/orders/ORDER-RACE');
  await payNow.click();
  await confirmed.waitFor();
  assert.equal(await page.evaluate(() => window.__razorpay.length), 0);
  console.log('PASS paid Marriage Certificate fixture, pending order continuation, and payment race blocks Razorpay');

  for (const [id, value] of [['ORDER-PENDING', 'pending'], ['ORDER-FAILED', 'failed'], ['ORDER-CANCELLED', 'cancelled']]) {
    await go(`/services/orders/${id}?status=success`);
    await paymentSummary.getByText(value, { exact: true }).waitFor();
    assert.equal(await confirmed.count(), 0);
  }
  await go('/services/orders/ORDER-PRIVATE');
  await page.getByText('This service order is unavailable for this account.').waitFor();
  assert.equal(count('/payment-status/ORDER-PRIVATE'), 0);
  await go('/orders');
  await page.getByRole('navigation', { name: 'Order categories' }).getByRole('link', { name: /^Service Orders/ }).click();
  await page.getByText('REF-123', { exact: true }).waitFor();
  await page.getByRole('article').filter({ hasText: 'REF-123' }).getByRole('link', { name: 'View order' }).click();
  await confirmed.waitFor();
  console.log('PASS pending/failed/cancelled, denied order access, My Orders history and reopening details');

  await go(checkout);
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 1);
  await page.evaluate(() => {
    window.__razorpay[0]['payment.failed']({ error: { description: 'Simulated decline' } });
    window.__razorpay[0].options.modal.ondismiss();
  });
  await page.getByText('Simulated decline', { exact: true }).waitFor();
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 2);
  assert.equal(count('/service-checkout/buy-now'), 2);
  await page.evaluate(() => window.__razorpay[1].options.modal.ondismiss());
  assert.equal(await confirmed.count(), 0);
  verifyStatus = { success: true };
  status.set('ORDER-123', 'pending');
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 3);
  await page.evaluate(() => window.__razorpay[2].options.handler({
    razorpay_order_id: 'provider-id', razorpay_payment_id: 'test-payment', razorpay_signature: 'test-signature',
  }));
  await page.getByRole('link', { name: 'Check payment status' }).click();
  await paymentSummary.getByText('pending', { exact: true }).waitFor();
  assert.equal(await confirmed.count(), 0);
  console.log('PASS decline, dismiss, same-order retry, and generic verification success stays pending');

  for (const [value, timeOut] of [['pending', true], ['failed', false], ['cancelled', false]]) {
    status.set('ORDER-123', value);
    verificationTimesOut = timeOut;
    verifyStatus = { success: true, payment_status: 'paid', data: { parent_order_id: 'OTHER-PARENT' } };
    await go(checkout);
    await pay.click();
    await page.waitForFunction(() => window.__razorpay.length === 1);
    const before = count('/verify-payment');
    await page.evaluate(() => window.__razorpay[0].options.handler({
      razorpay_order_id: 'provider-id', razorpay_payment_id: 'test-payment', razorpay_signature: 'test-signature',
    }));
    await page.getByRole('link', { name: 'Check payment status' }).waitFor();
    assert.equal(count('/verify-payment'), before + 1);
    assert.equal(await paymentDialog.count(), 0);
    assert.match(page.url(), /\/services\/checkout\?/);
  }
  verificationTimesOut = false;
  verifyStatus = { success: true, payment_status: 'paid', parent_order_id: 'ORDER-123' };
  await go('/orders');
  await page.getByRole('heading', { name: 'One place for every order' }).waitFor();
  await go(checkout);
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 1);
  await page.evaluate(() => window.__razorpay[0].options.handler({
    razorpay_order_id: 'provider-id', razorpay_payment_id: 'test-payment', razorpay_signature: 'test-signature',
  }));
  await paymentDialog.waitFor();
  await page.goBack({ waitUntil: 'commit' });
  await page.getByRole('heading', { name: 'One place for every order' }).waitFor();
  await page.waitForTimeout(3700);
  assert.match(page.url(), /\/employee-login\/orders$/);
  console.log('PASS unconfirmed outcomes stay in checkout and leaving during confirmation cancels its redirect');

  await go(checkout);
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 1);
  const renewalsBefore = count('/auth/refresh');
  // The access token expires while the customer is in the Razorpay window.
  await page.evaluate(() => sessionStorage.setItem('rp_access_token', 'services-expired-test'));
  await page.evaluate(() => window.__razorpay[0].options.handler({
    razorpay_order_id: 'provider-id', razorpay_payment_id: 'test-payment', razorpay_signature: 'test-signature',
  }));
  await paymentDialog.waitFor();
  assert.equal(count('/auth/refresh'), renewalsBefore + 1);
  await orderHistory.waitFor({ timeout: 8000 });
  await newOrderCard.getByText('REF-123', { exact: true }).waitFor();
  console.log('PASS payment verified across an access-token renewal and redirected automatically');

  await go(checkout);
  await pay.click();
  await page.waitForFunction(() => window.__razorpay.length === 1);
  const verificationCount = count('/verify-payment');
  await page.getByRole('button', { name: 'Open account menu' }).click();
  await page.getByRole('menuitem', { name: /Log\s*out/i }).click();
  await page.waitForFunction(() => !sessionStorage.getItem('rp_access_token'));
  await page.evaluate(() => window.__razorpay[0].options.handler({
    razorpay_order_id: 'provider-id', razorpay_payment_id: 'test-payment', razorpay_signature: 'test-signature',
  }));
  assert.equal(count('/verify-payment'), verificationCount);
  assert.equal(await confirmed.count(), 0);
  console.log('PASS callback is ignored after the authenticated session changes');

  refreshAllowed = false;
  const refreshes = count('/auth/refresh');
  await page.evaluate(() => sessionStorage.setItem('rp_access_token', 'services-expired-test'));
  await go('/services/orders/ORDER-123');
  await page.waitForFunction(() => !sessionStorage.getItem('rp_access_token'));
  assert.equal(count('/auth/refresh'), refreshes + 1);
  assert.equal(await confirmed.count(), 0);
  console.log('PASS failed refresh clears the rejected session');

  refreshAllowed = true;
  const amountChanged = page.getByText('The payment amount has changed. Please refresh your checkout and review the updated total.', { exact: true });
  const cartCheckout = '/services/checkout?mode=cart';
  const bundleCheckout = '/services/checkout?mode=buy_now&bundleId=42';
  const pricingCases = [
    { name: 'buy-now quote and parent total match numeric paise', summary: { subtotal: '1.00', final_payable_amount: '1.00' }, details: { total_amount: '1.00' }, providerAmount: 100, payable: '1', expectedPaise: 100 },
    { name: 'half-paise decimal rounding and a numeric-string provider amount', route: bundleCheckout, summary: { subtotal: 1.005, final_payable_amount: 1.01 }, order: { order: { total_amount: '1.005' } }, providerAmount: '101', payable: '1.01', expectedPaise: 101 },
    { name: 'fractional arithmetic is normalized to the displayed paise', route: cartCheckout, summary: { subtotal: 0.3, discount: 0.1, final_payable_amount: 0.2 }, order: { total_amount: '0.20' }, providerAmount: 20, payable: '0.20', expectedPaise: 20 },
    { name: 'cart provider amount mismatch', route: cartCheckout, order: { total_amount: 1 }, providerAmount: 125 },
    { name: 'bundle backend order total changed before payment order creation', route: bundleCheckout, order: { total_amount: '1.25' }, providerAmount: 125, noPaymentOrder: true },
    { name: 'parent total unavailable even after order details', providerAmount: 100, noPaymentOrder: true },
    { name: 'negative parent total', order: { total_amount: '-1' }, providerAmount: 100, noPaymentOrder: true },
    { name: 'missing Razorpay amount', order: { total_amount: 1 } },
    { name: 'null Razorpay amount', order: { total_amount: 1 }, providerAmount: null },
    { name: 'negative Razorpay amount', order: { total_amount: 1 }, providerAmount: -100 },
    { name: 'fractional Razorpay paise', order: { total_amount: 1 }, providerAmount: 100.5 },
    { name: 'invalid Razorpay amount', order: { total_amount: 1 }, providerAmount: '0x64' },
    { name: 'zero Razorpay amount', order: { total_amount: 1 }, providerAmount: 0 },
    { name: 'unsafe Razorpay paise', order: { total_amount: 1 }, providerAmount: 9007199254740992 },
    { name: 'provider currency differs from the displayed INR', order: { total_amount: 1 }, providerAmount: 100, currency: 'USD' },
  ];
  for (const test of pricingCases) {
    checkoutPricingFixture = { summary: { subtotal: '1.00', final_payable_amount: '1.00' }, ...test };
    const route = test.route || checkout;
    const placement = route === cartCheckout ? '/service-checkout/cart' : route === bundleCheckout ? '/service-checkout/buy-now-bundle' : '/service-checkout/buy-now';
    const placements = count(placement);
    const creates = count('/service-orders/create-order');
    const verifications = count('/verify-payment');
    await go(route);
    await pay.waitFor();
    assert.equal((await pay.innerText()).trim(), `Pay ₹${test.payable || '1'} via Razorpay`);
    await pay.evaluate((button) => { button.click(); button.click(); });
    if (test.expectedPaise) {
      await page.waitForFunction(() => window.__razorpay.length === 1);
      assert.equal(await page.evaluate(() => window.__razorpay[0].options.amount), test.expectedPaise);
      assert.equal(await amountChanged.count(), 0);
    } else {
      await amountChanged.waitFor();
      assert.ok(await pay.isDisabled());
      await pay.evaluate((button) => button.click());
      assert.equal(await page.evaluate(() => window.__razorpay.length), 0);
      assert.equal(await paymentDialog.count(), 0);
      assert.match(await page.getByRole('link', { name: 'Check payment status' }).getAttribute('href'), /\/services\/orders\/ORDER-123$/);
    }
    assert.equal(count(placement), placements + 1, test.name);
    assert.equal(count('/service-orders/create-order'), creates + (test.noPaymentOrder ? 0 : 1), test.name);
    assert.equal(count('/verify-payment'), verifications, test.name);
    console.log(`PASS Services Checkout amount guard: ${test.name}`);
  }
} finally {
  await browser.close();
}
