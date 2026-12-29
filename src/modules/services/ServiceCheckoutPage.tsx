import CelebrationOutlinedIcon from '@mui/icons-material/CelebrationOutlined';
import ServiceImage from '../../components/services/ServiceImage';
// src/modules/services/ServiceCheckoutPage.jsx
import React, { useCallback, useState, useEffect, useMemo, useRef } from 'react';
import { QueryClient, useQuery, useMutation, keepPreviousData } from '@tanstack/react-query';
import { createSubmissionGate } from './submissionGate';
import { useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useServiceCart } from '../../context/ServiceCartContext';
import {
  fetchServiceBuyNowPreview,
  fetchServiceCheckoutPreview,
  fetchBuyNowBundlePreview,
  placeServiceBuyNowOrder,
  placeServiceCartOrder,
  placeBuyNowBundleOrder,
  createServicePaymentOrder,
  verifyServicePayment,
  checkServicePaymentStatus,
  isServicePaymentVerified,
} from '../../api/serviceCartCheckoutApi';
import { getServiceOrder } from '../../api/serviceOrdersApi';
import { fetchAllAddresses, addAddress } from '../../api/addressApi';
import { AddressCard } from '../../components/address/AddressCard';
import { AddressForm } from '../../components/address/AddressForm';
import { loadRazorpay } from '../../utils/loadRazorpay';
import { getApiSession, getImageUrl, type AuthenticatedRequestConfig } from '../../api/client';
import { getServiceBanner } from '../../components/services/ServiceBannerCarousel';
import { readCheckoutQuote, quotePaise, formatRupees, type CheckoutQuote } from './checkoutQuote';

// Material UI Icons
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import MonetizationOnIcon from '@mui/icons-material/MonetizationOn';
import AddIcon from '@mui/icons-material/Add';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import CircularProgress from '@mui/material/CircularProgress';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import Dialog from '@mui/material/Dialog';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

type ParentOrderResponse = { parent_order_id?: string | number; data?: { parent_order_id?: string | number } };

function matchesParentOrder(response: ParentOrderResponse | undefined, parentId: string) {
  return [response?.parent_order_id, response?.data?.parent_order_id].every((id) => id == null || String(id) === parentId);
}

const checkoutAmountChanged = 'The payment amount has changed. Please refresh your checkout and review the updated total.';
const checkoutMoney = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

function rupeesToPaise(value: unknown): number | null {
  // Use the same decimal rounding as the displayed total for calculated rupee values.
  const decimal = typeof value === 'number' ? checkoutMoney.format(value).replaceAll(',', '') :
    typeof value === 'string' ? value.trim() : '';
  const match = /^(\d+)(?:\.(\d+))?$/.exec(decimal);
  if (!match) return null;
  const [, rupees, fraction = ''] = match;
  const digits = fraction.padEnd(3, '0');
  const paise = Number(rupees + digits.slice(0, 2)) + (digits[2] >= '5' ? 1 : 0);
  return Number.isSafeInteger(paise) ? paise : null;
}

function readProviderPaise(value: unknown): number | null {
  const amount = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export const ServiceCheckoutPage: React.FC = () => {
  const [params] = useSearchParams();
  const { isAuthenticated } = useAuth();
  return <ServiceCheckoutFlow key={`${isAuthenticated}:${getApiSession()}:${params}`} />;
};

const ServiceCheckoutFlow: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, token, isAuthenticated, openAuth } = useAuth();
  const { refreshServiceCart } = useServiceCart();
  const session = getApiSession();

  const mode = searchParams.get('mode') === 'buy_now' ? 'buy_now' : 'cart';
  const serviceId = (searchParams.get('serviceId') || searchParams.get('service_id'))
    ? Number(searchParams.get('serviceId') || searchParams.get('service_id'))
    : null;
  const variantId = (searchParams.get('variantId') || searchParams.get('variant_id'))
    ? Number(searchParams.get('variantId') || searchParams.get('variant_id'))
    : (serviceId ? 1 : null);
  const bundleId = (searchParams.get('bundleId') || searchParams.get('bundle_id'))
    ? Number(searchParams.get('bundleId') || searchParams.get('bundle_id'))
    : null;

  const privateClient = useMemo(() => new QueryClient(), [token]);
  useEffect(() => () => privateClient.clear(), [privateClient]);
  const addressQuery = useQuery({ queryKey: ['addresses'], enabled: isAuthenticated,
    queryFn: ({ signal }) => fetchAllAddresses(signal, true), staleTime: 0, gcTime: 0, retry: false }, privateClient);
  // Coins: the backend quotes every choice (GST is recalculated after coins), so each change asks it again.
  // walletMax comes from the backend (wallet_capabilities.max_redeem_coins: eligibility x wallet balance).
  const [useRewardCoins, setUseRewardCoins] = useState<boolean>(searchParams.get('redeemCoins') !== '0');
  const [coinChoice, setCoinChoice] = useState<number | null>(null); // null = as many as allowed
  const [coinDraft, setCoinDraft] = useState<string>('');
  const [walletMax, setWalletMax] = useState<number | null>(null);
  const requestedCoins = useRewardCoins && walletMax ? Math.min(walletMax, Math.max(1, coinChoice ?? walletMax)) : 0;
  const loadPreview = useCallback((coins: number, signal?: AbortSignal) => {
    if (mode === 'cart') return fetchServiceCheckoutPreview(coins, signal);
    if (bundleId) return fetchBuyNowBundlePreview({ bundle_id: bundleId, redeem_coins: coins }, signal);
    if (serviceId && variantId) return fetchServiceBuyNowPreview({ service_id: serviceId, variant_id: variantId, redeem_coins: coins }, signal);
    throw new Error('Missing service or bundle identifiers for Buy Now');
  }, [mode, bundleId, serviceId, variantId]);
  const previewKey = ['checkout-preview', mode, serviceId, variantId, bundleId, requestedCoins];
  const previewQuery = useQuery({ queryKey: previewKey, enabled: isAuthenticated,
    queryFn: ({ signal }) => loadPreview(requestedCoins, signal),
    placeholderData: keepPreviousData, staleTime: 0, gcTime: 0, retry: false }, privateClient);

  // Address state
  const [addresses, setAddresses] = useState<any[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState<boolean>(false);
  const addressLoading = addressQuery.isPending;

  // Checkout calculation state
  const previewData = previewQuery.data;
  const loading = previewQuery.isPending;
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const orderGate = useRef(createSubmissionGate());
  const savedOrder = useRef<{ key: string; result: any } | null>(null);
  const uncertainOrder = useRef(false);
  const [reviewOrderId, setReviewOrderId] = useState<string | null>(null);
  const [verifiedOrder, setVerifiedOrder] = useState<{ id: string; locationKey: string }>();
  const handoffStarted = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const showSuccess = isAuthenticated && verifiedOrder?.locationKey === location.key;
  const goToServiceOrders = useCallback(() => {
    if (!showSuccess || !mounted.current || handoffStarted.current || session !== getApiSession()) return;
    handoffStarted.current = true;
    navigate('/services/orders', { replace: true, state: { recentServiceOrderId: verifiedOrder.id } });
  }, [navigate, session, showSuccess, verifiedOrder]);
  useEffect(() => {
    if (!showSuccess) return;
    const timer = window.setTimeout(goToServiceOrders, 3500);
    return () => window.clearTimeout(timer);
  }, [goToServiceOrders, showSuccess]);
  const orderMutation = useMutation({
    mutationFn: async ({ kind, payload, config }: { kind: string; payload: any; config: AuthenticatedRequestConfig }) => {
      const result = kind === 'bundle' ? await placeBuyNowBundleOrder(payload, config) : kind === 'buy_now' ? await placeServiceBuyNowOrder(payload, config) : await placeServiceCartOrder(payload, config);
      if (result?.success === false) throw new Error(result.message || 'The order was rejected.');
      return result;
    },
    retry: false,
    gcTime: 0,
  }, privateClient);

  // Private queries cancel obsolete previews and never persist across sessions.
  useEffect(() => {
    if (addressQuery.data) {
      const list = Array.isArray(addressQuery.data) ? addressQuery.data : [];
      setAddresses(list);
      setSelectedAddressId(current => list.some(address => (address.id || address.address_id) === current) ? current : (list.find(address => Number(address.is_default) === 1) || list[0])?.id || list[0]?.address_id || null);
    }
  }, [addressQuery.data]);
  useEffect(() => {
    if (previewQuery.isError || addressQuery.isError) setErrorMsg('Could not load checkout details. Please try again.');
  }, [previewQuery.isError, addressQuery.isError]);

  // Normalize preview items
  const items = useMemo(() => {
    if (!previewData) return [];
    const rawList = previewData.items || previewData.individual_items || [];
    const bundles = previewData.bundles || [];

    const list = [];
    bundles.forEach((b) => {
      const bItems = b.items || [];
      const allDocs = bItems.flatMap((i) => (i.documents || []).map((d) => d.document_name));
      list.push({
        id: `bundle-${b.bundle_id}`,
        service_name: b.bundle_name || `Service Bundle (${bItems.length} Services)`,
        variant_name: 'Bundle Pack',
        price: Number(b.bundle_total || 0),
        mrp: Number(b.bundle_total || 0),
        documents: Array.from(new Set(allDocs.filter(Boolean))),
        isBundle: true,
      });
    });

    rawList.forEach((it) => {
      list.push({
        id: it.id || it.service_id,
        service_name: it.service_name || it.name || 'Service',
        variant_name: it.variant_name || it.title || 'Plan',
        price: Number(it.regular_price ?? it.price ?? 0),
        mrp: Number(it.mrp || it.regular_price || it.price || 0),
        documents: (it.documents || []).map((d) => d.document_name).filter(Boolean),
        isBundle: false,
      });
    });

    return list;
  }, [previewData]);

  // Pricing: the backend's quote only. Nothing is added up or subtracted here.
  const quote: CheckoutQuote | null = useMemo(() => readCheckoutQuote(previewData), [previewData]);
  useEffect(() => {
    if (quote && !previewQuery.isPlaceholderData) setWalletMax(quote.walletMaxCoins);
  }, [quote, previewQuery.isPlaceholderData]);
  // Typing a coin amount waits for a short pause before asking for a new quote.
  const coinInputPending = coinDraft !== '' && Number(coinDraft) !== (coinChoice ?? walletMax);
  useEffect(() => {
    if (coinDraft === '' || !walletMax) return;
    const timer = window.setTimeout(() => {
      const n = Math.floor(Number(coinDraft));
      if (Number.isFinite(n)) setCoinChoice(Math.min(walletMax, Math.max(1, n)));
      setCoinDraft('');
    }, 450);
    return () => window.clearTimeout(timer);
  }, [coinDraft, walletMax]);
  const quoteSettled = Boolean(quote) && !previewQuery.isFetching && !coinInputPending && walletMax !== null
    && (quote?.appliedCoins ?? 0) <= requestedCoins;
  const payableNumber = quote?.finalPayable ?? null;
  const displayedPayable = payableNumber == null ? '' : formatRupees(payableNumber);

  // Handle Address Addition
  const handleAddNewAddress = async (formData) => {
    try {
      const added = await addAddress(formData);
      const newId = added?.data?.id || added?.data?.address_id || added?.id || added?.address_id;
      if (!newId) throw new Error('Address ID missing from response.');
      const newAddrObj = { ...formData, id: newId, address_id: newId };
      setAddresses((prev) => [newAddrObj, ...prev]);
      setSelectedAddressId(newId);
      setShowAddressForm(false);
      void privateClient.invalidateQueries({ queryKey: ['addresses'] });
    } catch (error) {
      setErrorMsg(error?.response?.data?.message || 'Could not save your address. Please try again.');
    }
  };

  // Place Order & Razorpay Payment Handler
  const handlePlaceOrder = async () => {
    if (!isAuthenticated) {
      openAuth('login');
      return;
    }

    if (loading || previewQuery.isError || addressQuery.isError || session !== getApiSession()) return;

    if (!selectedAddressId) {
      setErrorMsg('Please select or add a communication/delivery address.');
      return;
    }

    if (uncertainOrder.current) {
      setErrorMsg('The previous order could not be confirmed. Check your orders before trying again.');
      return;
    }
    if (!quote || !quoteSettled) return;
    const checkoutPaise = quotePaise(quote);
    if (checkoutPaise === null) {
      setErrorMsg(checkoutAmountChanged);
      return;
    }
    if (!orderGate.current.acquire()) return;
    const config = { authSession: session, requiresSession: true } as const;
    const active = () => mounted.current && config.authSession === getApiSession();
    const stopForAmountChange = () => {
      // Order creation can already have succeeded. Keep its reference and block a new attempt here.
      uncertainOrder.current = true;
      orderGate.current.release();
      setSubmitting(false);
      setErrorMsg(checkoutAmountChanged);
    };
    const completeVerifiedPayment = (parentOrderId: string) => {
      if (!active()) return;
      if (mode === 'cart') void refreshServiceCart();
      setVerifiedOrder({ id: parentOrderId, locationKey: location.key });
    };
    setSubmitting(true);
    setErrorMsg('');

    try {
      // Ask the backend once more just before creating the order. If the total moved, show the new
      // quote and stop: no order is created until the customer has seen and accepted that total.
      if (!savedOrder.current) {
        const freshData = await loadPreview(requestedCoins);
        if (!active()) return;
        const fresh = readCheckoutQuote(freshData);
        if (!fresh || quotePaise(fresh) !== checkoutPaise || fresh.appliedCoins !== quote.appliedCoins) {
          if (fresh) privateClient.setQueryData(previewKey, freshData);
          orderGate.current.release();
          setSubmitting(false);
          setErrorMsg(fresh?.finalPayable != null
            ? `The total has changed to ₹${formatRupees(fresh.finalPayable)}. Please review it and pay again.`
            : checkoutAmountChanged);
          return;
        }
      }
      const coinsToRedeem = quote.appliedCoins;
      const kind = mode === 'buy_now' ? bundleId ? 'bundle' : 'buy_now' : 'cart';
      const payload = mode === 'buy_now' ? bundleId
        ? { bundle_id: bundleId, address_id: selectedAddressId, redeem_coins: coinsToRedeem }
        : { service_id: serviceId, variant_id: variantId, address_id: selectedAddressId, redeem_coins: coinsToRedeem }
        : { address_id: selectedAddressId, redeem_coins: coinsToRedeem };
      const key = JSON.stringify({ kind, payload });
      let orderResult = savedOrder.current?.key === key ? savedOrder.current.result : null;
      if (!orderResult) {
        try {
          orderResult = await orderMutation.mutateAsync({ kind, payload, config });
          if (!active()) return;
          savedOrder.current = { key, result: orderResult };
        } catch (error) {
          // A dropped response may hide a successful creation: do not create another order.
          if (!error?.response && error?.isAxiosError) uncertainOrder.current = true;
          throw error;
        }
      }

      const parentOrderId = String(
        orderResult?.parent_order_id ||
        orderResult?.order?.parent_order_id ||
        '');
      if (!parentOrderId) throw new Error('The service did not return an order reference. Check your orders before retrying.');
      setReviewOrderId(parentOrderId);

      // Case A: Free service or covered 100% by coins (backend payable is zero)
      if (checkoutPaise === 0) {
        if (mode === 'cart') void refreshServiceCart();
        navigate(`/services/orders/${encodeURIComponent(parentOrderId)}`, { replace: true });
        return;
      }

      // Case B: Razorpay Payment Required
      let confirmedTotal = orderResult?.order?.total_amount ?? orderResult?.total_amount;
      if (confirmedTotal == null) {
        // Some placement responses contain only the parent ID.
        try {
          const confirmedOrder = await getServiceOrder(parentOrderId, config);
          if (!active()) return;
          if (matchesParentOrder(confirmedOrder, parentOrderId)) confirmedTotal = confirmedOrder.total_amount;
        } catch {
          if (!active()) return;
        }
      }
      if (rupeesToPaise(confirmedTotal) !== checkoutPaise) {
        stopForAmountChange();
        return;
      }

      const paymentOrder = await createServicePaymentOrder(parentOrderId, config);
      if (!active()) return;
      const razorpayData = paymentOrder?.data || paymentOrder;
      const providerPaise = readProviderPaise(razorpayData?.amount);
      const currency = razorpayData?.currency || 'INR';
      if (providerPaise !== checkoutPaise || currency !== 'INR') {
        stopForAmountChange();
        return;
      }
      const providerOrderId = razorpayData?.orderId || razorpayData?.order_id;
      if (!razorpayData?.key || !providerOrderId) throw new Error('Payment details are missing. Please try again.');
      if (!matchesParentOrder(paymentOrder, parentOrderId)) {
        uncertainOrder.current = true;
        throw new Error('Payment details did not match this order. Check its payment status.');
      }
      const Razorpay = await loadRazorpay();
      if (!active()) return;
      let callbackHandled = false;
      let failedMessage = '';
      const closeAttempt = (message: string) => {
        if (callbackHandled || !active()) return;
        callbackHandled = true;
        orderGate.current.release();
        setSubmitting(false);
        setErrorMsg(message);
      };

      const options = {
        key: razorpayData.key,
        amount: providerPaise,
        currency,
        name: 'Reward Planners',
        description: 'Service Processing Order',
        order_id: providerOrderId,
        prefill: {
          name: user?.name || user?.first_name || '',
          email: user?.email || '',
          contact: user?.phone || user?.mobile || '',
        },
        theme: {
          color: '#8b3ab5',
        },
        handler: async (response) => {
          if (callbackHandled || !active()) return;
          if (response.razorpay_order_id !== providerOrderId || !response.razorpay_payment_id || !response.razorpay_signature) {
            uncertainOrder.current = true;
            closeAttempt('Payment details did not match this order. Check its payment status.');
            return;
          }
          callbackHandled = true;
          try {
            const verification = await verifyServicePayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }, config);
            if (!active()) return;
            if (matchesParentOrder(verification, parentOrderId) && isServicePaymentVerified(verification)) {
              completeVerifiedPayment(parentOrderId);
              return;
            }
          } catch {
            if (!active()) return;
          }

          // The provider may report completion before the verification response is available.
          try {
            const status = await checkServicePaymentStatus(parentOrderId, config);
            if (!active()) return;
            if (matchesParentOrder(status, parentOrderId) && isServicePaymentVerified(status)) {
              completeVerifiedPayment(parentOrderId);
              return;
            }
          } catch {
            if (!active()) return;
          }

          uncertainOrder.current = true;
          orderGate.current.release();
          setSubmitting(false);
          setErrorMsg('Payment could not be verified. Check your order status before paying again.');
        },
        modal: {
          ondismiss: () => closeAttempt(failedMessage || 'Payment was not completed. You can retry payment for this order.'),
        },
      };

      const rzp = new Razorpay(options);
      rzp.on('payment.failed', (response) => {
        if (callbackHandled || !active()) return;
        failedMessage = response.error?.description || 'Payment transaction failed. Please try again.';
        setErrorMsg(failedMessage);
      });
      rzp.open();
    } catch (err) {
      if (!active()) return;
      orderGate.current.release();
      console.error('Order placement error:', err);
      setErrorMsg(err.response?.data?.message || err.message || 'Unable to place service order.');
      setSubmitting(false);
    }
  };

  if (previewQuery.isError || addressQuery.isError) return <div role="alert" className="p-8 text-center text-sm"><p>{errorMsg || 'Could not load checkout details.'}</p><button type="button" className="mt-3 font-bold text-purple-700" onClick={() => { void previewQuery.refetch(); void addressQuery.refetch(); }}>Retry checkout</button></div>;

  if (loading) {
    return (
      <div className="w-full max-w-[1400px] mx-auto px-4 lg:px-8 py-16 flex flex-col items-center justify-center space-y-4 font-['Poppins',sans-serif]">
        <CircularProgress size={36} sx={{ color: '#8b3ab5' }} />
        <p className="text-xs font-semibold text-gray-500">Preparing service checkout...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 lg:px-8 py-6 space-y-6 lg:flex lg:h-full lg:min-h-0 lg:flex-col font-['Poppins',sans-serif]">
      {/* 1. Header */}
      <div className="flex shrink-0 items-center gap-3 border-b border-gray-200 pb-4">
        <button
          type="button"
          onClick={() => (mode === 'buy_now' ? navigate(-1) : navigate('/services/cart'))}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer group hover:-translate-x-0.5"
          title="Back"
        >
          <ArrowBackIcon sx={{ fontSize: 16 }} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
          <span>Back</span>
        </button>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
            Service Checkout
          </h1>
          <p className="text-xs text-gray-500">
            {mode === 'buy_now' ? 'Instant Single-Service Verification & Payment' : 'Review & Checkout Services'}
          </p>
        </div>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="shrink-0 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <ErrorOutlineOutlinedIcon sx={{ fontSize: 18 }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start lg:min-h-0 lg:flex-1">
        {/* Left 2 Cols: Address & Items */}
        <div
          role="region"
          aria-label="Checkout address and services"
          tabIndex={0}
          className="lg:col-span-2 space-y-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-2 lg:pb-1 focus-visible:outline-2 focus-visible:outline-purple-500 focus-visible:outline-offset-2"
        >
          {/* Section A: Communication / Delivery Address */}
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-gray-900">
                  Communication & Processing Address
                </h2>
                <p className="text-[11px] text-gray-500">
                  Physical document pickup and official communications will be dispatched here.
                </p>
              </div>

              {!showAddressForm && (
                <button
                  onClick={() => setShowAddressForm(true)}
                  className="flex items-center gap-1 text-xs font-bold text-[#7C3AED] hover:underline cursor-pointer"
                >
                  <AddIcon sx={{ fontSize: 16 }} />
                  <span>Add New</span>
                </button>
              )}
            </div>

            {showAddressForm ? (
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200">
                <AddressForm
                  onSave={handleAddNewAddress}
                  onCancel={() => setShowAddressForm(false)}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {addresses.map((addr) => {
                  const aId = addr.id || addr.address_id;
                  const isSelected = selectedAddressId === aId;

                  return (
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      key={aId}
                      onClick={() => setSelectedAddressId(aId)}
                      className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#8b3ab5] bg-purple-50/40 ring-2 ring-[#8b3ab5]/30'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-gray-900 truncate">
                          {addr.contact_name || addr.name || user?.name || 'Contact'}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                          {addr.address_type || 'Office'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                        {addr.address1 || addr.address}, {addr.locality ? `${addr.locality}, ` : ''}
                        {addr.city}, {addr.state} - {addr.zipcode || addr.pincode}
                      </p>
                      <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1 mt-1">
                        <PhoneOutlinedIcon sx={{ fontSize: 13 }} /> {addr.contact_phone || addr.phone || user?.phone}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section B: Services in Order */}
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-xs space-y-4">
            <h2 className="text-sm sm:text-base font-black text-gray-900 border-b border-gray-100 pb-3">
              Services Included ({items.length})
            </h2>

            <div className="space-y-3.5">
              {items.map((it, idx) => (
                <div
                  key={it.id || idx}
                  className="p-4 rounded-2xl bg-gray-50/70 border border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md border border-violet-100">
                        {it.variant_name}
                      </span>
                      {it.isBundle && (
                        <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          Bundle Pack
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-xs sm:text-sm text-gray-900 truncate">
                      {it.service_name}
                    </h3>
                    {it.documents?.length > 0 && (
                      <p className="text-[11px] text-gray-500 flex items-center gap-1">
                        <DescriptionOutlinedIcon sx={{ fontSize: 13 }} />
                        <span>{it.documents.length} documents required for submission</span>
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-sm sm:text-base font-black text-gray-900">
                      ₹{Number(it.price || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Col: Bill & Pay Button */}
        <div className="space-y-4 lg:sticky lg:top-0 lg:max-h-full lg:overflow-y-auto">
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-xs space-y-5">
            <h2 className="text-base font-black text-gray-900 border-b border-gray-100 pb-3">
              Payment Summary
            </h2>

            {/* RP Coins: every change asks the backend for a new quote */}
            {(walletMax ?? 0) > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2" data-testid="checkout-coins">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <MonetizationOnIcon sx={{ fontSize: 20 }} className="text-amber-500" />
                    <span className="text-xs font-bold text-gray-900">Use RP Coins</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={useRewardCoins}
                    disabled={submitting}
                    onChange={(e) => { setUseRewardCoins(e.target.checked); setCoinDraft(''); }}
                    className="w-4 h-4 text-[#7C3AED] rounded border-gray-300 focus:ring-[#7C3AED] cursor-pointer"
                  />
                </label>
                {useRewardCoins && (
                  <label className="flex items-center justify-between gap-3 text-[11px] text-gray-700">
                    <span>Coins to use</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={walletMax ?? undefined}
                      step={1}
                      value={coinDraft !== '' ? coinDraft : String(requestedCoins)}
                      disabled={submitting}
                      onChange={(e) => setCoinDraft(e.target.value)}
                      aria-label="RP Coins to use"
                      className="w-24 rounded-lg border border-amber-300 bg-white px-2 py-1 text-right text-xs font-bold text-gray-900"
                    />
                  </label>
                )}
                <p className="text-[11px] text-gray-600 leading-snug">
                  You can use up to <span className="font-bold text-amber-700">{walletMax} RP Coins</span> on this order.
                </p>
              </div>
            )}
            {walletMax === 0 && quote?.redemptionNote && (
              <p className="text-[11px] text-gray-500">{quote.redemptionNote}</p>
            )}

            {/* Lines: as quoted by the backend */}
            <div className="space-y-2.5 text-xs text-gray-600" aria-busy={!quoteSettled}>
              {quote?.itemTotal != null && (
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-bold text-gray-900">₹{formatRupees(quote.itemTotal)}</span>
                </div>
              )}

              {(quote?.discount ?? 0) > 0 && (
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span>Discount</span>
                  <span>- ₹{formatRupees(quote!.discount!)}</span>
                </div>
              )}

              {(quote?.appliedCoins ?? 0) > 0 && (
                <div className="flex justify-between text-amber-600 font-semibold" data-testid="checkout-coins-applied">
                  <span>RP Coins used ({quote!.appliedCoins})</span>
                  {quote!.coinBenefit != null && quote!.coinBenefit > 0 && <span>- ₹{formatRupees(quote!.coinBenefit)}</span>}
                </div>
              )}

              {quote?.tax && (
                <>
                  {quote.tax.taxable != null && quote.tax.taxable > 0 && (
                    <div className="flex justify-between"><span>Taxable value</span><span className="font-semibold text-gray-900">₹{formatRupees(quote.tax.taxable)}</span></div>
                  )}
                  {quote.tax.gst != null && quote.tax.gst > 0 && (
                    <div className="flex justify-between"><span>GST</span><span className="font-semibold text-gray-900">₹{formatRupees(quote.tax.gst)}</span></div>
                  )}
                  {quote.tax.govtFee != null && quote.tax.govtFee > 0 && (
                    <div className="flex justify-between"><span>Government fee</span><span className="font-semibold text-gray-900">₹{formatRupees(quote.tax.govtFee)}</span></div>
                  )}
                  {quote.tax.followUpFee != null && quote.tax.followUpFee > 0 && (
                    <div className="flex justify-between"><span>Follow-up fee</span><span className="font-semibold text-gray-900">₹{formatRupees(quote.tax.followUpFee)}</span></div>
                  )}
                </>
              )}

              {quote?.hasAdditionalFees === false && quote.feeNotices.length === 0 && (
                <div className="flex justify-between">
                  <span>All fees</span>
                  <span className="font-bold text-emerald-600">Included</span>
                </div>
              )}
              {quote?.feeNotices.map((notice) => (
                <p key={notice} className="text-[11px] text-amber-700">{notice}</p>
              ))}

              <div className="border-t border-gray-100 pt-3 flex justify-between items-baseline">
                <span className="text-sm font-extrabold text-gray-900">Total Payable</span>
                {quoteSettled
                  ? <span className="text-xl font-black text-gray-900" data-testid="checkout-total">₹{displayedPayable}</span>
                  : <span className="text-xs font-bold text-gray-500" role="status">Updating total…</span>}
              </div>

              {(quote?.earnCoins ?? 0) > 0 && (
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-[11px] font-bold text-center border border-emerald-200 flex items-center justify-center gap-1">
                  <CelebrationOutlinedIcon sx={{ fontSize: 16 }} /> You will earn +{quote!.earnCoins} RP Coins on completion!
                </div>
              )}
            </div>

            {/* Place Order CTA */}
            {reviewOrderId && !submitting && <Link to={`/services/orders/${encodeURIComponent(reviewOrderId)}`} className="block w-full rounded-xl border border-purple-200 px-4 py-3 text-center text-sm font-bold text-purple-700">Check payment status</Link>}
            <button
              onClick={handlePlaceOrder}
              disabled={submitting || orderMutation.isPending || !selectedAddressId || uncertainOrder.current || !quoteSettled}
              className="w-full py-4 px-6 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] hover:opacity-95 shadow-md hover:shadow-lg transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <CircularProgress size={16} sx={{ color: '#fff' }} />
                  <span>Processing Order...</span>
                </>
              ) : !quoteSettled ? (
                <span>Updating total…</span>
              ) : (
                <>
                  <LockOutlinedIcon sx={{ fontSize: 16 }} />
                  <span>
                    {(payableNumber ?? 0) > 0
                      ? `Pay ₹${displayedPayable} via Razorpay`
                      : 'Confirm Service Order (Free)'}
                  </span>
                </>
              )}
            </button>

            {/* Security Note */}
            <div className="pt-2 border-t border-gray-100 flex items-center justify-center gap-2 text-[11px] text-gray-500 font-medium">
              <ShieldOutlinedIcon sx={{ fontSize: 16 }} className="text-purple-600" />
              <span>Secured by 256-bit SSL & Razorpay</span>
            </div>
          </div>
        </div>
      </div>
      <Dialog open={showSuccess} aria-labelledby="service-payment-success-title" aria-describedby="service-payment-success-message"
        fullWidth maxWidth="xs" onClose={(_, reason) => { if (reason === 'escapeKeyDown') goToServiceOrders(); }}
        slotProps={{ paper: { sx: { borderRadius: 4 } } }}>
        <div className="space-y-4 px-6 py-7 text-center sm:px-8">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
            <CheckCircle2 size={28} aria-hidden="true" />
          </div>
          <h2 id="service-payment-success-title" className="text-xl font-black text-gray-900">Payment Successful!</h2>
          <p id="service-payment-success-message" className="text-sm leading-relaxed text-gray-600">
            Your service order has been placed. You can now upload the required documents and track its progress.
          </p>
          <button type="button" autoFocus onClick={goToServiceOrders}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-purple-700 px-4 py-3 text-sm font-bold text-white hover:bg-purple-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-700">
            View Service Order <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </Dialog>
    </div>
  );
};

export default ServiceCheckoutPage;
