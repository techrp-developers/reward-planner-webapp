import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleForPath, ordersDestination, profileLinkState, readProfileModule } from '../src/modules/profile/profileNavigation.ts';

test('each module maps to its own orders page', () => {
  const cases = [
    ['/store', '/orders/shopping'], ['/deals', '/orders/shopping'], ['/product/1606', '/orders/shopping'],
    ['/cart', '/orders/shopping'], ['/checkout', '/orders/shopping'], ['/orders/shopping/88', '/orders/shopping'],
    ['/services', '/services/orders'], ['/services/category/1', '/services/orders'], ['/services/detail/13', '/services/orders'],
    ['/services/cart', '/services/orders'], ['/services/checkout', '/services/orders'], ['/services/orders/ORDER-1', '/services/orders'],
    ['/insurance/quote', '/services/orders'],
    ['/bbps', '/orders/bbps'], ['/orders/bbps/TX-1', '/orders/bbps'],
    ['/', '/orders'], ['/step-counter', '/orders'], ['/rewards-wallet', '/orders'], ['/games/quiz', '/orders'],
    ['/bus/results', '/orders'], ['/profile', '/orders'], ['/orders', '/orders'],
  ];
  for (const [path, destination] of cases) {
    assert.equal(ordersDestination[readProfileModule(profileLinkState(path))], destination, path);
  }
});

test('lookalike paths are not mistaken for a module', () => {
  assert.equal(moduleForPath('/products-old'), 'default');
  assert.equal(moduleForPath('/productivity'), 'default');
  assert.equal(moduleForPath('/services-old'), 'default');
  assert.equal(moduleForPath('/bbps-help'), 'default');
  assert.equal(moduleForPath('/store/'), 'products');
});

test('direct visits and unexpected history state use the default destination', () => {
  for (const state of [null, undefined, {}, { profileModule: 'admin' }, { profileModule: 1 }, 'products']) {
    assert.equal(readProfileModule(state), 'default');
  }
});
