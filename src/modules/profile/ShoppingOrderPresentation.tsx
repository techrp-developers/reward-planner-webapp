import { applyImagePlaceholder, getImageUrl } from '../../api/client';
import { shoppingAmount, shoppingStatus, shoppingStatusLabel } from './shoppingOrderData';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const shoppingFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]';
export const shoppingCard = 'min-w-0 rounded-[20px] border border-[#e9e1f0] bg-white shadow-[0_4px_18px_#35144f08]';
export const shoppingHero = 'rounded-[20px] bg-linear-to-br from-[#21153e] via-[#4B0082] to-[#681bb3] text-white';
export const shoppingButton = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#f4edf9] px-4 text-sm font-semibold text-[#4B0082] hover:bg-[#ede1f7] ${shoppingFocus}`;

export function formatShoppingAmount(value: unknown) {
  const amount = shoppingAmount(value);
  return amount == null ? undefined : money.format(amount);
}

export function formatShoppingDate(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : undefined;
}

const tones = {
  placed: 'bg-blue-50 text-blue-800',
  processing: 'bg-purple-50 text-purple-800',
  shipped: 'bg-indigo-50 text-indigo-800',
  in_transit: 'bg-indigo-50 text-indigo-800',
  delivered: 'bg-emerald-50 text-emerald-800',
  completed: 'bg-emerald-50 text-emerald-800',
  cancelled: 'bg-rose-50 text-rose-800',
  canceled: 'bg-rose-50 text-rose-800',
  paid: 'bg-emerald-50 text-emerald-800',
  pending: 'bg-amber-50 text-amber-900',
  payment_pending: 'bg-amber-50 text-amber-900',
  pending_payment: 'bg-amber-50 text-amber-900',
  failed: 'bg-rose-50 text-rose-800',
  payment_failed: 'bg-rose-50 text-rose-800',
};

export function ShoppingStatusBadge({ value, payment = false }: { value: unknown; payment?: boolean }) {
  const status = shoppingStatus(value);
  const text = status === 'in_transit' || status === 'shipped' ? 'In Transit' :
    ['pending_payment', 'payment_pending'].includes(status) ? 'Payment pending' :
      status === 'canceled' ? 'Cancelled' : shoppingStatusLabel(value);
  const display = payment && !/^payment /i.test(text) ? `Payment ${text.toLowerCase()}` : text;
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${tones[status] ?? 'bg-gray-100 text-gray-700'}`}>{display}</span>;
}

export function ShoppingOrderPhoto({ image }: { image: unknown }) {
  return <img key={typeof image === 'string' ? image : 'placeholder'} src={getImageUrl(image)} alt="" loading="lazy"
    className="size-16 shrink-0 rounded-xl border border-[#eee7f2] bg-[#faf7fc] object-contain p-1 sm:size-18" onError={applyImagePlaceholder} />;
}
