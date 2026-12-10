// Shopping Order Details and the existing cancellation flow.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCircle2, Coins, CreditCard, MapPin, Package, Phone, ReceiptText, Truck, UserRound } from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { cancelOrder, fetchCancellationReasons } from '../../api/cartCheckoutApi';
import { getApiSession } from '../../api/client';
import { formatFullAddress } from '../../constants/addressConstants';
import ShoppingOrderList, { readShoppingOrder, shoppingDetailsKey } from './ShoppingOrderList';
import { isCancelledShoppingOrder, shipmentStage, shoppingAmount, shoppingBreakdownMatchesTotal, shoppingImage, shoppingItemTotal, shoppingOrderTotal, shoppingPaymentStatus } from './shoppingOrderData';
import {
  formatShoppingAmount, formatShoppingDate, shoppingButton, shoppingFocus,
  ShoppingOrderPhoto, ShoppingStatusBadge,
} from './ShoppingOrderPresentation';

// Shopping Order Details styles (visual only).
const detailCard = 'min-w-0 rounded-[22px] border border-[#ebe3f5] bg-white/95 shadow-[0_6px_20px_-12px_#35144f33,0_1px_2px_#35144f0a]';
const detailIcon = 'grid size-9 shrink-0 place-items-center rounded-xl bg-[linear-gradient(145deg,#f5eefc,#e9dcf9)] text-[#4B0082] ring-1 ring-[#e3d4f5] shadow-[0_6px_14px_-8px_#4b008259]';
const heroFact = 'space-y-1.5 rounded-2xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/15 backdrop-blur-sm';

export function ShoppingOrdersPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const session = getApiSession();
  const back = orderId ? { pathname: '/orders/shopping', search: location.state?.shoppingListSearch } : '/orders';
  // Shopping Order Details: near-full-width layout matching the other order pages.
  if (orderId) return <div className="relative isolate min-h-[calc(100dvh-8rem)] bg-[#f8f6fc] text-[#241538] lg:min-h-[calc(100dvh-5rem)]">
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_70%_at_12%_0%,#efe6ff_0%,transparent_70%),radial-gradient(45%_60%_at_95%_8%,#f6e8ff_0%,transparent_70%)]" />
    <div className="mx-auto w-full max-w-[1360px] space-y-4 px-4 pt-3 pb-24 sm:space-y-5 sm:px-7 sm:pt-5 lg:px-10 lg:pb-14">
      <Link to={back} className={`group inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-sm font-semibold text-[#4B0082] hover:underline ${shoppingFocus}`}>
        <span className="grid size-8 place-items-center rounded-xl border border-[#e4d8f5] bg-white shadow-[0_2px_8px_#4b008214] motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"><ArrowLeft size={16} aria-hidden="true" /></span>
        Shopping Orders
      </Link>
      <ShoppingOrderDetails key={`${session}:${orderId}`} selectedOrderId={orderId} session={session} />
    </div>
  </div>;
  // Shopping Orders listing: near-full-width layout matching the other order pages.
  return <div className="relative isolate min-h-[calc(100dvh-8rem)] bg-[#f8f6fc] text-[#241538] lg:min-h-[calc(100dvh-5rem)]">
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_70%_at_12%_0%,#efe6ff_0%,transparent_70%),radial-gradient(45%_60%_at_95%_8%,#f6e8ff_0%,transparent_70%)]" />
    <div className="mx-auto w-full max-w-[1360px] space-y-4 px-4 pt-3 pb-24 sm:space-y-5 sm:px-7 sm:pt-5 lg:px-10 lg:pb-14">
      <Link to={back} className={`group inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-sm font-semibold text-[#4B0082] hover:underline ${shoppingFocus}`}>
        <span className="grid size-8 place-items-center rounded-xl border border-[#e4d8f5] bg-white shadow-[0_2px_8px_#4b008214] motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"><ArrowLeft size={16} aria-hidden="true" /></span>
        All Orders
      </Link>
      <ShoppingOrderList key={session} session={session} />
    </div>
  </div>;
}

function ShoppingOrderDetails({ selectedOrderId, session }: { selectedOrderId: string; session: number }) {
  const [params] = useSearchParams();
  const validId = /^[1-9]\d*$/.test(selectedOrderId);
  const details = useQuery({
    queryKey: shoppingDetailsKey(session, selectedOrderId),
    queryFn: ({ signal }) => readShoppingOrder(selectedOrderId, session, signal),
    enabled: validId, retry: false,
  });
  const order = details.isSuccess ? details.data : null;
  const payment = shoppingPaymentStatus(order);
  const total = formatShoppingAmount(shoppingOrderTotal(order));
  const date = formatShoppingDate(order?.created_at);
  const stage = shipmentStage(order?.status);
  const isSuccess = params.get('status') === 'success' && payment === 'paid' && !isCancelledShoppingOrder(order?.status);
  // Cancellation modal state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [reasons, setReasons] = useState([]);
  const [selectedReasonId, setSelectedReasonId] = useState('');
  const [cancelComment, setCancelComment] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelMsg, setCancelMsg] = useState({ text: '', type: '' });

  // Open cancel dialog
  const handleOpenCancel = async () => {
    setCancelModalOpen(true);
    setCancelMsg({ text: '', type: '' });
    try {
      const list = await fetchCancellationReasons();
      setReasons(Array.isArray(list) ? list : []);
      if (list && list.length > 0) {
        setSelectedReasonId(list[0].id || list[0].reason_id || 1);
      }
    } catch {
      // Keep the existing fallback reasons available in the dialog.
    }
  };

  // Submit cancellation
  const handleSubmitCancel = async () => {
    if (!selectedOrderId) return;
    setCancelling(true);
    setCancelMsg({ text: '', type: '' });

    try {
      const result = await cancelOrder(selectedOrderId, {
        reason_id: Number(selectedReasonId),
        reason_comment: cancelComment,
      });
      if (result?.success === false) throw new Error(result.message || 'Could not cancel order.');
      setCancelModalOpen(false);
      setCancelMsg({ text: 'Order cancelled successfully.', type: 'success' });
      void details.refetch();
    } catch (err) {
      setCancelMsg({
        text: err?.response?.data?.message || err?.message || 'Could not cancel order.',
        type: 'error',
      });
    } finally {
      setCancelling(false);
    }
  };

  const address = order?.address;
  const addressLine = typeof address === 'string' ? address : formatFullAddress(address);
  const recipient = address?.contact_name || address?.name;
  const phone = address?.contact_phone || address?.phone;
  const subtotal = formatShoppingAmount(order?.product_total);
  const shipping = formatShoppingAmount(order?.shipping_total);
  const discount = formatShoppingAmount(order?.reward_discount);
  const bagDiscount = formatShoppingAmount(order?.bag_discount);
  const matchesTotal = shoppingBreakdownMatchesTotal(order);
  const cancellationReason = order?.cancellation?.reason ?? order?.cancellation_reason;
  const cancellationDate = formatShoppingDate(order?.cancellation?.cancelled_at ?? order?.cancelled_at);

  return <>
    <header className="relative isolate space-y-5 overflow-hidden rounded-[24px] bg-[linear-gradient(118deg,#1d1250_0%,#3a1a9a_45%,#5a1fd6_78%,#7a1cff_100%)] px-5 py-6 text-white shadow-[0_18px_44px_-24px_#3b1d8a99,0_2px_6px_#1a0f4a1f] sm:px-8 sm:py-7">
      {/* Decorative lighting, dot texture and rings */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-20 -left-16 -z-10 size-72 rounded-full bg-[#8f7bff] opacity-25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-24 -z-10 size-80 rounded-full bg-[#d946ef] opacity-25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_45%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_40%,#000_100%)] opacity-70" />
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 -z-10 size-[320px] rounded-full border border-white/15 sm:-right-12">
        <div className="absolute inset-9 rounded-full border border-white/12" />
        <div className="absolute inset-18 rounded-full border border-dashed border-white/10" />
      </div>
      <div className="flex items-center gap-3.5 sm:gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/30 bg-[linear-gradient(145deg,#ffffff33,#ffffff12)] shadow-[0_10px_24px_-10px_#0b0630cc,inset_0_1px_0_#ffffff59] backdrop-blur-sm sm:size-14"><ReceiptText size={24} aria-hidden="true" /></span>
        <h1 className="min-w-0 text-2xl font-bold tracking-tight break-words drop-shadow-[0_2px_12px_#0b063066] sm:text-3xl">Order #ORD-{selectedOrderId}</h1>
      </div>
      {order && <div className="flex flex-wrap items-stretch gap-2.5 sm:gap-3">
        <div className={heroFact}><p className="text-xs font-semibold text-purple-100">Order status</p><ShoppingStatusBadge value={order.status} /></div>
        {payment && <div className={heroFact}><p className="text-xs font-semibold text-purple-100">Payment status</p><ShoppingStatusBadge value={payment} payment /></div>}
        {date && <div className={heroFact}><p className="text-xs font-semibold text-purple-100">Order date</p><p className="text-sm font-bold">{date}</p></div>}
        <div className="w-full space-y-1 rounded-2xl bg-white/15 px-4 py-2.5 ring-1 ring-white/25 backdrop-blur-sm sm:ml-auto sm:w-auto sm:text-right"><p className="text-xs font-semibold text-purple-100">Order total</p><p className="text-2xl leading-tight font-extrabold tracking-tight">{total ?? 'Unavailable'}</p></div>
      </div>}
    </header>
    {cancelMsg.type === 'success' && <p role="status" className="rounded-2xl bg-emerald-50 p-3.5 text-sm text-emerald-800 ring-1 ring-emerald-100">{cancelMsg.text}</p>}
    {isSuccess && <div role="status" className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-[linear-gradient(135deg,#f0fdf6,#e4f8ee)] p-4 text-sm text-emerald-800 shadow-[0_6px_18px_-12px_#05966966]">
      <CheckCircle2 size={22} aria-hidden="true" /><p><strong>Order Placed Successfully!</strong> Payment confirmed.</p>
    </div>}
    {validId && details.isPending ? <p role="status" className={`${detailCard} p-5 text-sm`}>Loading order details…</p> : order ? <>
      {stage >= 0 && <section className={`${detailCard} space-y-4 p-4 sm:p-6`}>
        <h2 className="flex items-center gap-3 font-bold text-[#241538]"><span className={detailIcon}><Truck size={18} aria-hidden="true" /></span>Tracking Progress</h2>
        <ol className="grid gap-2 sm:grid-cols-4 sm:gap-3">
          {['Placed', 'Processing', 'Shipped', 'Delivered'].map((step, index) => (
            <li key={step} className={`flex items-center gap-2.5 rounded-2xl p-2.5 text-xs font-semibold ring-1 sm:p-3 ${index <= stage
              ? 'bg-[linear-gradient(135deg,#f6effd,#ede2fb)] text-[#3a0c60] ring-[#e2d2f7]' : 'bg-[#fbf9fe] text-[#6b6080] ring-[#efe7f7]'}`} aria-current={index === stage ? 'step' : undefined}>
              <span className={`grid size-7 shrink-0 place-items-center rounded-full ${index <= stage
                ? 'bg-[linear-gradient(135deg,#4B0082,#7c3aed)] text-white shadow-[0_6px_14px_-6px_#6a00ffaa]' : 'bg-white text-gray-600 ring-1 ring-[#e3d8ee]'}`}>
                {index <= stage ? <Check size={15} aria-hidden="true" /> : index + 1}
              </span>
              {step}<span className="sr-only">{index <= stage ? ' confirmed' : ' pending'}</span>
            </li>
          ))}
        </ol>
      </section>}
      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.46fr)] lg:gap-6">
        <section className={`${detailCard} p-4 sm:p-6`}>
          <h2 className="mb-3 flex items-center gap-3 font-bold text-[#241538]"><span className={detailIcon}><Package size={18} aria-hidden="true" /></span>
            Ordered Items{order.items ? ` (${order.items.length})` : ''}
          </h2>
          {!order.items && <p className="text-sm text-gray-600">The order response does not include item details.</p>}
          {order.items?.length === 0 && <p className="text-sm text-gray-600">The order response lists no items.</p>}
          <ul className="divide-y divide-[#eee7f2]">
            {order.items?.map((item, index) => {
              const quantity = shoppingAmount(item.quantity);
              const price = formatShoppingAmount(item.price);
              const itemTotal = formatShoppingAmount(shoppingItemTotal(item));
              return <li key={item.order_item_id ?? item.id ?? index} className="flex flex-wrap items-center gap-3.5 py-3.5 sm:gap-4">
                <span className="grid shrink-0 place-items-center rounded-2xl bg-[linear-gradient(145deg,#faf6ff_0%,#efe5fb_100%)] p-1 shadow-[inset_0_1px_0_#ffffff,0_6px_14px_-8px_#4b008259] ring-1 ring-[#e6daf4] [&>img]:border-0 [&>img]:bg-white/70">
                  <ShoppingOrderPhoto image={shoppingImage(item)} />
                </span>
                <div className="min-w-0 flex-1 basis-32">
                  <h3 className="text-sm leading-snug font-bold tracking-tight break-words text-[#241538] sm:text-[15px]">{item.product_name || 'Product Item'}</h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5e586e]">
                    {quantity != null && <span className="rounded-md bg-[#f6f0fc] px-2 py-0.5 font-semibold text-[#563075] ring-1 ring-[#ece2f7]">Qty: {quantity}</span>}
                    {price && <span>{price} per item</span>}
                  </div>
                </div>
                {itemTotal && <span className="shrink-0 text-base font-extrabold tracking-tight text-[#241538]"><span className="sr-only">Item total </span>{itemTotal}</span>}
              </li>;
            })}
          </ul>
        </section>
        <div className="space-y-4">
          {(addressLine || recipient || phone) && <section className={`${detailCard} space-y-3.5 p-4 sm:p-5`}>
            <h2 className="flex items-center gap-3 font-bold text-[#241538]"><span className={detailIcon}><MapPin size={18} aria-hidden="true" /></span>Shipping Address</h2>
            <div className="space-y-2 rounded-2xl border border-[#efe7f7] bg-[linear-gradient(135deg,#fdfbff,#f4ecfd)] p-3.5 text-sm break-words text-gray-700">
              {recipient && <p className="flex items-center gap-2 font-semibold"><UserRound size={16} className="shrink-0 text-purple-800" aria-hidden="true" />{recipient}</p>}
              {addressLine && <p className="leading-relaxed">{addressLine}</p>}
              {phone && <p className="flex items-center gap-2"><Phone size={16} className="shrink-0 text-purple-800" aria-hidden="true" />{phone}</p>}
            </div>
          </section>}
          <section className={`${detailCard} space-y-3.5 p-4 sm:p-5`}>
            <h2 className="flex items-center gap-3 font-bold text-[#241538]"><span className={detailIcon}><CreditCard size={18} aria-hidden="true" /></span>Payment Breakdown</h2>
            <dl className="divide-y divide-[#eee7f2] text-sm text-[#4a4258] [&_div]:flex [&_div]:items-center [&_div]:justify-between [&_div]:gap-2 [&_div]:p-2.5 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:text-[#241538]">
              {subtotal && <div><dt>Items subtotal</dt><dd>{subtotal}</dd></div>}
              {shipping && <div><dt>Shipping charges</dt><dd>{shipping}</dd></div>}
              {discount && <div>
                <dt className="inline-flex items-center gap-1.5"><Coins size={16} className="shrink-0 fill-[#ffd977] text-[#885000]" aria-hidden="true" />RP Coins reward discount</dt>
                <dd className={`shrink-0 ${order.reward_discount > 0 ? '!text-emerald-700' : ''}`}>{order.reward_discount > 0 ? '−' : ''}{discount}</dd>
              </div>}
              {bagDiscount && <div><dt>Bag discount</dt><dd className={order.bag_discount > 0 ? '!text-emerald-700' : undefined}>{order.bag_discount > 0 ? '−' : ''}{bagDiscount}</dd></div>}
              {payment && <div><dt>Payment status</dt><dd><ShoppingStatusBadge value={payment} payment /></dd></div>}
              <div className="mt-1 rounded-xl !border-t-0 bg-[linear-gradient(135deg,#f4edfb,#ebdffa)] !py-3 font-bold text-[#4B0082] ring-1 ring-[#e0cff5]"><dt>Order total</dt><dd className="text-xl font-extrabold tracking-tight !text-[#4B0082]">{total ?? 'Unavailable'}</dd></div>
            </dl>
            {matchesTotal === false && <p className="px-2.5 text-xs text-gray-600">The reported breakdown differs from the order total.</p>}
          </section>
          {isCancelledShoppingOrder(order.status) && (typeof cancellationReason === 'string' || cancellationDate) &&
            <section className={`${detailCard} space-y-1.5 border-rose-100 bg-[linear-gradient(135deg,#fffafb,#fff1f3)] p-4 text-sm text-[#4a4258] sm:p-5`}>
              <h2 className="font-bold text-rose-900">Cancellation</h2>
              {typeof cancellationReason === 'string' && <p className="break-words">{cancellationReason}</p>}
              {cancellationDate && <p>{cancellationDate}</p>}
            </section>}
          {['placed', 'pending_payment'].includes(String(order.status || '').toLowerCase()) &&
            <button type="button" onClick={handleOpenCancel}
              className={`min-h-11 w-full rounded-xl border border-rose-200 bg-white px-3 text-sm font-bold text-rose-800 shadow-[0_4px_12px_-8px_#e11d4866] hover:border-rose-300 hover:bg-rose-50 motion-safe:transition-colors ${shoppingFocus}`}>Cancel Order</button>}
        </div>
      </div>
    </> : <div role="alert" className={`${detailCard} flex flex-wrap items-center justify-between gap-2 p-5 text-sm`}>
      Order details could not be loaded for this account.
      {details.isError && <button type="button" onClick={() => void details.refetch()} className={shoppingButton}>Retry order</button>}
    </div>}
      {/* Cancel Reason Dialog */}
      {cancelModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs motion-safe:animate-fadeIn">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl space-y-4 motion-safe:animate-scaleUp">
            <h4 className="font-black text-gray-900 text-sm">Cancel Order #ORD-{selectedOrderId}</h4>
            <p className="text-xs text-gray-500">
              Please select a reason for cancelling this order. Any redeemed coins will be credited back to your corporate wallet.
            </p>

            {cancelMsg.text && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold ${
                  cancelMsg.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                }`}
              >
                {cancelMsg.text}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Reason</label>
                <select
                  value={selectedReasonId}
                  onChange={(e) => setSelectedReasonId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-[#7C3AED]"
                >
                  {(reasons.length > 0
                    ? reasons
                    : [
                        { id: 1, reason: 'Ordered by mistake' },
                        { id: 2, reason: 'Found better price elsewhere' },
                        { id: 3, reason: 'Delivery taking too long' },
                      ]
                  ).map((r) => (
                    <option key={r.id || r.reason_id} value={r.id || r.reason_id}>
                      {r.reason}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Additional Comment (Optional)</label>
                <textarea
                  rows={2}
                  value={cancelComment}
                  onChange={(e) => setCancelComment(e.target.value)}
                  placeholder="Share any feedback..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className={`min-h-11 py-2 px-4 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs hover:bg-gray-200 cursor-pointer ${shoppingFocus}`}
              >
                Back
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleSubmitCancel}
                className={`min-h-11 py-2 px-4 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 cursor-pointer ${shoppingFocus}`}
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
  </>;
}

export default ShoppingOrdersPage;
