import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { filterServices, filterServiceCategories, getCategoryLayout, loadServiceCatalog } from '../src/modules/services/serviceCatalog.ts';
import { createSubmissionGate } from '../src/modules/services/submissionGate.ts';
import { isServicePaymentVerified } from '../src/api/servicePaymentStatus.ts';

assert.equal(getCategoryLayout({ id: 4 }), 'wide');
assert.equal(getCategoryLayout({ id: 2 }), 'standard');
assert.equal(getCategoryLayout({ id: 99, layout: 'wide' }), 'wide');
const items = [{ id: 1, name: 'PAN Card', description: 'Document help' }, { id: 2, name: 'ITR Filing', category_name: 'Tax', description: 'Income support' }];
assert.deepEqual(filterServices(items, 'pAn').map(item => item.id), [1]);
assert.deepEqual(filterServices(items, 'TAX').map(item => item.id), [2]);
assert.deepEqual(filterServices(items, 'TAX', false), []);
assert.deepEqual(filterServices(items, 'income').map(item => item.id), [2]);
assert.deepEqual(filterServices(items, ''), items);
assert.deepEqual(filterServices(items, 'missing'), []);
assert.deepEqual(filterServices(items, ' PAN ').map(item => item.id), [1]);
const searchCategories = [{ id: 3, name: 'Government Documents' }, { id: 2, name: 'Insurance' }, { id: 4, name: 'Mutual Fund' }];
const categoryServices = [{ name: 'PAN Card', category_id: '3' }, { name: 'Health Cover', category_name: 'Insurance' }];
assert.deepEqual(filterServiceCategories(searchCategories, categoryServices, 'pan').map(item => item.id), [3]);
assert.deepEqual(filterServiceCategories(searchCategories, categoryServices, 'health').map(item => item.id), [2]);
assert.deepEqual(filterServiceCategories(searchCategories, categoryServices, 'mutual').map(item => item.id), [4]);
assert.deepEqual(filterServiceCategories(searchCategories, categoryServices, 'missing'), []);
assert.deepEqual(filterServiceCategories(searchCategories, categoryServices, ' '), searchCategories);
assert.deepEqual(filterServices([{ name: 'Home Set Up Pack' }, { name: 'Tax Pack' }], 'tax').map(item => item.name), ['Tax Pack']);
const catalogRequests = [];
const catalogPages = [
  [{ id: 1, status: 1 }, { id: 2, status: 0 }],
  [{ id: '1', status: 1 }, { id: 8, status: '1' }],
  [{ id: 9 }],
];
assert.deepEqual((await loadServiceCatalog(async (page, limit) => {
  catalogRequests.push({ page, limit });
  return catalogPages[page - 1];
}, 2)).map(({ id }) => id), [1, 8, 9]);
assert.deepEqual(catalogRequests, [{ page: 1, limit: 2 }, { page: 2, limit: 2 }, { page: 3, limit: 2 }]);
assert.deepEqual(await loadServiceCatalog(async () => []), []);
await assert.rejects(loadServiceCatalog(async () => [{ id: 8 }], 1), /did not return a new page/);
await assert.rejects(loadServiceCatalog(async (page) => {
  if (page === 2) throw new Error('Page load failed');
  return [{ id: 8 }];
}, 1), /Page load failed/);
const gate = createSubmissionGate();
assert.equal(gate.acquire(), true);
assert.equal(gate.acquire(), false);
gate.release(); assert.equal(gate.acquire(), true);
assert.equal(isServicePaymentVerified({ success: false, status: 'paid' }), false);
assert.equal(isServicePaymentVerified({ success: true, data: { payment_status: 'pending' } }), false);
assert.equal(isServicePaymentVerified({ success: true, data: { payment_status: 'paid' } }), true);
assert.equal(isServicePaymentVerified({ status: 'captured' }), true);
assert.equal(isServicePaymentVerified({ success: true }), false);
assert.equal(isServicePaymentVerified({ success: true, status: 'success' }), false);
assert.equal(isServicePaymentVerified({ success: true, data: { payment_status: 'failed' } }), false);
assert.equal(isServicePaymentVerified({ success: true, data: { payment_status: 'cancelled' } }), false);
assert.equal(isServicePaymentVerified({ verified: true }), true);
assert.equal(isServicePaymentVerified({}), false);

// Test deduplication, fresh reuse, manual invalidation and cancellation in the installed Query implementation.
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
let calls = 0;
const options = { queryKey: ['test-catalog'], staleTime: 60_000, queryFn: async () => { calls++; return items; } };
await Promise.all([client.fetchQuery(options), client.fetchQuery(options)]);
assert.equal(calls, 1);
await client.fetchQuery(options); assert.equal(calls, 1);
await client.invalidateQueries({ queryKey: options.queryKey });
await client.fetchQuery(options); assert.equal(calls, 2);
let aborted = false;
const pending = client.fetchQuery({ queryKey: ['test-cancel'], queryFn: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); })) }).catch(() => {});
await client.cancelQueries({ queryKey: ['test-cancel'] }); await pending;
assert.equal(aborted, true); client.clear();
console.log('Passed: category IDs/layout metadata, search semantics, synchronous duplicate guard, query deduplication/cache/invalidation/cancellation.');
