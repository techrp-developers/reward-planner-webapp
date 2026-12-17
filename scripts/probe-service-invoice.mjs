// Read-only check of the live Service Invoice endpoint for an existing order.
//
//   PowerShell:  $env:RP_TEST_ACCESS_TOKEN = '<token>'; node scripts/probe-service-invoice.mjs SP-ORD-1143
//   or:          node --env-file=.env.test.local scripts/probe-service-invoice.mjs SP-ORD-1143
//
// Get the token by signing in on http://localhost:5173/employee-login/ as the account that owns
// the order. Only GET requests are sent: my-orders (to find the order's parent id), order-details
// and invoice-details. No order, payment or document is created or changed.
//
// Output: HTTP status, content type, whether the body is a PDF, and for JSON the field names and
// value types only (URLs are shown as host + file type). The token and the response values are
// never printed. The raw invoice response is saved under .tmp/invoice-probe/ (git-ignored) so you
// can open it yourself.
import { mkdir, writeFile } from 'node:fs/promises';
import { requireTestAccessToken } from './testAccessToken.mjs';

const token = requireTestAccessToken();
const reference = (process.argv[2] || 'SP-ORD-1143').trim();
const api = 'https://rewardplanners.com/api/crm/v1/service-orders';
const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json, application/pdf, */*' };

async function get(path) {
  const response = await fetch(`${api}${path}`, { headers });
  const body = Buffer.from(await response.arrayBuffer());
  return { status: response.status, type: response.headers.get('content-type') || '', disposition: response.headers.get('content-disposition') || '', body };
}
const asJson = (body) => { try { return JSON.parse(body.toString('utf8')); } catch { return undefined; } };
const message = (body) => { const json = asJson(body); return typeof json?.message === 'string' ? json.message : ''; };

function shape(value, depth = 0) {
  const pad = '  '.repeat(depth);
  if (Array.isArray(value)) return value.length ? `array(${value.length}) of\n${pad}  ${shape(value[0], depth + 1)}` : 'array(0)';
  if (value && typeof value === 'object') {
    return `object\n${Object.entries(value).map(([key, inner]) => `${pad}  ${key}: ${shape(inner, depth + 1)}`).join('\n')}`;
  }
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
    const url = new URL(value);
    return `url (host ${url.host}, file type ${(url.pathname.match(/\.([a-z0-9]+)$/i)?.[1] || 'none').toLowerCase()})`;
  }
  if (typeof value === 'string' && /^data:application\/pdf/i.test(value)) return 'data URL (PDF)';
  if (typeof value === 'string' && value.length > 200 && /^JVBERi0/.test(value)) return `base64 PDF (${value.length} chars)`;
  return value === null ? 'null' : typeof value;
}

const ids = (order) => [order?.parent_order_id, order?.order_id, order?.order_number, order?.order_ref,
  ...['items', 'orders', 'services', 'service_orders'].flatMap((key) => (Array.isArray(order?.[key]) ? order[key] : []).flatMap((item) => [item?.order_ref, item?.id]))]
  .filter((value) => value != null).map(String);

// 1. Find the parent order id for the reference (the invoice route takes the parent id).
const list = await get('/my-orders');
console.log(`my-orders: HTTP ${list.status}${list.status !== 200 ? ` (${message(list.body)})` : ''}`);
if (list.status !== 200) process.exit(1);
const listJson = asJson(list.body);
const orders = [listJson?.data, listJson?.data?.orders, listJson?.orders].find(Array.isArray) || [];
const match = orders.find((order) => ids(order).includes(reference));
if (!match) {
  console.log(`No order matching ${reference} among ${orders.length} orders for this account.`);
  if (orders[0]) console.log(`Order fields available: ${shape(orders[0])}`);
  process.exit(1);
}
const parentId = String(match.parent_order_id ?? match.order_id);
console.log(`${reference} -> parent order id ${parentId}`);

// 2. Order details, the endpoint that already works, for comparison.
const details = await get(`/order-details/${encodeURIComponent(parentId)}`);
const detailsJson = asJson(details.body);
const order = detailsJson?.data?.order ?? detailsJson?.data ?? detailsJson;
console.log(`order-details: HTTP ${details.status}${details.status !== 200 ? ` (${message(details.body)})` : ''}; payment_status ${order?.payment_status ?? 'not given'}`);

// 3. Invoice details with the same Authorization header.
const invoice = await get(`/invoice-details/${encodeURIComponent(parentId)}`);
const isPdf = invoice.body.subarray(0, 5).toString('latin1') === '%PDF-';
console.log(`invoice-details: HTTP ${invoice.status}; content-type "${invoice.type}"; ${invoice.body.length} bytes; PDF: ${isPdf ? 'yes' : 'no'}`);
if (invoice.disposition) console.log(`content-disposition: ${invoice.disposition.replace(/filename\*?=.*/i, 'filename=<present>')}`);
if (invoice.status !== 200) console.log(`message: ${message(invoice.body) || '(none)'}`);
else if (!isPdf) {
  const json = asJson(invoice.body);
  console.log(json ? `JSON shape:\n${shape(json)}` : 'Body is neither PDF nor JSON.');
}

await mkdir('.tmp/invoice-probe', { recursive: true });
const file = `.tmp/invoice-probe/invoice-${parentId.replace(/[^a-zA-Z0-9_-]/g, '_')}.${isPdf ? 'pdf' : asJson(invoice.body) ? 'json' : 'bin'}`;
await writeFile(file, invoice.body);
console.log(`Raw response saved to ${file} (git-ignored; contains your invoice data).`);
