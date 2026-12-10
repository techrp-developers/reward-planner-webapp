import type { BrandStrip } from './loginShowcaseContent';

// Each half of the track holds the strips twice (about 2,870px), so even very wide screens never see
// past the end of a half before the loop restarts.
const SETS_PER_HALF = 2;

/**
 * Continuously scrolling brand logos, no controls. The track holds two identical halves and slides
 * by exactly half its width, so the loop boundary is invisible. It pauses on hover or keyboard focus
 * and stays still for reduced-motion users (who can scroll it sideways instead).
 */
export function BrandCarousel({ strips }: { strips: BrandStrip[] }) {
  const items = Array.from({ length: SETS_PER_HALF * 2 }, () => strips).flat();
  return (
    <section className="rpl-brands" aria-labelledby="rpl-brands-title">
      <div className="rpl-section-head">
        <div>
          <h2 id="rpl-brands-title">Explore Our Brands</h2>
          <p>Brands featured on Reward Planners.</p>
        </div>
      </div>
      <div className="rpl-brands-viewport" data-testid="brand-viewport" tabIndex={0}
        role="region" aria-label="Brand logos, scrolling. Hover or focus to pause.">
        <div className="rpl-brands-track" data-testid="brand-track">
          {items.map((strip, index) => (
            <div className="rpl-brand-strip" key={index} aria-hidden={index >= strips.length}
              data-copy={index >= strips.length ? 'loop' : undefined}>
              <img src={strip.src} width={strip.width} height={strip.height} decoding="async" draggable={false}
                alt={index < strips.length ? strip.names.join(', ') : ''} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default BrandCarousel;
