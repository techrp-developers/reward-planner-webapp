import { Link } from 'react-router-dom';
import FavoriteBorderOutlinedIcon from '@mui/icons-material/FavoriteBorderOutlined';
import { applyImagePlaceholder } from '../../api/client';
import { useWishlist, useWishlistItem } from '../ecommerce/wishlist/useWishlist';
import type { WishlistItem } from '../ecommerce/wishlist/wishlistItems';

const money = (value: number) => `₹${value.toLocaleString('en-IN')}`;
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6366F1]';

function WishlistRow({ item, onNavigate }: { item: WishlistItem; onNavigate: () => void }) {
  const entry = useWishlistItem(item.productId, item.variantId, true, item);
  return (
    <li className="flex gap-3 py-3">
      <img src={item.image} alt="" loading="lazy" onError={applyImagePlaceholder}
        className="size-16 shrink-0 rounded-xl border border-gray-100 bg-gray-50 object-contain" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-semibold break-words text-slate-900">{item.name}</p>
        {item.variantLabel && <p className="text-xs text-slate-500">{item.variantLabel}</p>}
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {item.price != null && <span className="font-bold text-slate-900">{money(item.price)}</span>}
          {item.originalPrice != null && <span className="text-xs text-slate-400 line-through">{money(item.originalPrice)}</span>}
          {item.stock != null && item.stock <= 0 && <span className="text-xs font-semibold text-rose-600">Out of stock</span>}
        </p>
        {entry.error && <p role="alert" className="text-xs font-medium text-rose-600">{entry.error}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <Link to={`/product/${item.productId}?variant=${item.variantId}`} onClick={onNavigate}
            className={`inline-flex min-h-9 items-center rounded-lg bg-[#6366F1] px-3 text-xs font-semibold text-white hover:bg-[#4F46E5] ${focus}`}>
            View Product
          </Link>
          <button type="button" onClick={entry.toggle} disabled={entry.busy} aria-busy={entry.busy}
            aria-label={`Remove ${item.name} from Wishlist`}
            className={`inline-flex min-h-9 items-center rounded-lg border border-gray-300 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60 ${focus}`}>
            {entry.busy ? 'Removing…' : 'Remove'}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Saved products from the backend Wishlist, shown inside the Profile Wishlist dialog. */
export default function WishlistPanel({ onNavigate }: { onNavigate: () => void }) {
  const wishlist = useWishlist();

  if (wishlist.isPending) {
    return <p role="status" className="py-8 text-center text-sm text-slate-500">Loading your Wishlist…</p>;
  }
  if (wishlist.isError) {
    return (
      <div role="alert" className="space-y-3 py-6 text-center">
        <p className="text-sm font-semibold text-slate-800">Your Wishlist could not be loaded.</p>
        <button type="button" onClick={() => void wishlist.refetch()} disabled={wishlist.isFetching}
          className={`rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 ${focus}`}>
          {wishlist.isFetching ? 'Retrying…' : 'Retry'}
        </button>
      </div>
    );
  }
  if (wishlist.items.length === 0) {
    return (
      <div className="py-6 text-center space-y-3">
        <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
          <FavoriteBorderOutlinedIcon sx={{ fontSize: 28 }} />
        </div>
        <p className="text-sm font-semibold text-slate-800">Saved items will appear here</p>
        <p className="text-xs text-slate-500 max-w-xs mx-auto">
          Tap the heart icon on any product in the Rewards Store to save it for later.
        </p>
      </div>
    );
  }
  return (
    <ul aria-label="Saved products" className="max-h-[55vh] divide-y divide-gray-100 overflow-y-auto pr-1">
      {wishlist.items.map((item) => <WishlistRow key={item.key} item={item} onNavigate={onNavigate} />)}
    </ul>
  );
}
