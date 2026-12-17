import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.SERVICES_TEST_ORIGIN || 'http://localhost:5173/employee-login');
const api = 'https://rewardplanners.com/api/crm/v1';
const output = '.services-validation/service-order-history';
const firstId = 'fixture-parent-marriage';
const directId = 'fixture-parent-tax';
const statusId = 'fixture-parent-address';
const unknownId = 'fixture-parent-unknown';
const firstImage = 'https://cdn.rewardplanners.com/services/marriage-fixture.jpg';
const order = (id, service_name, status = 'in_progress') => ({
  parent_order_id: id, service_name, status, created_at: '2026-11-27T10:00:00+05:30', total_amount: 1,
});
const first = order(firstId, 'Marriage Certificate', 'pending_payment');
const direct = {
  ...order(directId, 'Tax Filing'), total_amount: 450, rewards: { earned: 0 }, reward_coins_used: 4,
  items: [{ id: 321, service_name: 'Tax Filing', order_ref: 'SP-ORD-321', service_image: 'services/tax-fixture.jpg', payment_status: 'pending' }],
};
const statusOnly = {
  ...order(statusId, 'Address Update'), image_url: 'services/address-fixture.jpg', reward_coins_earned: 30, order_ref: 'SP-ORD-758',
};
const unknown = order(unknownId, 'Unknown Payment');
const distant = Array.from({ length: 24 }, (_, index) => order(`offscreen-${index}`, `Other Booking ${index + 1}`));
const dated = [
  ['At 30 days', '2027-03-01T10:00:00Z', 'in_progress', 'paid'],
  ['Before 30 days', '2027-03-01T09:59:59.999Z', 'processing', 'paid'],
  ['At 3 months', '2026-12-31T10:00:00Z', 'pending_payment', 'pending'],
  ['Before 3 months', '2026-12-31T09:59:59.999Z', 'order_confirmed', 'paid'],
  ['At 6 months', '2026-09-30T10:00:00Z', 'delivered', 'paid'],
  ['Before 6 months', '2026-09-30T09:59:59.999Z', 'canceled', 'paid'],
  ['Future booking', '2027-04-01T10:00:00Z', 'failed', 'failed'],
  ['Undated booking', 'unknown', 'completed', 'paid'],
].map(([name, created_at, status, payment_status], index) => ({
  ...order(`dated-${index}`, name, status), created_at, payment_status, reward_coins_earned: 0, image_url: 'services/tax-fixture.jpg', order_ref: `SP-ORD-${800 + index}`,
}));
const history = [first, direct, statusOnly, unknown, ...distant, ...dated];
const marriageDetails = {
  ...first, reward_coins_earned: 600, reward_coins_used: 0, rewards: { earned: 600 },
  items: [{
    id: 137, service_id: 8, variant_id: 22, order_ref: 'SP-ORD-1137', service_name: 'Marriage Certificate',
    status: 'documents_uploaded', payment_status: 'paid', image_url: firstImage, reward_coins_earned: 600, reward_coins_used: 0,
  }],
};
const details = new Map([[firstId, marriageDetails], [statusId, statusOnly], [unknownId, unknown], ...distant.map((item) => [item.parent_order_id, item])]);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
});

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1350 }, reducedMotion: 'reduce', timezoneId: 'UTC' });
  await context.addInitScript(() => {
    sessionStorage.setItem('rp_access_token', 'service-history-test-session');
    localStorage.setItem('rp_sticky_notes_data_v1', '[{"id":"closed-test-note","isOpen":false}]');
  });
  const calls = [];
  const writes = [];
  let concurrentDetails = 0;
  let maxDetails = 0;
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET') {
      writes.push(request.method());
      return route.abort();
    }
    if (url.origin === base.origin && !/^\/(?:api|v1)(?:\/|$)/.test(url.pathname)) return route.continue();
    if (url.hostname === 'cdn.rewardplanners.com' && url.pathname.endsWith('-fixture.jpg')) {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ede0fa"/><rect x="22" y="18" width="56" height="64" rx="8" fill="#67449a"/><path d="M34 37h32M34 51h32M34 65h21" stroke="white" stroke-width="4" stroke-linecap="round"/></svg>',
      });
    }
    if (!url.href.startsWith(`${api}/`)) return route.abort();
    const path = url.pathname.slice('/api/crm/v1'.length);
    calls.push(path);
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/user-info') return ok({ id: 17, name: 'Service Tester' });
    if (path === '/terms/current-status') return ok({ terms_accepted: true });
    if (path === '/service-orders/my-orders') return ok({ orders: history });
    if (path.includes('/service-orders/order-details/')) {
      const id = path.split('/').at(-1);
      concurrentDetails += 1;
      maxDetails = Math.max(maxDetails, concurrentDetails);
      try {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return await ok(details.get(id));
      } finally {
        concurrentDetails -= 1;
      }
    }
    if (path.includes('/service-orders/payment-status/')) return ok(path.endsWith(statusId) || path.endsWith(firstId) ? { payment_status: 'paid' } : {});
    return ok([]);
  });

  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2027-03-31T10:00:00Z'));
  await page.goto(`${base.href}/orders`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: /Service Orders/ }).click();
  const getCard = (name) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const marriage = getCard('Marriage Certificate');
  const tax = getCard('Tax Filing');
  const address = getCard('Address Update');
  const missing = getCard('Unknown Payment');
  const count = (suffix) => calls.filter((path) => path.endsWith(suffix)).length;
  await marriage.getByText('+600 RP Coins earned', { exact: true }).waitFor();
  await marriage.getByText('SP-ORD-1137', { exact: true }).waitFor();
  await marriage.getByText(/Payment paid/i).waitFor();
  await marriage.getByText('documents uploaded', { exact: true }).waitFor();
  await marriage.getByText('27 Nov 2026', { exact: true }).waitFor();
  assert.equal(await marriage.locator('img').getAttribute('src'), firstImage);
  assert.equal(await marriage.getByText('0 RP Coins used').count(), 0);
  await tax.getByText('0 RP Coins earned', { exact: true }).waitFor();
  await tax.getByText('4 RP Coins used', { exact: true }).waitFor();
  await tax.getByText(/Payment pending/i).waitFor();
  assert.match(await tax.locator('img').getAttribute('src'), /\/services\/tax-fixture\.jpg$/);
  await address.getByText(/Payment paid/i).waitFor();
  assert.equal(await missing.getByText(/RP Coins|Payment (Paid|Unavailable)/i).count(), 0);
  assert.equal(count(`/order-details/${directId}`), 0);
  assert.equal(count(`/payment-status/${firstId}`), 0);
  assert.equal(count(`/payment-status/${statusId}`), 1);
  assert.ok(maxDetails > 1 && maxDetails <= 3, `Expected bounded detail reads, observed ${maxDetails}`);
  assert.equal(count('/order-details/offscreen-23'), 0);
  console.log('PASS history fields, enriched rewards and CDN image, payment fallback and a maximum of', maxDetails, 'concurrent detail calls');

  const filter = page.getByRole('button', { name: /^Filters/ });
  const dialog = page.getByRole('dialog', { name: 'Filter Orders' });
  const choose = (name) => dialog.getByText(name, { exact: true }).click();
  const applyButton = dialog.getByRole('button', { name: 'Apply Filters' });
  const options = ['All time', 'Last 30 days', 'Last 3 months', 'Last 6 months', 'All', 'In Progress', 'Pending', 'Completed / Delivered', 'Cancelled'];
  const checkDefaults = async () => {
    for (const name of ['All time', 'All']) {
      assert.equal(await dialog.getByRole('radio', { name, exact: true }).isChecked(), true);
      const style = await dialog.getByText(name, { exact: true }).evaluate((chip) => {
        const { backgroundImage, color, boxShadow } = getComputedStyle(chip);
        return { backgroundImage, color, boxShadow };
      });
      assert.match(style.backgroundImage, /linear-gradient/);
      assert.equal(style.color, 'rgb(255, 255, 255)');
      assert.notEqual(style.boxShadow, 'none');
    }
    assert.equal(await dialog.getByText('Pending', { exact: true }).evaluate((chip) => getComputedStyle(chip).backgroundImage), 'none');
  };
  const apply = async () => {
    await applyButton.click();
    await dialog.waitFor({ state: 'hidden' });
  };
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 890 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const cardBounds = await marriage.boundingBox();
    assert.ok(cardBounds.width <= width && cardBounds.x >= 0);
    await page.screenshot({ path: `${output}/history-${width}.png`, animations: 'disabled' });
    await filter.click();
    await dialog.waitFor();
    await checkDefaults();
    assert.equal(await dialog.getByRole('radio').count(), options.length);
    const statusChips = await Promise.all(options.slice(4).map((name) => dialog.getByText(name, { exact: true }).boundingBox()));
    assert.deepEqual(statusChips.map(({ y }) => y), [
      statusChips[0].y, statusChips[0].y, statusChips[0].y, statusChips[3].y, statusChips[3].y,
    ]);
    assert.ok(statusChips[3].y > statusChips[0].y);
    await page.screenshot({ path: `${output}/filters-${width}.png`, animations: 'disabled' });
    await choose('Last 30 days');
    await choose('Pending');
    assert.equal(await dialog.getByRole('radio', { name: 'Last 30 days' }).isChecked(), true);
    assert.equal(await dialog.getByRole('radio', { name: 'Pending', exact: true }).isChecked(), true);
    const panel = await dialog.boundingBox();
    assert.ok(width === 390 ? Math.abs(panel.y + panel.height - 890) < 2 && panel.width === width : panel.y > 0 && panel.x > 0 && panel.y + panel.height < 890);
    assert.ok(panel.width <= 560);
    const applyBounds = await applyButton.boundingBox();
    const resetBounds = await dialog.getByRole('button', { name: 'Reset' }).boundingBox();
    assert.ok(applyBounds.height >= 48 && applyBounds.width >= panel.width - 50);
    assert.ok(resetBounds.y < (await dialog.getByText('Order Time', { exact: true }).boundingBox()).y);
    assert.ok((await dialog.getByText('Last 30 days', { exact: true }).boundingBox()).height >= 44);
    if (width === 820) await page.mouse.click(8, 8);
    else if (width === 390) await dialog.getByRole('button', { name: 'Close filters' }).click();
    else await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-haspopup') === 'dialog');
    assert.equal(new URL(page.url()).search, '');
    console.log(`PASS ${width}px card layout, accessible filter presentation and draft dismissal`);
  }

  await page.setViewportSize({ width: 390, height: 390 });
  await filter.click();
  await checkDefaults();
  const optionArea = dialog.getByRole('group', { name: 'Order Time' }).locator('..');
  const area = await optionArea.boundingBox();
  for (const name of options) {
    const chip = await dialog.getByText(name, { exact: true }).boundingBox();
    assert.ok(chip.height >= 44 && chip.y >= area.y && chip.y + chip.height <= area.y + area.height, `${name} must be fully visible at 390 × 390`);
  }
  await page.screenshot({ path: `${output}/filters-390-short.png`, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 320 });
  const applyBeforeScroll = await applyButton.boundingBox();
  const finalOption = dialog.getByText('Cancelled', { exact: true });
  await finalOption.scrollIntoViewIfNeeded();
  assert.ok(await optionArea.evaluate((element) => element.scrollTop > 0));
  const applyAfterScroll = await applyButton.boundingBox();
  assert.equal(applyAfterScroll.y, applyBeforeScroll.y);
  assert.ok(applyAfterScroll.y + applyAfterScroll.height <= 320);
  const allTime = dialog.getByRole('radio', { name: 'All time', exact: true });
  await allTime.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await dialog.getByRole('radio', { name: 'Last 30 days', exact: true }).isChecked(), true);
  await dialog.getByRole('button', { name: 'Reset' }).click();
  await checkDefaults();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1440, height: 890 });
  console.log('PASS all nine options fit at 390 × 390, the Apply button stays visible during scrolling, and keyboard selection works');

  const search = page.getByRole('searchbox', { name: 'Search service orders' });
  const historyReads = count('/my-orders');
  const setFilters = async (time, status) => {
    await filter.click();
    await dialog.waitFor();
    await choose(time);
    await choose(status);
    assert.equal(await dialog.getByRole('radio', { name: time, exact: true }).isChecked(), true);
    assert.equal(await dialog.getByRole('radio', { name: status, exact: true }).isChecked(), true);
    await apply();
  };
  await tax.getByText(/Payment pending/i).waitFor();
  assert.match(await tax.getByText('in progress', { exact: true }).locator('..').getAttribute('class'), /bg-blue/);
  assert.match(await tax.getByText(/Payment pending/i).getAttribute('class'), /bg-amber/);
  assert.match(await marriage.getByText(/Payment paid/i).getAttribute('class'), /bg-emerald/);

  await setFilters('Last 30 days', 'In Progress');
  await page.getByLabel('2 active filters').waitFor();
  await getCard('At 30 days').waitFor();
  assert.equal(await getCard('Before 30 days').count(), 0);
  await search.fill('At 30');
  assert.equal(await page.getByRole('article').count(), 1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.waitForURL((url) => !url.searchParams.has('q'), { timeout: 5000 });
  assert.equal(new URL(page.url()).searchParams.get('time'), '30d');
  await search.fill('At 30');
  await page.waitForURL((url) => url.searchParams.get('q') === 'At 30');
  await search.press('Control+a');
  await search.press('Backspace');
  await page.waitForURL((url) => !url.searchParams.has('q'), { timeout: 5000 });
  await setFilters('Last 3 months', 'All');
  assert.equal(new URL(page.url()).search, '?time=3m');
  await getCard('At 3 months').waitFor();
  assert.equal(await getCard('Before 3 months').count(), 0);
  assert.equal(await getCard('Future booking').count(), 0);
  assert.equal(await getCard('Undated booking').count(), 0);
  await setFilters('Last 6 months', 'Completed / Delivered');
  const completed = getCard('At 6 months');
  await completed.waitFor();
  assert.match(await completed.getByText('delivered', { exact: true }).locator('..').getAttribute('class'), /bg-emerald/);
  assert.equal(await page.getByRole('article').count(), 1);
  await setFilters('Last 6 months', 'All');
  assert.equal(await getCard('Before 6 months').count(), 0);
  await setFilters('All time', 'Pending');
  await getCard('At 3 months').waitFor();
  assert.equal(await tax.count(), 0, 'Payment pending stays separate from the service processing filter');
  await setFilters('All time', 'Cancelled');
  const cancelled = getCard('Before 6 months');
  await cancelled.waitFor();
  assert.match(await cancelled.getByText('canceled', { exact: true }).locator('..').getAttribute('class'), /bg-rose/);
  await filter.click();
  await dialog.getByRole('button', { name: 'Reset' }).click();
  assert.equal(await dialog.getByRole('radio', { name: 'All time' }).isChecked(), true);
  assert.equal(await dialog.getByRole('radio', { name: 'All', exact: true }).isChecked(), true);
  assert.equal(new URL(page.url()).searchParams.get('status'), 'cancelled');
  await apply();
  assert.equal(await page.getByLabel('1 active filters').count(), 0);
  assert.equal(new URL(page.url()).search, '');
  assert.equal(count('/my-orders'), historyReads);
  console.log('PASS date boundaries, status grouping, search with filters, Apply, Reset and no history refetch');

  await search.fill('SP-ORD-1137');
  await page.waitForURL((url) => url.searchParams.get('q') === 'SP-ORD-1137');
  await page.waitForFunction(() => document.querySelectorAll('article').length === 1);
  assert.equal(await page.getByRole('article').count(), 1);
  await marriage.waitFor();
  await search.fill('Unknown Payment');
  await missing.waitFor();
  assert.equal(await missing.getByText(/Payment (Paid|Unavailable)|RP Coins/i).count(), 0);
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/order-details/offscreen-23')),
    search.fill('other booking 24'),
  ]);
  const distantCard = getCard('Other Booking 24');
  await distantCard.waitFor();
  assert.equal(count('/order-details/offscreen-22'), 0);
  await setFilters('Last 6 months', 'All');
  await search.fill('marriage certificate');
  await page.waitForURL((url) => url.searchParams.get('q') === 'marriage certificate');
  assert.equal(count(`/order-details/${firstId}`), 1);
  await marriage.getByRole('link', { name: 'View order' }).click();
  await page.getByRole('heading', { name: 'Service Order Confirmed' }).waitFor();
  await page.goBack();
  assert.equal(new URL(page.url()).searchParams.get('q'), 'marriage certificate');
  assert.equal(new URL(page.url()).searchParams.get('time'), '6m');
  await marriage.getByText('+600 RP Coins earned').waitFor();
  assert.equal(count(`/order-details/${firstId}`), 2, 'Expected one listing read and one fresh detail page read');
  assert.deepEqual(writes, []);
  console.log('PASS search, enriched status filter, viewport-only reads, back-navigation cache and View order');
} finally {
  await browser.close();
}
