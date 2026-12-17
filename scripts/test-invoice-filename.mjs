import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fallbackInvoiceFilename,
  filenameFromContentDisposition,
  invoiceFilename,
  safePdfFilename,
} from '../src/api/invoiceFilename.ts';

// Run: node --experimental-strip-types --test scripts/test-invoice-filename.mjs

test('reads the plain and quoted filename from Content-Disposition', () => {
  assert.equal(filenameFromContentDisposition('attachment; filename=invoice-1143.pdf'), 'invoice-1143.pdf');
  assert.equal(filenameFromContentDisposition('attachment; filename="Invoice SP-ORD-1143.pdf"'), 'Invoice SP-ORD-1143.pdf');
  assert.equal(filenameFromContentDisposition('attachment;filename="a \\"quoted\\" name.pdf"; size=10'), 'a quoted name.pdf');
  assert.equal(filenameFromContentDisposition('ATTACHMENT; FILENAME="Upper.PDF"'), 'Upper.PDF');
});

test('filename* (UTF-8) wins over filename, and bad encoding falls back to filename', () => {
  assert.equal(filenameFromContentDisposition(`attachment; filename="plain.pdf"; filename*=UTF-8''Rechnung%20%E2%82%AC.pdf`), 'Rechnung €.pdf');
  assert.equal(filenameFromContentDisposition(`attachment; filename*=UTF-8''%E0%A4.pdf; filename="plain.pdf"`), 'plain.pdf');
});

test('unsafe names are cleaned: no paths, control or reserved characters, always .pdf', () => {
  assert.equal(safePdfFilename('../../etc/passwd'), 'passwd.pdf');
  assert.equal(safePdfFilename('C:\\Windows\\evil.exe'), 'evil.exe.pdf');
  assert.equal(safePdfFilename('inv<oi>ce:1143|?*.pdf'), 'invoice1143.pdf');
  assert.equal(safePdfFilename('in\u0000vo\u001fice.pdf'), 'invoice.pdf');
  assert.equal(safePdfFilename('  ..invoice..  '), 'invoice.pdf');
  assert.equal(safePdfFilename('report'), 'report.pdf');
  assert.equal(safePdfFilename(`${'a'.repeat(300)}.pdf`).length, 120);
  assert.match(safePdfFilename(`${'a'.repeat(300)}.pdf`), /\.pdf$/);
  for (const bad of ['', '   ', '.pdf', '...', '"/"', '..', null, undefined]) assert.equal(safePdfFilename(bad), null, String(bad));
});

test('missing, empty or unusable headers use the order-reference fallback', () => {
  assert.equal(invoiceFilename(undefined, 'SP-ORD-1143'), 'service-invoice-SP-ORD-1143.pdf');
  assert.equal(invoiceFilename('', 'SP-ORD-1143'), 'service-invoice-SP-ORD-1143.pdf');
  assert.equal(invoiceFilename('attachment', 'SP-ORD-1143'), 'service-invoice-SP-ORD-1143.pdf');
  assert.equal(invoiceFilename('attachment; filename="../"', 'SP-ORD-1143'), 'service-invoice-SP-ORD-1143.pdf');
  assert.equal(invoiceFilename('attachment; filename="server.pdf"', 'SP-ORD-1143'), 'server.pdf');
  assert.equal(fallbackInvoiceFilename('SP/ORD 1143?'), 'service-invoice-SP_ORD_1143.pdf');
  assert.equal(fallbackInvoiceFilename(1143), 'service-invoice-1143.pdf');
  assert.equal(fallbackInvoiceFilename(''), 'service-invoice.pdf');
  assert.equal(fallbackInvoiceFilename(undefined), 'service-invoice.pdf');
});
