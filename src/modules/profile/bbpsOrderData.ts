export type BbpsOrder = {
  id?: string | number;
  transaction_id?: string | number;
  operator_name?: string;
  logo_url?: string;
  operator_category_name?: string;
  category_name?: string;
  utility_acc_no?: string | number;
  sender_name?: string;
  created_at?: string;
  final_status?: string;
  bbps_status?: string;
  amount?: string | number;
  bill_amount?: string | number;
  processing_fee?: string | number;
  discount_amount?: string | number;
  total_amount?: string | number;
  failure_reason?: string;
  refund_reference?: string | number;
  refund_amount?: string | number;
  refund_status?: string;
};

export const bbpsTimeOptions = [
  { value: 'all', label: 'All time' }, { value: '30d', label: 'Last 30 days' },
  { value: '3m', label: 'Last 3 months' }, { value: '6m', label: 'Last 6 months' },
] as const;
export const bbpsStatusOptions = [
  { value: 'all', label: 'All' }, { value: 'SUCCESS', label: 'Success' }, { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' }, { value: 'REFUNDED', label: 'Refunded' },
] as const;

export type BbpsFilters = {
  time: typeof bbpsTimeOptions[number]['value'];
  status: typeof bbpsStatusOptions[number]['value'];
};

export const defaultBbpsFilters: BbpsFilters = { time: 'all', status: 'all' };
export const orderText = (value: unknown) =>
  typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';

export const bbpsStatus = (order: BbpsOrder) => (orderText(order.final_status) || orderText(order.bbps_status)).toUpperCase();
export const bbpsReference = (order: BbpsOrder) => orderText(order.transaction_id) || orderText(order.id);

export function bbpsStatusGroup(status: string) {
  if (status === 'PAID') return 'SUCCESS';
  if (['INIT', 'RETRYING'].includes(status)) return 'PENDING';
  if (status === 'CANCELED') return 'CANCELLED';
  return status;
}

export function maskBbpsAccount(value: unknown) {
  const account = orderText(value);
  if (!account) return '';
  return account.length <= 4 ? '••••' : `•••• ${account.slice(-4)}`;
}

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export function bbpsMoney(value: unknown) {
  const amount = typeof value === 'number' ? value :
    typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isFinite(amount) && amount >= 0 ? money.format(amount) : undefined;
}

export function bbpsDate(value?: string) {
  const date = new Date(value ?? '');
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : undefined;
}

export function readBbpsFilters(params: URLSearchParams): BbpsFilters {
  return {
    time: bbpsTimeOptions.find(({ value }) => value === params.get('time'))?.value ?? 'all',
    status: bbpsStatusOptions.find(({ value }) => value === params.get('status'))?.value ?? 'all',
  };
}

export function bbpsCutoff(range: BbpsFilters['time'], today: Date) {
  if (range === 'all') return undefined;
  const cutoff = new Date(today);
  if (range === '30d') cutoff.setDate(cutoff.getDate() - 30);
  else {
    const day = cutoff.getDate();
    cutoff.setDate(1);
    cutoff.setMonth(cutoff.getMonth() - (range === '3m' ? 3 : 6));
    cutoff.setDate(Math.min(day, new Date(cutoff.getFullYear(), cutoff.getMonth() + 1, 0).getDate()));
  }
  return cutoff.getTime();
}
