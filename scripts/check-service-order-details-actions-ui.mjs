import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

// Service Order Details (/services/orders/:id): overview, tracking, document pickers, action buttons,
// sidebar and invoice at 390, 820 and 1440 px. Every API call is answered by a GET fixture; any write
// fails the check, so nothing is uploaded, submitted, cancelled or paid. Uploads are only *selected*.
//   node scripts/check-service-order-details-actions-ui.mjs
//   ORDER_DETAILS_SHOTS=<dir>   saves full-page screenshots
//   ORDER_DETAILS_SNAPSHOT=<file> writes the page's visible text as JSON (compare before/after a visual change)
const site = (process.env.SERVICES_TEST_ORIGIN || 'http://localhost:5173/employee-login').replace(/\/$/, '');
const origin = new URL(site).origin;
const api = 'https://rewardplanners.com/api/crm/v1';
const shots = process.env.ORDER_DETAILS_SHOTS;
if (shots) await mkdir(shots, { recursive: true });

const parent = 'POLISH-PAID';
const child = 1143;
const names = ['Aadhaar Card', 'Address Proof', 'Passport Size Photo'];
const requirements = names.map((document_name, index) => ({ id: 30 + index, document_name, is_mandatory: true }));
const item = {
  id: child, service_id: 9, variant_id: 4, order_ref: 'SP-ORD-1143', service_name: 'Marriage Certificate', variant_name: 'Default',
  status: 'in_progress', payment_status: 'paid', price: 1499, updated_at: '2026-12-01 11:20',
  documents: requirements.map(({ id }) => ({ service_document_id: id, uploaded: id === 30 })),
  timeline: ['Order Confirmed', 'Documents Submitted', 'In Progress', 'Completed'].map((status, index) => ({ status, completed: index === 0 })),
};
const order = {
  parent_order_id: parent, order_number: 'SP-ORD-1143', status: 'in_progress', payment_status: 'paid', total_amount: 1424, item_total: 1499,
  delivery_fee: 0, reward_discount: 75, redeem_coins: 75, created_at: '2026-11-30T10:00:00+05:30', items: [item],
  address: { contact_name: 'Sample Recipient', contact_phone: '0000000000', address1: '42 Sample Road', city: 'Pune', zipcode: '411040' },
};
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pass = (label) => console.log(`PASS ${label}`);
const reads = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'order-details-actions-fixture');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-note","isOpen":false}]');
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://files.example.test') return route.fulfill({ body: 'Synthetic document preview' });
    return url.origin === origin && route.request().method() === 'GET' && !/^\/(api|v1)\//.test(url.pathname) ? route.continue() : route.abort();
  });
  await context.route(`${api}/**`, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/crm/v1', '');
    assert.equal(request.method(), 'GET', `write attempted: ${request.method()} ${path}`);
    reads.push(path);
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Details Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === `/service-orders/order-details/${parent}`) return ok(order);
    if (path === `/service-orders/payment-status/${parent}`) return ok({ payment_status: 'paid', payment_method: 'online' });
    if (path === `/service-orders/invoice-details/${parent}`) return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/pdf' }, body: pdf });
    if (path === '/service-document/find/9') return ok(requirements);
    if (path === `/service-order-documents/documents/${child}`) return ok({ uploaded_documents: [
      { service_document_id: 30, document_name: 'Aadhaar Card', status: 'uploaded', file_url: 'https://files.example.test/aadhaar.pdf', file_name: 'aadhaar.pdf' },
    ] });
    if (path.endsWith('/issue-types')) return route.fulfill({ json: { success: true, reasons: [{ issue_id: 3, issue_text: 'Status not updated' }] } });
    if (path.endsWith('/cancellation-reasons')) return route.fulfill({ json: { success: true, reasons: [{ reason_id: 8, reason_text: 'Other' }] } });
    return ok([]);
  });
  const page = await context.newPage();
  await page.goto(`${site}/services/orders/${parent}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Service Order Confirmed' }).waitFor();
  const overview = page.getByRole('region', { name: 'Order summary' });
  const summary = page.getByRole('region', { name: 'Payment summary' });

  // 1. Overview values and Refresh order status.
  for (const [label, value] of [['Order ID', parent], ['Order reference', 'SP-ORD-1143'], ['Order date', '30 Nov 2026'], ['Order total', '₹1,424.00']]) {
    await overview.getByText(label, { exact: true }).locator('..').getByText(value, { exact: true }).waitFor();
  }
  await overview.getByText('Payment status', { exact: true }).locator('..').getByText('paid', { exact: true }).waitFor();
  await overview.getByText('Service status', { exact: true }).locator('..').getByText('in progress', { exact: true }).waitFor();
  const refresh = page.getByRole('button', { name: 'Refresh order status' });
  const before = reads.filter((path) => path.endsWith(`/order-details/${parent}`)).length;
  await refresh.click();
  await refresh.waitFor();
  await page.waitForTimeout(400);
  assert.ok(reads.filter((path) => path.endsWith(`/order-details/${parent}`)).length > before, 'Refresh re-reads the order');
  if (process.env.ORDER_DETAILS_SNAPSHOT) await writeFile(process.env.ORDER_DETAILS_SNAPSHOT, JSON.stringify(
    (await page.locator('h1').evaluate((h1) => h1.closest('div.mx-auto').innerText)).split(String.fromCharCode(10)).map((line) => line.trim()).filter(Boolean), null, 2));
  pass('overview: Order ID, reference, date, total, Paid and service status; Refresh order status re-reads the order');

  // 2. Tracking steps and statuses.
  const progress = page.getByRole('list', { name: 'Service progress' });
  assert.deepEqual(await progress.getByRole('listitem').allTextContents(), [
    'Order Confirmed confirmed', 'Documents Submitted no update recorded', 'In Progress no update recorded', 'Completed no update recorded']);
  pass('tracking: four steps with the same labels and states from the backend timeline (Order Confirmed done, the rest pending)');

  // 3. Documents: counts, open link, file pickers (selected only, never uploaded), Submit disabled.
  await page.getByText('1 of 3 mandatory documents uploaded', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Open uploaded document' }).waitFor();
  const picker = page.getByLabel('Choose Address Proof');
  const upload = page.getByRole('button', { name: 'Upload' }).first();
  assert.equal(await upload.isDisabled(), true, 'Upload disabled before a file is chosen');
  await picker.setInputFiles({ name: 'address.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
  await page.getByText('address.png', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Preview selected file' }).waitFor();
  assert.equal(await upload.isDisabled(), false, 'Upload enabled after choosing a file');
  assert.equal(await page.getByRole('button', { name: 'Submit documents for review' }).isDisabled(), true, 'Submit disabled until every mandatory document is uploaded');
  await page.getByText('Upload every mandatory document before submitting.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'View documents' }).getAttribute('href'), `#service-documents-${child}`);
  pass('documents: 1 of 3 count, open link, picker enables Upload (not clicked), Submit for review stays disabled, View documents link');

  // 4. Action buttons open and close their forms (nothing is sent).
  for (const [name, title, field] of [['Get order help', 'Contact Service support', 'Issue'], ['Request cancellation', 'Request service cancellation', 'Cancellation reason']]) {
    const button = page.getByRole('button', { name });
    await button.click();
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    await page.getByRole('heading', { name: title }).waitFor();
    await page.getByLabel(field).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Send request' }).isDisabled(), true, `${name}: Send disabled until a reason is chosen`);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
  }
  pass('Get order help and Request cancellation open their forms (options loaded, Send disabled) and close again');

  // 5. Payment summary and invoice.
  for (const [label, value] of [['Payment status', 'Paid'], ['Item total', '₹1,499.00'], ['Reward discount', '₹75.00'], ['Order total', '₹1,424.00'], ['Payment method', 'Online'], ['RP Points Redeemed', '75']]) {
    await summary.getByText(label, { exact: true }).locator('..').getByText(value, { exact: true }).waitFor();
  }
  assert.equal(await summary.getByText('Amount paid', { exact: true }).count(), 0);
  const download = page.waitForEvent('download');
  await summary.getByRole('button', { name: 'Download Invoice' }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), 'service-invoice-SP-ORD-1143.pdf');
  assert.ok((await readFile(await file.path())).equals(pdf));
  await summary.getByText('Invoice downloaded as service-invoice-SP-ORD-1143.pdf', { exact: true }).waitFor();
  pass('payment summary values unchanged; Download Invoice saves the PDF with the order-reference name');

  // 6. Layout at each width; keyboard focus on every action button.
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no horizontal scroll`);
    for (const name of ['Refresh order status', 'Get order help', 'Request cancellation', 'Submit documents for review', 'Download Invoice', 'Upload']) {
      const control = page.getByRole('button', { name, exact: true }).first();
      const box = await control.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.height >= 44, `${width}px: ${name} visible, inside the page, 44px tall`);
    }
    if (shots) await page.screenshot({ path: `${shots}/order-details-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const name of ['Refresh order status', 'Get order help', 'Request cancellation', 'Download Invoice']) {
    const control = page.getByRole('button', { name, exact: true });
    await control.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    assert.equal(await control.evaluate((element) => element === document.activeElement), true, `${name} reachable by keyboard`);
    assert.notEqual(await control.evaluate((element) => getComputedStyle(element).outlineStyle), 'none', `${name}: visible focus`);
  }
  pass('390, 820 and 1440 px: no horizontal scroll, every action button inside the page and 44px tall; visible keyboard focus');
} finally {
  await browser.close();
}
