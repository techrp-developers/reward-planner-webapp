// src/api/serviceCartCheckoutApi.js
import api from './client';
import type { AuthenticatedRequestConfig } from './client';
import { ENDPOINTS } from './endpoints';

const requireServiceSuccess = (response: any) => {
  if (response?.success === false) throw new Error(response.message || 'The service request was rejected.');
  return response;
};

// ==========================================
// 🛒 SERVICE CART APIs
// ==========================================

export const addServiceToCart = async ({ service_id, variant_id }) => {
  if (!service_id || !variant_id) {
    throw new Error('Invalid service_id or variant_id');
  }
  const res = await api.post('/v1/service-cart/add', {
    service_id: Number(service_id),
    variant_id: Number(variant_id),
  });
  return res.data;
};

// The cart response carries its coin quote in `pricing` (rp_* fields, wallet-limited), its bill in
// `bill` and the wallet switches in `wallet_capabilities`; there is no `rewards` object. The
// checkout-preview fallback carries the same facts in `summary`. Values are passed on as given.
const normalizeCart = (data: any) => {
  const summary = data.summary || null;
  const wallet = data.wallet_capabilities || summary?.wallet_capabilities || null;
  const bill = data.bill || summary?.bill || null;
  const pricing = data.pricing || summary?.rp || null;
  const earnSource = bill?.totals?.earn_coins ?? summary?.earn_coins;
  return {
    bundles: Array.isArray(data.bundles) ? data.bundles : [],
    individual_items: Array.isArray(data.individual_items) ? data.individual_items : [],
    total: Number(data.total ?? summary?.item_total ?? 0),
    pricing,
    bill,
    wallet_capabilities: wallet,
    rewards: {
      earn_coins: wallet?.earning_enabled === false ? 0 : Math.max(0, Math.floor(Number(earnSource) || 0)),
      max_redeem_coins: pricing?.rp_available ? Math.max(0, Math.floor(Number(pricing.rp_redeem_coins) || 0)) : 0,
    },
  };
};

export const fetchServiceCartItems = async (signal?: AbortSignal) => {
  try {
    const res = await api.get('/v1/service-cart/cart-items', { signal });
    return normalizeCart(res.data?.data || res.data || {});
  } catch (err) {
    // If cart items endpoint returns 404/empty, try fallback to checkout-preview
    if (err.response?.status === 404) {
      try {
        const previewRes = await api.get('/v1/service-checkout/checkout-preview', { signal });
        return normalizeCart(previewRes.data?.data || previewRes.data || {});
      } catch (fallbackError) {
        throw fallbackError;
      }
    }
    throw err;
  }
};

export const removeServiceCartItem = async (cartItemId) => {
  if (!cartItemId) throw new Error('Missing cartItemId');
  const res = await api.delete(`/v1/service-cart/item/${cartItemId}`);
  return res.data;
};

export const clearServiceCart = async () => {
  const res = await api.delete('/v1/service-cart/clear');
  return res.data;
};

export const addBundleToCart = async (bundle_id, selected_items = []) => {
  if (!bundle_id) throw new Error('Missing bundle_id');
  const res = await api.post(`/v1/service-cart/add-bundle/${bundle_id}`, {
    selected_items: Array.isArray(selected_items) ? selected_items : [],
  });
  return res.data;
};

// ==========================================
// ⚡ SERVICE CHECKOUT APIs
// ==========================================

export const fetchServiceBuyNowPreview = async ({ service_id, variant_id, redeem_coins = 0 }, signal?: AbortSignal) => {
  if (!service_id || !variant_id) {
    throw new Error('Missing service_id or variant_id');
  }
  const res = await api.get('/v1/service-checkout/buy-now-preview', {
    signal,
    params: {
      service_id: Number(service_id),
      variant_id: Number(variant_id),
      redeem_coins: Number(redeem_coins || 0),
    },
  });
  return requireServiceSuccess(res.data)?.data || res.data;
};

export const fetchServiceCheckoutPreview = async (redeem_coins = 0, signal?: AbortSignal) => {
  const res = await api.get('/v1/service-checkout/checkout-preview', {
    signal,
    params: { redeem_coins: Number(redeem_coins || 0) },
  });
  return requireServiceSuccess(res.data)?.data || res.data;
};

export const fetchBuyNowBundlePreview = async ({ bundle_id, selected_items = [], redeem_coins = 0 }, signal?: AbortSignal) => {
  if (!bundle_id) throw new Error('Missing bundle_id');
  const itemsStr = Array.isArray(selected_items) ? selected_items.join(',') : String(selected_items);
  const res = await api.get('/v1/service-checkout/buy-now-bundle-preview', {
    signal,
    params: {
      bundle_id: Number(bundle_id),
      selected_items: itemsStr,
      redeem_coins: Number(redeem_coins || 0),
    },
  });
  return requireServiceSuccess(res.data)?.data || res.data;
};

export const placeServiceBuyNowOrder = async ({ service_id, variant_id, address_id, redeem_coins = 0 }, config?: AuthenticatedRequestConfig) => {
  if (!service_id || !variant_id) throw new Error('Missing service_id or variant_id');
  if (!address_id) throw new Error('Please select a valid delivery/communication address');

  const res = await api.post('/v1/service-checkout/buy-now', {
    service_id: Number(service_id),
    variant_id: Number(variant_id),
    address_id: Number(address_id),
    redeem_coins: Number(redeem_coins || 0),
  }, config);
  return requireServiceSuccess(res.data)?.data || res.data;
};

export const placeServiceCartOrder = async ({ address_id, redeem_coins = 0 }, config?: AuthenticatedRequestConfig) => {
  if (!address_id) throw new Error('Please select a valid delivery/communication address');

  const res = await api.post('/v1/service-checkout/cart', {
    address_id: Number(address_id),
    redeem_coins: Number(redeem_coins || 0),
  }, config);
  return requireServiceSuccess(res.data)?.data || res.data;
};

export const placeBuyNowBundleOrder = async ({ bundle_id, selected_items = [], address_id, redeem_coins = 0 }, config?: AuthenticatedRequestConfig) => {
  if (!bundle_id) throw new Error('Missing bundle_id');
  if (!address_id) throw new Error('Please select a valid delivery/communication address');

  const res = await api.post('/v1/service-checkout/buy-now-bundle', {
    bundle_id: Number(bundle_id),
    selected_items: Array.isArray(selected_items) ? selected_items : [],
    address_id: Number(address_id),
    redeem_coins: Number(redeem_coins || 0),
  }, config);
  return requireServiceSuccess(res.data)?.data || res.data;
};

// ==========================================
// 💳 SERVICE RAZORPAY PAYMENT APIs
// ==========================================

export const createServicePaymentOrder = async (parent_order_id, config?: AuthenticatedRequestConfig) => {
  if (!parent_order_id) throw new Error('Missing parent_order_id');
  const res = await api.post(ENDPOINTS.services.serviceOrders.createOrder, {
    parent_order_id: String(parent_order_id),
  }, config);
  return requireServiceSuccess(res.data);
};

export const verifyServicePayment = async ({ razorpay_order_id, razorpay_payment_id, razorpay_signature }, config?: AuthenticatedRequestConfig) => {
  const res = await api.post(ENDPOINTS.services.serviceOrders.verifyPayment, {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  }, config);
  return res.data;
};

export const checkServicePaymentStatus = async (parent_order_id, config?: AuthenticatedRequestConfig) => {
  if (!parent_order_id) throw new Error('Missing parent_order_id');
  const res = await api.get(ENDPOINTS.services.serviceOrders.paymentStatus(encodeURIComponent(parent_order_id)), config);
  return res.data;
};

export { isServicePaymentVerified } from './servicePaymentStatus';
