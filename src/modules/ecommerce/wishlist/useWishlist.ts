// One Wishlist state shared by Product Details, product cards and the Profile Wishlist.
//
// Saved state comes from the backend list. A heart changes only after add/remove succeeds; while a
// request is running the heart is busy and further clicks on that product+variant are ignored.
// The cache is keyed by the API session generation, so sign-out and account switches never show
// another employee's Wishlist (logout and sign-in also clear the whole query cache).
import { useCallback, useState } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiSession, type AuthenticatedRequestConfig } from '../../../api/client';
import { addToWishlist, fetchWishlist, removeFromWishlist } from '../../../api/wishlistApi';
import { useAuth } from '../../../context/AuthContext';
import { readWishlistResponse, wishlistKey, type WishlistItem } from './wishlistItems';

const listKey = (session: number) => ['wishlist', session] as const;
const toggleKey = (session: number, key: string) => ['wishlist-toggle', session, key] as const;
const request = (session: number, signal?: AbortSignal): AuthenticatedRequestConfig => ({ authSession: session, requiresSession: true, signal });

export const WISHLIST_UPDATE_FAILED = 'Could not update your Wishlist. Please try again.';
export const WISHLIST_VARIANT_MISSING = 'Open the product to choose an option before saving it.';

export function useWishlist() {
  const { isAuthenticated } = useAuth();
  const session = getApiSession();
  const query = useQuery({
    queryKey: listKey(session),
    queryFn: async ({ signal }) => readWishlistResponse(await fetchWishlist(request(session, signal))),
    enabled: isAuthenticated,
    staleTime: 60_000,
    retry: false,
  });
  return { ...query, session, items: query.data ?? [] as WishlistItem[] };
}

type Display = Partial<Pick<WishlistItem, 'name' | 'image' | 'price' | 'originalPrice' | 'variantLabel' | 'stock'>>;

/**
 * Saved state and toggle for one product variant. `fallbackSaved` is the backend's own
 * `is_wishlisted` flag from the product data, used only until the list has loaded.
 */
export function useWishlistItem(productId: unknown, variantId: unknown, fallbackSaved = false, display: Display = {}) {
  const client = useQueryClient();
  const wishlist = useWishlist();
  const { session } = wishlist;
  const valid = Number(productId) > 0 && Number(variantId) > 0;
  const key = wishlistKey(productId, variantId);
  const busy = useIsMutating({ mutationKey: toggleKey(session, key) }) > 0;
  const [error, setError] = useState('');
  // The last backend-confirmed result, for when the list is not available (still loading or failed).
  const [confirmed, setConfirmed] = useState<{ key: string; saved: boolean } | null>(null);
  const saved = valid && (wishlist.isSuccess
    ? wishlist.items.some((item) => item.key === key)
    : confirmed?.key === key ? confirmed.saved : fallbackSaved);

  const mutation = useMutation({
    mutationKey: toggleKey(session, key),
    mutationFn: async (add: boolean) => {
      if (add) await addToWishlist(productId, variantId, request(session));
      else await removeFromWishlist(productId, variantId, request(session));
      return add;
    },
    onSuccess: (added) => {
      if (session !== getApiSession()) return;
      setConfirmed({ key, saved: added });
      // Reflect the confirmed change immediately, then reload the full list from the backend.
      client.setQueryData<WishlistItem[]>(listKey(session), (items) => {
        if (!items) return items;
        const others = items.filter((item) => item.key !== key);
        if (!added) return others;
        return [{
          key, productId: Number(productId), variantId: Number(variantId), name: display.name ?? 'Product',
          image: display.image ?? '', price: display.price ?? null, originalPrice: display.originalPrice ?? null,
          variantLabel: display.variantLabel ?? '', stock: display.stock ?? null,
        }, ...others];
      });
      void client.invalidateQueries({ queryKey: listKey(session) });
    },
  });

  const toggle = useCallback(() => {
    if (!valid) {
      setError(WISHLIST_VARIANT_MISSING);
      return;
    }
    if (client.isMutating({ mutationKey: toggleKey(session, key) }) > 0) return;
    setError('');
    mutation.mutate(!saved, {
      onError: () => { if (session === getApiSession()) setError(WISHLIST_UPDATE_FAILED); },
    });
  }, [client, key, mutation, saved, session, valid]);

  return { saved, busy, error, toggle, clearError: () => setError('') };
}
