import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CalendarDays, ClipboardList, Coins, Search, X } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { applyImagePlaceholder, getImageUrl, type AuthenticatedRequestConfig } from '../../api/client';
import { checkServicePaymentStatus } from '../../api/serviceCartCheckoutApi';
import { getServiceOrder, getServiceOrders, type ServiceOrder } from '../../api/serviceOrdersApi';
import { servicePaymentStatus } from '../../api/servicePaymentStatus';
import { orderPaymentState, serviceOrderItems } from './serviceOrderPayment';
import ServiceSupportCenter from './components/ServiceSupportCenter';
import ServiceOrderFilters, { matchesOrderStatus, orderStatusTone, orderTimeCutoff, readOrderFilters, type OrderFilters } from './components/ServiceOrderFilters';

const cacheTime = 5 * 60_000;
const maxConcurrent = 3;
const enrichmentKey = (session: number, parentId: string) => ['service-order-history-extra', session, parentId] as const;
const key = (value?: string) => typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s-]+/g, '_') : undefined;
const paymentKey = (value?: string) => {
  const status = key(value);
  return status && !['unavailable', 'unknown', 'null', 'undefined'].includes(status) ? status : undefined;
};
const label = (value: string) => value.replaceAll('_', ' ');
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const numbers = new Intl.NumberFormat('en-IN');
const card = 'min-w-0 rounded-[22px] border border-[#e2efe8] bg-white/95 shadow-[0_6px_20px_-12px_#0f3d2e33,0_1px_2px_#0f3d2e0a]';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]';
const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#ecfdf5] px-4 py-2 text-sm font-semibold text-[#065f46] hover:bg-[#d1fae5] motion-safe:transition-colors ${focus}`;
// Primary purple action ("View order").
const viewButton = `group/view inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#065f46_0%,#047857_100%)] px-4.5 py-2 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_#065f46b3,inset_0_1px_0_#ffffff33] hover:bg-[linear-gradient(135deg,#064e3b_0%,#065f46_100%)] hover:shadow-[0_10px_22px_-8px_#065f46cc,inset_0_1px_0_#ffffff40] motion-safe:transition-[box-shadow,background-image] ${focus}`;
const viewArrow = 'motion-safe:transition-transform motion-safe:group-hover/view:translate-x-0.5';
/** Decorative left accent colour, following the payment badge's existing tone. */
const accentFor = (tone: string) => tone.includes('emerald') ? 'bg-[linear-gradient(180deg,#10b981,#6ee7b7)]'
  : tone.includes('rose') ? 'bg-[linear-gradient(180deg,#f43f5e,#fda4af)]'
    : tone.includes('amber') ? 'bg-[linear-gradient(180deg,#f59e0b,#fcd34d)]' : 'bg-[linear-gradient(180deg,#14b8a6,#99f6e4)]';
const badge = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset';
const badgeDot = <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current opacity-75" />;

const textValue = (value?: string | null) => typeof value === 'string' ? value.trim() || undefined : undefined;
const config = (session: number, signal: AbortSignal): AuthenticatedRequestConfig => ({ authSession: session, requiresSession: true, signal });

function numericValue(...values: (number | string | null | undefined)[]) {
  for (const value of values) {
    const number = typeof value === 'number' ? value : /^\d+(?:\.\d+)?$/.test(textValue(value) ?? '') ? Number(value) : NaN;
    if (Number.isFinite(number) && number >= 0) return number;
  }
  return undefined;
}

type PaymentResponse = Awaited<ReturnType<typeof checkServicePaymentStatus>>;

function historyFields(order: ServiceOrder, response?: PaymentResponse) {
  const items = serviceOrderItems(order);
  const first = items[0];
  const payment = orderPaymentState(order, response);
  const itemPayments = [...new Set(items.map((item) => servicePaymentStatus({ payment_status: item.payment_status })))];
  const paymentStatus = paymentKey(payment.status) ?? (itemPayments.length === 1 ? paymentKey(itemPayments[0]) : undefined);
  const references = [order.order_number, order.order_ref, ...items.map((item) => item.order_ref)].map(textValue).filter(Boolean);
  const names = [...new Set([order.service_name || order.title, ...items.map((item) => item.service_name || item.title)].map(textValue).filter(Boolean))];
  const single = items.length === 1 ? first : undefined;
  const orderStatus = key(order.status);
  const childStatus = key(single?.status);
  const pendingParent = orderStatus === 'pending_payment' || orderStatus === 'payment_pending';
  const processing = (pendingParent && childStatus && childStatus !== 'pending_payment' && childStatus !== 'payment_pending'
    ? childStatus : orderStatus) || childStatus;
  return {
    names,
    references,
    image: [...items.flatMap((item) => [item.image_url, item.service_image]), order.image_url, order.service_image].map(textValue).find(Boolean),
    date: textValue(order.created_at),
    payment: paymentStatus || undefined,
    processing: processing || undefined,
    count: items.length || undefined,
    total: numericValue(order.total_amount),
    earned: numericValue(order.reward_coins_earned, order.rewards?.earned, single?.reward_coins_earned),
    used: numericValue(order.reward_coins_used, single?.reward_coins_used),
  };
}

type HistoryFields = ReturnType<typeof historyFields>;

function combineFields(history: HistoryFields, details?: HistoryFields): HistoryFields {
  if (!details) return history;
  return {
    names: [...new Set([...history.names, ...details.names])],
    references: [...new Set([...history.references, ...details.references])],
    image: history.image ?? details.image,
    date: history.date ?? details.date,
    payment: history.payment ?? details.payment,
    processing: details.processing && ['pending_payment', 'payment_pending'].includes(history.processing)
      ? details.processing : history.processing ?? details.processing,
    count: details.count ?? history.count,
    total: history.total ?? details.total,
    earned: history.earned ?? details.earned,
    used: history.used ?? details.used,
  };
}

async function enrichOrder(parentId: string, history: HistoryFields, request: AuthenticatedRequestConfig) {
  const order = await getServiceOrder(parentId, request);
  const fields = historyFields(order);
  if (history.payment || fields.payment) return fields;
  try {
    const payment = await checkServicePaymentStatus(parentId, request);
    if (payment?.success !== false && payment?.data?.success !== false) return historyFields(order, payment);
  } catch (error) {
    if (request.signal?.aborted) throw error;
  }
  return fields;
}

function needsDetails(fields: HistoryFields) {
  return !fields.image || fields.earned == null || !fields.payment || !fields.names.length ||
    !fields.references.length || !fields.date || fields.total == null;
}

type ReportVisibility = (id: string, visible: boolean) => void;

function OrderCard({ fields, parentId, observe, reportVisibility, recentlyPlaced }: {
  fields: HistoryFields; parentId?: string; observe: boolean; reportVisibility: ReportVisibility; recentlyPlaced: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!observe || !parentId || !ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => reportVisibility(parentId, entry.isIntersecting));
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      reportVisibility(parentId, false);
    };
  }, [observe, parentId, reportVisibility]);

  const reference = fields.references.find((value) => /^SP-ORD-/i.test(value)) || fields.references[0];
  const date = fields.date && new Date(fields.date);
  const dateLabel = date && Number.isFinite(date.getTime())
    ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : undefined;
  const paid = ['paid', 'captured', 'verified', 'success'].includes(fields.payment);
  const processing = fields.processing && paid && ['pending_payment', 'payment_pending'].includes(fields.processing)
    ? 'Awaiting a processing update' : fields.processing && label(fields.processing);
  const paymentTone = fields.payment ? orderStatusTone(fields.payment, true) : '';
  return <article ref={ref} className={`${card} group relative isolate grid gap-3.5 overflow-hidden p-4 pl-5
    hover:border-[#a7e3c9] hover:shadow-[0_16px_36px_-18px_#065f4655,0_2px_6px_#0f3d2e0d] focus-within:border-[#86d9b5]
    motion-safe:transition-[box-shadow,border-color,transform] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5
    ${recentlyPlaced ? 'ring-2 ring-[#34d399]' : ''}
    sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:py-5 sm:pr-5 sm:pl-6`}>
    {/* Decorative: left accent in the payment badge's colour and a soft lavender corner glow. */}
    <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${accentFor(paymentTone)}`} />
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_100%_0%,#e6f8ef_0%,transparent_40%)] opacity-0 motion-safe:transition-opacity group-hover:opacity-100" />
    <div className="flex min-w-0 items-start gap-3.5 sm:items-center sm:gap-5">
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[linear-gradient(145deg,#f6fdf9_0%,#dcf5e9_100%)] p-1.5 text-[#065f46] shadow-[inset_0_1px_0_#ffffff,0_6px_14px_-8px_#065f4659] ring-1 ring-[#cdeedd] sm:size-20">
        {fields.image ? <img key={fields.image} src={getImageUrl(fields.image)} alt="" loading="lazy"
          className="size-full rounded-xl object-contain" onError={applyImagePlaceholder} /> : <ClipboardList size={28} aria-hidden="true" />}
      </span>
      <div className="min-w-0 space-y-2">
        {recentlyPlaced && <p className="inline-flex items-center gap-1.5 rounded-full bg-[linear-gradient(135deg,#ecfdf5,#d1fae5)] px-2.5 py-1 text-xs font-bold text-[#065f46] ring-1 ring-[#b7ebd2]">{badgeDot}New order</p>}
        <h2 className="text-base leading-snug font-bold tracking-tight break-words text-[#10241b] sm:text-[17px]">{fields.names.join(', ') || 'Service order'}</h2>
        {(reference || dateLabel || fields.count > 1) && <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {reference && <p className="rounded-md bg-[#effaf4] px-2 py-0.5 text-xs font-semibold tracking-wide break-all text-[#065f46] ring-1 ring-[#d5eee1]">{reference}</p>}
          {(dateLabel || fields.count > 1) && <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#52645b]">
            {dateLabel && <><CalendarDays size={14} className="text-[#6b8f7e]" aria-hidden="true" /><time dateTime={date.toISOString()}>{dateLabel}</time></>}
            {fields.count > 1 && <span className="before:mr-1.5 before:text-[#b5d3c4] before:content-['•']">{fields.count} services</span>}
          </p>}
        </div>}
        {(processing || fields.payment) && <div className="flex flex-wrap gap-1.5 pt-0.5">
          {processing && <span className={`${badge} ${orderStatusTone(fields.processing)}`}>
            {badgeDot}<span className="sr-only">Processing </span><span className="capitalize">{processing}</span>
          </span>}
          {fields.payment && <span className={`${badge} ${paymentTone}`}>
            {badgeDot}Payment <span className="capitalize">{label(fields.payment)}</span>
          </span>}
        </div>}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[#e3f1ea] pt-3.5 sm:justify-end sm:gap-x-5 sm:border-t-0 sm:border-l sm:py-1 sm:pt-1 sm:pl-5">
      <div className="space-y-1.5 sm:text-right">
        {fields.total != null && <p className="text-xl leading-tight font-extrabold tracking-tight text-[#10241b] sm:text-2xl"><span className="sr-only">Order total </span>{money.format(fields.total)}</p>}
        {fields.earned != null && <p className="inline-flex items-center gap-1.5 rounded-full bg-[linear-gradient(135deg,#fff8e1,#ffeab3)] px-2.5 py-1 text-xs font-bold text-[#61400d] shadow-[0_3px_8px_-4px_#c2850a66] ring-1 ring-[#f6dc95]">
          <Coins size={15} className="shrink-0 fill-[#ffd977] text-[#885000]" aria-hidden="true" />{fields.earned > 0 ? '+' : ''}{numbers.format(fields.earned)} RP Coins earned
        </p>}
        {fields.used > 0 && <p className="flex items-center gap-1 text-xs font-medium text-[#52645b] sm:justify-end">
          <Coins size={13} className="shrink-0 text-[#a0700f]" aria-hidden="true" />{numbers.format(fields.used)} RP Coins used
        </p>}
      </div>
      {parentId && <Link className={`${viewButton} shrink-0`} to={`/services/orders/${encodeURIComponent(parentId)}`}>View order <ArrowRight size={15} className={viewArrow} aria-hidden="true" /></Link>}
    </div>
  </article>;
}

export default function ServiceOrderHistory({ session }: { session: number }) {
  const location = useLocation();
  const recentOrderId = typeof location.state?.recentServiceOrderId === 'string' ? location.state.recentServiceOrderId.trim() : '';
  const [params, setParams] = useSearchParams();
  const searchInput = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(() => new Date());
  const [search, setSearchValue] = useState(() => params.get('q') ?? '');
  const filters = readOrderFilters(params);
  const updateParams = (next: URLSearchParams) => setParams(next, { replace: true, preventScrollReset: true, state: location.state });
  const setSearch = (value: string) => {
    setSearchValue(value);
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    updateParams(next);
  };
  const applyFilters = (value: OrderFilters) => {
    const next = new URLSearchParams(params);
    if (search) next.set('q', search);
    else next.delete('q');
    for (const [name, selection] of Object.entries(value)) {
      if (selection === 'all') next.delete(name);
      else next.set(name, selection);
    }
    setNow(new Date());
    updateParams(next);
  };
  const [viewport, setViewport] = useState(() => ({ seen: new Set<string>(), visible: new Set<string>() }));
  const reportVisibility = useCallback<ReportVisibility>((id, visible) => {
    setViewport((previous) => {
      if (previous.visible.has(id) === visible) return previous;
      const next = new Set(previous.visible);
      if (visible) next.add(id);
      else next.delete(id);
      return { seen: visible && !previous.seen.has(id) ? new Set(previous.seen).add(id) : previous.seen, visible: next };
    });
  }, []);
  const client = useQueryClient();
  const history = useQuery({
    queryKey: ['service-order-history', session],
    queryFn: ({ signal }) => getServiceOrders(config(session, signal)), gcTime: 0, retry: false,
  });
  const orders = (history.data ?? []).map((order) => ({
    order, id: order.parent_order_id == null ? undefined : String(order.parent_order_id), fields: historyFields(order),
  }));
  const candidates = new Map(orders.filter(({ id, fields }) => id && needsDetails(fields)).map(({ id, fields }) => [id, fields]));
  const seen = [...viewport.seen].filter((id) => candidates.has(id));
  const stateFor = (id: string) => client.getQueryState(enrichmentKey(session, id));
  const inFlight = seen.filter((id) => {
    const state = stateFor(id);
    return state && state.fetchStatus !== 'idle';
  });
  const queued = seen.filter((id) => {
    const state = stateFor(id);
    return viewport.visible.has(id) && (!state || (state.status === 'pending' && state.fetchStatus === 'idle'));
  });
  // Keep existing reads in their slots if a user scrolls or filters while they are in flight.
  const active = new Set([...inFlight, ...queued.slice(0, Math.max(0, maxConcurrent - inFlight.length))]);
  const queries = useQueries({
    queries: seen.map((id) => ({
      queryKey: enrichmentKey(session, id),
      queryFn: ({ signal }) => enrichOrder(id, candidates.get(id), config(session, signal)),
      enabled: active.has(id), staleTime: cacheTime, gcTime: cacheTime, retry: false, refetchOnWindowFocus: false,
    })),
  });
  const enrichment = new Map(seen.map((id, index) => [id, queries[index].data]));
  const rows = orders.map(({ order, id, fields }) => ({
    order, id, fields: combineFields(fields, id ? enrichment.get(id) ?? client.getQueryData<HistoryFields>(enrichmentKey(session, id)) : undefined),
  }));
  const term = search.trim().toLowerCase();
  const cutoff = orderTimeCutoff(filters.time, now);
  const visible = rows.filter(({ id, fields }) => {
    if (!matchesOrderStatus(filters.status, fields.processing, fields.payment)) return false;
    if (cutoff != null) {
      const orderedAt = Date.parse(fields.date ?? '');
      if (!(orderedAt >= cutoff && orderedAt <= now.getTime())) return false;
    }
    return !term || [id, ...fields.names, ...fields.references].some((value) => value?.toLowerCase().includes(term));
  });

  return <div className="relative isolate bg-[#f5faf7] text-gray-900">
    {/* Soft lavender page lighting */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_70%_at_12%_0%,#dcf5e8_0%,transparent_70%),radial-gradient(45%_60%_at_95%_8%,#e3f7ec_0%,transparent_70%)]" />
    <div className="mx-auto w-full max-w-[1360px] space-y-4 px-4 pt-3 pb-24 sm:space-y-5 sm:px-7 sm:pt-5 lg:px-10 lg:pb-14">
      <nav aria-label="Service order navigation" className="flex flex-wrap items-center justify-between gap-x-4 text-sm font-semibold text-[#065f46]">
        <Link to="/orders" className={`group inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 hover:underline ${focus}`}>
          <span className="grid size-8 place-items-center rounded-xl border border-[#cfe9dc] bg-white shadow-[0_2px_8px_#065f4614] motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"><ArrowLeft size={16} aria-hidden="true" /></span>
          All Orders
        </Link>
        <Link to="/services" className={`inline-flex min-h-11 items-center rounded-xl border border-[#d5ece0] bg-white/80 px-4 shadow-[0_2px_8px_#065f460f] hover:border-[#a7e3c9] hover:bg-white motion-safe:transition-colors ${focus}`}>Services</Link>
      </nav>
      <section className={`${card} overflow-hidden shadow-[0_18px_44px_-24px_#064e3b73,0_2px_6px_#022c220f]`} aria-label="Service Orders">
        <div className="relative isolate flex items-center gap-3.5 overflow-hidden bg-[linear-gradient(118deg,#022c22_0%,#064e3b_45%,#047857_78%,#059669_100%)] px-5 py-6 text-white sm:gap-4 sm:px-8 sm:py-7">
          {/* Decorative lighting, dot texture and rings */}
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 -z-10 size-72 rounded-full bg-[#a7f3d0] opacity-25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-24 -z-10 size-80 rounded-full bg-[#34d399] opacity-30 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_45%)]" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_40%,#000_100%)] opacity-70" />
          <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-24 -z-10 size-[300px] -translate-y-1/2 rounded-full border border-white/15 sm:-right-10">
            <div className="absolute inset-9 rounded-full border border-white/12" />
            <div className="absolute inset-18 rounded-full border border-dashed border-white/10" />
          </div>
          <span aria-hidden="true" className="pointer-events-none absolute top-5 right-[30%] hidden size-1.5 rounded-full bg-white/70 shadow-[0_0_12px_4px_#ffffff59] sm:block" />
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/30 bg-[linear-gradient(145deg,#ffffff33,#ffffff12)] shadow-[0_10px_24px_-10px_#01241acc,inset_0_1px_0_#ffffff59] backdrop-blur-sm sm:size-14"><ClipboardList size={24} aria-hidden="true" /></span>
          <h1 className="min-w-0 flex-1 text-2xl font-bold tracking-tight drop-shadow-[0_2px_12px_#01241a66] sm:text-3xl">Service Orders</h1>
          <ServiceSupportCenter session={session} ordersState={history.isPending ? 'loading' : history.isError ? 'error' : 'ready'}
            orders={rows.flatMap(({ id, fields }) => id ? [{
              parentId: id, reference: fields.references.find((value) => /^SP-ORD-/i.test(value)) || fields.references[0], names: fields.names,
            }] : [])} />
        </div>
        {orders.length > 0 && <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5 bg-[linear-gradient(180deg,#ffffff_0%,#f7fcf9_100%)] p-3 sm:gap-3 sm:p-4">
          <div className="relative min-w-0">
            <Search size={17} className="pointer-events-none absolute top-3.5 left-3.5 text-[#4d7c68]" aria-hidden="true" />
            <input ref={searchInput} type="search" aria-label="Search service orders" placeholder="Search your orders here" value={search}
              onChange={(event) => setSearch(event.target.value)}
              className={`min-h-11 w-full rounded-xl border border-[#d5ece0] bg-white pl-10.5 text-sm shadow-[inset_0_1px_2px_#0f3d2e0d] placeholder:text-[#7a8f85] hover:border-[#a7e3c9] focus:border-[#34d399] motion-safe:transition-colors [&::-webkit-search-cancel-button]:hidden ${search ? 'pr-11' : 'pr-3'} ${focus}`} />
            {search && <button type="button" aria-label="Clear search"
              className={`absolute inset-y-0 right-0 grid min-w-11 place-items-center rounded-xl text-[#4d7c68] hover:text-[#065f46] ${focus}`}
              onClick={() => { setSearch(''); searchInput.current?.focus(); }}>
              <X size={17} aria-hidden="true" />
            </button>}
          </div>
          <ServiceOrderFilters value={filters} onApply={applyFilters} />
        </div>}
      </section>
      {/* Only when the new order is not shown below (history not synced yet, or hidden by filters): link to it without inventing a card. */}
      {recentOrderId && !visible.some(({ id }) => id === recentOrderId) && <section aria-label="Recently placed service order" className={`${card} flex flex-wrap items-center justify-between gap-2 p-4`}>
        <p className="text-sm font-semibold text-[#065f46]">Your new service order</p>
        <Link className={viewButton} to={`/services/orders/${encodeURIComponent(recentOrderId)}`}>View order <ArrowRight size={15} className={viewArrow} aria-hidden="true" /></Link>
      </section>}
      {history.isPending && <p role="status" className={`${card} p-5 text-sm`}>Loading service orders…</p>}
      {history.isError && <div role="alert" className={`${card} flex flex-wrap items-center justify-between gap-2 p-5 text-sm`}>
        Service order history could not be loaded. <button type="button" className={button} onClick={() => void history.refetch()}>Retry history</button>
      </div>}
      {history.isSuccess && orders.length === 0 && <p className={`${card} p-5 text-sm`}>No service orders yet.</p>}
      {orders.length > 0 && visible.length === 0 && <p className={`${card} p-5 text-sm`}>No service orders match these filters.</p>}
      {visible.map(({ order, id, fields }, index) => <OrderCard key={id ?? order.order_id ?? index} fields={fields} parentId={id}
        observe={Boolean(id && candidates.has(id))} reportVisibility={reportVisibility} recentlyPlaced={id === recentOrderId} />)}
    </div>
  </div>;
}
