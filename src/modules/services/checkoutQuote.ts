// src/modules/services/checkoutQuote.ts
// Reads the backend's checkout quote (GET /v1/service-checkout/*-preview → data.summary) without doing
// any arithmetic: the payable, discount, coins, GST split and fee notices are shown exactly as returned.

type Money = number | null;

export interface CheckoutQuote {
  itemTotal: Money;
  discount: Money;
  /** Coins the backend actually applied to this quote. */
  appliedCoins: number;
  /** Rupee benefit of those coins, from the backend bill (includes the lower GST). */
  coinBenefit: Money;
  finalPayable: Money;
  tax: { taxable: Money; gst: Money; govtFee: Money; followUpFee: Money } | null;
  feeNotices: string[];
  hasAdditionalFees: boolean | null;
  earnCoins: number;
  /** Most coins this customer can use: eligibility x wallet balance, 0 when redemption is off. */
  walletMaxCoins: number;
  redemptionEnabled: boolean;
  redemptionNote: string | null;
}

const money = (value: unknown): Money => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const count = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export function readCheckoutQuote(data: any): CheckoutQuote | null {
  const s = data?.summary;
  if (!s || typeof s !== 'object') return null;
  const wallet = s.wallet_capabilities || {};
  const tb = s.tax_breakdown;
  const notices = Array.isArray(s.additional_fee_notices) ? s.additional_fee_notices : s.additional_fee_notices ? [s.additional_fee_notices] : [];
  return {
    itemTotal: money(s.item_total),
    discount: money(s.discount),
    appliedCoins: count(wallet.applied_redeem_coins ?? s.redeem_coins),
    coinBenefit: money(s.bill?.totals?.rp_benefit),
    finalPayable: money(s.final_payable_amount ?? s.total),
    tax: tb ? { taxable: money(tb.taxable_amount), gst: money(tb.gst_amount), govtFee: money(tb.govt_fee_amount), followUpFee: money(tb.follow_up_fee_amount) } : null,
    feeNotices: notices.map(String).filter(Boolean),
    hasAdditionalFees: typeof s.has_additional_fees === 'boolean' ? s.has_additional_fees : null,
    earnCoins: count(wallet.earn_coins ?? s.earn_coins),
    walletMaxCoins: wallet.redemption_enabled === false ? 0 : count(wallet.max_redeem_coins),
    redemptionEnabled: wallet.redemption_enabled !== false,
    redemptionNote: typeof (s.redemption_refused_reason ?? wallet.unavailable_reason) === 'string' ? (s.redemption_refused_reason ?? wallet.unavailable_reason) : null,
  };
}

/** The payable in paise, or null when the backend gave no usable amount. */
export function quotePaise(quote: CheckoutQuote | null): number | null {
  const value = quote?.finalPayable;
  if (value == null || value < 0) return null;
  const paise = Math.round(value * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Rupees for display: whole amounts without paise, otherwise always two decimals (₹274.20). */
export function formatRupees(value: number): string {
  return value.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 });
}
