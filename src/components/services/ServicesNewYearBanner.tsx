// src/components/services/ServicesNewYearBanner.tsx
// New Year banner, the first item on the Services page. It shows only inside SERVICES_NEW_YEAR_BANNER
// (India time; open pages update at both dates) and hides its row if the image cannot load.
// Click: the live services offer (promotional_banner of /v1/service-campaign/home) on its existing page,
// read live at load and asked again at the offer's end (an end time extended in the admin panel is
// followed). With no live offer, an ended one, or a failed request it scrolls to the services list.
// Layout and timers come from the Products page New Year banner (EcommerceXmasBanner.css, setSaleTimer).
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import bannerFull from '../../assets/festive/new-year-services-banner.webp';
import bannerSmall from '../../assets/festive/new-year-services-banner-768.webp';
import bannerWide from '../../assets/festive/new-year-services-banner-wide.webp';
import bannerWide1600 from '../../assets/festive/new-year-services-banner-wide-1600.webp';
import { fetchServicePromotionalOffer, type ServiceOfferEntry } from '../../api/offerApi';
import { setSaleTimer } from '../../modules/ecommerce/components/EcommerceNewYearBanner';
import '../../modules/ecommerce/components/EcommerceXmasBanner.css';
import './ServicesNewYearBanner.css';

/** The only place the dates live. hideFrom is the first moment after 2 January 23:59. */
export const SERVICES_NEW_YEAR_BANNER = {
  showFrom: '2026-12-30T00:00:00+05:30',
  hideFrom: '2027-01-03T00:00:00+05:30',
  alt: 'Happy New Year 2027: insurance, mutual funds and government documents. Explore services',
} as const;

/** id of the services list the banner scrolls to when there is no live offer. */
export const SERVICES_LIST_ID = 'services-list';

const SHOW_FROM = Date.parse(SERVICES_NEW_YEAR_BANNER.showFrom);
const HIDE_FROM = Date.parse(SERVICES_NEW_YEAR_BANNER.hideFrom);
const REFRESH_AFTER = 5 * 60 * 1000;
const inWindow = (t: number) => t >= SHOW_FROM && t < HIDE_FROM;

function scrollToServices(event: React.MouseEvent) {
  const list = document.getElementById(SERVICES_LIST_ID);
  if (!list) return;
  event.preventDefault();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  list.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  list.focus({ preventScroll: true }); // keyboard and screen-reader users land on the list too
}

const ServicesNewYearBanner: React.FC = () => {
  const [now, setNow] = useState(Date.now);
  const [offer, setOffer] = useState<ServiceOfferEntry | null>(null);
  const [fetchRound, setFetchRound] = useState(0);
  const [failed, setFailed] = useState(false);
  const lastFetch = useRef(0);
  const shown = inWindow(now);
  const offerLive = offer != null && (offer.endsAt == null || now < offer.endsAt);

  useEffect(() => {
    if (!shown) return;
    let alive = true;
    lastFetch.current = Date.now();
    fetchServicePromotionalOffer()
      .then((entry) => { if (alive) setOffer(entry && (entry.endsAt == null || entry.endsAt > Date.now()) ? entry : null); })
      .catch(() => { /* request failed: keep what we knew (nothing on a first load, so the banner scrolls) */ });
    return () => { alive = false; };
  }, [shown, fetchRound]);

  const offerEndsAt = offerLive ? offer.endsAt : null;
  useEffect(() => {
    if (now >= HIDE_FROM) return;
    const at = now < SHOW_FROM ? SHOW_FROM : Math.min(HIDE_FROM, offerEndsAt ?? Infinity);
    // A timer for the exact moment, plus a re-check when the tab wakes (timers pause in sleeping tabs).
    const timer = setSaleTimer(at, () => {
      const t = Date.now();
      setNow(t);
      if (inWindow(t) && offerEndsAt != null && t >= offerEndsAt) setFetchRound((r) => r + 1); // extended?
    });
    const recheck = () => {
      if (document.visibilityState === 'hidden') return;
      const t = Date.now();
      setNow(t);
      if (inWindow(t) && t - lastFetch.current > REFRESH_AFTER) setFetchRound((r) => r + 1);
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [now, offerEndsAt]);

  if (!shown || failed) return null;
  // From 768px the wide artwork (2462x537) fills the row at its own ratio; below that the taller one
  // (1536x762) keeps the text readable. width/height reserve the space before the image loads.
  const art = (
    <picture className="xmas-sale-banner__picture">
      <source
        media="(min-width: 768px)"
        srcSet={`${bannerWide1600} 1600w, ${bannerWide} 2462w`}
        sizes="(min-width: 1536px) 1472px, (min-width: 1024px) calc(100vw - 64px), (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)"
        width={2462}
        height={537}
      />
      <img
        className="xmas-sale-banner__art"
        src={bannerFull}
        srcSet={`${bannerSmall} 768w, ${bannerFull} 1536w`}
        sizes="calc(100vw - 32px)"
        width={1536}
        height={762}
        alt={SERVICES_NEW_YEAR_BANNER.alt}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </picture>
  );
  const cls = 'xmas-sale-banner xmas-sale-banner--link services-ny-banner';
  return offerLive
    ? <Link to={offer.path} className={cls} data-offer={offer.contentId}>{art}</Link>
    : <a href={`#${SERVICES_LIST_ID}`} className={cls} onClick={scrollToServices}>{art}</a>;
};

export default ServicesNewYearBanner;
