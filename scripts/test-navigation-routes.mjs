import assert from 'node:assert/strict';
import test from 'node:test';
import { getModuleIndexFromPath, isRouteActive } from '../src/components/layout/navigationRoutes.ts';

test('route matching accepts exact and nested paths only', () => {
  assert.equal(isRouteActive('/services', '/services'), true);
  assert.equal(isRouteActive('/services/detail/13', '/services'), true);
  assert.equal(isRouteActive('/services-old', '/services'), false);
  assert.equal(isRouteActive('/profile', '/services'), false);
  assert.equal(isRouteActive('/', '/'), true);
  assert.equal(isRouteActive('/profile', '/'), false);
});

test('dashboard, services, and products map to their route group', () => {
  assert.equal(getModuleIndexFromPath('/'), 0);
  assert.equal(getModuleIndexFromPath('/services/detail/13'), 1);
  assert.equal(getModuleIndexFromPath('/insurance/quote'), 1);
  assert.equal(getModuleIndexFromPath('/tax/filing'), 1);
  assert.equal(getModuleIndexFromPath('/store/category/tools'), 2);
  assert.equal(getModuleIndexFromPath('/deals/sale'), 2);
  assert.equal(getModuleIndexFromPath('/product/item/5'), 2);
});

test('standalone wallet, profile, orders, fitness, and unrelated paths have no main tab', () => {
  for (const pathname of ['/rewards-wallet', '/profile', '/orders', '/step-counter', '/measurements', '/my-plan', '/support']) {
    assert.equal(getModuleIndexFromPath(pathname), -1);
  }
});

test('nested payments and bus paths map accurately without prefix collisions', () => {
  assert.equal(getModuleIndexFromPath('/bbps/recharge'), 3);
  assert.equal(getModuleIndexFromPath('/bus/results'), 4);
  assert.equal(getModuleIndexFromPath('/business'), -1);
  assert.equal(getModuleIndexFromPath('/service-catalog'), -1);
  assert.equal(getModuleIndexFromPath('/products'), -1);
});
