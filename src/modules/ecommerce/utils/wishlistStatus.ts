// Reads the backend's `is_wishlisted` product flag. The Wishlist list itself (useWishlist) is the
// source of truth; this flag only stands in until the list has loaded.

export function isWishlistedFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return ['1', 'true', 'yes', 'y'].includes(String(value ?? '').trim().toLowerCase());
}

export const readWishlisted = (item: { is_wishlisted?: unknown; is_wishlist?: unknown } | null | undefined) =>
  isWishlistedFlag(item?.is_wishlisted ?? item?.is_wishlist);
