import { useEffect, useState, type ReactNode } from 'react';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import DirectionsRunOutlined from '@mui/icons-material/DirectionsRunOutlined';
import FormatQuoteRounded from '@mui/icons-material/FormatQuoteRounded';
import HealthAndSafetyOutlined from '@mui/icons-material/HealthAndSafetyOutlined';
import PersonRounded from '@mui/icons-material/PersonRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import ScienceOutlined from '@mui/icons-material/ScienceOutlined';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import { loadApprovedTestimonials, type Testimonial } from './loginShowcaseContent';

// Welcome panel for 5 s, a 1 s turn, the review for 8 s (time to read), then back and the next review.
const FRONT_MS = 5000;
const BACK_MS = 8000;

const TOPIC_ICONS: Record<string, ReactNode> = {
  shopping: <ShoppingBagOutlined sx={{ fontSize: 14 }} />,
  rewards: <AccountBalanceWalletOutlined sx={{ fontSize: 14 }} />,
  services: <HealthAndSafetyOutlined sx={{ fontSize: 14 }} />,
  wellness: <DirectionsRunOutlined sx={{ fontSize: 14 }} />,
};

function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => Boolean(window.matchMedia?.(query).matches));
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const update = () => setReduced(list.matches);
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, []);
  return reduced;
}

/**
 * A review's own image inside the avatar circle. Invisible until it has fully loaded; a missing or
 * unreadable file removes it, leaving the generic profile icon underneath. A broken-image icon can
 * therefore never appear. Keyed by src, so each review starts afresh.
 */
function ReviewerImage({ src }: { src: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  if (state === 'failed') return null;
  return (
    <img className={`rpl-hero-back-avatar-img${state === 'loaded' ? ' is-loaded' : ''}`} src={src} alt=""
      width={160} height={160} decoding="async" draggable={false}
      onLoad={(event) => setState(event.currentTarget.naturalWidth > 0 ? 'loaded' : 'failed')}
      onError={() => setState('failed')} />
  );
}

/**
 * The whole left welcome panel as a two-sided card. Front: the existing welcome panel (children).
 * Back: one testimonial, upright because the back face is pre-turned 180°. Testimonials come from
 * public/login-testimonials.json with the existing rules (approved entries; sample entries, always
 * labelled "Sample Review", only on a dev server that enables them). With none, it never flips.
 */
export function WelcomeFlipCard({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Testimonial[]>([]);
  const [shown, setShown] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const controller = new AbortController();
    void loadApprovedTestimonials(controller.signal).then((list) => { if (!controller.signal.aborted) setItems(list); });
    return () => controller.abort();
  }, []);

  // Fetch every reviewer image up front so a photo never pops in while its review is showing.
  useEffect(() => {
    for (const entry of items) if (entry.avatar) new Image().src = entry.avatar;
  }, [items]);

  const count = items.length;
  const paused = hovered || focused;
  const advance = () => setShown((value) => (count ? (value + 1) % count : 0));
  // Turning back to the front queues the next review. With animation that happens once the turn has
  // finished (onTransitionEnd), so the review never changes while it is visible.
  const toFront = () => {
    setFlipped(false);
    if (reduced) advance();
  };

  useEffect(() => {
    if (!count || paused || reduced) return;
    const timer = window.setTimeout(() => {
      if (flipped) toFront();
      else setFlipped(true);
    }, flipped ? BACK_MS : FRONT_MS);
    return () => window.clearTimeout(timer);
    // toFront only depends on `reduced`, already listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, paused, reduced, flipped]);

  if (!count) {
    return <div className="rpl-hero-card"><section className="rpl-hero">{children}</section></div>;
  }

  const item = items[shown];
  const topicIcon = TOPIC_ICONS[item.topic?.toLowerCase() ?? ''] ?? <AutoAwesomeOutlined sx={{ fontSize: 14 }} />;

  return (
    <div className="rpl-hero-card has-reviews"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
      <div className={`rpl-hero-flipper${flipped ? ' is-flipped' : ''}`}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && event.propertyName === 'transform' && !flipped) advance();
        }}>
        <section className="rpl-hero">
          {children}
          <button type="button" className="rpl-flip-btn rpl-hero-flip-open" tabIndex={flipped ? -1 : 0}
            aria-label={`Show ${item.demo ? 'sample ' : ''}review ${shown + 1} of ${count}`}
            title="What Our Community Says" onClick={() => setFlipped(true)}>
            <FormatQuoteRounded sx={{ fontSize: 18 }} aria-hidden="true" />
          </button>
        </section>

        <figure className={`rpl-hero rpl-hero-back${item.demo ? ' is-demo' : ''}`} aria-hidden={flipped ? undefined : true}
          data-testid="welcome-testimonial" aria-label={`Review ${shown + 1} of ${count}`}>
          {/* Reviewer avatar: a glass disc in the style of the R logo's frame. The generic profile
              icon is always drawn; the review's own image (optional "avatar" in the JSON) is laid
              over it only once it has loaded. The quote badge on its edge replaces a quote mark. */}
          <span className={`rpl-hero-back-avatar${item.avatar ? ' has-image' : ''}`} data-testid="reviewer-avatar" aria-hidden="true">
            <span className="rpl-hero-back-avatar-glow" />
            <span className="rpl-hero-back-avatar-disc">
              <svg width="0" height="0" focusable="false" style={{ position: 'absolute' }}>
                <defs>
                  <linearGradient id="rpl-avatar-gradient" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#a855f7" />
                    <stop offset="100%" stopColor="#db2777" />
                  </linearGradient>
                </defs>
              </svg>
              <PersonRounded className="rpl-hero-back-avatar-icon" />
              {item.avatar && <ReviewerImage key={item.avatar} src={item.avatar} />}
            </span>
            <span className="rpl-hero-back-avatar-quote"><FormatQuoteRounded /></span>
          </span>
          <div className="rpl-wordmark">What Our Community Says</div>
          <div className="rpl-hero-back-tags">
            {item.topic && <span className="rpl-t-topic">{topicIcon}{item.topic}</span>}
            {item.demo && (
              <span className="rpl-t-demo" title="Sample content for testing, not a real review">
                <ScienceOutlined sx={{ fontSize: 13 }} aria-hidden="true" />Sample Review
              </span>
            )}
          </div>
          {/* Every quote shares one cell, only the current one visible, so the face is as tall as
              the longest review and the card does not change height from review to review. */}
          <div className="rpl-hero-back-quotes">
            {items.map((entry, position) => (
              <blockquote key={position} className={position === shown ? 'is-current' : undefined}
                aria-hidden={position === shown ? undefined : true}>{entry.quote}</blockquote>
            ))}
          </div>
          <figcaption>
            <span className="rpl-hero-back-person">
              <strong>{item.name}</strong>
              {(item.role || item.company) && <span>{[item.role, item.company].filter(Boolean).join(', ')}</span>}
            </span>
          </figcaption>
          <div className="rpl-hero-back-controls">
            <span className="rpl-hero-back-count" aria-hidden="true">{shown + 1} / {count}</span>
            <button type="button" className="rpl-flip-btn" tabIndex={flipped ? 0 : -1} aria-label="Next review"
              onClick={() => setShown((value) => (value + 1) % count)}>
              <ChevronRightRounded sx={{ fontSize: 18 }} aria-hidden="true" />
            </button>
            <button type="button" className="rpl-flip-btn" tabIndex={flipped ? 0 : -1} aria-label="Show welcome panel"
              onClick={toFront}>
              <ReplayRounded sx={{ fontSize: 17 }} aria-hidden="true" />
            </button>
          </div>
        </figure>
      </div>
    </div>
  );
}

export default WelcomeFlipCard;
