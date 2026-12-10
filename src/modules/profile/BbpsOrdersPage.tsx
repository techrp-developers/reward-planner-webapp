import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowLeft, ArrowRight, CalendarDays, CreditCard, Flame, Landmark, ReceiptText, RefreshCw, Search, Smartphone, X, Zap } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fetchBbpsOrderHistory } from '../../api/bbpsApi';
import { getApiSession, getImageUrl } from '../../api/client';
import BbpsOrderFilters from './BbpsOrderFilters';
import {
  bbpsCutoff, bbpsDate, bbpsMoney, bbpsReference, bbpsStatus, bbpsStatusGroup, maskBbpsAccount,
  orderText, readBbpsFilters, type BbpsFilters, type BbpsOrder,
} from './bbpsOrderData';

const tones = {
  SUCCESS: 'bg-emerald-50 text-emerald-800', PENDING: 'bg-amber-50 text-amber-900',
  FAILED: 'bg-rose-50 text-rose-800', REFUNDED: 'bg-teal-50 text-teal-800', CANCELLED: 'bg-rose-50 text-rose-800',
};
// BBPS listing amber theme (list only; BBPS Order Details keeps the purple styles below).
const amberFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b45309]';
const amberBase = `inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 ${amberFocus}`;
const amberCard = 'min-w-0 rounded-[22px] border border-[#f1e6d6] bg-white/95 shadow-[0_6px_20px_-12px_#4a2a0a33,0_1px_2px_#4a2a0a0a]';
const amberButton = `${amberBase} bg-[linear-gradient(135deg,#fff7ed,#ffedd5)] text-[#9a3412] ring-1 ring-inset ring-[#fbd9b0] hover:bg-[linear-gradient(135deg,#ffedd5,#fed7aa)] disabled:cursor-not-allowed motion-safe:transition-colors`;
// White focus ring on the dark orange header.
const amberHeroButton = 'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white border border-white/30 bg-white/12 text-white shadow-[0_8px_20px_-10px_#2a0f00cc,inset_0_1px_0_#ffffff33] backdrop-blur-sm hover:bg-white/20 motion-safe:transition-colors';
// BBPS Orders listing styles (visual only; the transaction details view keeps the styles above).
const viewButton = `group/view inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#9a3412_0%,#c2410c_100%)] px-4.5 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_#9a3412b3,inset_0_1px_0_#ffffff33] hover:bg-[linear-gradient(135deg,#7c2d12_0%,#9a3412_100%)] hover:shadow-[0_10px_22px_-8px_#9a3412cc,inset_0_1px_0_#ffffff40] motion-safe:transition-[box-shadow,background-image] ${amberFocus}`;
/** Decorative left accent following the transaction's status group. */
const accents = {
  SUCCESS: 'bg-[linear-gradient(180deg,#10b981,#6ee7b7)]', PENDING: 'bg-[linear-gradient(180deg,#f59e0b,#fcd34d)]',
  FAILED: 'bg-[linear-gradient(180deg,#f43f5e,#fda4af)]', REFUNDED: 'bg-[linear-gradient(180deg,#14b8a6,#5eead4)]', CANCELLED: 'bg-[linear-gradient(180deg,#f43f5e,#fda4af)]',
};
// Adds a ring and a dot to the shared status badge, inside the list only.
const listStatus = "flex [&>span]:items-center [&>span]:gap-1.5 [&>span]:ring-1 [&>span]:ring-inset [&>span]:ring-current/15 [&>span]:before:size-1.5 [&>span]:before:shrink-0 [&>span]:before:rounded-full [&>span]:before:bg-current [&>span]:before:opacity-75 [&>span]:before:content-['']";
// BBPS Order Details styles (visual only).
const detailIcon = 'grid size-9 shrink-0 place-items-center rounded-xl bg-[linear-gradient(145deg,#fff7ed,#fdebd3)] text-[#b45309] ring-1 ring-[#f6dcb8] shadow-[0_6px_14px_-8px_#b4530959]';
const detailTiles = '[&>div]:rounded-2xl [&>div]:border [&>div]:border-[#f3e7d6] [&>div]:bg-[#fffbf5] [&>div]:p-3 [&_dd]:text-[#2a1a0e]';
/** Soft status-coloured panel for the Transaction Status card (existing status groups). */
const statusPanels = {
  SUCCESS: 'border-emerald-100 bg-[linear-gradient(135deg,#ffffff,#f0fdf6)]', PENDING: 'border-amber-100 bg-[linear-gradient(135deg,#ffffff,#fffbeb)]',
  FAILED: 'border-rose-100 bg-[linear-gradient(135deg,#ffffff,#fff1f3)]', REFUNDED: 'border-teal-100 bg-[linear-gradient(135deg,#ffffff,#effcf9)]',
  CANCELLED: 'border-rose-100 bg-[linear-gradient(135deg,#ffffff,#fff1f3)]',
};
const categoryFor = (order: BbpsOrder) => orderText(order.operator_category_name) || orderText(order.category_name);
const totalFor = (order: BbpsOrder) => bbpsMoney(order.total_amount) ?? bbpsMoney(order.amount);

function Status({ order }: { order: BbpsOrder }) {
  const status = bbpsStatus(order);
  return <span className={`inline-flex max-w-full rounded-full px-2.5 py-1 text-xs font-bold break-words ${tones[bbpsStatusGroup(status)] ?? 'bg-gray-100 text-gray-700'}`}>
    {status ? status.replaceAll('_', ' ') : 'Status unavailable'}
  </span>;
}

function BillerIcon({ order }: { order: BbpsOrder }) {
  const [failedSource, setFailedSource] = useState('');
  const logo = orderText(order.logo_url);
  const src = logo ? getImageUrl(logo) : '';
  const category = categoryFor(order) || orderText(order.operator_name);
  const Icon = /mobile|prepaid|postpaid/i.test(category) ? Smartphone :
    /electric|power/i.test(category) ? Zap : /\bgas\b/i.test(category) ? Flame : ReceiptText;
  return <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#eee5f3] bg-[#f7f1fa] text-[#4B0082] sm:size-16">
    {src && src !== failedSource ? <img src={src} alt="" loading="lazy" className="size-full bg-white object-contain p-1"
      onError={() => setFailedSource(src)} /> : <Icon size={25} aria-hidden="true" />}
  </span>;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-xs font-semibold opacity-85">{label}</dt>
    <dd className="mt-1 min-w-0 font-semibold break-words">{children}</dd>
  </div>;
}

function BbpsDetails({ order, refresh, refreshing }: { order: BbpsOrder; refresh: () => void; refreshing: boolean }) {
  const biller = orderText(order.operator_name);
  const category = categoryFor(order);
  const account = maskBbpsAccount(order.utility_acc_no);
  const status = bbpsStatus(order);
  const date = bbpsDate(order.created_at);
  const bill = bbpsMoney(order.bill_amount);
  const fee = bbpsMoney(order.processing_fee);
  const discount = bbpsMoney(order.discount_amount);
  const refundAmount = bbpsMoney(order.refund_amount);
  const refundReference = orderText(order.refund_reference);
  const refundStatus = orderText(order.refund_status);
  const failure = status === 'FAILED' ? orderText(order.failure_reason) : '';
  const group = bbpsStatusGroup(status); // used for colours only

  return <>
    <header className="relative isolate overflow-hidden rounded-[24px] bg-[linear-gradient(118deg,#431407_0%,#7c2d12_42%,#c2410c_76%,#d97706_100%)] p-5 text-white shadow-[0_18px_44px_-24px_#7c2d1299,0_2px_6px_#2a0f001f] sm:p-7 lg:px-9">
      {/* Decorative lighting, dot texture and rings */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 -z-10 size-72 rounded-full bg-[#fcd34d] opacity-25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-24 -z-10 size-80 rounded-full bg-[#fb923c] opacity-30 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_45%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_40%,#000_100%)] opacity-70" />
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 -z-10 size-[320px] rounded-full border border-white/15 sm:-right-12">
        <div className="absolute inset-9 rounded-full border border-white/12" />
        <div className="absolute inset-18 rounded-full border border-dashed border-white/10" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
          <span className="grid shrink-0 place-items-center rounded-2xl border border-white/30 bg-[linear-gradient(145deg,#ffffff33,#ffffff12)] p-1 shadow-[0_10px_24px_-10px_#2a0f00cc,inset_0_1px_0_#ffffff59] backdrop-blur-sm [&>span]:border-0 [&>span]:bg-[#fffaf3] [&>span]:text-[#b45309]">
            <BillerIcon order={order} />
          </span>
          <div className="min-w-0">
            <p className="inline-flex rounded-full bg-white/12 px-2.5 py-0.5 text-xs font-semibold text-orange-50 ring-1 ring-white/20">Bill payment details</p>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight break-words drop-shadow-[0_2px_12px_#2a0f0066] sm:text-3xl">{biller || 'BBPS Transaction'}</h1>
          </div>
        </div>
        <button type="button" onClick={refresh} disabled={refreshing} className={amberHeroButton}>
          <RefreshCw size={16} className={refreshing ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" /> Refresh
        </button>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-3 sm:gap-3 lg:grid-cols-5
        [&>div]:rounded-2xl [&>div]:bg-white/10 [&>div]:px-3.5 [&>div]:py-3 [&>div]:ring-1 [&>div]:ring-white/15 [&>div]:backdrop-blur-sm
        [&>div:nth-child(2)]:bg-white/15 [&>div:nth-child(2)]:ring-white/25 [&>div:nth-child(2)_dd]:text-xl [&>div:nth-child(2)_dd]:font-extrabold [&>div:nth-child(2)_dd]:tracking-tight">
        <Detail label="Payment status"><span className={listStatus}><Status order={order} /></span></Detail>
        <Detail label="Transaction amount">{totalFor(order) ?? 'Unavailable'}</Detail>
        <Detail label="Reference">{bbpsReference(order) || 'Unavailable'}</Detail>
        {date && <Detail label="Date">{date}</Detail>}
        {account && <Detail label="Utility account">{account}</Detail>}
      </dl>
    </header>
    <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.6fr)] lg:gap-6">
      <div className="space-y-4 sm:space-y-5">
        {(biller || category || account || orderText(order.sender_name)) && <section className={`${amberCard} space-y-3.5 p-4 sm:p-6`}>
          <h2 className="flex items-center gap-3 font-bold text-[#2a1a0e]"><span className={detailIcon}><Landmark size={18} aria-hidden="true" /></span>Biller Details</h2>
          <dl className={`grid gap-2.5 text-sm text-[#6e5f50] sm:grid-cols-2 sm:gap-3 ${detailTiles}`}>
            {biller && <Detail label="Operator">{biller}</Detail>}
            {category && <Detail label="Service category">{category}</Detail>}
            {account && <Detail label="Utility account">{account}</Detail>}
            {orderText(order.sender_name) && <Detail label="Sender">{orderText(order.sender_name)}</Detail>}
          </dl>
        </section>}
        <section className={`${amberCard} relative isolate space-y-3.5 overflow-hidden p-4 pl-5 sm:p-6 sm:pl-7 ${statusPanels[group] ?? ''}`}>
          <span aria-hidden="true" className={`pointer-events-none absolute inset-y-0 left-0 w-1 ${accents[group] ?? 'bg-[linear-gradient(180deg,#ea580c,#fdba74)]'}`} />
          <h2 className="flex items-center gap-3 font-bold text-[#2a1a0e]"><span className={detailIcon}><Activity size={18} aria-hidden="true" /></span>Transaction Status</h2>
          <div className={listStatus}><Status order={order} /></div>
          {failure && <p className="rounded-xl bg-white/80 px-3 py-2 text-sm break-words text-gray-700 ring-1 ring-rose-100">{failure}</p>}
          {status === 'REFUNDED' && (refundReference || refundAmount || refundStatus) && <dl className={`grid gap-2.5 text-sm text-[#6e5f50] sm:grid-cols-2 sm:gap-3 ${detailTiles} [&>div]:bg-white/80`}>
            {refundReference && <Detail label="Refund reference">{refundReference}</Detail>}
            {refundAmount && <Detail label="Refund amount">{refundAmount}</Detail>}
            {refundStatus && <Detail label="Refund status">{refundStatus}</Detail>}
          </dl>}
        </section>
      </div>
      <section className={`${amberCard} space-y-3.5 p-4 sm:p-5`}>
        <h2 className="flex items-center gap-3 font-bold text-[#2a1a0e]"><span className={detailIcon}><CreditCard size={18} aria-hidden="true" /></span>Payment Summary</h2>
        <dl className="divide-y divide-[#f3eadf] text-sm text-[#4a4038] [&_div]:flex [&_div]:items-center [&_div]:justify-between [&_div]:gap-3 [&_div]:p-2.5 [&_dd]:shrink-0 [&_dd]:font-semibold [&_dd]:text-[#2a1a0e]">
          {bill && <div><dt>Bill / recharge amount</dt><dd>{bill}</dd></div>}
          {fee && <div><dt>Processing fees</dt><dd>{fee}</dd></div>}
          {discount && <div><dt>Discount</dt><dd className={Number(order.discount_amount) > 0 ? '!text-emerald-700' : undefined}>{Number(order.discount_amount) > 0 ? '−' : ''}{discount}</dd></div>}
          <div className="mt-1 rounded-xl !border-t-0 bg-[linear-gradient(135deg,#fff7ed,#ffedd5)] !py-3 font-bold text-[#9a3412] ring-1 ring-[#f8d9b4]"><dt>Transaction amount</dt><dd className="text-xl font-extrabold tracking-tight !text-[#9a3412]">{totalFor(order) ?? 'Unavailable'}</dd></div>
        </dl>
      </section>
    </div>
  </>;
}

export default function BbpsOrdersPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { transactionId } = useParams();
  const [params, setParams] = useSearchParams();
  const requestedPage = Number(params.get('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const listPath = `/orders/bbps${location.search}`;
  const session = getApiSession();
  const [search, setSearch] = useState(() => orderText(location.state?.bbpsSearch));
  const input = useRef<HTMLInputElement>(null);
  const [today, setToday] = useState(() => new Date());
  const filters = readBbpsFilters(params);
  const changeSearch = (value: string) => {
    setSearch(value);
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: { bbpsSearch: value }, preventScrollReset: true });
  };
  const updateParams = (next: URLSearchParams, replace = false) =>
    setParams(next, { replace, state: { bbpsSearch: search }, preventScrollReset: replace });
  const apply = (next: BbpsFilters) => {
    const updated = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value === 'all') updated.delete(key);
      else updated.set(key, value);
    }
    setToday(new Date());
    updateParams(updated, true);
  };
  const goToPage = (next: number) => {
    const updated = new URLSearchParams(params);
    if (next === 1) updated.delete('page');
    else updated.set('page', String(next));
    updateParams(updated);
  };

  const history = useQuery({
    queryKey: ['bbps-order-history', session, page],
    queryFn: async () => {
      const response = await fetchBbpsOrderHistory({ page, limit: 50 });
      if (!response.success) throw new Error('Bill payment history is unavailable.');
      return response;
    },
    retry: false, gcTime: 0,
  });
  const orders: BbpsOrder[] = (history.data?.orders ?? []).filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry));
  const refresh = () => void history.refetch();
  const selected = transactionId ? orders.find((order) => orderText(order.id) === transactionId) : undefined;
  const term = search.trim().toLowerCase();
  const cutoff = bbpsCutoff(filters.time, today);
  const visible = orders.filter((order) => {
    if (filters.status !== 'all' && bbpsStatusGroup(bbpsStatus(order)) !== filters.status) return false;
    const date = Date.parse(order.created_at ?? '');
    if (cutoff != null && !(date >= cutoff && date <= today.getTime())) return false;
    return !term || [order.operator_name, order.utility_acc_no, order.id, order.transaction_id]
      .some((value) => orderText(value).toLowerCase().includes(term));
  });

  // Listing and transaction details share the near-full-width order-page layout.
  return <div className="relative isolate min-h-[calc(100dvh-8rem)] bg-[#fdfaf5] text-[#2a1a0e] lg:min-h-[calc(100dvh-5rem)]">
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_70%_at_12%_0%,#fdeed6_0%,transparent_70%),radial-gradient(45%_60%_at_95%_8%,#fff1e0_0%,transparent_70%)]" />
    <div className="mx-auto w-full max-w-[1360px] space-y-4 px-4 pt-3 pb-24 sm:space-y-5 sm:px-7 sm:pt-5 lg:px-10 lg:pb-14">
      <Link to={transactionId ? listPath : '/orders'} state={transactionId ? { bbpsSearch: search } : undefined}
        className={`group inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-sm font-semibold text-[#9a3412] hover:underline ${amberFocus}`}>
        <span className="grid size-8 place-items-center rounded-xl border border-[#f1dcc0] bg-white shadow-[0_2px_8px_#9a341214] motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"><ArrowLeft size={16} aria-hidden="true" /></span> {transactionId ? 'BBPS Orders' : 'All Orders'}
      </Link>
      {!transactionId && <section className={`${amberCard} overflow-hidden shadow-[0_18px_44px_-24px_#7c2d1273,0_2px_6px_#2a0f000f]`}>
        <header className="relative isolate overflow-hidden bg-[linear-gradient(118deg,#431407_0%,#7c2d12_42%,#c2410c_76%,#d97706_100%)] px-5 py-6 text-white sm:px-8 sm:py-7">
          {/* Decorative lighting, dot texture and rings */}
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 -z-10 size-72 rounded-full bg-[#fcd34d] opacity-25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-24 -z-10 size-80 rounded-full bg-[#fb923c] opacity-30 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_45%)]" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_40%,#000_100%)] opacity-70" />
          <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-24 -z-10 size-[300px] -translate-y-1/2 rounded-full border border-white/15 sm:-right-10">
            <div className="absolute inset-9 rounded-full border border-white/12" />
            <div className="absolute inset-18 rounded-full border border-dashed border-white/10" />
          </div>
          <span aria-hidden="true" className="pointer-events-none absolute top-5 right-[34%] hidden size-1.5 rounded-full bg-white/70 shadow-[0_0_12px_4px_#ffffff59] sm:block" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/30 bg-[linear-gradient(145deg,#ffffff33,#ffffff12)] shadow-[0_10px_24px_-10px_#2a0f00cc,inset_0_1px_0_#ffffff59] backdrop-blur-sm sm:size-14"><ReceiptText size={24} aria-hidden="true" /></span>
              <h1 className="text-2xl font-bold tracking-tight drop-shadow-[0_2px_12px_#2a0f0066] sm:text-3xl">BBPS Orders</h1>
            </div>
            <button type="button" onClick={refresh} disabled={history.isFetching} className={amberHeroButton}>
              <RefreshCw size={16} className={history.isFetching ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" /> Refresh
            </button>
          </div>
          <p className="mt-2.5 max-w-xl text-sm text-[#ffedd5]">Track your bill payments, mobile recharges and transaction updates.</p>
        </header>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5 bg-[linear-gradient(180deg,#ffffff_0%,#fffcf8_100%)] p-3 sm:gap-3 sm:p-4">
          <div className="relative min-w-0">
            <Search size={17} className="pointer-events-none absolute top-3.5 left-3.5 text-[#8a6d52]" aria-hidden="true" />
            <input ref={input} type="text" aria-label="Search bill payments" placeholder="Search biller, account or reference" value={search}
              onChange={(event) => changeSearch(event.target.value)}
              className={`min-h-11 w-full rounded-xl border border-[#efdfc9] bg-white pl-10.5 text-sm shadow-[inset_0_1px_2px_#4a2a0a0d] placeholder:text-[#9a8a7a] hover:border-[#f3cf9c] focus:border-[#f59e0b] motion-safe:transition-colors ${search ? 'pr-11' : 'pr-2'} ${amberFocus}`} />
            {search && <button type="button" aria-label="Clear search" onClick={() => { changeSearch(''); input.current?.focus(); }}
              className={`absolute inset-y-0 right-0 grid min-w-11 place-items-center rounded-xl text-[#8a6d52] hover:text-[#9a3412] ${amberFocus}`}><X size={17} aria-hidden="true" /></button>}
          </div>
          <BbpsOrderFilters value={filters} apply={apply} />
        </div>
      </section>}
      {history.isError ? <div role="alert" className={`${amberCard} flex flex-wrap items-center justify-between gap-2 p-5 text-sm`}>
        <p>Bill payment history is unavailable.</p><button type="button" onClick={refresh} className={amberButton}>Retry</button>
      </div> : history.isPending ? <p role="status" className={`${amberCard} p-5 text-sm`}>Loading {transactionId ? 'bill payment details' : 'bill payments'}…</p> :
        transactionId ? selected ? <BbpsDetails order={selected} refresh={refresh} refreshing={history.isFetching} /> :
          <p role="status" className={`${amberCard} p-5 text-sm`}>This transaction is unavailable in this page of your bill payment history.</p> : <>
          {visible.length === 0 && <div className={`${amberCard} p-5 text-sm text-gray-700`}>No payment records found</div>}
          {visible.map((order, index) => {
            const id = orderText(order.id);
            const name = orderText(order.operator_name) || 'Utility Bill Payment';
            const date = bbpsDate(order.created_at);
            const account = maskBbpsAccount(order.utility_acc_no);
            return <article key={id || `${bbpsReference(order)}-${index}`}
              className={`${amberCard} group relative isolate grid gap-3.5 overflow-hidden p-4 pl-5
                hover:border-[#f3cf9c] hover:shadow-[0_16px_36px_-18px_#b4530955,0_2px_6px_#4a2a0a0d] focus-within:border-[#f0b97a]
                motion-safe:transition-[box-shadow,border-color,transform] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5
                sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:py-5 sm:pr-5 sm:pl-6`}>
              {/* Decorative: left accent in the status colour and a soft amber corner glow. */}
              <span aria-hidden="true" className={`pointer-events-none absolute inset-y-0 left-0 w-1 ${accents[bbpsStatusGroup(bbpsStatus(order))] ?? 'bg-[linear-gradient(180deg,#ea580c,#fdba74)]'}`} />
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_100%_0%,#fff4e3_0%,transparent_40%)] opacity-0 motion-safe:transition-opacity group-hover:opacity-100" />
              <div className="flex min-w-0 items-start gap-3.5 sm:items-center sm:gap-5">
                <span className="grid shrink-0 place-items-center rounded-2xl bg-[linear-gradient(145deg,#fffaf2_0%,#fdecd2_100%)] p-1 shadow-[inset_0_1px_0_#ffffff,0_6px_14px_-8px_#b4530959] ring-1 ring-[#f6dfbd] [&>span]:border-0 [&>span]:bg-white/70 [&>span]:text-[#b45309]">
                  <BillerIcon order={order} />
                </span>
                <div className="min-w-0 space-y-2">
                  <h2 className="text-base leading-snug font-bold tracking-tight break-words text-[#2a1a0e] sm:text-[17px]">{name}</h2>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#625548]">
                    {date && <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} className="shrink-0 text-[#9c8570]" aria-hidden="true" />{date}</span>}{account && <span className="rounded-md bg-[#f7f4ef] px-2 py-0.5 font-medium tracking-wide text-[#4a4038] ring-1 ring-[#ece4d8]">Account {account}</span>}
                  </p>
                  {bbpsReference(order) && <p className="w-fit max-w-full rounded-md bg-[#fff5e8] px-2 py-0.5 text-xs font-semibold tracking-wide break-words text-[#9a3412] ring-1 ring-[#f8e0c4]">Ref {bbpsReference(order)}</p>}
                  <div className={listStatus}><Status order={order} /></div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[#f3eadf] pt-3.5 sm:justify-end sm:gap-x-5 sm:border-t-0 sm:border-l sm:py-1 sm:pt-1 sm:pl-5">
                <p className="text-xl leading-tight font-extrabold tracking-tight text-[#2a1a0e] sm:text-2xl">{totalFor(order) ?? 'Amount unavailable'}</p>
                {id && <Link className={`${viewButton} after:absolute after:inset-0 after:rounded-[22px]`}
                  to={`/orders/bbps/${encodeURIComponent(id)}${location.search}`} state={{ bbpsSearch: search }}>
                  View Details <ArrowRight size={16} className="motion-safe:transition-transform motion-safe:group-hover/view:translate-x-0.5" aria-hidden="true" /><span className="sr-only"> for {name} {bbpsReference(order)}</span>
                </Link>}
              </div>
            </article>;
          })}
          {(page > 1 || history.data.totalPages > 1) && <nav aria-label="Bill payment history pages" className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button type="button" className={amberButton} disabled={page === 1 || history.isFetching} onClick={() => goToPage(page - 1)}>Previous</button>
              <span className="rounded-full bg-white px-3.5 py-1.5 font-semibold text-[#9a3412] shadow-[0_2px_8px_#b453090f] ring-1 ring-[#f5dcc0]">Page {page}</span>
              <button type="button" className={amberButton} disabled={page >= history.data.totalPages || history.isFetching} onClick={() => goToPage(page + 1)}>Next</button>
            </div>
            <p className="text-center text-xs text-[#6e5f50]">Search and filters apply to the current page.</p>
          </nav>}
        </>}
    </div>
  </div>;
}
