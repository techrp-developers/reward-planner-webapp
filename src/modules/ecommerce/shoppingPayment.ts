// Shopping payment rules. The /v1/payment/* responses are not documented in the published API
// spec, so only explicit values are trusted:
// - a payment is successful only when the backend reports a paid/captured/verified status
//   (same rule as Services checkout) for this order;
// - the payable amount comes only from the backend's checkout quote, never from a display fallback.
import { isServicePaymentVerified } from '../../api/servicePaymentStatus';

type Record_ = Record<string, unknown>;
const asObject = (value: unknown): Record_ | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record_ : undefined;

/**
 * The payable amount from a checkout quote or order response (`payableAmount`, or the summary's
 * `payableAmount` / `finalPayable`, the fields the checkout already reads). Returns null when the
 * amount is missing or not a valid non-negative number. A missing amount is never treated as ₹0.
 */
export function readPayableAmount(response: unknown): number | null {
  const root = asObject(response);
  if (!root) return null;
  const data = asObject(root.data);
  const summary = asObject(root.summary) ?? asObject(data?.summary) ?? data ?? root;
  for (const value of [root.payableAmount, data?.payableAmount, summary.payableAmount, summary.finalPayable]) {
    if (value === undefined || value === null) continue;
    const amount = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : null;
  }
  return null;
}

/**
 * True only when the backend explicitly confirms that this order's payment succeeded. A generic
 * `success: true`, a pending or failed status, or a response naming a different order is not proof.
 */
export function isShoppingPaymentConfirmed(response: unknown, orderId: number): boolean {
  const root = asObject(response);
  if (!root) return false;
  const data = asObject(root.data);
  // Razorpay order ids ("order_…") are not shop order ids; any shop order id present must match.
  const ids = [root.orderId, root.order_id, data?.orderId, data?.order_id]
    .filter((id) => id !== undefined && id !== null && id !== '' && !/^order_/i.test(String(id)));
  if (ids.some((id) => String(id) !== String(orderId))) return false;
  return isServicePaymentVerified(root as Parameters<typeof isServicePaymentVerified>[0]);
}
