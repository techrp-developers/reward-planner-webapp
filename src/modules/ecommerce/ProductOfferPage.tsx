// src/modules/ecommerce/ProductOfferPage.tsx
// A CMS product offer (/store/offers/:contentId): every product of GET /v1/cms/content/:id/products,
// shown with the store's own ProductCard (cart, wishlist and product page behave as everywhere else).
// A failed request shows Retry; an offer past its end time or without products shows "This offer has ended".
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Tag } from 'lucide-react';
import ProductCard from '../../components/product/ProductCard';
import EcommerceXmasBanner from './components/EcommerceXmasBanner';
import { fetchOfferProducts, type OfferProducts } from '../../api/offerApi';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ended'; title: string }
  | { kind: 'ready'; data: OfferProducts };

const backLink = (
  <Link to="/store"
    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-50 text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all group hover:-translate-x-0.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-violet-600">
    <ArrowLeft size={16} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
    <span>Back to Products</span>
  </Link>
);

export default function ProductOfferPage() {
  const { contentId = '' } = useParams();
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    if (!/^[1-9]\d*$/.test(contentId)) { setState({ kind: 'ended', title: '' }); return; }
    setState({ kind: 'loading' });
    try {
      const data = await fetchOfferProducts(contentId);
      const ended = (data.entry?.endsAt != null && data.entry.endsAt <= Date.now()) || !data.products.length;
      setState(ended ? { kind: 'ended', title: data.entry?.title || '' } : { kind: 'ready', data });
    } catch {
      setState({ kind: 'error' });
    }
  }, [contentId]);

  useEffect(() => { void load(); }, [load]);

  // The offer can end while the page is open.
  const endsAt = state.kind === 'ready' ? state.data.entry?.endsAt ?? null : null;
  useEffect(() => {
    if (endsAt == null || state.kind !== 'ready') return;
    const title = state.data.entry?.title || '';
    const timer = window.setTimeout(() => setState({ kind: 'ended', title }), Math.min(2 ** 31 - 1, Math.max(0, endsAt - Date.now()) + 50));
    return () => clearTimeout(timer);
  }, [endsAt, state]);

  const title = state.kind === 'ready' ? state.data.entry?.title || 'Offer' : state.kind === 'ended' ? state.title : '';

  return (
    <div className="min-h-screen bg-white pb-10 text-gray-900 pt-2 sm:pt-2.5">
      <div className="w-full max-w-[1600px] mx-auto px-4 lg:px-8 space-y-5">
        <div className="flex items-center gap-2.5">{backLink}</div>

        {state.kind !== 'ended' && <EcommerceXmasBanner linked={false} />}

        {state.kind === 'loading' && (
          <div role="status" aria-label="Loading offer products">
            <div className="h-8 w-64 max-w-full bg-slate-200 rounded-lg animate-pulse mb-5" />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4.5">
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs animate-pulse space-y-3">
                  <div className="w-full h-44 bg-slate-200 rounded-xl" />
                  <div className="w-3/4 h-4 bg-slate-200 rounded" />
                  <div className="w-1/2 h-4 bg-slate-200 rounded" />
                  <div className="w-full h-8 bg-slate-200 rounded-lg mt-2" />
                </div>
              ))}
            </div>
          </div>
        )}

        {state.kind === 'error' && (
          <div role="alert" className="bg-white rounded-2xl p-10 text-center border border-gray-200 shadow-2xs max-w-lg mx-auto">
            <h1 className="text-lg font-bold text-slate-800 mb-1">Couldn’t load this offer</h1>
            <p className="text-sm text-slate-500 mb-5">Check your connection and try again.</p>
            <button type="button" onClick={() => void load()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold shadow-xs cursor-pointer transition-all focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-violet-600">
              <RefreshCw size={16} /> Retry
            </button>
          </div>
        )}

        {state.kind === 'ended' && (
          <div className="bg-white rounded-2xl p-10 text-center border border-gray-200 shadow-2xs max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center mx-auto mb-4"><Tag size={24} /></div>
            <h1 className="text-lg font-bold text-slate-800 mb-1">This offer has ended</h1>
            {title && <p className="text-sm text-slate-500 mb-5">{title}</p>}
            <Link to="/store"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold shadow-xs transition-all focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-violet-600">
              Browse Products
            </Link>
          </div>
        )}

        {state.kind === 'ready' && (
          <section aria-labelledby="offer-title">
            <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
              <h1 id="offer-title" className="text-xl sm:text-2xl font-extrabold tracking-tight text-gray-900">{title}</h1>
              <p className="text-xs sm:text-sm font-semibold text-gray-500">{state.data.products.length} products</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4.5">
              {state.data.products.map((prod: any) => (
                <ProductCard key={`${prod.id}-${prod.variant_id || 0}`} item={prod} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
