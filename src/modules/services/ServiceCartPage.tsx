import CelebrationOutlinedIcon from '@mui/icons-material/CelebrationOutlined';
import ServiceImage from '../../components/services/ServiceImage';
// src/modules/services/ServiceCartPage.jsx
import React, { useState, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useServiceCart } from '../../context/ServiceCartContext';
import { formatRupees } from './checkoutQuote';
import { getImageUrl } from '../../api/client';
import { getServiceBanner } from '../../components/services/ServiceBannerCarousel';

// Material UI Icons
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import BoltIcon from '@mui/icons-material/Bolt';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import MonetizationOnIcon from '@mui/icons-material/MonetizationOn';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';

export const ServiceCartPage: React.FC = () => {
  const navigate = useNavigate();
  const { serviceCartItems, serviceCartData, removeFromCart, cartRewards, cartPricing, cartBill, loading, error, refreshServiceCart } = useServiceCart();
  const [openDocsMap, setOpenDocsMap] = useState<Record<string | number, boolean>>({});
  const [useRewardCoins, setUseRewardCoins] = useState<boolean>(true);
  const [busyItemId, setBusyItemId] = useState<string | number | null>(null);

  const toggleDocs = (id: string | number) => {
    setOpenDocsMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleRemove = async (item: any) => {
    setBusyItemId(item.id);
    try {
      await removeFromCart(item);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleBuyNowSingle = (item: any) => {
    if (item.isBundle) {
      navigate(`/services/checkout?mode=buy_now&bundleId=${item.bundle_id}`);
    } else {
      navigate(`/services/checkout?mode=buy_now&serviceId=${item.service_id}&variantId=${item.variant_id}`);
    }
  };

  // Lines the cart API flags as unavailable (enquiry-only) are not priced and block checkout.
  const payableItems = useMemo(() => serviceCartItems.filter((item) => !item.unavailable), [serviceCartItems]);
  const hasUnavailable = payableItems.length < serviceCartItems.length;
  const handleGetStarted = (item: any) => {
    navigate(`/services/detail/${item.enquiryServiceId}`, { state: { startEnquiry: true } });
  };

  // Totals come from the cart API as quoted (pricing.* and bill.totals.*); nothing is added up here.
  const totals = useMemo(() => {
    const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    const withoutCoins = num(cartPricing?.payable_without_redemption) ?? num(cartBill?.totals?.final_payable) ?? num(serviceCartData?.total);
    const rpAvailable = Boolean(cartPricing?.rp_available) && num(cartPricing?.rp_price) != null;
    const coinsOn = useRewardCoins && rpAvailable;
    const lines = [
      ...(serviceCartData?.individual_items || []),
      ...(serviceCartData?.bundles || []).flatMap((bundle: any) => bundle.items || []),
    ].filter((line: any) => !line.unavailable);
    const notices: string[] = (Array.isArray(cartBill?.additional_fee_notices) ? cartBill.additional_fee_notices : []).map(String).filter(Boolean);
    const feesIncluded = lines.length > 0 && notices.length === 0 && lines.every((line: any) =>
      line.customer_pricing?.price_display?.mrp_basis === 'payable_incl_gst_and_fixed_fees' && line.customer_pricing?.has_additional_fees === false);
    return {
      subtotal: withoutCoins,
      discount: num(cartBill?.totals?.promo_discount) ?? 0,
      gst: num(cartBill?.totals?.gst_amount) ?? 0,
      rpAvailable,
      rpCoins: rpAvailable ? Math.max(0, Math.floor(Number(cartPricing.rp_redeem_coins) || 0)) : 0,
      rpBenefit: rpAvailable ? num(cartPricing.rp_benefit) : null,
      rpLimitedByWallet: Boolean(cartPricing?.rp_limited_by_wallet),
      rpNote: !rpAvailable && typeof cartPricing?.rp_unavailable_reason === 'string' ? cartPricing.rp_unavailable_reason : '',
      redeemCoins: coinsOn ? Math.max(0, Math.floor(Number(cartPricing.rp_redeem_coins) || 0)) : 0,
      grandTotal: coinsOn ? num(cartPricing.rp_price) : withoutCoins,
      earnCoins: Number(cartRewards?.earn_coins || 0),
      feesIncluded,
      notices,
    };
  }, [serviceCartData, cartPricing, cartBill, cartRewards, useRewardCoins]);
  const money = formatRupees;

  const onProceedToCheckout = () => {
    if (hasUnavailable) return;
    navigate(`/services/checkout?mode=cart&redeemCoins=${totals.redeemCoins}`);
  };

  if (error) return <div role="alert" className="p-8 text-center text-sm"><p>Could not load your services cart.</p><button type="button" className="mt-3 font-bold text-purple-700" onClick={() => void refreshServiceCart()}>Retry cart</button></div>;

  if (!loading && serviceCartItems.length === 0) {
    return (
      <div className="w-full max-w-[1400px] mx-auto px-4 lg:px-8 py-6 space-y-6 font-['Poppins',sans-serif]">
        <div className="flex items-center gap-3 border-b border-gray-100 pb-3">
          <button
            type="button"
            onClick={() => navigate('/services')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer group hover:-translate-x-0.5"
            title="Back to Services"
          >
            <ArrowBackIcon sx={{ fontSize: 16 }} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
            <span>Back to Services</span>
          </button>
        </div>

        <div className="py-12 text-center">
          <div className="max-w-md mx-auto bg-white rounded-3xl p-8 sm:p-10 border border-gray-200 shadow-xs space-y-5">
            <div className="w-20 h-20 rounded-full bg-purple-50 text-[#8b3ab5] flex items-center justify-center mx-auto border border-purple-100">
              <ShoppingBagOutlinedIcon sx={{ fontSize: 40 }} />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-gray-900">Your Services Cart is Empty</h2>
              <p className="text-xs text-gray-500 leading-relaxed">
                Explore government documentation, tax filing, insurance, and company registration services with doorstep pickup.
              </p>
            </div>
            <button
              onClick={() => navigate('/services')}
              className="w-full py-3.5 px-6 rounded-xl font-bold text-xs text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] hover:opacity-95 shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Explore Services</span>
              <ArrowForwardIcon sx={{ fontSize: 16 }} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 lg:px-8 py-6 space-y-6 lg:flex lg:h-full lg:min-h-0 lg:flex-col font-['Poppins',sans-serif]">
      {/* 1. Header & Navigation */}
      <div className="flex shrink-0 items-center justify-between border-b border-gray-200 pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/services')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer group hover:-translate-x-0.5"
            title="Back to Services"
          >
            <ArrowBackIcon sx={{ fontSize: 16 }} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
            <span>Back to Services</span>
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
              <span>Services Cart</span>
              <span className="text-xs font-bold text-[#7C3AED] bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                {serviceCartItems.length} {serviceCartItems.length === 1 ? 'Service' : 'Services'}
              </span>
            </h1>
            <p className="text-xs text-gray-500">Review selected service packages and required documents before checkout.</p>
          </div>
        </div>

        <button
          onClick={() => navigate('/services')}
          className="text-xs font-bold text-[#7C3AED] hover:underline cursor-pointer hidden sm:flex items-center gap-1"
        >
          <AddIcon sx={{ fontSize: 16 }} />
          <span>Add More Services</span>
        </button>
      </div>

      {/* 2. Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start lg:min-h-0 lg:flex-1">
        {/* Left Column: Cart Items List */}
        <div
          role="region"
          aria-label="Services in your cart"
          tabIndex={0}
          className="lg:col-span-2 space-y-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-2 lg:pb-1 focus-visible:outline-2 focus-visible:outline-purple-500 focus-visible:outline-offset-2"
        >
          {serviceCartItems.map((item) => {
            const hasDocs = Array.isArray(item.documents) && item.documents.length > 0;
            const isDocsOpen = !!openDocsMap[item.id];
            const isBusy = busyItemId === item.id;
            const fallbackImg = getServiceBanner(item.service_id, item.service_name);
            const imageSrc = item.imageUrl ? getImageUrl(item.imageUrl) : fallbackImg;

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs transition-all hover:shadow-md space-y-4"
              >
                {/* Main Card Header */}
                <div className="flex gap-4 items-start">
                  {/* Thumbnail */}
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[#F8F9FD] border border-gray-100 p-2 flex items-center justify-center shrink-0 overflow-hidden">
                    <ServiceImage
                      src={imageSrc}
                      alt={item.service_name}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md border border-violet-100">
                        {item.variant_name}
                      </span>
                      {!item.unavailable && item.mrp > item.price && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                          Save ₹{(item.mrp - item.price).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    <h3 className="font-extrabold text-sm sm:text-base text-gray-900 leading-snug">
                      {item.service_name}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-gray-500 line-clamp-1 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    {item.unavailable ? (
                      <p role="status" className="mt-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-snug">
                        {item.unavailableReason}
                      </p>
                    ) : (
                    <div className="pt-1 flex items-baseline gap-2">
                      <span className="text-base sm:text-lg font-black text-gray-900">
                        ₹{Number(item.price || 0).toLocaleString('en-IN')}
                      </span>
                      {item.mrp > item.price && (
                        <span className="text-xs text-gray-400 line-through">
                          ₹{Number(item.mrp || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                    )}
                  </div>
                </div>

                {/* Document Checklist Accordion */}
                {hasDocs && (
                  <div className="rounded-xl border border-purple-100 bg-purple-50/40 overflow-hidden">
                    <button
                      onClick={() => toggleDocs(item.id)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-purple-900 hover:bg-purple-100/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <DescriptionOutlinedIcon sx={{ fontSize: 16 }} className="text-purple-600" />
                        <span>Documents Required ({item.documents.length})</span>
                      </div>
                      {isDocsOpen ? (
                        <KeyboardArrowUpIcon sx={{ fontSize: 18 }} />
                      ) : (
                        <KeyboardArrowDownIcon sx={{ fontSize: 18 }} />
                      )}
                    </button>

                    {isDocsOpen && (
                      <div className="px-3.5 pb-3 pt-1 border-t border-purple-100/60 bg-white/60">
                        <p className="text-[11px] text-gray-500 mb-2">
                          Keep soft copies of these documents ready for verification after order confirmation:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {item.documents.map((doc, dIdx) => (
                            <div
                              key={dIdx}
                              className="flex items-center gap-2 text-xs font-medium text-gray-700 bg-white p-2 rounded-lg border border-gray-100 shadow-2xs"
                            >
                              <CheckCircleOutlineIcon sx={{ fontSize: 14 }} className="text-emerald-500 shrink-0" />
                              <span className="truncate">{doc}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Actions Row */}
                <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-3">
                  <button
                    onClick={() => handleRemove(item)}
                    disabled={isBusy}
                    className="flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors cursor-pointer py-1.5"
                  >
                    <DeleteOutlineIcon sx={{ fontSize: 16 }} />
                    <span>{isBusy ? 'Removing...' : 'Remove'}</span>
                  </button>

                  {item.unavailable ? (
                    item.enquiryServiceId ? (
                      <button
                        type="button"
                        onClick={() => handleGetStarted(item)}
                        className="flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] hover:opacity-95 shadow-xs transition-all cursor-pointer"
                      >
                        <span>Get Started</span>
                        <ArrowForwardIcon sx={{ fontSize: 15 }} />
                      </button>
                    ) : null
                  ) : (
                  <button
                    onClick={() => handleBuyNowSingle(item)}
                    className="flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] hover:opacity-95 shadow-xs transition-all cursor-pointer"
                  >
                    <BoltIcon sx={{ fontSize: 15 }} />
                    <span>Buy This Item Now</span>
                  </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Column: Order Bill Summary & Checkout */}
        <div className="space-y-4 lg:sticky lg:top-0">
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-xs space-y-5">
            <h2 className="text-base font-black text-gray-900 border-b border-gray-100 pb-3">
              Order Summary
            </h2>

            {/* RP Coins (the cart API's wallet-limited quote) */}
            {totals.rpAvailable && totals.rpCoins > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2" data-testid="cart-coins">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <MonetizationOnIcon sx={{ fontSize: 20 }} className="text-amber-500" />
                    <span className="text-xs font-bold text-gray-900">Use RP Coins at checkout</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={useRewardCoins}
                    onChange={(e) => setUseRewardCoins(e.target.checked)}
                    className="w-4 h-4 text-[#7C3AED] rounded border-gray-300 focus:ring-[#7C3AED] cursor-pointer"
                  />
                </label>
                <p className="text-[11px] text-gray-600 leading-snug">
                  Use <span className="font-bold text-amber-700">{totals.rpCoins} RP Coins</span>
                  {totals.rpBenefit != null && totals.rpBenefit > 0 ? <> to save ₹{money(totals.rpBenefit)}</> : null}
                  {totals.rpLimitedByWallet ? ' (all the coins in your wallet)' : ''}. You can change this at checkout.
                </p>
              </div>
            )}
            {!totals.rpAvailable && totals.rpNote && <p className="text-[11px] text-gray-500">{totals.rpNote}</p>}

            {/* Price Breakdown */}
            <div className="space-y-2.5 text-xs text-gray-600">
              {totals.subtotal != null && (
                <div className="flex justify-between">
                  <span>Subtotal ({payableItems.length} items)</span>
                  <span className="font-bold text-gray-900">₹{money(totals.subtotal)}</span>
                </div>
              )}

              {totals.discount > 0 && (
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span>Discount</span>
                  <span>- ₹{money(totals.discount)}</span>
                </div>
              )}

              {totals.redeemCoins > 0 && (
                <div className="flex justify-between text-amber-600 font-semibold">
                  <span>RP Coins ({totals.redeemCoins})</span>
                  {totals.rpBenefit != null && totals.rpBenefit > 0 && <span>- ₹{money(totals.rpBenefit)}</span>}
                </div>
              )}

              {/* bill.totals is quoted before coins, so its GST only holds when no coins are used */}
              {totals.gst > 0 && totals.redeemCoins === 0 && (
                <div className="flex justify-between">
                  <span>Includes GST</span>
                  <span className="font-semibold text-gray-900">₹{money(totals.gst)}</span>
                </div>
              )}

              {totals.feesIncluded && (
                <div className="flex justify-between">
                  <span>All fees</span>
                  <span className="font-bold text-emerald-600">Included</span>
                </div>
              )}
              {totals.notices.map((notice) => <p key={notice} className="text-[11px] text-amber-700">{notice}</p>)}

              {totals.grandTotal != null && (
                <div className="border-t border-gray-100 pt-3 flex justify-between items-baseline">
                  <span className="text-sm font-extrabold text-gray-900">Grand Total</span>
                  <span className="text-xl font-black text-gray-900" data-testid="cart-total">₹{money(totals.grandTotal)}</span>
                </div>
              )}
              {totals.redeemCoins > 0 && <p className="text-[10px] text-gray-500">The final amount is confirmed at checkout.</p>}

              {totals.earnCoins > 0 && (
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-[11px] font-bold text-center border border-emerald-200">
                  <CelebrationOutlinedIcon sx={{ fontSize: 16 }} /> You will earn +{totals.earnCoins} RP Coins on this order!
                </div>
              )}
            </div>

            {/* Primary Proceed CTA */}
            {hasUnavailable && (
              <p id="cart-checkout-blocked" role="alert" className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-snug">
                Remove the service marked unavailable from your cart before checkout.
              </p>
            )}
            <button
              onClick={onProceedToCheckout}
              disabled={hasUnavailable}
              aria-describedby={hasUnavailable ? 'cart-checkout-blocked' : undefined}
              className="w-full py-4 px-6 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-[#8b3ab5] to-[#a855f7] hover:opacity-95 shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
            >
              <span>Proceed to Checkout</span>
              <ArrowForwardIcon sx={{ fontSize: 16 }} />
            </button>

            {/* Trust Badges */}
            <div className="pt-2 border-t border-gray-100 flex items-center justify-center gap-2 text-[11px] text-gray-500 font-medium">
              <ShieldOutlinedIcon sx={{ fontSize: 16 }} className="text-purple-600" />
              <span>100% Certified & Govt Authorized Advisory</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ServiceCartPage;
