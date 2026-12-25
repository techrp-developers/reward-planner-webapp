// src/components/festive/ChristmasScene.tsx
// Lazy-loaded Christmas scene: a canvas draws snow in three depths and a gold ribbon of light that
// spirals up into a tree, lights its star, then strings lights and ornaments. Text and buttons are DOM.
// Everything stops when the component unmounts; reduced motion gets the finished frame only.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import './ChristmasScene.css';

export type ChristmasSceneProps = {
  name: string;
  company?: { name: string; logo?: string | null } | null;
  onClose: () => void;
  /** The scene could not start: the gate opens the dashboard without saving "seen". */
  onFail?: () => void;
  /** The canvas is running. */
  onReady?: () => void;
};

// Timeline in seconds (the copy timings in the CSS follow it)
const T = {
  snowIn: 0.9,
  ribbonA: [0.3, 3.3] as const,
  ribbonB: [0.7, 3.5] as const,
  star: 3.4,
  lights: [3.65, 4.7] as const,
  ornaments: [3.9, 4.95] as const,
  final: 7,
};
const READY_AT = 5.1;
/** Clicks and keys in the first moment belong to the login form (its Enter or click), not to this scene. */
const INPUT_GUARD_MS = 800;
const TURNS = 6.25;
const N = 720;
const TAU = Math.PI * 2;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => { const c = 1.35; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const span = (time: number, [a, b]: readonly [number, number]) => clamp01((time - a) / (b - a));

function sprite(size: number, stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

type Flake = { x: number; y: number; r: number; v: number; sway: number; ph: number; a: number; layer: 0 | 1 | 2 };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; s: number };

function startScene(canvas: HTMLCanvasElement, slot: HTMLElement, reduced: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  const warm = sprite(64, [[0, 'rgba(255,248,226,1)'], [0.16, 'rgba(255,218,146,0.9)'], [0.42, 'rgba(255,172,72,0.28)'], [1, 'rgba(255,150,40,0)']]);
  const snow = sprite(32, [[0, 'rgba(255,255,255,0.95)'], [0.38, 'rgba(236,244,255,0.55)'], [1, 'rgba(220,235,255,0)']]);
  const haze = sprite(128, [[0, 'rgba(255,196,112,0.55)'], [0.5, 'rgba(255,170,80,0.14)'], [1, 'rgba(255,160,60,0)']]);

  let w = 0, h = 0, cx = 0, base = 0, H = 0, R = 0, k = 1;
  const A = new Float32Array(N * 3);
  const B = new Float32Array(N * 3);
  let flakes: Flake[] = [];
  const sparks: Spark[] = [];

  // Stable decoration layout (fractions along the ribbon)
  let seed = 11;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const lights = Array.from({ length: 46 }, (_, i) => ({ t: 0.03 + (i / 45) * 0.92 + (rand() - 0.5) * 0.008, ph: rand() * TAU, f: 1.1 + rand() * 1.9, s: 0.8 + rand() * 0.45, x: 0, y: 0, z: 0 }));
  // Two ornaments around each front-facing turn of the ribbon, alternating red and gold
  const ornaments: { t: number; red: boolean; x: number; y: number; z: number }[] = [];
  for (let turn = 0; turn < 6; turn++) {
    for (const off of [-0.55, 0.5]) {
      const t = (0.25 + turn + off / TAU) / TURNS;
      if (t > 0.1 && t < 0.86) ornaments.push({ t, red: (turn + (off > 0 ? 1 : 0)) % 2 === 0, x: 0, y: 0, z: 0 });
    }
  }

  const at = (t: number, phase: number) => {
    const ang = t * TURNS * TAU + phase;
    const rad = R * Math.pow(1 - t, 0.93);
    return [cx + rad * Math.cos(ang), base - t * H + rad * Math.sin(ang) * 0.2, Math.sin(ang)] as const;
  };

  const layout = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = slot.getBoundingClientRect();
    H = r.height * 0.86;
    R = Math.min(H * 0.36, r.width * 0.46);
    cx = r.left + r.width / 2;
    base = r.top + r.height * 0.95;
    k = Math.max(0.7, Math.min(1.35, H / 420));
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const a = at(t, 0), b = at(t, Math.PI);
      A.set(a, i * 3); B.set(b, i * 3);
    }
    for (const l of lights) { const p = at(l.t, 0); l.x = p[0]; l.y = p[1]; l.z = p[2]; }
    for (const o of ornaments) { const p = at(o.t, 0); o.x = p[0]; o.y = p[1]; o.z = p[2]; }
    const area = w * h;
    const counts = [Math.min(120, Math.round(area / 12000)), Math.min(60, Math.round(area / 24000)), Math.min(14, Math.round(area / 80000) + 4)];
    flakes = [];
    counts.forEach((n, layer) => {
      for (let i = 0; i < n; i++) {
        flakes.push({
          x: Math.random() * w, y: Math.random() * h, layer: layer as 0 | 1 | 2,
          r: [0.6 + Math.random() * 0.7, 1.2 + Math.random() * 0.9, 2.4 + Math.random() * 1.8][layer],
          v: [9, 20, 38][layer] * (0.75 + Math.random() * 0.5),
          sway: 0.3 + Math.random() * 0.6, ph: Math.random() * TAU,
          a: [0.32, 0.5, 0.42][layer] * (0.7 + Math.random() * 0.3),
        });
      }
    });
  };

  const drawSnow = (layer: 0 | 1 | 2, dt: number, time: number, fade: number) => {
    for (const f of flakes) {
      if (f.layer !== layer) continue;
      if (dt) {
        f.y += f.v * dt;
        f.x += Math.sin(time * f.sway + f.ph) * dt * (6 + layer * 6);
        if (f.y > h + 12) { f.y = -12; f.x = Math.random() * w; }
      }
      const s = f.r * (layer === 2 ? 5 : 3.2);
      ctx.globalAlpha = f.a * fade;
      ctx.drawImage(snow, f.x - s / 2, f.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  };

  const ribbon = (P: Float32Array, p: number, passes: [number, string, number][]) => {
    const end = Math.floor(p * (N - 1));
    if (end < 1) return;
    const BK = 4;
    for (const [lw, rgb, al] of passes) {
      for (let b = 0; b < BK; b++) {
        ctx.beginPath();
        let open = false;
        for (let i = 1; i <= end; i++) {
          const z = (P[i * 3 + 2] + P[i * 3 - 1]) / 2;
          if (Math.min(BK - 1, Math.floor(((z + 1) / 2) * BK)) !== b) { open = false; continue; }
          if (!open) { ctx.moveTo(P[i * 3 - 3], P[i * 3 - 2]); open = true; }
          ctx.lineTo(P[i * 3], P[i * 3 + 1]);
        }
        const depth = (b + 0.5) / BK;
        ctx.strokeStyle = `rgba(${rgb},${al * (0.2 + 0.8 * depth)})`;
        ctx.lineWidth = lw * k * (0.5 + 0.7 * depth);
        ctx.stroke();
      }
    }
  };

  const starPath = (x: number, y: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.4 : r;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    }
    ctx.closePath();
  };

  const glow = (img: HTMLCanvasElement, x: number, y: number, s: number, a: number) => {
    if (a <= 0.003 || s <= 0) return;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    ctx.globalAlpha = 1;
  };

  const draw = (time: number, dt: number) => {
    ctx.clearRect(0, 0, w, h);
    const snowFade = reduced ? 1 : easeOut(clamp01(time / T.snowIn));
    drawSnow(0, dt, time, snowFade);
    drawSnow(1, dt, time, snowFade);

    const pa = easeInOut(span(time, T.ribbonA));
    const pb = easeInOut(span(time, T.ribbonB));
    const done = clamp01((time - T.ribbonA[1]) / 0.9);
    const apexX = cx, apexY = base - H;

    ctx.globalCompositeOperation = 'lighter';
    // ground pool and inner volume of warm light
    ctx.globalAlpha = 0.75 * Math.max(pa * 0.6, done);
    ctx.drawImage(haze, cx - R * 1.7, base - R * 0.22, R * 3.4, R * 0.5);
    ctx.globalAlpha = 0.16 * done;
    ctx.drawImage(haze, cx - R * 1.05, base - H * 0.92, R * 2.1, H * 0.95);
    ctx.globalAlpha = 1;

    ribbon(B, pb, [[10, '255,186,88', 0.05], [3.2, '255,208,136', 0.15], [1, '255,238,200', 0.5]]);
    ribbon(A, pa, [[18, '255,182,82', 0.06], [6, '255,204,118', 0.19], [1.7, '255,246,222', 0.95]]);

    // the drawing head of each ribbon, with a trail of sparkles
    if (pa > 0 && pa < 1) {
      const i = Math.floor(pa * (N - 1)) * 3;
      glow(warm, A[i], A[i + 1], 54 * k, 0.95);
      glow(snow, A[i], A[i + 1], 12 * k, 1);
      if (!reduced) for (let n = 0; n < 3; n++) sparks.push({ x: A[i] + (Math.random() - 0.5) * 4, y: A[i + 1] + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.3) * 16, life: 0, max: 0.6 + Math.random() * 1.1, s: (2 + Math.random() * 5) * k });
    }
    if (pb > 0 && pb < 1) {
      const i = Math.floor(pb * (N - 1)) * 3;
      glow(warm, B[i], B[i + 1], 30 * k, 0.6);
    }
    // after the tree is drawn, glints run along the ribbon
    if (!reduced && done > 0 && Math.random() < 0.35) {
      const P = Math.random() < 0.65 ? A : B;
      const i = Math.floor(Math.random() * N) * 3;
      sparks.push({ x: P[i], y: P[i + 1], vx: 0, vy: 4, life: 0, max: 0.5 + Math.random() * 0.5, s: (3 + Math.random() * 5) * k });
    }

    // warm lights, cascading down from the star
    const lightDur = T.lights[1] - T.lights[0];
    for (const l of lights) {
      const appear = clamp01((time - (T.lights[0] + (1 - l.t) * lightDur)) / 0.35);
      if (!appear) continue;
      const depth = (l.z + 1) / 2;
      const tw = reduced ? 0.9 : 0.72 + 0.28 * Math.sin(time * l.f + l.ph);
      glow(warm, l.x, l.y, (7 + 6 * depth) * l.s * k, appear * (0.3 + 0.7 * depth) * tw);
    }

    // star burst
    const s = time - T.star;
    const starR = Math.max(9, Math.min(24, H * 0.05));
    if (s > 0) {
      const burst = clamp01(s / 0.9);
      glow(warm, apexX, apexY, starR * (5 + 10 * Math.exp(-s * 2.4)) * (1 + 0.04 * Math.sin(time * 2)), 0.9);
      if (burst < 1) {
        ctx.strokeStyle = `rgba(255,236,196,${(1 - burst) * 0.45})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(apexX, apexY, starR * (1.2 + easeOut(burst) * 7), 0, TAU);
        ctx.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const a = time * 0.12 + (i * TAU) / 8;
        const len = starR * (2.6 + 1.4 * Math.sin(time * 0.9 + i * 1.7)) * (1 + (1 - burst) * 1.5);
        const g = ctx.createLinearGradient(apexX, apexY, apexX + Math.cos(a) * len, apexY + Math.sin(a) * len);
        g.addColorStop(0, `rgba(255,240,205,${0.22 + (1 - burst) * 0.5})`);
        g.addColorStop(1, 'rgba(255,240,205,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = i % 2 ? 0.8 : 1.3;
        ctx.beginPath();
        ctx.moveTo(apexX, apexY);
        ctx.lineTo(apexX + Math.cos(a) * len, apexY + Math.sin(a) * len);
        ctx.stroke();
      }
    }

    // sparkles
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dt;
      if (p.life >= p.max) { sparks.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 7 * dt;
      const a = Math.pow(1 - p.life / p.max, 1.5) * (0.65 + 0.35 * Math.sin(p.life * 28 + i));
      glow(warm, p.x, p.y, p.s, a);
    }
    if (sparks.length > 500) sparks.splice(0, sparks.length - 500);
    ctx.globalCompositeOperation = 'source-over';

    // ornaments on the front of the tree
    const ornDur = T.ornaments[1] - T.ornaments[0];
    ornaments.forEach((o, i) => {
      const grow = clamp01((time - (T.ornaments[0] + (i / ornaments.length) * ornDur)) / 0.45);
      if (!grow) return;
      const r = Math.max(4.5, Math.min(11, H * 0.022)) * (0.85 + 0.25 * o.z) * easeOutBack(grow);
      const x = o.x, top = o.y + 2, y = top + r * 1.6;
      ctx.globalCompositeOperation = 'lighter';
      glow(warm, x, y, r * 5, 0.18 * grow);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = `rgba(255,222,160,${0.55 * grow})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(x, o.y); ctx.lineTo(x, y - r); ctx.stroke();
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
      if (o.red) { g.addColorStop(0, '#FF9A92'); g.addColorStop(0.28, '#D3283B'); g.addColorStop(0.72, '#860D20'); g.addColorStop(1, '#3E040C'); }
      else { g.addColorStop(0, '#FFF6D2'); g.addColorStop(0.3, '#EAB650'); g.addColorStop(0.75, '#986619'); g.addColorStop(1, '#46300A'); }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#E8C27A';
      ctx.fillRect(x - r * 0.28, y - r * 1.12, r * 0.56, r * 0.26);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath(); ctx.ellipse(x - r * 0.36, y - r * 0.42, r * 0.22, r * 0.14, -0.6, 0, TAU); ctx.fill();
    });

    // the star itself
    if (s > 0) {
      const sc = easeOutBack(clamp01(s / 0.5));
      const g = ctx.createLinearGradient(apexX, apexY - starR, apexX, apexY + starR);
      g.addColorStop(0, '#FFF8DE'); g.addColorStop(0.5, '#F4C863'); g.addColorStop(1, '#B67F27');
      ctx.save();
      ctx.shadowColor = 'rgba(255,204,112,0.95)';
      ctx.shadowBlur = 18 * sc;
      ctx.fillStyle = g;
      starPath(apexX, apexY, starR * sc);
      ctx.fill();
      ctx.restore();
    }

    drawSnow(2, dt, time, snowFade);
  };

  layout();
  let raf = 0;
  const start = performance.now();
  let last = start;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw((now - start) / 1000, dt);
    raf = requestAnimationFrame(frame);
  };
  const onResize = () => { layout(); if (reduced) draw(T.final, 0); };
  window.addEventListener('resize', onResize);
  // The tree box also changes when the title is refitted or fonts load; re-read it so ribbon, star and ornaments stay aligned.
  let lastBox = '';
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    const r = slot.getBoundingClientRect();
    const box = [r.left, r.top, r.width, r.height].map(Math.round).join();
    if (box !== lastBox) { lastBox = box; onResize(); }
  });
  observer?.observe(slot);
  if (reduced) draw(T.final, 0);
  else raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    observer?.disconnect();
    sparks.length = 0;
  };
}

const ChristmasScene: React.FC<ChristmasSceneProps> = ({ name, company, onClose, onFail, onReady }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [reduced] = useState(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  });
  const [ready, setReady] = useState(reduced);
  const [leaving, setLeaving] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const closing = useRef(false);
  const [armedAt] = useState(() => performance.now() + INPUT_GUARD_MS);

  const close = () => {
    if (closing.current || performance.now() < armedAt) return;
    closing.current = true;
    setLeaving(true);
    setTimeout(onClose, reduced ? 150 : 700);
  };

  useEffect(() => {
    let stop: (() => void) | undefined;
    try {
      stop = startScene(canvasRef.current!, slotRef.current!, reduced);
    } catch {
      (onFail || onClose)(); // never hold the dashboard back
      return;
    }
    onReady?.();
    return () => stop?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useEffect(() => {
    // Lock the page behind: hide its scrollbar, pad for the scrollbar's width so nothing shifts sideways,
    // and put the scroll position back on close.
    const html = document.documentElement, body = document.body;
    const scrollX = window.scrollX, scrollY = window.scrollY;
    const gutter = Math.max(0, window.innerWidth - html.clientWidth);
    const prevPad = body.style.paddingRight;
    if (gutter) body.style.paddingRight = `${(parseFloat(getComputedStyle(body).paddingRight) || 0) + gutter}px`;
    html.classList.add('xm-scroll-lock');
    rootRef.current?.focus({ preventScroll: true });
    const timer = reduced ? 0 : window.setTimeout(() => setReady(true), READY_AT * 1000);
    return () => {
      html.classList.remove('xm-scroll-lock');
      body.style.paddingRight = prevPad;
      window.scrollTo(scrollX, scrollY);
      clearTimeout(timer);
    };
  }, [reduced]);

  useEffect(() => { if (ready) continueRef.current?.focus({ preventScroll: true }); }, [ready]);

  // One line on tablet and desktop: shrink the title until "Merry Christmas, Name" fits, never cut it.
  // Under 600px the name may wrap to a second line when one line would be smaller than 30px.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      el.style.whiteSpace = 'nowrap';
      const base = parseFloat(getComputedStyle(el).fontSize) || 40;
      const avail = el.parentElement?.clientWidth || window.innerWidth;
      let size = el.scrollWidth > avail ? (base * avail) / el.scrollWidth * 0.985 : base;
      if (window.innerWidth < 600 && size < 30) {
        el.style.whiteSpace = 'normal';
        el.style.fontSize = `${base}px`;
        size = el.scrollWidth > avail ? (base * avail) / el.scrollWidth * 0.985 : base; // a long name alone must still fit
      }
      el.style.fontSize = `${size}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) fit(); });
    return () => { alive = false; window.removeEventListener('resize', fit); };
  }, [name]);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A held Enter or Space from the login form must not press Skip or Continue by auto-repeat.
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return; }
      if (e.key === 'Escape' && !e.repeat) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div ref={rootRef} tabIndex={-1} className={`xm-root${reduced ? ' xm-still' : ''}${leaving ? ' xm-leaving' : ''}`}
      role="dialog" aria-modal="true" aria-labelledby="xm-title" aria-describedby="xm-message">
      <canvas ref={canvasRef} className="xm-canvas" aria-hidden="true" />
      <div className="xm-vignette" aria-hidden="true" />
      {company && (company.name || (company.logo && logoOk)) && (
        <div className="xm-brand xm-in" style={{ animationDelay: '0.5s' }}>
          {company.logo && logoOk && <span className="xm-logo"><img src={company.logo} alt="" onError={() => setLogoOk(false)} /></span>}
          {company.name && <span>{company.name}</span>}
        </div>
      )}
      <button type="button" className="xm-skip" onClick={close}>Skip</button>
      <div className="xm-stage">
        <div ref={slotRef} className="xm-tree-slot" aria-hidden="true" />
        <section className="xm-copy">
          <h1 ref={titleRef} id="xm-title" className="xm-title xm-in" style={{ animationDelay: '4.15s' }}>
            Merry Christmas{name && <>, <span className="xm-name">{name}</span></>}
          </h1>
          <p id="xm-message" className="xm-message xm-in" style={{ animationDelay: '4.55s' }}>
            Wishing you joy, warmth and a wonderful year ahead.
          </p>
          <span className={`xm-continue-wrap xm-in${ready ? ' is-ready' : ''}`} style={{ animationDelay: '4.95s' }}>
            <button ref={continueRef} type="button" className="xm-continue" onClick={close} tabIndex={ready ? 0 : -1}>
              Continue <ArrowRight size={18} strokeWidth={2.4} />
            </button>
          </span>
        </section>
      </div>
    </div>
  );
};

export default ChristmasScene;
