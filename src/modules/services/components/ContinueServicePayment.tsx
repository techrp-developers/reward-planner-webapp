import { useEffect, useRef, useState } from 'react';
import { getApiSession, type AuthenticatedRequestConfig } from '../../../api/client';
import { checkServicePaymentStatus, createServicePaymentOrder, verifyServicePayment } from '../../../api/serviceCartCheckoutApi';
import { getServiceOrder } from '../../../api/serviceOrdersApi';
import { isServicePaymentVerified, servicePaymentStatus } from '../../../api/servicePaymentStatus';
import { loadRazorpay } from '../../../utils/loadRazorpay';
import { createSubmissionGate } from '../submissionGate';
import { orderPaymentState } from '../serviceOrderPayment';

type Callback = { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string };

export default function ContinueServicePayment({ parentId, session, available, refresh }: {
  parentId: string; session: number; available: boolean; refresh: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();
  const mounted = useRef(false);
  const gate = useRef(createSubmissionGate());

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function pay() {
    const active = () => mounted.current && getApiSession() === session;
    if (!available || needsReview || !active() || !gate.current.acquire()) return;
    const config: AuthenticatedRequestConfig = { authSession: session, requiresSession: true };
    setBusy(true);
    setNotice(undefined);
    const finish = () => {
      gate.current.release();
      if (active()) setBusy(false);
    };
    const checkLatest = async () => {
      const [order, payment] = await Promise.all([getServiceOrder(parentId, config), checkServicePaymentStatus(parentId, config)]);
      return orderPaymentState(order, payment);
    };
    try {
      const Razorpay = await loadRazorpay();
      if (!active()) return;
      if (!Razorpay) throw new Error('Could not load payment checkout.');
      if (!(await checkLatest()).canResume || !active()) {
        if (active()) {
          setNotice({ text: 'Payment is no longer available for this order. The order status was refreshed.', error: false });
          await refresh();
        }
        finish();
        return;
      }

      const result = await createServicePaymentOrder(parentId, config);
      if (!active()) return;
      const provider = result?.data ?? result;
      const providerId = provider?.orderId ?? provider?.order_id;
      const providerAmount = Number(provider?.amount);
      if (!provider?.key || !providerId || !Number.isSafeInteger(providerAmount) || providerAmount <= 0 || !provider.currency ||
        (provider.parent_order_id != null && String(provider.parent_order_id) !== parentId)) {
        throw new Error('The server did not return usable payment details for this order.');
      }
      if (!(await checkLatest()).canResume || !active()) {
        if (active()) {
          setNotice({ text: 'Payment is no longer available for this order. The order status was refreshed.', error: false });
          await refresh();
        }
        finish();
        return;
      }

      let handled = false;
      let failure: string | undefined;
      const rzp = new Razorpay({
        key: provider.key, amount: providerAmount, currency: provider.currency, order_id: providerId,
        name: 'Reward Planners', description: 'Service Processing Order', theme: { color: '#8b3ab5' },
        handler: async (callback: Callback) => {
          if (handled || !active()) return;
          handled = true;
          // The callback must be bound to the provider order created for this parent order.
          let verified = false;
          if (callback.razorpay_order_id === providerId && callback.razorpay_payment_id && callback.razorpay_signature) {
            try {
              verified = isServicePaymentVerified(await verifyServicePayment({
                razorpay_order_id: callback.razorpay_order_id,
                razorpay_payment_id: callback.razorpay_payment_id,
                razorpay_signature: callback.razorpay_signature,
              }, config));
            } catch {
              // The backend status check can still reconcile a dropped verification response.
            }
          }
          try {
            if (!active()) return;
            const latest = await checkServicePaymentStatus(parentId, config);
            if (!active()) return;
            verified = isServicePaymentVerified(latest) || (verified && !servicePaymentStatus(latest));
          } catch {
            // Preserve the verified response when the later read is unavailable.
          }
          if (!active()) return;
          setNeedsReview(true);
          setNotice(verified
            ? { text: 'Payment verified. Your order has been refreshed.', error: false }
            : { text: 'Payment could not be confirmed. Refresh the order status to check the outcome.', error: true });
          await refresh();
          finish();
        },
        modal: {
          ondismiss: () => {
            if (handled || !active()) return;
            handled = true;
            setNotice({ text: failure || 'Payment was not completed.', error: Boolean(failure) });
            finish();
            void refresh();
          },
        },
      });
      rzp.on('payment.failed', (response) => {
        if (!handled && active()) failure = response?.error?.description || 'Payment failed.';
      });
      rzp.open();
    } catch (error) {
      if (active()) {
        const response = error as { response?: { data?: { message?: string } } };
        setNotice({ text: response.response?.data?.message || (error instanceof Error ? error.message : 'Could not continue payment.'), error: true });
        await refresh();
      }
      finish();
    }
  }

  return (available || notice || busy) && <div className="space-y-2">
    {available && !needsReview && <button type="button" onClick={() => void pay()} disabled={busy}
      className="rounded-xl bg-purple-700 px-4 py-2 text-sm font-bold text-white hover:bg-purple-800 disabled:opacity-50">
      {busy ? 'Checking payment…' : 'Pay Now'}
    </button>}
    {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-red-700' : 'text-sm text-gray-700'}>{notice.text}</p>}
  </div>;
}
