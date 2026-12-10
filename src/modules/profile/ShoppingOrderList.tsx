import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Coins, Package, Search, ShoppingBag, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchMyOrders, fetchOrderDetails } from '../../api/cartCheckoutApi';
import { type AuthenticatedRequestConfig } from '../../api/client';
import ShoppingOrderFilters, { readShoppingFilters, type ShoppingFilters } from './ShoppingOrderFilters';
import {
  normalizeShoppingOrder, shoppingAmount, shoppingDateCutoff, shoppingImage, shoppingOrderId,
  shoppingOrderItems, shoppingOrderTotal, shoppingPaymentStatus, shoppingStatus, shoppingStatusFilters,
} from './shoppingOrderData';
import {
  formatShoppingAmount, formatShoppingDate, shoppingButton, shoppingFocus,
  ShoppingOrderPhoto, ShoppingStatusBadge,
} from './ShoppingOrderPresentation';

const maxConcurrent = 3;
// List-only styles (the shared ShoppingOrderPresentation styles stay as they are for Order Details).
const listCard = 'min-w-0 rounded-[22px] border border-[#ebe3f5] bg-white/95 shadow-[0_6px_20px_-12px_#35144f33,0_1px_2px_#35144f0a]';
const viewButton = `group/view inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#4B0082_0%,#6a1fd0_100%)] px-4.5 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_#4b0082b3,inset_0_1px_0_#ffffff33] hover:bg-[linear-gradient(135deg,#5a0aa0_0%,#7a2fe6_100%)] hover:shadow-[0_10px_22px_-8px_#4b0082cc,inset_0_1px_0_#ffffff40] motion-safe:transition-[box-shadow,background-image] ${shoppingFocus}`;
/** Decorative left accent following the order status colour. */
const accentFor = (status: string) => ['delivered', 'completed'].includes(status) ? 'bg-[linear-gradient(180deg,#10b981,#6ee7b7)]'
  : ['cancelled', 'canceled', 'failed', 'payment_failed'].includes(status) ? 'bg-[linear-gradient(180deg,#f43f5e,#fda4af)]'
    : ['pending_payment', 'payment_pending', 'pending'].includes(status) ? 'bg-[linear-gradient(180deg,#f59e0b,#fcd34d)]'
      : ['shipped', 'in_transit'].includes(status) ? 'bg-[linear-gradient(180deg,#6366f1,#a5b4fc)]' : 'bg-[linear-gradient(180deg,#6a00ff,#c4a6ff)]';
// Adds a ring and a status dot to the shared badges, inside the list only.
const badgeRow = "flex flex-wrap gap-1.5 pt-0.5 [&>span]:items-center [&>span]:gap-1.5 [&>span]:ring-1 [&>span]:ring-inset [&>span]:ring-current/15 [&>span]:before:size-1.5 [&>span]:before:rounded-full [&>span]:before:bg-current [&>span]:before:opacity-75 [&>span]:before:content-['']";
export const shoppingDetailsKey = (session: number, orderId: string) => ['shopping-order', session, orderId] as const;

export async function readShoppingOrder(id: string, session: number, signal: AbortSignal) {
  const request: AuthenticatedRequestConfig = { authSession: session, requiresSession: true, signal };
  const order = normalizeShoppingOrder(await fetchOrderDetails(id, request));
  const returnedId = shoppingOrderId(order);
  if (returnedId && returnedId !== id) throw new Error('Order details are unavailable.');
  return order;
}

function getCardFields(order, detail?) {
  const historyItems = shoppingOrderItems(order, order) ?? [];
  const items = detail?.items?.length ? detail.items : historyItems;
  const first = items[0];
  return {
    items,
    title: first?.product_name || order.title || order.product_name || detail?.title || detail?.product_name,
    image: shoppingImage(first, historyItems[0], order, detail),
    count: Math.max(items.length, shoppingAmount(order.item_count, detail?.item_count) ?? 0),
    total: shoppingOrderTotal(order, detail),
    rewardDiscount: shoppingAmount(detail?.summary_reward_discount, order.summary?.reward_discount),
    date: order.created_at || detail?.created_at,
    status: shoppingStatus(order.status || detail?.status),
    payment: shoppingPaymentStatus(order) ?? shoppingPaymentStatus(detail),
  };
}

type ReportVisibility = (id: string, visible: boolean) => void;

function ShoppingOrderCard({ id, fields, observe, reportVisibility, returnSearch }: {
  id: string; fields: ReturnType<typeof getCardFields>; observe: boolean; reportVisibility: ReportVisibility; returnSearch: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!observe || !ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => reportVisibility(id, entry.isIntersecting));
    observer.observe(ref.current);
    return () => { observer.disconnect(); reportVisibility(id, false); };
  }, [id, observe, reportVisibility]);
  const date = formatShoppingDate(fields.date);
  return <article ref={ref} className={`${listCard} group relative isolate grid gap-3.5 overflow-hidden p-4 pl-5
    hover:border-[#dccaf0] hover:shadow-[0_16px_36px_-18px_#4b008255,0_2px_6px_#35144f0d] focus-within:border-[#d5b8ec]
    motion-safe:transition-[box-shadow,border-color,transform] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5
    sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:py-5 sm:pr-5 sm:pl-6`}>
    {/* Decorative: left accent in the status colour and a soft lavender corner glow. */}
    <span aria-hidden="true" className={`pointer-events-none absolute inset-y-0 left-0 w-1 ${accentFor(fields.status)}`} />
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_100%_0%,#f4ecff_0%,transparent_40%)] opacity-0 motion-safe:transition-opacity group-hover:opacity-100" />
    <div className="flex min-w-0 items-start gap-3.5 sm:items-center sm:gap-5">
      <span className="grid shrink-0 place-items-center rounded-2xl bg-[linear-gradient(145deg,#faf6ff_0%,#efe5fb_100%)] p-1 shadow-[inset_0_1px_0_#ffffff,0_6px_14px_-8px_#4b008259] ring-1 ring-[#e6daf4] [&>img]:border-0 [&>img]:bg-white/70">
        <ShoppingOrderPhoto image={fields.image} />
      </span>
      <div className="min-w-0 space-y-2">
        <h2 className="text-base leading-snug font-bold tracking-tight break-words text-[#241538] sm:text-[17px]">{fields.title || `Order #ORD-${id}`}</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5e586e]">
          <span className="rounded-md bg-[#f6f0fc] px-2 py-0.5 font-semibold tracking-wide text-[#563075] ring-1 ring-[#ece2f7]">#ORD-{id}</span>
          {date && <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} className="shrink-0 text-[#8a77a0]" aria-hidden="true" />{date}</span>}
          {fields.count > 1 && <span className="before:mr-1.5 before:text-[#c9bdd6] before:content-['•']">{fields.count} items</span>}
        </p>
        <div className={badgeRow}>
          <ShoppingStatusBadge value={fields.status} />
          {fields.payment && <ShoppingStatusBadge value={fields.payment} payment />}
        </div>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[#f0e9f4] pt-3.5 sm:justify-end sm:gap-x-5 sm:border-t-0 sm:border-l sm:py-1 sm:pt-1 sm:pl-5">
      <div className="space-y-1 sm:text-right">
        <p className="text-xs font-semibold text-[#6b6080]">Order total</p>
        <p className="text-xl leading-tight font-extrabold tracking-tight text-[#241538] sm:text-2xl">{formatShoppingAmount(fields.total) ?? 'Unavailable'}</p>
        {fields.rewardDiscount > 0 && <span title="Discount applied to the original order"
          className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-[linear-gradient(135deg,#fff8e1,#ffeab3)] px-2.5 py-1 text-xs font-bold text-[#61400d] shadow-[0_3px_8px_-4px_#c2850a66] ring-1 ring-[#f6dc95]">
          <Coins size={14} className="shrink-0 fill-[#ffd977] text-[#885000]" aria-hidden="true" />
          {formatShoppingAmount(fields.rewardDiscount)?.replace(/\.00$/, '')} RP Discount
        </span>}
      </div>
      <Link className={`${viewButton} shrink-0 after:absolute after:inset-0 after:rounded-[22px]`} to={`/orders/shopping/${id}`} state={{ shoppingListSearch: returnSearch }}>
        View Details <ArrowRight size={16} className="motion-safe:transition-transform motion-safe:group-hover/view:translate-x-0.5" aria-hidden="true" />
        <span className="sr-only"> for {fields.title || `order ORD-${id}`}</span>
      </Link>
    </div>
  </article>;
}

export default function ShoppingOrderList({ session }: { session: number }) {
  const [params, setParams] = useSearchParams();
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  const [now, setNow] = useState(() => new Date());
  const filters = readShoppingFilters(params);
  const apply = (value: ShoppingFilters, query: string) => {
    const next = new URLSearchParams(params);
    for (const [name, selection] of Object.entries({ ...value, q: query })) {
      if (!selection || (name !== 'q' && selection === 'all')) next.delete(name);
      else next.set(name, selection);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const changeSearch = (value: string) => { setSearch(value); apply(filters, value); };
  const history = useQuery({
    queryKey: ['shopping-orders', session], queryFn: () => fetchMyOrders(), retry: false, gcTime: 0,
  });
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
  const rows = (history.data ?? []).map((order) => ({ order, id: shoppingOrderId(order) }))
    .filter(({ id }) => id).map(({ id, order }) => ({ id, order, fields: getCardFields(order) }));
  const candidates = new Set(rows.filter(({ fields }) => fields.total == null || !fields.image || !fields.title).map(({ id }) => id));
  const seen = [...viewport.seen].filter((id) => candidates.has(id));
  const inFlight = seen.filter((id) => {
    const state = client.getQueryState(shoppingDetailsKey(session, id));
    return state && state.fetchStatus !== 'idle';
  });
  const queued = seen.filter((id) => {
    const state = client.getQueryState(shoppingDetailsKey(session, id));
    return viewport.visible.has(id) && (!state || (state.status === 'pending' && state.fetchStatus === 'idle'));
  });
  const active = new Set([...inFlight, ...queued.slice(0, Math.max(0, maxConcurrent - inFlight.length))]);
  const queries = useQueries({ queries: seen.map((id) => ({
    queryKey: shoppingDetailsKey(session, id), queryFn: ({ signal }) => readShoppingOrder(id, session, signal),
    enabled: active.has(id), staleTime: 5 * 60_000, gcTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false,
  })) });
  const liveDetails = new Map(seen.map((id, index) => [id, queries[index].data]));
  const term = search.trim().toLowerCase();
  const cutoff = shoppingDateCutoff(filters.time, now);
  const states = shoppingStatusFilters.find(({ value }) => value === filters.status)?.states;
  const visible = rows.map(({ order, id, fields }) => {
    const detail = liveDetails.get(id) ?? client.getQueryData(shoppingDetailsKey(session, id));
    return { id, order, fields: detail ? getCardFields(order, detail) : fields };
  }).filter(({ id, order, fields }) => {
    if (states && !states.includes(fields.status)) return false;
    const date = Date.parse(fields.date);
    if (cutoff != null && !(date >= cutoff && date <= now.getTime())) return false;
    return !term || [`ORD-${id}`, fields.title, order.title, order.product_name, ...fields.items.map((item) => item.product_name)]
      .some((value) => String(value ?? '').toLowerCase().includes(term));
  });
  const returnSearch = params.size > 0 ? `?${params.toString()}` : '';

  return <>
    <section className={`${listCard} overflow-hidden shadow-[0_18px_44px_-24px_#3b1d8a73,0_2px_6px_#1a0f4a0f]`}>
      <header className="relative isolate overflow-hidden bg-[linear-gradient(118deg,#1d1250_0%,#3a1a9a_45%,#5a1fd6_78%,#7a1cff_100%)] px-5 py-6 text-white sm:px-8 sm:py-7">
        {/* Decorative lighting, dot texture and rings */}
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 -z-10 size-72 rounded-full bg-[#8f7bff] opacity-25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-24 -z-10 size-80 rounded-full bg-[#d946ef] opacity-25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_45%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_40%,#000_100%)] opacity-70" />
        <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-24 -z-10 size-[300px] -translate-y-1/2 rounded-full border border-white/15 sm:-right-10">
          <div className="absolute inset-9 rounded-full border border-white/12" />
          <div className="absolute inset-18 rounded-full border border-dashed border-white/10" />
        </div>
        <span aria-hidden="true" className="pointer-events-none absolute top-5 right-[30%] hidden size-1.5 rounded-full bg-white/70 shadow-[0_0_12px_4px_#ffffff59] sm:block" />
        <div className="flex items-center gap-3.5 sm:gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/30 bg-[linear-gradient(145deg,#ffffff33,#ffffff12)] shadow-[0_10px_24px_-10px_#0b0630cc,inset_0_1px_0_#ffffff59] backdrop-blur-sm sm:size-14"><ShoppingBag size={24} aria-hidden="true" /></span>
          <h1 className="text-2xl font-bold tracking-tight drop-shadow-[0_2px_12px_#0b063066] sm:text-3xl">Shopping Orders</h1>
        </div>
        <p className="mt-2.5 max-w-xl text-sm text-[#ece4ff]">Track your purchases, deliveries and order updates.</p>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5 bg-[linear-gradient(180deg,#ffffff_0%,#fbf8fe_100%)] p-3 sm:gap-3 sm:p-4">
        <div className="relative min-w-0">
          <Search size={17} className="pointer-events-none absolute top-3.5 left-3.5 text-[#725d83]" aria-hidden="true" />
          <input ref={searchInput} type="search" aria-label="Search shopping orders" placeholder="Search your orders or products"
            value={search} onChange={(event) => changeSearch(event.target.value)}
            className={`min-h-11 w-full rounded-xl border border-[#e6dcf2] bg-white pl-10.5 text-sm shadow-[inset_0_1px_2px_#35144f0d] placeholder:text-[#8a7f99] hover:border-[#d7c4ee] focus:border-[#b98ae8] motion-safe:transition-colors [&::-webkit-search-cancel-button]:hidden ${search ? 'pr-11' : 'pr-2'} ${shoppingFocus}`} />
          {search && <button type="button" aria-label="Clear search" onClick={() => { changeSearch(''); searchInput.current?.focus(); }}
            className={`absolute inset-y-0 right-0 grid min-w-11 place-items-center rounded-xl text-[#725d83] hover:text-[#4B0082] ${shoppingFocus}`}><X size={17} aria-hidden="true" /></button>}
        </div>
        <ShoppingOrderFilters value={filters} onApply={(next) => { setNow(new Date()); apply(next, search); }} />
      </div>
    </section>
    {history.isPending && <p role="status" className={`${listCard} p-5 text-sm`}>Loading your orders…</p>}
    {history.isError && <div role="alert" className={`${listCard} flex flex-wrap items-center justify-between gap-2 p-5 text-sm`}>
      Shopping orders are unavailable. <button type="button" onClick={() => void history.refetch()} className={shoppingButton}>Retry</button>
    </div>}
    {history.isSuccess && visible.length === 0 && <div className={`${listCard} flex items-center gap-3 p-5 text-sm text-gray-700`}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[linear-gradient(145deg,#f5eefc,#e9dcf9)] text-[#4B0082] ring-1 ring-[#e3d4f5]"><Package size={20} aria-hidden="true" /></span>
      {term || filters.time !== 'all' || filters.status !== 'all' ? 'No shopping orders match these filters.' : 'You have no shopping orders yet.'}
    </div>}
    {visible.map(({ id, fields }) => <ShoppingOrderCard key={id} id={id} fields={fields} observe={candidates.has(id)}
      reportVisibility={reportVisibility} returnSearch={returnSearch} />)}
  </>;
}
