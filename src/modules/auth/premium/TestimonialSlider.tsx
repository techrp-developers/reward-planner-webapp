import { useEffect, useRef, useState, type ReactNode } from 'react';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import FormatQuoteRounded from '@mui/icons-material/FormatQuoteRounded';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import HealthAndSafetyOutlined from '@mui/icons-material/HealthAndSafetyOutlined';
import DirectionsRunOutlined from '@mui/icons-material/DirectionsRunOutlined';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded';
import ScienceOutlined from '@mui/icons-material/ScienceOutlined';
import { loadApprovedTestimonials, type Testimonial } from './loginShowcaseContent';

const AUTOPLAY_MS = 5000;

const TOPIC_ICONS: Record<string, ReactNode> = {
  shopping: <ShoppingBagOutlined sx={{ fontSize: 14 }} />,
  rewards: <AccountBalanceWalletOutlined sx={{ fontSize: 14 }} />,
  services: <HealthAndSafetyOutlined sx={{ fontSize: 14 }} />,
  wellness: <DirectionsRunOutlined sx={{ fontSize: 14 }} />,
};

// One testimonial at a time at every width.
const PER_VIEW = 1;

/**
 * "What Our Community Says". Content comes from public/login-testimonials.json: approved entries,
 * plus sample entries (always badged "Sample Review") only on a local dev server that enables them.
 * Renders nothing while no entry qualifies.
 */
export function TestimonialSlider() {
  const [items, setItems] = useState<Testimonial[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const swipeStart = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadApprovedTestimonials(controller.signal).then((list) => { if (!controller.signal.aborted) setItems(list); });
    return () => controller.abort();
  }, []);

  const count = items.length;
  const pages = Math.max(1, count - PER_VIEW + 1);
  const current = Math.min(index, pages - 1);

  useEffect(() => {
    if (pages < 2 || paused || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setIndex((value) => (Math.min(value, pages - 1) + 1) % pages), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [pages, current, paused]);

  if (!count) return null;
  const go = (next: number) => setIndex((next + pages) % pages);

  return (
    <section className="rpl-testimonials" aria-roledescription="carousel" aria-labelledby="rpl-testimonials-title"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="rpl-section-head">
        <div>
          <h2 id="rpl-testimonials-title">What Our Community Says</h2>
        </div>
        {pages > 1 && (
          <div className="rpl-carousel-controls">
            <button type="button" className="rpl-icon-btn" onClick={() => go(current - 1)} aria-label="Previous testimonial">
              <ChevronLeftRounded fontSize="small" />
            </button>
            <button type="button" className="rpl-icon-btn" onClick={() => go(current + 1)} aria-label="Next testimonial">
              <ChevronRightRounded fontSize="small" />
            </button>
          </div>
        )}
      </div>

      <div className="rpl-t-viewport"
        onPointerDown={(event) => { swipeStart.current = event.clientX; }}
        onPointerUp={(event) => {
          const start = swipeStart.current;
          swipeStart.current = null;
          if (pages > 1 && start !== null && Math.abs(event.clientX - start) > 40) go(current + (event.clientX < start ? 1 : -1));
        }}>
        <div className="rpl-t-track" data-testid="testimonial-track" aria-live={paused ? 'polite' : 'off'}
          style={{ '--rpl-per': PER_VIEW, '--rpl-index': current } as React.CSSProperties}>
          {items.map((item, position) => {
            const visible = position >= current && position < current + PER_VIEW;
            const topicIcon = TOPIC_ICONS[item.topic?.toLowerCase() ?? ''] ?? <AutoAwesomeOutlined sx={{ fontSize: 14 }} />;
            return (
              <figure key={position} className={`rpl-t-card${item.demo ? ' is-demo' : ''}${visible ? ' is-active' : ''}`} aria-hidden={!visible}
                data-testid="testimonial-card">
                <div className="rpl-t-card-top">
                  {item.topic && <span className="rpl-t-topic">{topicIcon}{item.topic}</span>}
                  {item.demo && (
                    <span className="rpl-t-demo" title="Sample content for testing, not a real review">
                      <ScienceOutlined sx={{ fontSize: 13 }} aria-hidden="true" />Sample Review
                    </span>
                  )}
                </div>
                <FormatQuoteRounded className="rpl-t-mark" aria-hidden="true" />
                <blockquote>{item.quote}</blockquote>
                <figcaption>
                  <span className="rpl-t-avatar" aria-hidden="true"><PersonOutlineRounded sx={{ fontSize: 18 }} /></span>
                  <span className="rpl-t-person">
                    <strong>{item.name}</strong>
                    {(item.role || item.company) && <span>{[item.role, item.company].filter(Boolean).join(', ')}</span>}
                  </span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>

      {pages > 1 && (
        <div className="rpl-dots">
          {Array.from({ length: pages }, (_, dot) => (
            <button key={dot} type="button" className={dot === current ? 'is-active' : ''} onClick={() => go(dot)}
              aria-label={`Show testimonial ${dot + 1} of ${pages}`} aria-current={dot === current} />
          ))}
        </div>
      )}
    </section>
  );
}

export default TestimonialSlider;
