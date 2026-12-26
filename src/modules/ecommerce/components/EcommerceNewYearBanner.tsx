// src/modules/ecommerce/components/EcommerceNewYearBanner.tsx
// New Year sale banner, in the Christmas banner's place and with its layout (EcommerceXmasBanner.css).
// It shows only inside NEW_YEAR_SALE (India time) and only while the store's live promotional_banner
// entry (/v1/campaign/home) opens a product offer that has products and has not ended. The offer id,
// its end time and its products all come live from the API: it hides at whichever comes first, the
// offer's end time or NEW_YEAR_SALE.hideFrom. At the offer's end it asks the API again, so an end time
// extended in the admin panel is followed. Open pages update at both dates. Before it knows the offer
// (or if the request fails) nothing renders, so there is never an empty gap.
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import bannerFull from '../../../assets/festive/new-year-sale-banner.webp';
import bannerSmall from '../../../assets/festive/new-year-sale-banner-768.webp';
import bannerWide from '../../../assets/festive/new-year-sale-banner-wide.webp';
import bannerWide1600 from '../../../assets/festive/new-year-sale-banner-wide-1600.webp';
import { fetchOfferProducts, fetchPromotionalOffer } from '../../../api/offerApi';
import './EcommerceXmasBanner.css';

/** The only place the dates live. hideFrom is the first moment after 2 January 23:59. */
export const NEW_YEAR_SALE = {
  showFrom: '2026-12-30T00:00:00+05:30',
  hideFrom: '2027-01-03T00:00:00+05:30',
  title: 'New Year Sale',
  alt: 'Happy New Year 2027, up to 50% to 65% off, shop now',
} as const;

const SHOW_FROM = Date.parse(NEW_YEAR_SALE.showFrom);
const HIDE_FROM = Date.parse(NEW_YEAR_SALE.hideFrom);
const MAX_TIMER = 2 ** 31 - 1;
/** A tab coming back after this long asks the API again (offer ended early, products removed, end extended). */
const REFRESH_AFTER = 5 * 60 * 1000;

export const inNewYearSale = (t: number) => t >= SHOW_FROM && t < HIDE_FROM;
/** When the offer ends on the site: its live end time or the end of the sale dates, whichever is first. */
export const newYearOfferEnd = (offerEndsAt: number | null | undefined) => Math.min(HIDE_FROM, offerEndsAt ?? Infinity);
/** The next moment a page showing (or waiting for) the sale must look again, from `now`. */
export const nextSaleBoundary = (now: number, offerEndsAt: number | null | undefined) =>
  now < SHOW_FROM ? SHOW_FROM : newYearOfferEnd(offerEndsAt);
export const setSaleTimer = (at: number, fn: () => void) =>
  window.setTimeout(fn, Math.min(MAX_TIMER, Math.max(0, at - Date.now()) + 50));

export const offerPath = (contentId: string) => `/store/offers/${encodeURIComponent(contentId)}`;

type Offer = { id: string; endsAt: number | null };

/** `linked` (store page): find the live offer and link to it. Off on the offer page, which checks the offer itself. */
export const EcommerceNewYearBanner: React.FC<{ linked?: boolean }> = ({ linked = true }) => {
  const [now, setNow] = useState(Date.now);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [fetchRound, setFetchRound] = useState(0);
  const [failed, setFailed] = useState(false);
  const lastFetch = useRef(0);
  const inWindow = inNewYearSale(now);
  const live = inWindow && (!linked || (offer != null && now < newYearOfferEnd(offer.endsAt)));

  useEffect(() => {
    if (!linked || !inWindow) return;
    let alive = true;
    lastFetch.current = Date.now();
    (async () => {
      try {
        const entry = await fetchPromotionalOffer();
        if (!alive) return;
        if (!entry || (entry.endsAt != null && entry.endsAt <= Date.now())) { setOffer(null); return; }
        const { products } = await fetchOfferProducts(entry.contentId);
        if (!alive) return;
        setOffer(products.length ? { id: entry.contentId, endsAt: entry.endsAt } : null);
      } catch {
        // request failed: keep what we knew (nothing on a first load, so no banner without a link)
      }
    })();
    return () => { alive = false; };
  }, [linked, inWindow, fetchRound]);

  const offerEndsAt = offer?.endsAt ?? null;
  useEffect(() => {
    if (now >= HIDE_FROM) return;
    const at = nextSaleBoundary(now, linked ? offerEndsAt : null);
    // A timer for the exact moment, plus a re-check when the tab wakes (timers pause in sleeping tabs).
    const tick = () => {
      const t = Date.now();
      setNow(t);
      // The offer's own end: ask again, in case its end time was extended in the admin panel.
      if (linked && inNewYearSale(t) && offerEndsAt != null && t >= offerEndsAt) setFetchRound((r) => r + 1);
    };
    const timer = setSaleTimer(at, tick);
    const recheck = () => {
      if (document.visibilityState === 'hidden') return;
      const t = Date.now();
      setNow(t);
      if (linked && inNewYearSale(t) && t - lastFetch.current > REFRESH_AFTER) setFetchRound((r) => r + 1);
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [now, linked, offerEndsAt]);

  if (!live || failed) return null;
  // From 768px the wide artwork fills the row at its own ratio; below that the taller one stays readable.
  // width/height on each source reserve the right space before the image loads.
  const art = (
    <picture className="xmas-sale-banner__picture">
      <source
        media="(min-width: 768px)"
        srcSet={`${bannerWide1600} 1600w, ${bannerWide} 2462w`}
        sizes="(min-width: 1600px) 1536px, (min-width: 1024px) calc(100vw - 64px), calc(100vw - 32px)"
        width={2462}
        height={513}
      />
      <img
        className="xmas-sale-banner__art"
        src={bannerFull}
        srcSet={`${bannerSmall} 768w, ${bannerFull} 1536w`}
        sizes="100vw"
        width={1536}
        height={513}
        alt={NEW_YEAR_SALE.alt}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </picture>
  );
  return linked && offer
    ? <Link to={offerPath(offer.id)} className="xmas-sale-banner xmas-sale-banner--link">{art}</Link>
    : <div className="xmas-sale-banner">{art}</div>;
};

export default EcommerceNewYearBanner;
