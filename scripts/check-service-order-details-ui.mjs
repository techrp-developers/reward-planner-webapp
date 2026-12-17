import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.SERVICES_TEST_ORIGIN || 'http://localhost:5173/employee-login');
const api = 'https://rewardplanners.com/api/crm/v1';
const output = '.services-validation/order-details-ui';
const parent = 'ORDER-UI-FIXTURE';
const pendingDocsParent = 'ORDER-UI-DOCUMENTS-PENDING';
const child = 137;
const pendingDocsChild = 143;
const invoicePath = `/service-orders/invoice-details/${parent}`;
// A valid PDF about the size of the live invoice (~1.1 MB). The embedded stream holds every byte
// value 0-255, so any text decoding of the download would corrupt it and fail the checks below.
const binary = Buffer.alloc(1_100_000, 0).map((_, index) => (index * 31 + 7) % 256);
const pdfParts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
const pdfObjects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> /Contents 4 0 R >>',
  [`<< /Length ${binary.length} >>\nstream\n`, binary, '\nendstream'],
];
const pdfLength = () => pdfParts.reduce((sum, part) => sum + part.length, 0);
const offsets = pdfObjects.map((object, index) => {
  const offset = pdfLength();
  pdfParts.push(Buffer.from(`${index + 1} 0 obj\n`, 'latin1'));
  for (const part of [object].flat()) pdfParts.push(Buffer.isBuffer(part) ? part : Buffer.from(part, 'latin1'));
  pdfParts.push(Buffer.from('\nendobj\n', 'latin1'));
  return String(offset).padStart(10, '0');
});
const xref = pdfLength();
pdfParts.push(Buffer.from(`xref\n0 5\n0000000000 65535 f \n${offsets.map((offset) => `${offset} 00000 n \n`).join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1'));
const invoicePdf = Buffer.concat(pdfParts);

/** Structural PDF check: header, EOF marker, startxref -> xref table, every object at its offset, stream length. */
function assertValidPdf(bytes) {
  const text = bytes.toString('latin1');
  assert.equal(text.slice(0, 8), '%PDF-1.4');
  assert.match(text.slice(-7), /%%EOF\n?$/);
  const start = Number(text.match(/startxref\n(\d+)\n%%EOF\n?$/)[1]);
  assert.equal(text.slice(start, start + 4), 'xref');
  const entries = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  assert.equal(entries.length, 4);
  entries.forEach((offset, index) => assert.equal(text.slice(offset, offset + `${index + 1} 0 obj`.length), `${index + 1} 0 obj`));
  const length = Number(text.match(/\/Length (\d+)/)[1]);
  const streamStart = text.indexOf('stream\n') + 'stream\n'.length;
  assert.equal(text.slice(streamStart + length, streamStart + length + '\nendstream'.length), '\nendstream');
}
assertValidPdf(invoicePdf);
const names = ['Aadhaar Card', 'Address Proof', 'Passport Size Photo'];
const requirements = names.map((document_name, index) => ({ id: 22 + index, document_name, is_mandatory: true }));
const records = requirements.map(({ id, document_name }) => ({
  service_document_id: id, document_name, status: 'uploaded', file_url: `https://files.example.test/fixture-${id}.pdf`,
}));
records[0] = { ...records[0], status: 'pending_review', remarks: 'Sample review note' };
const stages = ['Order Confirmed', 'Documents Submitted', 'In Progress', 'Completed'];
const service = {
  id: child, service_id: 8, variant_id: 22, order_ref: 'SP-ORD-1137', service_name: 'Marriage Certificate',
  variant_name: 'Default', status: 'documents_uploaded', payment_status: 'paid', price: 1,
  documents: requirements.map(({ id }) => ({ service_document_id: id, uploaded: true })),
  timeline: stages.map((status, index) => ({ status, completed: index < 2 })),
};
const order = {
  parent_order_id: parent, status: 'pending_payment', total_amount: 1, subtotal: 1, delivery_fee: 0, reward_discount: 0,
  created_at: '2026-11-27T10:00:00+05:30', reward_coins_used: 0, items: [service],
  address: { contact_name: 'Sample Recipient', contact_phone: '0000000000', address1: '42 Sample Road', city: 'Pune', zipcode: '411040' },
};
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
});
await mkdir(output, { recursive: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'order-ui-test-session');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
  });
  const reads = [];
  const blocked = [];
  let pendingDocsReads = 0;
  let invoiceRequests = 0;
  const invoiceAuthorizations = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET') {
      blocked.push(request.method());
      return route.abort();
    }
    if (url.origin === base.origin && !/^\/(?:api|v1)(?:\/|$)/.test(url.pathname)) return route.continue();
    if (url.origin === 'https://files.example.test') return route.fulfill({ body: 'Synthetic document preview' });
    if (!url.href.startsWith(`${api}/`)) return route.abort();
    const path = url.pathname.slice('/api/crm/v1'.length);
    reads.push(path);
    const respond = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return respond({ id: 17, name: 'Service Tester' });
    if (path === '/terms/current-status') return respond({ terms_accepted: true });
    if (path.endsWith(`/order-details/${parent}`)) return respond(order);
    if (path.endsWith(`/order-details/${pendingDocsParent}`)) return respond({
      ...order, parent_order_id: pendingDocsParent, delivery_fee: undefined, items: [{
        ...service, id: pendingDocsChild, status: 'documents_pending',
        documents: service.documents.map((document, index) => ({ ...document, uploaded: index < 2 })),
        timeline: stages.map((status, index) => ({ status, completed: index === 0 })),
      }],
    });
    if (path.endsWith(`/payment-status/${parent}`)) return respond({ payment_status: 'paid', payment_method: 'online' });
    if (path.endsWith(`/payment-status/${pendingDocsParent}`)) return respond({ payment_status: 'paid' });
    if (path === invoicePath) {
      invoiceAuthorizations.push(request.headers().authorization);
      invoiceRequests += 1;
      const pdfHeaders = (extra = {}) => ({ 'Content-Type': 'application/pdf', 'Content-Length': String(invoicePdf.length), ...extra });
      // Live behaviour: Content-Disposition is sent, but not exposed to the page through CORS.
      const liveDisposition = { 'Content-Disposition': 'attachment; filename="Invoice-SP-ORD-1137-from-server.pdf"' };
      switch (invoiceRequests) {
        case 1: return route.fulfill({ contentType: 'application/pdf', body: 'invalid PDF' });
        case 2: await new Promise((resolve) => setTimeout(resolve, 1200));
          return route.fulfill({ status: 200, headers: pdfHeaders(liveDisposition), body: invoicePdf });
        case 3: return route.fulfill({ status: 200, body: invoicePdf, headers: pdfHeaders({
          'Content-Disposition': `attachment; filename="ignored.pdf"; filename*=UTF-8''Invoice%20SP-ORD-1137%20%28Nov%202026%29.pdf`,
          'Access-Control-Expose-Headers': 'Content-Disposition',
        }) });
        case 4: return route.fulfill({ status: 200, body: invoicePdf, headers: pdfHeaders({
          'Content-Disposition': 'attachment; filename="../../Windows/evil.exe"', 'Access-Control-Expose-Headers': 'Content-Disposition',
        }) });
        case 5: return route.fulfill({ status: 404, json: { success: false, message: 'Invoice not found' } });
        case 6: return route.fulfill({ status: 200, json: { success: true, data: { invoice_no: 'X' } } });
        default: return route.fulfill({ status: 200, headers: pdfHeaders(liveDisposition), body: invoicePdf });
      }
    }
    if (path.endsWith('/service-orders/my-orders')) return respond({ orders: [order] });
    if (path === '/service-document/find/8') return respond(requirements);
    if (path.endsWith(`/service-order-documents/documents/${child}`)) return respond({ uploaded_documents: records });
    if (path.endsWith(`/service-order-documents/documents/${pendingDocsChild}`)) {
      pendingDocsReads += 1;
      if (pendingDocsReads === 1) return route.fulfill({ status: 503, json: { success: false } });
      return respond({ uploaded_documents: records.slice(0, 2) });
    }
    if (path.endsWith('/issue-types')) return route.fulfill({ json: { success: true, reasons: [{ issue_id: 3, issue_text: 'Status not updated' }] } });
    if (path.endsWith('/cancellation-reasons')) return route.fulfill({ json: { success: true, reasons: [{ reason_id: 8, reason_text: 'Other' }] } });
    return respond([]);
  });

  const page = await context.newPage();
  await page.goto(`${base.href}/services/orders/${parent}`, { waitUntil: 'domcontentloaded' });
  const heading = page.getByRole('heading', { name: 'Service Order Confirmed' });
  await heading.waitFor();
  const progress = page.getByRole('list', { name: 'Service progress' });
  await progress.getByRole('listitem').filter({ hasText: 'Documents Submitted confirmed' }).waitFor();
  assert.equal(await progress.getByRole('listitem').filter({ hasText: /no update recorded/ }).count(), 2);
  const documents = page.getByRole('region', { name: 'Documents overview' });
  await documents.getByText('3 of 3 documents uploaded', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Documents submitted for review.' }).waitFor();
  await page.getByText('Sample review note', { exact: true }).waitFor();
  assert.equal(await page.getByText('Upload on record', { exact: true }).count(), 3);
  assert.equal(await page.getByRole('button', { name: /pay now|submit documents for review/i }).count(), 0);
  const payment = page.getByRole('region', { name: 'Payment summary' });
  for (const [label, value] of [
    ['Payment status', 'Paid'], ['Item total', '₹1.00'], ['Delivery fee', '₹0.00'],
    ['Reward discount', '₹0.00'], ['Order total', '₹1.00'], ['Payment method', 'Online'], ['RP Points Redeemed', '0'],
  ]) {
    await payment.getByText(label, { exact: true }).locator('..').getByText(value, { exact: true }).waitFor();
  }
  assert.equal(await payment.getByText('Amount paid', { exact: true }).count(), 0);
  assert.equal(invoiceRequests, 0);
  const invoice = payment.getByRole('button', { name: 'Download Invoice' });
  const consoleText = [];
  page.on('console', (message) => consoleText.push(message.text()));
  // 1. A response that is not a PDF is never saved.
  await invoice.click();
  await payment.getByText("The invoice file couldn't be read. Please try again.", { exact: true }).waitFor();

  // 2. Live-like response (filename header not exposed): loading state, single request on double click,
  //    order-reference fallback name, byte-identical valid PDF.
  await page.evaluate(() => {
    const seen = (window.__invoiceButtonTexts = []);
    new MutationObserver(() => {
      for (const button of document.querySelectorAll('button')) if (button.textContent.startsWith('Downloading')) seen.push(button.textContent);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const invoiceReady = page.waitForEvent('download');
  await invoice.evaluate((button) => { button.click(); button.click(); });
  const busy = payment.getByRole('button', { name: /^Downloading…/ });
  await busy.waitFor();
  assert.equal(await busy.isDisabled(), true);
  assert.equal(await busy.getAttribute('aria-busy'), 'true');
  await payment.getByRole('progressbar', { name: 'Invoice download progress' }).waitFor();
  assert.equal(await payment.getByRole('alert').count(), 0, 'the earlier error clears when retrying');
  const downloaded = await invoiceReady;
  assert.equal(downloaded.suggestedFilename(), 'service-invoice-SP-ORD-1137.pdf');
  const savedBytes = await readFile(await downloaded.path());
  assert.equal(savedBytes.length, invoicePdf.length);
  assert.ok(savedBytes.equals(invoicePdf), 'downloaded bytes identical to the server PDF');
  assertValidPdf(savedBytes);
  assert.equal(invoiceRequests, 2);
  const buttonTexts = await page.evaluate(() => window.__invoiceButtonTexts);
  assert.ok(buttonTexts.some((text) => /^Downloading… \d{1,3}%$/.test(text)), `percentage progress shown: ${[...new Set(buttonTexts)].join(' | ')}`);
  await invoice.waitFor();
  await payment.getByText('Invoice downloaded as service-invoice-SP-ORD-1137.pdf', { exact: true }).waitFor();
  assert.equal(await payment.getByRole('progressbar').count(), 0);
  assert.equal(await payment.getByRole('alert').count(), 0);

  // 3. When the backend exposes Content-Disposition, its (UTF-8) filename is used.
  let next = page.waitForEvent('download');
  await invoice.click();
  let file = await next;
  assert.equal(file.suggestedFilename(), 'Invoice SP-ORD-1137 (Nov 2026).pdf');
  assert.ok((await readFile(await file.path())).equals(invoicePdf));

  // 4. An unsafe server filename is cleaned.
  next = page.waitForEvent('download');
  await invoice.click();
  file = await next;
  assert.equal(file.suggestedFilename(), 'evil.exe.pdf');

  // 5-6. 404 and a JSON body show clear errors and save nothing.
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await invoice.click();
  await payment.getByText("The invoice isn't available for this order yet. Please try again later.", { exact: true }).waitFor();
  await invoice.click();
  await payment.getByText("The invoice file couldn't be read. Please try again.", { exact: true }).waitFor();
  assert.equal(downloads, 0);
  assert.equal(invoiceRequests, 6);
  assert.deepEqual([...new Set(invoiceAuthorizations)], ['Bearer order-ui-test-session'], 'every invoice GET carries the session token');
  assert.ok(!consoleText.some((text) => text.includes('order-ui-test-session') || text.includes('%PDF')), 'no token or PDF content in the console');
  console.log('PASS invoice: authenticated GET, loading state + progress bar, duplicate-click guard, 1.1 MB PDF saved byte-identical and structurally valid, fallback and server filenames, unsafe name cleaned, 404/JSON/invalid-PDF errors, nothing logged');
  const overview = page.getByRole('region', { name: 'Order summary' });
  await overview.getByText('paid', { exact: true }).waitFor();
  await overview.getByText('Awaiting a processing update', { exact: true }).waitFor();

  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready);
    const [first, second] = await progress.getByRole('listitem').all();
    const firstStep = await first.boundingBox();
    const secondStep = await second.boundingBox();
    const purchase = await page.getByRole('region', { name: 'Purchased services' }).boundingBox();
    const summary = await payment.boundingBox();
    await page.screenshot({ path: `${output}/order-${width}.png`, fullPage: true, animations: 'disabled' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(width === 390 ? secondStep.y > firstStep.y : secondStep.x > firstStep.x && Math.abs(secondStep.y - firstStep.y) < 1,
      `${width}px step positions: ${JSON.stringify([firstStep, secondStep])}`);
    assert.ok(width === 1440 ? summary.x > purchase.x + purchase.width : summary.x === purchase.x && summary.y > purchase.y);
    console.log(`PASS ${width}px layout, timeline orientation and no horizontal overflow`);
  }

  const detailsPath = `/service-orders/order-details/${parent}`;
  const refresh = page.getByRole('button', { name: 'Refresh order status' });
  const beforeRefresh = reads.filter((path) => path === detailsPath).length;
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith(`/payment-status/${parent}`)),
    refresh.click(),
  ]);
  assert.ok(reads.filter((path) => path === detailsPath).length > beforeRefresh);
  await documents.getByRole('link', { name: 'View documents' }).click();
  await page.waitForURL(`**/services/orders/${parent}#service-documents-${child}`);
  const openDocument = page.getByRole('link', { name: 'Open uploaded document' }).first();
  assert.equal(await page.getByText('https://files.example.test', { exact: false }).count(), 0);
  const previewReady = page.waitForEvent('popup');
  await openDocument.click();
  const preview = await previewReady;
  await preview.getByText('Synthetic document preview').waitFor();
  await preview.close();

  await page.getByRole('button', { name: 'Get order help' }).click();
  const close = page.getByRole('button', { name: 'Close', exact: true });
  await page.getByLabel('Issue', { exact: true }).selectOption('3');
  await page.getByRole('button', { name: 'Send request' }).waitFor();
  await close.click();
  await page.getByRole('button', { name: 'Request cancellation' }).click();
  await page.getByLabel('Cancellation reason', { exact: true }).selectOption('8');
  await close.click();
  const nav = page.getByRole('navigation', { name: 'Service order navigation' });
  assert.match(await nav.getByRole('link', { name: 'Services', exact: true }).getAttribute('href'), /\/services$/);
  assert.match(await nav.getByRole('link', { name: 'All Orders', exact: true }).getAttribute('href'), /\/orders$/);
  await nav.getByRole('link', { name: 'Service Orders', exact: true }).click();
  await page.getByRole('link', { name: 'View order', exact: true }).click();
  await heading.waitFor();
  await page.getByRole('heading', { name: 'Documents submitted for review.' }).waitFor();

  await page.goto(`${base.href}/services/orders/${pendingDocsParent}`, { waitUntil: 'domcontentloaded' });
  assert.equal(await payment.getByText('Delivery fee', { exact: true }).count(), 0);
  assert.equal(await payment.getByText('Payment method', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Retry documents' }).click();
  await page.getByText('2 of 3 mandatory documents uploaded', { exact: true }).waitFor();
  await page.getByLabel('Choose Passport Size Photo').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Upload', exact: true }).isEnabled(), false);
  assert.equal(await page.getByRole('button', { name: 'Submit documents for review' }).isEnabled(), false);
  assert.equal(await progress.getByRole('listitem').filter({ hasText: 'Documents Submitted no update recorded' }).count(), 1);
  assert.deepEqual(blocked, []);
  assert.equal(reads.some((path) => path.includes('/required-documents/')), false);
  console.log('PASS refresh, document jump and preview, help and cancellation controls, history navigation, document retry and upload guards with GET-only fixtures');
} finally {
  await browser.close();
}
