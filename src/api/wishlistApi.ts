// Product Wishlist, per the published CRM spec (tag "Wishlist"):
//   GET    /v1/wishlist/get-wishlist
//   POST   /v1/wishlist/add-wishlist                      { product_id, variant_id }
//   DELETE /v1/wishlist/remove/{product_id}/{variant_id}
// The spec documents no response bodies, so list items are read defensively (see readWishlistResponse).
// check, badge and move-to-cart are documented too but unused: saved state and the count come from
// the list, and move-to-cart's effect on the cart and the wishlist is undocumented.
import api, { type AuthenticatedRequestConfig } from './client';
import { ENDPOINTS } from './endpoints';

const requireSuccess = (data: { success?: unknown; message?: unknown } | undefined) => {
  if (data?.success === false) {
    throw new Error(typeof data.message === 'string' && data.message.trim() ? data.message.trim() : 'The Wishlist request was rejected.');
  }
  return data;
};

const positiveId = (value: unknown, name: string) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`A valid ${name} is required for the Wishlist.`);
  return id;
};

export const fetchWishlist = async (config: AuthenticatedRequestConfig) => {
  const res = await api.get(ENDPOINTS.wishlist.list, config);
  return requireSuccess(res.data);
};

export const addToWishlist = async (productId: unknown, variantId: unknown, config: AuthenticatedRequestConfig) => {
  const body = { product_id: positiveId(productId, 'product'), variant_id: positiveId(variantId, 'variant') };
  const res = await api.post(ENDPOINTS.wishlist.add, body, config);
  return requireSuccess(res.data);
};

export const removeFromWishlist = async (productId: unknown, variantId: unknown, config: AuthenticatedRequestConfig) => {
  const res = await api.delete(ENDPOINTS.wishlist.remove(positiveId(productId, 'product'), positiveId(variantId, 'variant')), config);
  return requireSuccess(res.data);
};
