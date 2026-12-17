export const shoppingStatus = (status: unknown) => String(status ?? '').trim().toLowerCase();

export function shoppingAmount(...values: unknown[]) {
  for (const value of values) {
    const amount = typeof value === 'number' ? value :
      typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
    if (Number.isFinite(amount) && amount >= 0) return amount;
  }
  return undefined;
}

export const shoppingOrderTotal = (order, detail?) =>
  shoppingAmount(order?.total_amount, order?.total, detail?.total_amount, detail?.total);

export const shoppingOrderId = (order) => {
  return [order?.order_id, order?.id].map((value) => String(value ?? '')).find((id) => /^[1-9]\d*$/.test(id));
};

export const shoppingPaymentStatus = (order) => {
  if (typeof order?.payment_status !== 'string') return undefined;
  const status = shoppingStatus(order.payment_status);
  return status && !['unknown', 'unavailable', 'null', 'undefined'].includes(status) ? status : undefined;
};

export const shoppingImage = (...items) => items.flatMap((item) => [item?.image, item?.image_url, item?.thumbnail])
  .find((value) => typeof value === 'string' && value.trim() && !['null', 'undefined'].includes(value.trim()));

export const shoppingStatusLabel = (status: unknown) => {
  const value = shoppingStatus(status);
  if (!value) return 'Status unavailable';
  return value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
};

export function shoppingOrderItems(response, order) {
  const collections = [order?.items, response?.data?.items, response?.items]
    .filter(Array.isArray)
    .map((items) => items.filter((item) => item && typeof item === 'object' && !Array.isArray(item)));
  return collections.find((items) => items.length > 0) ?? collections[0];
}

export function normalizeShoppingOrder(response) {
  const payload = response?.data ?? response;
  if (response?.success === false || payload?.success === false) throw new Error('Order details are unavailable.');
  const order = payload?.order ?? response?.order ?? payload;
  if (!order || typeof order !== 'object' || Array.isArray(order) || !('id' in order || 'order_id' in order || 'status' in order)) {
    throw new Error('Order details are unavailable.');
  }
  const items = shoppingOrderItems(response, order);
  const summaries = [payload?.summary, response?.summary, order.summary];
  const summaryAmount = (field: string) => shoppingAmount(...summaries.map((summary) => summary?.[field]));
  const summaryRewardDiscount = summaryAmount('reward_discount');
  return {
    ...order, items,
    total_amount: shoppingAmount(
      order.total_amount, payload?.total_amount, response?.total_amount, summaryAmount('order_total'),
      order.total, payload?.total, response?.total,
    ),
    product_total: shoppingAmount(summaryAmount('item_total'), order.product_total, payload?.product_total, response?.product_total),
    shipping_total: shoppingAmount(summaryAmount('shipping_total'), order.shipping_total, payload?.shipping_total, response?.shipping_total),
    reward_discount: shoppingAmount(summaryRewardDiscount, order.reward_discount, payload?.reward_discount, response?.reward_discount),
    summary_reward_discount: summaryRewardDiscount,
    bag_discount: shoppingAmount(summaryAmount('bag_discount'), order.bag_discount, payload?.bag_discount, response?.bag_discount),
    reward_coins_used: shoppingAmount(order.reward_coins_used, payload?.reward_coins_used, response?.reward_coins_used),
    payment_status: shoppingPaymentStatus(order) ?? shoppingPaymentStatus(payload) ?? shoppingPaymentStatus(response),
    address: order.address ?? payload?.address ?? response?.address,
  };
}

export function shoppingItemTotal(item) {
  const price = shoppingAmount(item.price);
  const quantity = shoppingAmount(item.quantity);
  return shoppingAmount(item.item_total, item.total_amount, price == null || quantity == null ? undefined : price * quantity);
}

export function shoppingBreakdownMatchesTotal(order) {
  const { product_total, shipping_total, reward_discount, bag_discount } = order ?? {};
  const total = shoppingOrderTotal(order);
  const amounts = [product_total, shipping_total, reward_discount, bag_discount, total].map((value) => shoppingAmount(value));
  if (amounts.some((value) => value == null)) return undefined;
  const [products, shipping, rewards, bag, reported] = amounts.map((value) => Math.round(value * 100));
  return products + shipping - rewards - bag === reported;
}

export const shoppingDateRanges = ['all', '30d', '3m', '6m'] as const;
export type ShoppingDateRange = typeof shoppingDateRanges[number];

export function shoppingDateCutoff(range: ShoppingDateRange, now: Date) {
  if (range === 'all') return undefined;
  const first = new Date(now);
  if (range === '30d') first.setDate(first.getDate() - 30);
  else {
    const day = first.getDate();
    first.setDate(1);
    first.setMonth(first.getMonth() - (range === '3m' ? 3 : 6));
    first.setDate(Math.min(day, new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()));
  }
  return first.getTime();
}

export const shoppingStatusFilters = [
  { value: 'placed', label: 'Placed', states: ['placed'] },
  { value: 'processing', label: 'Processing', states: ['processing'] },
  { value: 'shipped', label: 'In Transit', states: ['shipped', 'in_transit'] },
  { value: 'delivered', label: 'Delivered', states: ['delivered', 'completed'] },
  { value: 'cancelled', label: 'Cancelled', states: ['cancelled', 'canceled'] },
  { value: 'pending_payment', label: 'Payment Pending', states: ['pending_payment', 'payment_pending'] },
];

export const isCancelledShoppingOrder = (status: unknown) => ['cancelled', 'canceled'].includes(shoppingStatus(status));

export function shipmentStage(status: unknown) {
  const stages = [['placed'], ['processing'], ['shipped', 'in_transit'], ['delivered', 'completed']];
  return stages.findIndex((states) => states.includes(shoppingStatus(status)));
}
