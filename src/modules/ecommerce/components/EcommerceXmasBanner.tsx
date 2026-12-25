// src/modules/ecommerce/components/EcommerceXmasBanner.tsx
// Christmas sale banner. On the store page it links to the live CMS offer it belongs to (the
// promotional_banner entry of /v1/campaign/home that opens a product_offer list) and hides when that
// offer ends or has no products. It always hides at XMAS_SALE_BANNER.hideFrom (India time), even on an
// open page, and hides its row if the image cannot load. A failed API request keeps it, without a link.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import bannerFull from '../../../assets/festive/xmas-sale-banner.webp';
import bannerSmall from '../../../assets/festive/xmas-sale-banner-768.webp';
import bannerWide from '../../../assets/festive/xmas-sale-banner-wide.webp';
import bannerWide1600 from '../../../assets/festive/xmas-sale-banner-wide-1600.webp';
import { fetchOfferProducts, fetchPromotionalOffer } from '../../../api/offerApi';
import './EcommerceXmasBanner.css';

/** The only place the date lives: the banner is gone from this moment on, whatever the offer says. */
export const XMAS_SALE_BANNER = {
  hideFrom: '2026-12-27T00:00:00+05:30',
  alt: 'Christmas Xmas Sale, up to 50% to 65% off, limited time only',
} as const;

const latestHide = Date.parse(XMAS_SALE_BANNER.hideFrom);
const MAX_TIMER = 2 ** 31 - 1;

export const offerPath = (contentId: string) => `/store/offers/${encodeURIComponent(contentId)}`;

/** `linked` (store page): find the live offer and link to it. Off on the offer page itself. */
export const EcommerceXmasBanner: React.FC<{ linked?: boolean }> = ({ linked = true }) => {
  const [offerId, setOfferId] = useState<string | null>(null);
  const [offerEnd, setOfferEnd] = useState<number | null>(null);
  const [offerGone, setOfferGone] = useState(false);
  const hideAt = Math.min(latestHide, offerEnd ?? Infinity);
  const [now, setNow] = useState(Date.now);
  const [failed, setFailed] = useState(false);
  const live = now < hideAt && !offerGone;

  useEffect(() => {
    if (!linked) return;
    let alive = true;
    (async () => {
      try {
        const entry = await fetchPromotionalOffer();
        if (!alive || !entry) return; // no offer entry: banner stays, without a link
        if (entry.endsAt != null && entry.endsAt <= Date.now()) { setOfferGone(true); return; }
        const { products } = await fetchOfferProducts(entry.contentId);
        if (!alive) return;
        if (!products.length) { setOfferGone(true); return; }
        setOfferEnd(entry.endsAt);
        setOfferId(entry.contentId);
      } catch {
        // request failed: keep the banner visible without a link rather than guess
      }
    })();
    return () => { alive = false; };
  }, [linked]);

  useEffect(() => {
    if (!live) return;
    // A timer for the exact moment, plus a re-check when the tab wakes (timers pause in sleeping tabs).
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(MAX_TIMER, Math.max(0, hideAt - Date.now()) + 50));
    const recheck = () => setNow(Date.now());
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [live, hideAt]);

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
        alt={XMAS_SALE_BANNER.alt}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </picture>
  );
  return linked && offerId
    ? <Link to={offerPath(offerId)} className="xmas-sale-banner xmas-sale-banner--link">{art}</Link>
    : <div className="xmas-sale-banner">{art}</div>;
};

export default EcommerceXmasBanner;
