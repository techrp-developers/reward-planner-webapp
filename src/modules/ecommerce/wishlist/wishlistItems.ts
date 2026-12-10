// Reads GET /v1/wishlist/get-wishlist. The spec documents no response body, so this accepts only
// the list wrappers the app's product lists already use (array, or `products`, `data`, `items`,
// one level deep) and fails loudly otherwise, so an unknown shape is never shown as "empty".
//
// Identity comes only from each row's own product_id and variant_id (the customer_wishlist
// columns), never from `id`, which may be the wishlist row id, and never from a default variant.
// Display fields reuse the existing product normalizer.
import { normalizeProduct } from '../utils/normalizeProduct';

export type WishlistItem = {
  key: string;
  productId: number;
  variantId: number;
  name: string;
  image: string;
  price: number | null;
  originalPrice: number | null;
  variantLabel: string;
  stock: number | null;
};

export class WishlistResponseError extends Error {
  constructor() {
    super('Your Wishlist could not be read.');
  }
}

export const wishlistKey = (productId: unknown, variantId: unknown) => `${Number(productId)}:${Number(variantId)}`;

const positiveInt = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? number : null;
};

const finite = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
};

const findList = (value: unknown): unknown[] | null => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return [record.products, record.data, record.items].find(Array.isArray) as unknown[] | undefined ?? null;
};

function toItem(row: unknown): WishlistItem | null {
  if (!row || typeof row !== 'object') return null;
  const raw = row as Record<string, unknown>;
  const productId = positiveInt(raw.product_id);
  const variantId = positiveInt(raw.variant_id);
  if (!productId || !variantId) return null;

  const variant = Array.isArray(raw.variants)
    ? (raw.variants as Record<string, unknown>[]).find((entry) => positiveInt(entry?.variant_id) === variantId)
    : undefined;
  const display = normalizeProduct({ ...raw, id: productId });
  const attributes = (variant?.variant_attributes ?? raw.variant_attributes) as Record<string, unknown> | undefined;
  const variantLabel = attributes && typeof attributes === 'object'
    ? Object.values(attributes).flat().filter((value) => typeof value === 'string' || typeof value === 'number').join(' · ')
    : '';
  const price = finite(variant?.sale_price) ?? (display.price > 0 ? display.price : null);
  const originalPrice = finite(variant?.mrp) ?? (display.originalPrice > 0 ? display.originalPrice : null);

  return {
    key: wishlistKey(productId, variantId),
    productId,
    variantId,
    name: display.title,
    image: display.image,
    price,
    originalPrice: originalPrice != null && price != null && originalPrice > price ? originalPrice : null,
    variantLabel,
    stock: finite(variant?.stock ?? raw.stock),
  };
}

export function readWishlistResponse(data: unknown): WishlistItem[] {
  let rows = findList(data);
  if (!rows && data && typeof data === 'object') rows = findList((data as Record<string, unknown>).data);
  if (!rows) throw new WishlistResponseError();
  const items = rows.map(toItem).filter((item): item is WishlistItem => item !== null);
  if (rows.length > 0 && items.length === 0) throw new WishlistResponseError();
  return [...new Map(items.map((item) => [item.key, item])).values()];
}
