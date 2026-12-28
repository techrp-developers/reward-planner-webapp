// src/components/festive/NewYearScene.tsx
// Lazy-loaded New Year scene, in three colour themes:
//   advance  - sapphire to teal sky with a slow aurora, platinum watch, the old year on the dial;
//   new-year - burgundy to ruby with warm haze, rose-gold watch, the year turns and fireworks open;
//   midnight - opens as "advance"; on the last stroke of twelve a wave of light spreads from the watch and
//              turns the scene black-violet and indigo with an iridescent watch and violet/aqua fireworks.
// Canvas: static layers (sky, skyline, dial, ring, gears, year digits) are pre-rendered once per size and
// theme; each frame only blits them and draws the moving parts. Water reflects everything above the horizon
// except the watch. Detail drops automatically if frames are slow. Text and buttons are DOM.
// Everything stops on unmount; reduced motion draws the finished frame only.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import './NewYearScene.css';

/** advance: 30-31 Dec; midnight: 1 Jan (opens at a minute to twelve, strikes and turns violet); new-year: 2 Jan (ruby). */
export type NewYearPhase = 'advance' | 'midnight' | 'new-year';

export type NewYearSceneProps = {
  name: string;
  company?: { name: string; logo?: string | null } | null;
  phase: NewYearPhase;
  /** The year being welcomed (the clock shows the one before it first). */
  year: number;
  onClose: () => void;
  onFail?: () => void;
  onReady?: () => void;
};

const COPY: Record<'advance' | 'new-year', { title: string; message: (year: number) => string }> = {
  advance: { title: 'Advance Happy New Year', message: (y) => `Wishing you a bright and joyful ${y}.` },
  'new-year': { title: 'Happy New Year', message: (y) => `Here\u2019s to a bright and joyful ${y}.` },
};

type ThemeId = 'advance' | 'newyear' | 'midnight';
type Theme = {
  sky: [string, string, string, string];
  glow: string;
  water: [string, string, string];
  far: string;
  near: [string, string];
  rim: string;
  windows: string[];
  beacon: string;
  mist: string;
  metal: string[];
  metalDark: string;
  dial: [string, string, string];
  marker: [string, string, string];
  accent: string;
  ringGlow: string;
  wave: string;
  text: [string, string];
  jewel: string;
  dust: string;
  fireworks: string[];
  aurora: string[] | null;
  haze: string | null;
};

const THEMES: Record<ThemeId, Theme> = {
  advance: {
    sky: ['#06183A', '#082a50', '#0a3d5c', '#0B4A5E'], glow: '90,210,225',
    water: ['#0b4252', '#062438', '#030d1c'],
    far: 'rgba(52,112,150,0.5)', near: ['#0c2d4a', '#04152a'], rim: 'rgba(180,232,255,0.12)',
    windows: ['205,236,255', '160,220,245', '232,247,255'], beacon: '#bfeaff', mist: '40,130,160',
    metal: ['#ffffff', '#d4dce4', '#8996a3', '#f4f8fb', '#6d7a87', '#e3eaf0'], metalDark: '#26313c',
    dial: ['#16385c', '#0b1d38', '#050d1d'], marker: ['#ffffff', '#cdd6df', '#7f8c99'],
    accent: '#9fd8f0', ringGlow: '150,220,255', wave: '200,240,255', text: ['#F2FAFF', '#9FD8F0'], jewel: '#5fb8ff',
    dust: '190,235,255', fireworks: [], aurora: ['70,230,200', '90,170,255', '140,240,230'], haze: null,
  },
  newyear: {
    sky: ['#22040F', '#3d0719', '#5e0d29', '#7A1235'], glow: '255,140,130',
    water: ['#5a1029', '#2a0612', '#0e0206'],
    far: 'rgba(156,56,88,0.42)', near: ['#3d0a20', '#1a040d'], rim: 'rgba(255,205,185,0.12)',
    windows: ['255,214,180', '255,190,160', '255,236,214'], beacon: '#ffb4a0', mist: '170,60,90',
    metal: ['#fff3ec', '#f0bfa9', '#ad6d57', '#ffe2d5', '#8a4f40', '#f5cbb7'], metalDark: '#3a1a14',
    dial: ['#40102a', '#240714', '#12030a'], marker: ['#fff3ec', '#eebba5', '#a3644d'],
    accent: '#f5a78f', ringGlow: '255,180,160', wave: '255,220,205', text: ['#FFF0EA', '#F5A78F'], jewel: '#ff6f86',
    dust: '255,212,198', fireworks: ['255,150,165', '255,138,110', '255,246,232', '255,186,170'], aurora: null, haze: '255,150,120',
  },
  midnight: {
    sky: ['#080418', '#120838', '#24106a', '#3B1C94'], glow: '150,110,255',
    water: ['#26137c', '#0e0638', '#040210'],
    far: 'rgba(96,70,196,0.45)', near: ['#180d46', '#08041a'], rim: 'rgba(205,185,255,0.14)',
    windows: ['205,185,255', '155,232,245', '255,192,236'], beacon: '#9be8f5', mist: '96,66,210',
    metal: ['#f4e9ff', '#b9a2ff', '#6a4fd8', '#9be8f5', '#5a3cc0', '#ffc9ef'], metalDark: '#1d1240',
    dial: ['#22145a', '#120a36', '#07041a'], marker: ['#f6efff', '#c9b8ff', '#7a64d6'],
    accent: '#9be8f5', ringGlow: '170,150,255', wave: '155,232,245', text: ['#F4E9FF', '#9BE8F5'], jewel: '#9be8f5',
    dust: '205,195,255', fireworks: ['190,140,255', '150,240,250', '255,160,220', '240,230,255'], aurora: ['150,110,255', '110,230,245', '220,140,255'], haze: '140,110,255',
  },
};

/** Seconds. The new-year scene strikes twelve at STRIKE_AT; copy delays in the JSX follow these. */
const STRIKE_AT = 2.4;
const SWEEP = 1.3;
const WAVE = 1.7;
const ADVANCE_FINAL = 6;
const AFTER_STRIKE_FINAL = SWEEP + 4.1;
const INPUT_GUARD_MS = 800;
/** The celebration after the year turns (ruby and midnight only), in seconds from its start. */
const CELEB_AFTER = 1.4; // after the hands reach twelve: the new digit has formed
const CELEB = { textIn: 0.3, glideStart: 3.0, glideEnd: 3.9, ambientFrom: 6, ambientEvery: 7.5, ambientLife: 12 };
const TAU = Math.PI * 2;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Stable pseudo-random in [0,1) for an integer seed: the same fireworks every frame and in the still frame. */
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
};
const spriteCache = new Map<string, HTMLCanvasElement>();
/** Soft round light in one colour (optionally with a white core), pre-rendered once. */
const glow = (rgb: string, core = false) => {
  const key = rgb + core;
  let c = spriteCache.get(key);
  if (!c) {
    c = canvasOf(64, 64);
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (core) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, `rgba(${rgb},0.9)`); gr.addColorStop(0.45, `rgba(${rgb},0.22)`); }
    else { gr.addColorStop(0, `rgba(${rgb},0.9)`); gr.addColorStop(0.4, `rgba(${rgb},0.3)`); }
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    spriteCache.set(key, c);
  }
  return c;
};
/** One vertical aurora strand in one colour. */
const auroraStrand = (rgb: string) => {
  const key = 'aurora' + rgb;
  let c = spriteCache.get(key);
  if (!c) {
    c = canvasOf(2, 64);
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, `rgba(${rgb},0)`); gr.addColorStop(0.5, `rgba(${rgb},0.3)`); gr.addColorStop(0.78, `rgba(${rgb},0.8)`); gr.addColorStop(0.9, `rgba(${rgb},0.45)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 2, 64);
    spriteCache.set(key, c);
  }
  return c;
};

/** Metal for a ring: conic (polished / iridescent) where supported, otherwise linear. */
function metalFill(g: CanvasRenderingContext2D, stops: string[], x: number, y: number, r: number) {
  const anyG = g as CanvasRenderingContext2D & { createConicGradient?: (a: number, x: number, y: number) => CanvasGradient };
  const gr = anyG.createConicGradient ? anyG.createConicGradient(-Math.PI * 0.8, x, y) : g.createLinearGradient(x - r, y - r, x + r, y + r);
  stops.forEach((s, i) => gr.addColorStop(i / stops.length, s));
  gr.addColorStop(1, stops[0]);
  return gr;
}

type BalloonColour = { light: string; base: string; dark: string; foil?: boolean; pearl?: boolean };
/** Satin and foil balloons per celebrating theme; rim is the scene light caught on the lower edge. */
const BALLOONS: Record<'newyear' | 'midnight', { rim: string; string: string; dim: string; colours: BalloonColour[] }> = {
  newyear: {
    rim: '255,168,148', string: '255,226,214', dim: '20,2,9',
    colours: [
      { light: '#fff1e8', base: '#e0a08a', dark: '#6e3427', foil: true },   // rose gold foil
      { light: '#f2849a', base: '#a3173d', dark: '#360312' },               // deep ruby satin
      { light: '#fff5f0', base: '#f1b2a2', dark: '#9b544a' },               // blush satin
      { light: '#ffffff', base: '#f4ebe4', dark: '#a8948b', pearl: true },  // ivory pearl
    ],
  },
  midnight: {
    rim: '165,145,255', string: '226,216,255', dim: '6,3,20',
    colours: [
      { light: '#cdb6ff', base: '#7548e6', dark: '#1f0e52' },               // violet satin
      { light: '#fbf6ff', base: '#b8a0f4', dark: '#46308f', foil: true },   // lilac foil
      { light: '#ffffff', base: '#ece6f8', dark: '#857ba6', pearl: true },  // pearl
      { light: '#f0fdff', base: '#70d6e7', dark: '#185a6c', foil: true },   // aqua foil
    ],
  },
};
type BalloonSprite = { c: HTMLCanvasElement; ax: number; ay: number; w: number; h: number };
type Balloon = { layer: 0 | 1 | 2; idx: number; x: number; launch: number; dur: number; ph: number; om: number; col: number; vis: number };
/** Per layer (back, middle, front): how many balloons at each detail level, desktop and phone. */
const BALLOON_COUNT = { desktop: [[6, 5, 4], [8, 7, 5], [3, 2, 2]], phone: [[3, 3, 2], [5, 4, 3], [2, 2, 1]] };

/** One balloon, pre-rendered: satin or foil body lit from the upper left, scene light on the lower rim, knot. */
function buildBalloon(H: number, res: number, col: BalloonColour, rim: string): BalloonSprite {
  const m = H * 0.14, rx = H * 0.38, ry = H * 0.46, knot = H * 0.06;
  const W = 2 * rx + 2 * m, Hc = H + 2 * m;
  const c = canvasOf(W * res, Hc * res);
  const g = c.getContext('2d')!;
  g.scale(res, res); g.translate(m + rx, m + ry);
  const body = new Path2D();
  body.moveTo(0, ry);
  body.bezierCurveTo(rx * 0.5, ry * 0.9, rx * 1.02, ry * 0.4, rx, -ry * 0.1);
  body.bezierCurveTo(rx * 0.98, -ry * 0.72, rx * 0.56, -ry, 0, -ry);
  body.bezierCurveTo(-rx * 0.56, -ry, -rx * 0.98, -ry * 0.72, -rx, -ry * 0.1);
  body.bezierCurveTo(-rx * 1.02, ry * 0.4, -rx * 0.5, ry * 0.9, 0, ry);
  body.closePath();
  const box = (fill: string | CanvasGradient) => { g.fillStyle = fill; g.fillRect(-rx - 2, -ry - 2, rx * 2 + 4, ry * 2 + 4); };
  g.save();
  g.clip(body);
  // Body: soft shading from a light at the upper left
  const sh = g.createRadialGradient(-rx * 0.36, -ry * 0.5, 0, -rx * 0.12, -ry * 0.12, ry * 1.38);
  sh.addColorStop(0, col.light); sh.addColorStop(col.foil ? 0.2 : 0.3, col.base); sh.addColorStop(col.foil ? 0.62 : 0.74, col.base); sh.addColorStop(1, col.dark);
  box(sh);
  if (col.foil) {
    // Foil: crisp bands of reflection across the stretched metal
    const fb = g.createLinearGradient(-rx, -ry, rx * 0.7, ry);
    fb.addColorStop(0, 'rgba(255,255,255,0)'); fb.addColorStop(0.2, 'rgba(255,255,255,0.32)'); fb.addColorStop(0.3, 'rgba(255,255,255,0.02)');
    fb.addColorStop(0.46, 'rgba(0,0,0,0.2)'); fb.addColorStop(0.58, 'rgba(255,255,255,0.16)'); fb.addColorStop(0.68, 'rgba(255,255,255,0)');
    fb.addColorStop(0.82, 'rgba(0,0,0,0.3)'); fb.addColorStop(1, 'rgba(0,0,0,0.1)');
    box(fb);
  } else {
    // Satin: one broad soft sheen
    const sn = g.createRadialGradient(-rx * 0.3, -ry * 0.42, 0, -rx * 0.3, -ry * 0.42, ry * 0.95);
    sn.addColorStop(0, 'rgba(255,255,255,0.3)'); sn.addColorStop(1, 'rgba(255,255,255,0)');
    box(sn);
  }
  if (col.pearl) {
    // Pearl: a faint pink-aqua lustre
    const pl = g.createLinearGradient(-rx, ry * 0.2, rx, -ry * 0.4);
    pl.addColorStop(0, 'rgba(255,190,220,0)'); pl.addColorStop(0.4, 'rgba(255,190,220,0.22)'); pl.addColorStop(0.7, 'rgba(170,235,245,0.22)'); pl.addColorStop(1, 'rgba(170,235,245,0)');
    box(pl);
  }
  // Scene light caught on the lower right rim, and a deeper shade toward the knot
  const rm = g.createRadialGradient(-rx * 0.22, -ry * 0.32, ry * 0.9, -rx * 0.22, -ry * 0.32, ry * 1.36);
  rm.addColorStop(0, `rgba(${rim},0)`); rm.addColorStop(0.72, `rgba(${rim},0.5)`); rm.addColorStop(1, `rgba(${rim},0.18)`);
  box(rm);
  const bs = g.createLinearGradient(0, ry * 0.35, 0, ry);
  bs.addColorStop(0, 'rgba(0,0,0,0)'); bs.addColorStop(1, 'rgba(0,0,0,0.22)');
  box(bs);
  g.restore();
  // Highlights: a long soft one, a small sharp one, and a faint reflected one at the lower right
  const spot = (x: number, y: number, rot: number, sx: number, sy: number, r: number, stops: [number, string][]) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(sx, sy);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    stops.forEach(([o, cs]) => gr.addColorStop(o, cs));
    g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
  };
  const hi = col.foil ? 0.95 : 0.7;
  spot(-rx * 0.44, -ry * 0.5, -0.62, 1, 0.5, rx * 0.36, [[0, `rgba(255,255,255,${hi})`], [0.35, `rgba(255,255,255,${hi * 0.45})`], [1, 'rgba(255,255,255,0)']]);
  spot(-rx * 0.52, -ry * 0.62, 0, 1, 1, rx * 0.075, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  spot(rx * 0.46, ry * 0.34, -0.9, 1, 0.45, rx * 0.26, [[0, `rgba(${rim},0.32)`], [1, `rgba(${rim},0)`]]);
  // Knot
  g.fillStyle = col.dark;
  g.beginPath(); g.moveTo(-rx * 0.06, ry - 1); g.lineTo(rx * 0.06, ry - 1); g.lineTo(rx * 0.11, ry + knot); g.lineTo(-rx * 0.11, ry + knot); g.closePath(); g.fill();
  g.fillStyle = col.base; g.fillRect(-rx * 0.03, ry + knot * 0.15, rx * 0.04, knot * 0.6);
  return { c, ax: m + rx, ay: m + ry * 2 + knot, w: W, h: Hc };
}

type Dust = { x: number; y: number; vx: number; vy: number; ph: number; f: number; s: number; a: number; layer: 0 | 1 | 2 };
type Beacon = { x: number; y: number; ph: number };
type YearGlyphs = { prefix: HTMLCanvasElement; oldD: HTMLCanvasElement; newD: HTMLCanvasElement; pw: number; ow: number; nw: number; pad: number; hgt: number };
type ThemeCache = {
  backdrop: HTMLCanvasElement; far: HTMLCanvasElement; near: HTMLCanvasElement; fog: HTMLCanvasElement;
  ring: HTMLCanvasElement; dial: HTMLCanvasElement; gears: HTMLCanvasElement[]; year: YearGlyphs;
};

function startScene(canvas: HTMLCanvasElement, slot: HTMLElement, reduced: boolean, initial: NewYearPhase, year: number) {
  const ctx = canvas.getContext('2d');
  const sky = document.createElement('canvas');
  const sctx = sky.getContext('2d');
  const refl = document.createElement('canvas');
  const rctx = refl.getContext('2d');
  if (!ctx || !sctx || !rctx) throw new Error('Canvas 2D is not available');

  const baseTheme: ThemeId = initial === 'new-year' ? 'newyear' : 'advance';
  const strikeTheme: ThemeId = initial === 'new-year' ? 'newyear' : 'midnight';
  const oldYear = String(year - 1), newYear = String(year);
  let common = 0;
  while (common < oldYear.length - 1 && oldYear[common] === newYear[common]) common++;

  // Detail: 0 full, 1 lighter, 2 lightest; stepped down automatically from measured frame times.
  let quality = 0;
  const DPR_CAP = [1.75, 1.25, 1];
  let w = 0, h = 0, dpr = 1, cx = 0, cy = 0, R = 0, horizon = 0, skyH = 0, scale = 1, pad = 0;
  const caches: Partial<Record<ThemeId, ThemeCache>> = {};
  let beacons: Beacon[] = [];
  let dust: Dust[] = [];
  let morph: { from: [number, number][]; to: [number, number][] } = { from: [], to: [] };
  const aurora: Partial<Record<ThemeId, HTMLCanvasElement>> = {};
  let t = 0;
  let frameNo = 0;
  // Balloons: positions are fractions of the screen and times, so a resize never makes them jump
  const balloons: Balloon[] = [];
  {
    const max = BALLOON_COUNT.desktop.map((q) => q[0]);
    max.forEach((n, layer) => {
      for (let i = 0; i < n; i++) {
        const seed = layer * 50 + i * 7 + 3;
        let x: number, launch: number;
        if (layer === 0) { x = (i + 0.2 + hash(seed) * 0.6) / n; launch = i * 0.2 + hash(seed + 1) * 0.25; }
        else if (layer === 1) {
          // around the text, not behind its middle
          const side = i % 2, j = i >> 1;
          const f = (j + 0.15 + hash(seed) * 0.7) / Math.ceil(n / 2);
          x = side ? 0.63 + f * 0.32 : 0.05 + f * 0.32;
          launch = 0.05 + i * 0.15 + hash(seed + 1) * 0.15;
        } else { x = i === 1 ? 0.92 - hash(seed) * 0.05 : 0.05 + hash(seed) * 0.06 + (i === 2 ? 0.84 : 0); launch = 0.35 + i * 0.45; }
        balloons.push({
          layer: layer as 0 | 1 | 2, idx: i, x, launch,
          dur: [6.8, 5.2, 3.9][layer] * (0.9 + hash(seed + 2) * 0.22),
          ph: hash(seed + 3) * TAU, om: 0.7 + hash(seed + 4) * 0.7, col: (i + layer * 2 + Math.floor(hash(seed + 5) * 2)) % 4, vis: 1,
        });
      }
    });
  }
  let balloonSprites: BalloonSprite[][] | null = null;

  const base = initial === 'advance' ? 58 * 60 + 40 : 59 * 60 + 50.6 - STRIKE_AT;
  // ruby and 1 January strike twelve on their own a moment after opening; an advance greeting strikes only if midnight comes
  let strikeAt: number | null = initial === 'advance' ? null : STRIKE_AT;
  const clockSeconds = (time: number) => {
    if (strikeAt == null || time < strikeAt) return base + time;
    const s0 = base + strikeAt;
    const u = (time - strikeAt) / SWEEP;
    return u < 1 ? s0 + (3600 - s0) * easeInOut(u) : 3600 + (time - strikeAt - SWEEP);
  };
  /** When the celebration starts (scene seconds), or null for the advance scene. */
  const celebAt = () => (strikeAt == null || reduced ? null : strikeAt + SWEEP + CELEB_AFTER);
  /** 0 before the last stroke, 1 once the wave has passed the farthest corner (midnight only). */
  const waveAt = (time: number) => (strikeAt == null || baseTheme === strikeTheme ? 0 : span(time, strikeAt + SWEEP, strikeAt + SWEEP + WAVE));

  // ---------- Pre-rendered layers ----------
  const yearFont = (size: number) => `600 ${size}px "Cormorant Garamond", Georgia, serif`;

  const buildSkyline = (th: Theme) => {
    const W = w + pad * 2, H = skyH;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    // Far row at half size with a small blur: soft, and cheap to blit
    const far = canvasOf(W * dpr * 0.5, (H + 2) * dpr * 0.5);
    const fg = far.getContext('2d')!;
    fg.setTransform(dpr * 0.5, 0, 0, dpr * 0.5, 0, 0);
    fg.filter = 'blur(1.2px)';
    const near = canvasOf(W * dpr, (H + 2) * dpr);
    const ng = near.getContext('2d')!;
    ng.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bcn: Beacon[] = [];
    const centre = cx + pad;
    for (const isFar of [true, false]) {
      let x = -6;
      const g = isFar ? fg : ng;
      while (x < W + 6) {
        const bw = (isFar ? 16 : 20) * scale + rnd() * (isFar ? 34 : 46) * scale;
        const mid = Math.min(1, Math.abs(x + bw / 2 - centre) / Math.max(1, w * 0.5));
        const lift = 0.55 + 0.45 * Math.pow(mid, 0.7);
        const bh = H * (isFar ? 0.34 + rnd() * 0.42 : 0.22 + rnd() * 0.62) * lift;
        const top = H - bh + 2;
        if (isFar) {
          g.fillStyle = th.far;
          g.fillRect(x, top, bw - 1, bh);
          if (rnd() < 0.35) g.fillRect(x + bw * 0.25, top - bh * 0.12, bw * 0.5, bh * 0.12 + 1);
        } else {
          const gr = g.createLinearGradient(0, top, 0, H);
          gr.addColorStop(0, th.near[0]); gr.addColorStop(1, th.near[1]);
          g.fillStyle = gr;
          g.fillRect(x, top, bw - 1.5, bh);
          if (bw > 30 * scale && rnd() < 0.4) g.fillRect(x + bw * 0.2, top - bh * 0.1, bw * 0.6 - 1.5, bh * 0.1 + 1);
          g.fillStyle = th.rim;
          g.fillRect(x, top, bw - 1.5, 1);
          const ww = Math.max(1.3, 1.9 * scale), wh = Math.max(1.7, 2.5 * scale), gx = ww * 2.7, gy = wh * 2.4;
          for (let yy = top + gy; yy < H - gy * 0.6; yy += gy) {
            for (let xx = x + gx * 0.7; xx < x + bw - gx * 0.7; xx += gx) {
              const lit = rnd();
              if (lit < 0.15) {
                const col = th.windows[Math.floor(rnd() * th.windows.length)];
                g.fillStyle = `rgba(${col},${0.15 + rnd() * 0.55})`;
                g.fillRect(xx, yy, lit < 0.03 ? ww + gx : ww, wh);
              }
            }
          }
          if (bh > H * 0.62 && rnd() < 0.55) {
            const sx = x + bw / 2, sh = H * (0.12 + rnd() * 0.12);
            g.fillStyle = th.near[0];
            g.fillRect(sx - 1, top - sh, 2, sh);
            bcn.push({ x: sx - pad, y: top - sh - 1, ph: rnd() * TAU });
          }
        }
        x += bw;
      }
    }
    // Haze: buildings fade into mist toward the waterline
    ng.globalCompositeOperation = 'source-atop';
    const mist = ng.createLinearGradient(0, 0, 0, H + 2);
    mist.addColorStop(0, `rgba(${th.mist},0.18)`); mist.addColorStop(0.6, `rgba(${th.mist},0.06)`); mist.addColorStop(1, `rgba(${th.mist},0.5)`);
    ng.fillStyle = mist; ng.fillRect(0, 0, W, H + 2);
    return { far, near, beacons: bcn };
  };

  const buildBackdrop = (th: Theme) => {
    const c = canvasOf(w * dpr, (horizon + 2) * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gr = g.createLinearGradient(0, 0, 0, horizon);
    gr.addColorStop(0, th.sky[0]); gr.addColorStop(0.4, th.sky[1]); gr.addColorStop(0.78, th.sky[2]); gr.addColorStop(1, th.sky[3]);
    g.fillStyle = gr; g.fillRect(0, 0, w, horizon + 2);
    g.save();
    g.translate(w / 2, horizon); g.scale(1, 0.34);
    const hg = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.62);
    hg.addColorStop(0, `rgba(${th.glow},0.32)`); hg.addColorStop(1, `rgba(${th.glow},0)`);
    g.fillStyle = hg; g.fillRect(-w, -w, w * 2, w);
    g.restore();
    let seed = 3;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const n = Math.round(Math.min(160, (w * horizon) / 6000));
    g.fillStyle = '#fff';
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.12 + rnd() * 0.4;
      const s = rnd() < 0.08 ? 1.6 : 1;
      g.fillRect(rnd() * w, rnd() * horizon * 0.8, s, s);
    }
    g.globalAlpha = 1;
    return c;
  };

  const buildFog = (th: Theme) => {
    const c = canvasOf(256, 48);
    const g = c.getContext('2d')!;
    g.save(); g.translate(128, 24); g.scale(1, 0.19);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 128);
    gr.addColorStop(0, `rgba(${th.mist},0.55)`); gr.addColorStop(1, `rgba(${th.mist},0)`);
    g.fillStyle = gr; g.fillRect(-128, -128, 256, 256);
    g.restore();
    return c;
  };

  const buildRing = (th: Theme) => {
    const S = R * 2.5;
    const c = canvasOf(S * dpr, S * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const o = S / 2;
    const gl = g.createRadialGradient(o, o, R * 0.86, o, o, R * 1.22);
    gl.addColorStop(0, `rgba(${th.ringGlow},0)`); gl.addColorStop(0.3, `rgba(${th.ringGlow},0.3)`); gl.addColorStop(1, `rgba(${th.ringGlow},0)`);
    g.fillStyle = gl; g.fillRect(0, 0, S, S);
    // Case: polished outer band
    g.beginPath(); g.arc(o, o, R, 0, TAU); g.arc(o, o, R * 0.875, 0, TAU, true);
    g.fillStyle = metalFill(g, th.metal, o, o, R); g.fill();
    // Fluted bezel edge
    g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = Math.max(0.6, R * 0.004);
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * TAU;
      g.beginPath(); g.moveTo(o + Math.cos(a) * R * 0.955, o + Math.sin(a) * R * 0.955); g.lineTo(o + Math.cos(a) * R * 0.995, o + Math.sin(a) * R * 0.995); g.stroke();
    }
    // Bevels: bright upper-left edge, dark lower-right edge, a polished middle line, a groove inside
    const bevel = g.createLinearGradient(o - R, o - R, o + R, o + R);
    bevel.addColorStop(0, 'rgba(255,255,255,0.85)'); bevel.addColorStop(0.5, 'rgba(255,255,255,0.05)'); bevel.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.strokeStyle = bevel; g.lineWidth = R * 0.014;
    g.beginPath(); g.arc(o, o, R * 0.993, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = R * 0.01;
    g.beginPath(); g.arc(o, o, R * 0.93, 0, TAU); g.stroke();
    const groove = g.createLinearGradient(o - R, o - R, o + R, o + R);
    groove.addColorStop(0, 'rgba(0,0,0,0.55)'); groove.addColorStop(1, 'rgba(255,255,255,0.35)');
    g.strokeStyle = groove; g.lineWidth = R * 0.012;
    g.beginPath(); g.arc(o, o, R * 0.881, 0, TAU); g.stroke();
    return c;
  };

  const buildDial = (th: Theme) => {
    const S = R * 2.5;
    const c = canvasOf(S * dpr, S * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const o = S / 2;
    // Rehaut: the angled flange with the fine minute track
    g.beginPath(); g.arc(o, o, R * 0.876, 0, TAU);
    const fl = g.createLinearGradient(o, o - R, o, o + R);
    fl.addColorStop(0, th.metalDark); fl.addColorStop(1, th.dial[2]);
    g.fillStyle = fl; g.fill();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU - Math.PI / 2;
      const five = i % 5 === 0;
      g.strokeStyle = five ? th.marker[0] : `${th.marker[1]}aa`;
      g.lineWidth = five ? Math.max(1, R * 0.008) : Math.max(0.6, R * 0.004);
      const r0 = R * (five ? 0.81 : 0.825), r1 = R * 0.86;
      g.beginPath(); g.moveTo(o + Math.cos(a) * r0, o + Math.sin(a) * r0); g.lineTo(o + Math.cos(a) * r1, o + Math.sin(a) * r1); g.stroke();
    }
    // Dial with depth: radial light, sunburst brushing, a soft inner shadow at the edge
    g.beginPath(); g.arc(o, o, R * 0.8, 0, TAU);
    const dg = g.createRadialGradient(o - R * 0.25, o - R * 0.35, R * 0.05, o, o, R * 0.82);
    dg.addColorStop(0, th.dial[0]); dg.addColorStop(0.6, th.dial[1]); dg.addColorStop(1, th.dial[2]);
    g.fillStyle = dg; g.fill();
    g.save(); g.clip();
    g.lineWidth = 1;
    for (let i = 0; i < 220; i++) {
      const a = (i / 220) * TAU;
      g.strokeStyle = i % 2 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.05)';
      g.beginPath(); g.moveTo(o, o); g.lineTo(o + Math.cos(a) * R * 0.8, o + Math.sin(a) * R * 0.8); g.stroke();
    }
    const inner = g.createRadialGradient(o, o, R * 0.55, o, o, R * 0.8);
    inner.addColorStop(0, 'rgba(0,0,0,0)'); inner.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = inner; g.fillRect(0, 0, S, S);
    g.restore();
    // Applied hour indices: shadow, then a two-facet bar
    for (let i = 0; i < 12; i++) {
      g.save(); g.translate(o, o); g.rotate((i / 12) * TAU);
      const wd = R * 0.024, r0 = R * 0.58, len = R * (i % 3 === 0 ? 0.17 : 0.14);
      const bars = i === 0 ? [-wd * 1.25, wd * 0.25] : [-wd / 2];
      for (const bx of bars) {
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(bx + R * 0.008, -r0 - len + R * 0.012, wd, len);
        const fgr = g.createLinearGradient(bx, 0, bx + wd, 0);
        fgr.addColorStop(0, th.marker[0]); fgr.addColorStop(0.5, th.marker[1]); fgr.addColorStop(0.51, th.marker[2]); fgr.addColorStop(1, th.marker[1]);
        g.fillStyle = fgr; g.fillRect(bx, -r0 - len, wd, len);
      }
      g.restore();
    }
    // Aperture for the movement at nine o'clock
    const ax = o - R * 0.38, ar = R * 0.165;
    g.beginPath(); g.arc(ax, o, ar, 0, TAU);
    const ag = g.createRadialGradient(ax, o, 0, ax, o, ar);
    ag.addColorStop(0, 'rgba(0,0,0,0.55)'); ag.addColorStop(1, 'rgba(0,0,0,0.85)');
    g.fillStyle = ag; g.fill();
    return c;
  };

  const buildGear = (th: Theme, r: number, teeth: number) => {
    const S = r * 2.3;
    const c = canvasOf(S * dpr, S * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const o = S / 2;
    const p = (a: number, rr: number) => [o + Math.cos(a) * rr, o + Math.sin(a) * rr] as const;
    g.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * TAU, a1 = a0 + TAU / teeth, q = (TAU / teeth) * 0.18;
      [p(a0, r * 0.84), p(a0 + q, r), p(a1 - q * 2.6, r), p(a1 - q * 1.6, r * 0.84)].forEach(([x, y], k) => (i === 0 && k === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    }
    g.closePath();
    const mg = g.createLinearGradient(o - r, o - r, o + r, o + r);
    mg.addColorStop(0, th.marker[0]); mg.addColorStop(0.5, th.marker[2]); mg.addColorStop(1, th.marker[1]);
    g.fillStyle = mg; g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 5; i++) {
      const [x, y] = p((i / 5) * TAU, r * 0.5);
      g.beginPath(); g.arc(x, y, r * 0.2, 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = Math.max(0.6, r * 0.04);
    g.beginPath(); g.arc(o, o, r * 0.72, 0, TAU); g.stroke();
    g.fillStyle = th.marker[1]; g.beginPath(); g.arc(o, o, r * 0.18, 0, TAU); g.fill();
    return c;
  };

  const buildYear = (th: Theme): YearGlyphs => {
    const size = R * 0.24;
    const padY = size * 0.6, padX = size * 0.45, spacing = size * 0.06;
    const m = canvasOf(4, 4).getContext('2d')!;
    m.font = yearFont(size);
    const widthOf = (s: string) => [...s].reduce((sum, ch) => sum + m.measureText(ch).width + spacing, 0);
    const pText = oldYear.slice(0, common);
    const pw = widthOf(pText), ow = widthOf(oldYear.slice(common)), nw = widthOf(newYear.slice(common));
    const glyphs = (text: string, width: number) => {
      const c = canvasOf((width + padX * 2) * dpr, (size + padY * 2) * dpr);
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.font = yearFont(size); g.textBaseline = 'middle';
      const gr = g.createLinearGradient(0, padY, 0, padY + size);
      gr.addColorStop(0, th.text[0]); gr.addColorStop(1, th.text[1]);
      g.fillStyle = gr;
      const write = () => { let x = padX; for (const ch of text) { g.fillText(ch, x, padY + size / 2); x += g.measureText(ch).width + spacing; } };
      g.shadowColor = `rgba(${th.ringGlow},0.7)`; g.shadowBlur = size * 0.35; write();
      g.shadowBlur = 0; g.globalAlpha = 0.6; write();
      return c;
    };
    return { prefix: glyphs(pText, pw), oldD: glyphs(oldYear.slice(common), ow), newD: glyphs(newYear.slice(common), nw), pw, ow, nw, pad: padX, hgt: size + padY * 2 };
  };

  /** Points inside the old and new digit glyphs (relative to the digit's left edge and middle), paired for the morph. */
  const buildMorph = () => {
    const size = R * 0.24;
    const sample = (text: string) => {
      const c = canvasOf(size * 2, size * 2);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.font = yearFont(size); g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(text, 0, size);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const step = Math.max(1.5, size / 15);
      const pts: [number, number][] = [];
      for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) {
        if (data[(Math.floor(y) * c.width + Math.floor(x)) * 4 + 3] > 140) pts.push([x, y - size]);
      }
      return pts;
    };
    const a = sample(oldYear.slice(common)), b = sample(newYear.slice(common));
    const n = Math.min(quality === 0 ? 150 : 90, Math.max(a.length, b.length));
    const byY = (p: [number, number][]) => [...p].sort((u, v) => u[1] - v[1] || u[0] - v[0]);
    const pick = (src: [number, number][]) => Array.from({ length: n }, (_, i) => src[Math.floor((i / n) * src.length)] || ([0, 0] as [number, number]));
    morph = { from: pick(byY(a)), to: pick(byY(b)) };
  };

  const themeCache = (id: ThemeId): ThemeCache => {
    let c = caches[id];
    if (!c) {
      const th = THEMES[id];
      const sk = buildSkyline(th);
      if (id === baseTheme) beacons = sk.beacons;
      c = {
        backdrop: buildBackdrop(th), far: sk.far, near: sk.near, fog: buildFog(th), ring: buildRing(th), dial: buildDial(th),
        gears: [buildGear(th, R * 0.11, 18), buildGear(th, R * 0.066, 12), buildGear(th, R * 0.05, 10)], year: buildYear(th),
      };
      caches[id] = c;
    }
    return c;
  };

  const makeDust = () => {
    const area = w * horizon;
    const k = [1, 0.6, 0.4][quality];
    const counts = [Math.round(Math.min(70, area / 9000) * k), Math.round(Math.min(34, area / 20000) * k), Math.round(Math.min(10, area / 60000 + 3) * k)];
    const out: Dust[] = [];
    counts.forEach((n, layer) => {
      for (let i = 0; i < n; i++) out.push({
        x: Math.random() * w, y: Math.random() * horizon, layer: layer as 0 | 1 | 2,
        vx: (Math.random() - 0.5) * [2, 4, 6][layer], vy: -[2.5, 6, 10][layer] * (0.6 + Math.random() * 0.8),
        ph: Math.random() * TAU, f: 0.6 + Math.random() * 1.8,
        s: [1.6, 3.2, 9][layer] * (0.7 + Math.random() * 0.6), a: [0.35, 0.5, 0.18][layer] * (0.6 + Math.random() * 0.4),
      });
    });
    return out;
  };

  const layout = () => {
    dpr = Math.min(DPR_CAP[quality], window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    for (const c of [canvas, sky]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const r = slot.getBoundingClientRect();
    R = Math.max(40, Math.min(r.width, r.height) / 2 * 0.92);
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    horizon = Math.min(h * 0.84, r.bottom + Math.min(26, h * 0.035));
    scale = Math.max(0.6, Math.min(1.3, Math.min(w, h) / 720));
    skyH = Math.min(h * 0.16, 130 * scale + 20);
    pad = Math.ceil(16 * scale);
    refl.width = Math.ceil(w / 2); refl.height = Math.ceil(horizon / 2);
    for (const k of Object.keys(caches) as ThemeId[]) delete caches[k];
    themeCache(baseTheme);
    if (strikeTheme !== baseTheme) themeCache(strikeTheme);
    buildMorph();
    for (const id of ['advance', 'midnight'] as ThemeId[]) aurora[id] = canvasOf(Math.ceil(w / 6), Math.ceil(horizon / 6));
    dust = makeDust();
    balloonSprites = null;
    canvas.dataset.quality = String(quality);
  };

  // ---------- Per-frame drawing ----------
  const renderAurora = (id: ThemeId) => {
    const th = THEMES[id], c = aurora[id];
    if (!th.aurora || !c) return;
    const g = c.getContext('2d')!;
    const aw = c.width, ah = c.height;
    g.clearRect(0, 0, aw, ah);
    g.globalCompositeOperation = 'lighter';
    const curtains = quality === 2 ? 2 : 3;
    for (let k = 0; k < curtains; k++) {
      const strand = auroraStrand(th.aurora[k]);
      const baseY = ah * (0.42 + k * 0.1);
      for (let x = 0; x < aw; x += 2) {
        const u = x / aw;
        const y = baseY + Math.sin(u * 5.2 + t * (0.12 + k * 0.05) + k * 2) * ah * 0.11 + Math.sin(u * 13 - t * 0.21 + k) * ah * 0.04 + Math.sin(u * 31 + k * 4) * ah * 0.012;
        const hgt = ah * (0.22 + 0.16 * (0.5 + 0.5 * Math.sin(u * 9 + t * 0.3 + k * 1.7)));
        g.globalAlpha = (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(u * 3.1 - t * 0.09 + k * 2.3), 2)) * (id === 'midnight' ? 0.35 : 0.55);
        g.drawImage(strand, x, y - hgt, 2.4, hgt);
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };

  const zoomAt = (time: number) => 1 + 0.045 * easeOut(span(time, 0, 6.5));
  const setWorld = () => {
    const z = zoomAt(t);
    sctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cx - cx * z), dpr * (horizon - horizon * z));
  };

  const drawWorld = (id: ThemeId) => {
    const th = THEMES[id], c = themeCache(id);
    sctx.drawImage(c.backdrop, 0, 0, w, horizon + 2);
    if (th.aurora && aurora[id]) {
      sctx.globalCompositeOperation = 'lighter';
      sctx.globalAlpha = easeOut(span(t, 0.3, 3));
      sctx.drawImage(aurora[id]!, 0, 0, w, horizon);
      sctx.globalAlpha = 1; sctx.globalCompositeOperation = 'source-over';
    }
    if (th.haze) {
      const hz = glow(th.haze);
      sctx.globalCompositeOperation = 'lighter';
      sctx.globalAlpha = 0.1;
      for (let i = 0; i < 4; i++) {
        const x = ((((i * 0.31 + t * 0.006 * (i % 2 ? 1 : -1)) % 1) + 1) % 1) * (w + 400) - 200;
        const y = horizon * (0.35 + 0.15 * i) + Math.sin(t * 0.2 + i) * 10;
        const s = w * 0.45 * (0.7 + 0.2 * i);
        sctx.drawImage(hz, x - s / 2, y - s * 0.3, s, s * 0.6);
      }
      sctx.globalAlpha = 1; sctx.globalCompositeOperation = 'source-over';
    }
    const drift = Math.sin(t * 0.07);
    sctx.drawImage(c.far, -pad + drift * 4 * scale, horizon - skyH - 2, w + pad * 2, skyH + 2);
    sctx.globalAlpha = 0.8;
    for (let i = 0; i < 3 - quality; i++) {
      const fw = w * 0.7, x = (((t * (6 + i * 3) * scale + i * w * 0.45) % (w + fw)) + w + fw) % (w + fw) - fw;
      sctx.drawImage(c.fog, x, horizon - skyH * (0.55 + i * 0.12), fw, skyH * 0.5);
    }
    sctx.globalAlpha = 1;
    if (id === strikeTheme) drawAmbientBalloon();
    sctx.drawImage(c.near, -pad + drift * 9 * scale, horizon - skyH - 2, w + pad * 2, skyH + 2);
    sctx.globalAlpha = 0.55;
    const fw2 = w * 0.9, x2 = (((-t * 4 * scale) % (w + fw2)) + w + fw2) % (w + fw2) - fw2;
    sctx.drawImage(c.fog, x2, horizon - skyH * 0.28, fw2, skyH * 0.36);
    sctx.fillStyle = th.beacon;
    for (const bc of beacons) {
      sctx.globalAlpha = 0.2 + 0.6 * Math.pow(Math.max(0, Math.sin(t * 1.2 + bc.ph)), 6);
      sctx.fillRect(bc.x + drift * 9 * scale - 1, bc.y + horizon - skyH - 3, 2, 2);
    }
    sctx.globalAlpha = 1;
  };

  const waveRadius = (u: number) => (1 - Math.pow(1 - u, 2.2)) * (Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 120);
  /** Draw for the base theme, then for the strike theme inside the spreading wave. */
  const withWave = (g: CanvasRenderingContext2D, draw: (id: ThemeId) => void, reset: () => void) => {
    const u = waveAt(t);
    if (u < 1) draw(baseTheme);
    if (u > 0) {
      g.save();
      if (u < 1) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.beginPath(); g.arc(cx, cy, waveRadius(u), 0, TAU); g.clip();
        reset();
      }
      draw(strikeTheme);
      g.restore();
    }
  };
  const themeAtPoint = (x: number, y: number): ThemeId => {
    const u = waveAt(t);
    if (u <= 0) return baseTheme;
    if (u >= 1) return strikeTheme;
    return Math.hypot(x - cx, y - cy) < waveRadius(u) ? strikeTheme : baseTheme;
  };

  const drawDust = (g: CanvasRenderingContext2D, layer: 0 | 1 | 2, dt: number, fade: number) => {
    g.globalCompositeOperation = 'lighter';
    for (const d of dust) {
      if (d.layer !== layer) continue;
      if (dt) {
        d.x += (d.vx + Math.sin(t * 0.5 + d.ph) * (2 + layer * 2)) * dt; d.y += d.vy * dt;
        if (d.y < -12) { d.y = horizon - 6; d.x = Math.random() * w; }
        if (d.x < -12) d.x = w + 10; else if (d.x > w + 12) d.x = -10;
      }
      const tw = 0.4 + 0.6 * Math.pow(Math.max(0, Math.sin(t * d.f + d.ph)), 2);
      g.globalAlpha = d.a * (layer === 2 ? 1 : tw) * fade;
      const s = d.s * scale;
      g.drawImage(glow(THEMES[themeAtPoint(d.x, d.y)].dust, layer === 0), d.x - s / 2, d.y - s / 2, s, s);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };

  // Fireworks, computed from time alone (so the still frame and the reflection are exact)
  const launchTime = (k: number, tf: number) => tf + (k < 5 ? [0, 0.6, 1.15, 1.85, 2.5][k] : 3.3 + (k - 5) * 2.1);
  const burstSpec = (k: number, palette: string[]) => {
    const narrow = w < R * 3.4;
    const side = k % 2 ? 1 : -1;
    const top = Math.max(30, h * 0.07), bottom = Math.max(top + 20, horizon - skyH * 1.3);
    let x: number, y: number;
    if (narrow) {
      x = w * (0.14 + 0.72 * hash(k * 3 + 1));
      y = top + hash(k * 3 + 2) * Math.max(10, cy - R * 0.45 - top);
    } else {
      const room = Math.max(30, w / 2 - R * 1.4 - w * 0.06);
      x = cx + side * (R * 1.4 + hash(k * 3 + 1) * room);
      y = top + hash(k * 3 + 2) * (bottom - top);
    }
    const ci = Math.floor(hash(k * 11 + 3) * palette.length);
    return {
      x: Math.max(w * 0.07, Math.min(w * 0.93, x)), y,
      size: (62 + hash(k * 7 + 5) * 60) * scale,
      outer: palette[ci], inner: palette[(ci + 1 + Math.floor(hash(k * 5) * (palette.length - 1))) % palette.length],
      sx: (hash(k * 13 + 9) - 0.5) * 40 * scale,
    };
  };
  const drawFireworks = (tf: number, palette: string[]) => {
    if (t < tf || !palette.length) return;
    const RISE = 0.85, LIFE = 2.8;
    const maxK = 5 + Math.max(0, Math.ceil((t - tf - 3.3) / 2.1)) + 1;
    const g = sctx;
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const nOuter = [60, 36, 24][quality], nInner = [26, 14, 10][quality];
    for (let k = 0; k <= maxK; k++) {
      const L = launchTime(k, tf);
      if (t < L || t > L + RISE + LIFE) continue;
      const b = burstSpec(k, palette);
      const rise = (t - L) / RISE;
      if (rise < 1) {
        const x0 = b.x + b.sx, y0 = horizon;
        const at = (q: number) => [x0 + (b.x - x0) * q + Math.sin(q * 6 + k) * 2, y0 + (b.y - y0) * q] as const;
        const [hx, hy] = at(easeOut(rise));
        // Rising trail: fading segments, and a few sparks dropping away
        g.lineWidth = 1.5 * scale;
        for (let s = 1; s <= 6; s++) {
          const [ax, ay] = at(easeOut(Math.max(0, rise - s * 0.035)));
          const [bx, by] = at(easeOut(Math.max(0, rise - (s - 1) * 0.035)));
          g.strokeStyle = `rgba(${b.outer},${0.55 * (1 - s / 7)})`;
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
        }
        for (let s = 0; s < 4; s++) {
          const q = Math.max(0, rise - 0.08 - s * 0.06);
          const [sx, sy] = at(easeOut(q));
          const ss = 4 * scale;
          g.globalAlpha = 0.5 * (1 - s / 4);
          g.drawImage(glow(b.outer), sx - ss / 2 + (hash(k + s) - 0.5) * 6, sy + (rise - q) * 30 * scale - ss / 2, ss, ss);
        }
        const hs = 12 * scale;
        g.globalAlpha = 0.95; g.drawImage(glow(b.outer, true), hx - hs / 2, hy - hs / 2, hs, hs);
        g.globalAlpha = 1;
        continue;
      }
      const tau = t - L - RISE;
      if (tau < 0.6) {
        const fr = b.size * (0.5 + tau * 1.2);
        g.globalAlpha = 0.16 * (1 - tau / 0.6); g.drawImage(glow(b.outer), b.x - fr, b.y - fr, fr * 2, fr * 2); g.globalAlpha = 1;
      }
      const shell = (n: number, rgb: string, sizeK: number, lifeK: number, seed: number) => {
        const life = 1 - tau / (LIFE * lifeK);
        if (life <= 0) return;
        const gv = b.size * 0.17;
        const pos = (tt: number, v: number, ang: number, drag: number) => {
          const d = v * (1 - Math.exp(-drag * tt));
          return [b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d + gv * tt * tt] as const;
        };
        const sprite = glow(rgb, true);
        const base = Math.pow(life, 1.4);
        // Tails shorten as the sparks slow and fall, so late sparks glitter instead of streaking
        const tail = 0.26 * Math.max(0.25, 1 - tau / 1.4);
        const heads: number[] = [];
        // One path for all faint tails and one for all bright heads: few draw calls on weak GPUs
        const tails = new Path2D(), lines = new Path2D();
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * TAU + (hash(k * 97 + i + seed) - 0.5) * 0.14;
          const v = b.size * sizeK * (0.42 + Math.sqrt(hash(k * 89 + i * 3 + seed)) * 0.7);
          const drag = 2.6 + hash(i + seed) * 0.8;
          const [x1, y1] = pos(tau, v, ang, drag);
          const [xm, ym] = pos(Math.max(0, tau - tail * 0.4), v, ang, drag);
          const [x0, y0] = pos(Math.max(0, tau - tail), v, ang, drag);
          tails.moveTo(x0, y0); tails.lineTo(xm, ym);
          lines.moveTo(xm, ym); lines.lineTo(x1, y1);
          heads.push(x1, y1, i);
        }
        g.lineWidth = 1.5 * scale;
        g.strokeStyle = `rgba(${rgb},${base * 0.22 * life})`; g.stroke(tails);
        g.strokeStyle = `rgba(${rgb},${base * 0.7})`; g.stroke(lines);
        // Glowing heads on every second (or third) spark, with a soft glitter as they fall
        const every = quality === 0 ? 2 : 3, s = 7 * scale;
        for (let j = 0; j < heads.length; j += 3 * every) {
          const i = heads[j + 2];
          let a = base;
          if (tau > 1.3) a *= 0.55 + 0.45 * Math.sin(tau * 22 + i * 1.7);
          if (a <= 0.02) continue;
          g.globalAlpha = a; g.drawImage(sprite, heads[j] - s / 2, heads[j + 1] - s / 2, s, s);
        }
        g.globalAlpha = 1;
      };
      shell(nOuter, b.outer, 1, 1, 0);
      shell(nInner, b.inner, 0.52, 0.7, 500);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };

  const drawWater = () => {
    const wh = h - horizon;
    if (wh <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    withWave(ctx, (id) => {
      const th = THEMES[id];
      const wg = ctx.createLinearGradient(0, horizon, 0, h);
      wg.addColorStop(0, th.water[0]); wg.addColorStop(0.35, th.water[1]); wg.addColorStop(1, th.water[2]);
      ctx.fillStyle = wg; ctx.fillRect(0, horizon, w, wh);
    }, () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0));
    // Reflection from a half-size copy of the sky, in rippling strips
    rctx.drawImage(sky, 0, 0, sky.width, Math.round(horizon * dpr), 0, 0, refl.width, refl.height);
    const squash = 0.82, step = [3, 4, 6][quality];
    for (let y = 0; y < wh; y += step) {
      const depth = y / wh;
      const srcY = horizon - (y + step) / squash;
      if (srcY < 0) break;
      const dx = Math.sin(y * 0.11 + t * 1.5) * (0.8 + depth * 5) + Math.sin(y * 0.29 - t * 2.2) * 0.9;
      ctx.globalAlpha = 0.45 * Math.pow(1 - depth, 0.9) + 0.04;
      ctx.drawImage(refl, 0, srcY / 2, refl.width, step / squash / 2, dx, horizon + y, w, step + 0.6);
    }
    ctx.globalAlpha = 1;
    // A path of light on the water under the watch
    const th = THEMES[themeAtPoint(cx, horizon + 10)];
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgb(${th.ringGlow})`;
    const lines = [16, 10, 6][quality];
    for (let i = 0; i < lines; i++) {
      const y = horizon + 6 + (i / lines) * Math.min(wh * 0.7, 160 * scale);
      const lw = R * (0.25 + 0.45 * (i / lines)) * (0.6 + 0.4 * Math.sin(t * 1.3 + i * 1.9));
      ctx.globalAlpha = 0.12 * (1 - i / lines) * (0.6 + 0.4 * Math.sin(t * 2.1 + i));
      ctx.fillRect(cx - lw / 2 + Math.sin(t + i) * 6, y, lw, 1.2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    const hl = ctx.createLinearGradient(0, horizon - 1, 0, horizon + 6);
    hl.addColorStop(0, `rgba(${th.glow},0.22)`); hl.addColorStop(1, `rgba(${th.glow},0)`);
    ctx.fillStyle = hl; ctx.fillRect(0, horizon - 1, w, 7);
  };

  const hand = (angle: number, len: number, tail: number, width: number, th: Theme, alpha: number) => {
    const g = ctx;
    const shape = () => { g.beginPath(); g.moveTo(0, tail); g.lineTo(-width / 2, 0); g.lineTo(0, -len); g.lineTo(width / 2, 0); g.closePath(); };
    g.save();
    g.translate(cx, cy); g.rotate(angle);
    // Soft shadow: two offset copies instead of a costly blur
    for (const [o, a] of [[R * 0.022, 0.18], [R * 0.012, 0.3]] as const) {
      g.save(); g.translate(o * 0.6, o); g.globalAlpha = a * alpha; g.fillStyle = '#000'; shape(); g.fill(); g.restore();
    }
    g.globalAlpha = alpha;
    // Polished two-facet blade
    g.beginPath(); g.moveTo(0, tail); g.lineTo(-width / 2, 0); g.lineTo(0, -len); g.closePath();
    g.fillStyle = th.marker[0]; g.fill();
    g.beginPath(); g.moveTo(0, tail); g.lineTo(width / 2, 0); g.lineTo(0, -len); g.closePath();
    const dg = g.createLinearGradient(0, 0, 0, -len);
    dg.addColorStop(0, th.marker[2]); dg.addColorStop(1, th.marker[1]);
    g.fillStyle = dg; g.fill();
    g.restore();
  };

  const drawYear = (cB: ThemeCache, cS: ThemeCache, alpha: number, te: number | null, mix: number) => {
    if (alpha <= 0) return;
    const y = cy + R * 0.4;
    const oldOut = te == null ? 0 : easeOut(span(t, te, te + 0.4));
    const newIn = te == null ? 0 : smooth(span(t, te + 0.95, te + 1.5));
    const total = cB.year.pw + cB.year.ow * (1 - newIn) + cS.year.nw * newIn;
    const x0 = cx - total / 2, xd = x0 + cB.year.pw;
    const blit = (cv: HTMLCanvasElement, x: number, a: number) => {
      if (a <= 0.005) return;
      ctx.globalAlpha = a;
      ctx.drawImage(cv, x - cB.year.pad, y - cB.year.hgt / 2, cv.width / dpr, cv.height / dpr);
    };
    blit(cB.year.prefix, x0, alpha * (1 - mix));
    if (mix) blit(cS.year.prefix, x0, alpha * mix);
    blit(cB.year.oldD, xd, alpha * (1 - oldOut));
    blit(cS.year.newD, xd, alpha * newIn);
    ctx.globalAlpha = 1;
    if (te == null) return;
    // The last digit dissolves into light that flows into the new digit
    const p1 = te + 1.6;
    if (t <= te || t >= p1) return;
    ctx.globalCompositeOperation = 'lighter';
    const sprite = glow(THEMES[strikeTheme].ringGlow, true);
    const s = Math.max(3, R * 0.03);
    for (let i = 0; i < morph.from.length; i++) {
      const [ax, ay] = morph.from[i], [bx, by] = morph.to[i];
      const delay = hash(i * 3 + 1) * 0.25;
      const u = smooth(span(t, te + 0.3 + delay, te + 1.15 + delay));
      const lift = Math.sin(u * Math.PI) * R * (0.08 + hash(i) * 0.1);
      const swirl = Math.sin(u * Math.PI) * (hash(i * 7) - 0.5) * R * 0.18;
      const a = span(t, te + 0.02, te + 0.3) * (1 - span(t, te + 1.15, p1)) * (0.55 + 0.45 * hash(i * 5));
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(sprite, xd + ax + (bx - ax) * u + swirl - s / 2, y + ay + (by - ay) * u - lift - s / 2, s, s);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  };

  const drawClock = () => {
    const ringP = easeInOut(span(t, 0.5, 1.9));
    if (ringP <= 0) return;
    const faceA = easeOut(span(t, 0.75, 1.7));
    const handsP = easeInOut(span(t, 1.35, 2.45));
    const handsA = span(t, 1.3, 1.65);
    const yearA = easeOut(span(t, 1.9, 2.8));
    const te = strikeAt == null ? null : strikeAt + SWEEP;
    const mix = te == null || baseTheme === strikeTheme ? 0 : easeOut(span(t, te, te + 0.6));
    const cB = themeCache(baseTheme), cS = themeCache(strikeTheme);
    const thNow = THEMES[mix > 0.5 ? strikeTheme : baseTheme];
    const S = R * 2.5;
    const c0 = celebAt();
    // The celebration: the watch softly dims and steps back, then returns
    const dim = c0 == null ? 0 : smooth(span(t, c0, c0 + 0.9)) * (1 - smooth(span(t, c0 + CELEB.glideStart, c0 + CELEB.glideStart + 1)));
    const push = (0.93 + 0.07 * easeOut(span(t, 0, 2.6))) * (1 - 0.07 * dim);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(push, push); ctx.translate(-cx, -cy);
    const blit = (cv: HTMLCanvasElement, a: number) => { if (a > 0.005) { ctx.globalAlpha = a; ctx.drawImage(cv, cx - S / 2, cy - S / 2, S, S); } };
    blit(cB.dial, faceA * (1 - mix)); if (mix) blit(cS.dial, faceA * mix);
    ctx.globalAlpha = 1;
    // The movement, through the aperture
    if (faceA > 0) {
      const ax = cx - R * 0.38;
      ctx.save();
      ctx.beginPath(); ctx.arc(ax, cy, R * 0.158, 0, TAU); ctx.clip();
      const gears = (mix > 0.5 ? cS : cB).gears;
      const spec: [number, number, number, number][] = [[-0.03, 0.03, 0.11, 1], [0.1, -0.07, 0.066, -0.11 / 0.066], [0.075, 0.1, 0.05, -0.11 / 0.05]];
      ctx.globalAlpha = faceA * 0.82;
      spec.forEach(([ox, oy, r, ratio], i) => {
        const gs = r * R * 2.3;
        ctx.save();
        ctx.translate(ax + ox * R, cy + oy * R); ctx.rotate(t * 0.22 * ratio + i);
        ctx.drawImage(gears[i], -gs / 2, -gs / 2, gs, gs);
        ctx.restore();
      });
      // Bridge plate across the movement, with two screws
      ctx.save();
      ctx.translate(ax, cy); ctx.rotate(-0.55);
      const bg = ctx.createLinearGradient(0, -R * 0.035, 0, R * 0.035);
      bg.addColorStop(0, thNow.marker[1]); bg.addColorStop(0.5, thNow.marker[2]); bg.addColorStop(1, thNow.metalDark);
      ctx.fillStyle = bg; ctx.fillRect(-R * 0.2, -R * 0.03, R * 0.4, R * 0.06);
      ctx.fillStyle = thNow.metalDark;
      for (const sx of [-0.11, 0.11]) { ctx.beginPath(); ctx.arc(sx * R, 0, R * 0.014, 0, TAU); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = thNow.jewel;
      ctx.beginPath(); ctx.arc(ax - R * 0.03, cy + R * 0.03, R * 0.016, 0, TAU); ctx.fill();
      const sh = ctx.createRadialGradient(ax, cy, R * 0.09, ax, cy, R * 0.16);
      sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.fillStyle = sh; ctx.fillRect(ax - R * 0.17, cy - R * 0.17, R * 0.34, R * 0.34);
      ctx.restore();
      ctx.globalAlpha = faceA;
      ctx.strokeStyle = metalFill(ctx, thNow.metal, ax, cy, R * 0.17); ctx.lineWidth = R * 0.016;
      ctx.beginPath(); ctx.arc(ax, cy, R * 0.165, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    drawYear(cB, cS, yearA, te, mix);

    // Ring, drawn in by light from twelve
    ctx.save();
    if (ringP < 1) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 1.3, -Math.PI / 2, -Math.PI / 2 + TAU * ringP); ctx.closePath(); ctx.clip(); }
    blit(cB.ring, 1 - mix); if (mix) blit(cS.ring, mix);
    ctx.restore();
    if (ringP < 1) {
      const a = -Math.PI / 2 + TAU * ringP, s = R * 0.5;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(ringP * Math.PI) * 0.85 + 0.15;
      ctx.drawImage(glow(THEMES[baseTheme].ringGlow, true), cx + Math.cos(a) * R * 0.94 - s / 2, cy + Math.sin(a) * R * 0.94 - s / 2, s, s);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }

    // Hands: sweep into place, then run; the seconds hand glides
    if (handsA > 0) {
      const Ssec = clockSeconds(t);
      const back = 1 - handsP;
      const hourA = ((11 * 3600 + Ssec) / 43200) * TAU - back * TAU * 0.3;
      const minA = ((Ssec % 3600) / 3600) * TAU - back * TAU * 0.85;
      const secA = ((((Ssec % 60) + 60) % 60) / 60) * TAU - back * TAU * 1.2;
      hand(hourA, R * 0.46, R * 0.07, R * 0.07, thNow, handsA);
      hand(minA, R * 0.68, R * 0.09, R * 0.05, thNow, handsA);
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(secA); ctx.globalAlpha = handsA; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = Math.max(1.2, R * 0.009);
      ctx.beginPath(); ctx.moveTo(R * 0.01, R * 0.212); ctx.lineTo(R * 0.01, -R * 0.75); ctx.stroke();
      ctx.strokeStyle = thNow.accent; ctx.lineWidth = Math.max(1, R * 0.007);
      ctx.beginPath(); ctx.moveTo(0, R * 0.2); ctx.lineTo(0, -R * 0.78); ctx.stroke();
      ctx.fillStyle = thNow.accent; ctx.beginPath(); ctx.arc(0, R * 0.15, R * 0.024, 0, TAU); ctx.fill();
      ctx.restore();
      const cap = ctx.createRadialGradient(cx - R * 0.012, cy - R * 0.015, 0, cx, cy, R * 0.05);
      cap.addColorStop(0, thNow.marker[0]); cap.addColorStop(1, thNow.marker[2]);
      ctx.globalAlpha = handsA;
      ctx.fillStyle = cap; ctx.beginPath(); ctx.arc(cx, cy, R * 0.042, 0, TAU); ctx.fill();
      ctx.fillStyle = thNow.accent; ctx.beginPath(); ctx.arc(cx, cy, R * 0.014, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Glass: a fixed soft sheen and one reflection gliding across
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.876, 0, TAU); ctx.clip();
    ctx.globalAlpha = faceA;
    const sh = ctx.createLinearGradient(cx - R, cy - R, cx + R * 0.3, cy + R * 0.3);
    sh.addColorStop(0, 'rgba(255,255,255,0.08)'); sh.addColorStop(0.42, 'rgba(255,255,255,0.015)'); sh.addColorStop(0.43, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    const gp = span(t, 2.7, 4.1);
    if (gp > 0 && gp < 1) {
      const p = -1.4 + easeInOut(gp) * 2.8;
      const gx = cx + p * R, gy = cy + p * R;
      const band = ctx.createLinearGradient(gx - R * 0.35, gy - R * 0.35, gx + R * 0.35, gy + R * 0.35);
      band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, `rgba(255,255,255,${0.16 * Math.sin(gp * Math.PI)})`); band.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = band; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    }
    ctx.restore();

    // The last stroke: a soft bloom of light at the watch
    if (te != null) {
      const f = span(t, te - 0.05, te + 1.1);
      if (f > 0 && f < 1) {
        const s = R * (2 + f * 2.2);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 * Math.sin(f * Math.PI);
        ctx.drawImage(glow(THEMES[strikeTheme].ringGlow), cx - s / 2, cy - s / 2, s, s);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
    }
    if (dim > 0.002) {
      const d = BALLOONS[strikeTheme === 'midnight' ? 'midnight' : 'newyear'].dim;
      const sh = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.4);
      sh.addColorStop(0, `rgba(${d},${0.55 * dim})`); sh.addColorStop(0.66, `rgba(${d},${0.5 * dim})`);
      sh.addColorStop(0.8, `rgba(${d},${0.25 * dim})`); sh.addColorStop(1, `rgba(${d},0)`);
      ctx.fillStyle = sh; ctx.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8);
    }
    ctx.restore();
  };

  // ---------- Balloons ----------
  const balloonH = () => {
    const mid = Math.min(h * 0.118, w * 0.17);
    return [mid * 0.56, mid, mid * 1.85];
  };
  const sprites = () => {
    if (!balloonSprites) {
      const pal = BALLOONS[strikeTheme === 'midnight' ? 'midnight' : 'newyear'];
      const hs = balloonH();
      // Back ones are rendered small and drawn larger (soft focus), the middle ones sharp, the front ones a little soft
      const res = [0.4, 1, 0.55].map((k) => k * dpr);
      balloonSprites = [0, 1, 2].map((layer) => pal.colours.map((col) => buildBalloon(hs[layer], res[layer], col, pal.rim)));
    }
    return balloonSprites;
  };
  const putBalloon = (g: CanvasRenderingContext2D, sp: BalloonSprite, x: number, y: number, rot: number, k: number, z = 1) => {
    const cs = Math.cos(rot) * k * z, sn = Math.sin(rot) * k * z;
    g.setTransform(cs, sn, -sn, cs, k * x, k * y);
    g.drawImage(sp.c, -sp.ax, -sp.ay, sp.w, sp.h);
  };
  /** The balloons of one depth rising past the greeting. They never stop or pop; they leave through the top. */
  const drawBalloons = (layer: 0 | 1 | 2, c0: number, dt: number) => {
    const sp = sprites()[layer];
    const H = balloonH()[layer];
    const pal = BALLOONS[strikeTheme === 'midnight' ? 'midnight' : 'newyear'];
    const limit = (w < 600 ? BALLOON_COUNT.phone : BALLOON_COUNT.desktop)[layer][quality];
    const L = H * [1.15, 1.35, 1.45][layer];
    const A = H * [0.2, 0.24, 0.13][layer];
    const strings = new Path2D();
    const todo: [BalloonSprite, number, number, number, number][] = [];
    // While the large text is up, balloons passing behind it soften so the words stay readable
    const textUp = smooth(span(t, c0 + CELEB.textIn, c0 + CELEB.textIn + 0.6)) * (1 - smooth(span(t, c0 + CELEB.glideStart, c0 + CELEB.glideEnd)));
    const band = (w < 600 ? 0.15 : 0.13) * h;
    for (const b of balloons) {
      if (b.layer !== layer) continue;
      // fewer balloons when frames drop: the extra ones fade out instead of vanishing
      b.vis += ((b.idx < limit ? 1 : 0) - b.vis) * Math.min(1, dt * 2.5);
      if (b.vis < 0.01) continue;
      const u = (t - c0 - b.launch) / b.dur;
      if (u <= 0 || u >= 1) continue;
      const p = 0.12 * u * u + 0.88 * u;
      const y = h + H + 6 - p * (h + H * 2 + L + 12);
      const wob = t * b.om + b.ph;
      const x = b.x * w + A * Math.sin(wob);
      const vx = A * b.om * Math.cos(wob);
      const rot = Math.max(-0.16, Math.min(0.16, -vx / (H * 5)));
      const bend = vx * 0.22 + Math.sin(t * 1.6 + b.ph) * H * 0.08;
      strings.moveTo(x, y);
      strings.quadraticCurveTo(x - bend, y + L * 0.5, x - bend * 0.25 + Math.sin(t * 1.1 + b.ph * 2) * H * 0.07, y + L);
      const behind = layer === 2 ? 0 : textUp * (1 - smooth(clamp01(Math.abs(y - H * 0.5 - h / 2) / (band + H * 0.5))));
      todo.push([sp[b.col], x, y, rot, b.vis * [0.72, 1, 0.94][layer] * (1 - 0.55 * behind)]);
    }
    if (!todo.length) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = `rgba(${pal.string},${[0.22, 0.42, 0.3][layer]})`;
    ctx.lineWidth = [0.6, 0.9, 1.3][layer];
    ctx.stroke(strings);
    for (const [s, x, y, rot, a] of todo) { ctx.globalAlpha = a; putBalloon(ctx, s, x, y, rot, dpr); }
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  /** Afterwards: now and then one small balloon rises from behind the skyline (never over the words below the horizon). */
  const drawAmbientBalloon = () => {
    const c0 = celebAt();
    if (c0 == null) return;
    const from = c0 + CELEB.ambientFrom;
    if (t < from) return;
    const k = Math.floor((t - from) / CELEB.ambientEvery);
    const H = balloonH()[0] * 0.85, L = H * 1.2;
    const sp = sprites()[0];
    const pal = BALLOONS[strikeTheme === 'midnight' ? 'midnight' : 'newyear'];
    sctx.save();
    for (const n of [k - 1, k]) {
      if (n < 0) continue;
      const u = (t - from - n * CELEB.ambientEvery) / CELEB.ambientLife;
      if (u <= 0 || u >= 1) continue;
      const x = (n % 2 ? 0.7 + hash(n * 13 + 5) * 0.22 : 0.08 + hash(n * 13 + 5) * 0.22) * w + Math.sin(t * 0.8 + n) * H * 0.3;
      const y = horizon + 4 - u * (horizon + L + 12);
      const a = smooth(span(u, 0, 0.12)) * 0.75;
      const m = sctx.getTransform();
      sctx.globalAlpha = a * 0.6;
      sctx.strokeStyle = `rgba(${pal.string},0.5)`; sctx.lineWidth = 0.6;
      sctx.beginPath(); sctx.moveTo(x, y); sctx.quadraticCurveTo(x + Math.sin(t * 1.3 + n) * H * 0.15, y + L * 0.5, x, y + L); sctx.stroke();
      sctx.globalAlpha = a;
      sctx.translate(x, y); sctx.rotate(Math.cos(t * 0.8 + n) * -0.06); sctx.scale(0.85, 0.85);
      sctx.drawImage(sp[(n + 1) % 4].c, -sp[0].ax, -sp[0].ay, sp[0].w, sp[0].h);
      sctx.setTransform(m);
    }
    sctx.restore();
  };

  const drawWaveFront = () => {
    const u = waveAt(t);
    if (u <= 0 || u >= 1) return;
    const r = waveRadius(u), th = THEMES[strikeTheme], a = 1 - u * 0.6;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gr = ctx.createRadialGradient(cx, cy, Math.max(0, r - 90 * scale), cx, cy, r + 14 * scale);
    gr.addColorStop(0, `rgba(${th.ringGlow},0)`); gr.addColorStop(0.78, `rgba(${th.ringGlow},${0.2 * a})`);
    gr.addColorStop(0.93, `rgba(${th.wave},${0.26 * a})`); gr.addColorStop(1, `rgba(${th.wave},0)`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  };

  const draw = (time: number, dt: number) => {
    t = time;
    frameNo++;
    const te = strikeAt == null ? null : strikeAt + SWEEP;
    // Aurora at 1/6 size, refreshed every other frame
    if (dt === 0 || frameNo % (quality === 0 ? 2 : 3) === 0) {
      if (THEMES[baseTheme].aurora && waveAt(t) < 1) renderAurora(baseTheme);
      if (THEMES[strikeTheme].aurora && strikeTheme !== baseTheme && waveAt(t) > 0) renderAurora(strikeTheme);
    }
    setWorld();
    withWave(sctx, drawWorld, setWorld);
    setWorld();
    drawDust(sctx, 0, dt, easeOut(span(t, 0.1, 1.4)));
    drawDust(sctx, 1, dt, easeOut(span(t, 0.3, 1.8)));
    if (te != null) drawFireworks(te + 0.5, THEMES[strikeTheme].fireworks);
    // Only the sky part is copied: the water below is painted opaque over the rest
    const hy = Math.min(canvas.height, Math.ceil(horizon * dpr) + 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sky, 0, 0, sky.width, hy, 0, 0, sky.width, hy);
    drawWater();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDust(ctx, 2, dt, easeOut(span(t, 0.8, 2.6)));
    drawWaveFront();
    const c0 = celebAt();
    const party = c0 != null && t > c0 && t < c0 + 9;
    if (party) drawBalloons(0, c0, dt);
    drawClock();
    if (party) { drawBalloons(1, c0, dt); drawBalloons(2, c0, dt); }
  };

  let raf = 0;
  let start = performance.now();
  let last = start;
  let slow = 0, sinceChange = 0;
  const frame = (now: number) => {
    const real = (now - last) / 1000;
    last = now;
    draw((now - start) / 1000, Math.min(0.05, real));
    // Automatic detail: frames slower than ~40 fps for a while step quality down (re-renders the cached layers once)
    sinceChange++;
    if (t > 1.2 && quality < 2) {
      slow = real > 0.025 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40 && sinceChange > 90) { quality++; slow = 0; sinceChange = 0; layout(); }
    }
    raf = requestAnimationFrame(frame);
  };
  layout();
  const stillTime = () => (strikeAt == null ? ADVANCE_FINAL : strikeAt + AFTER_STRIKE_FINAL);
  if (reduced && strikeAt != null) strikeAt = ADVANCE_FINAL;
  const onResize = () => { layout(); if (reduced) draw(stillTime(), 0); };
  window.addEventListener('resize', onResize);
  let lastBox = '';
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    const r = slot.getBoundingClientRect();
    const box = [r.left, r.top, r.width, r.height].map(Math.round).join();
    if (box !== lastBox) { lastBox = box; onResize(); }
  });
  observer?.observe(slot);
  // The year digits use the serif: re-render the cached glyphs once the font is in.
  let alive = true;
  document.fonts?.ready.then(() => { if (alive) onResize(); }).catch(() => undefined);
  if (reduced) draw(stillTime(), 0);
  else { start = performance.now(); last = start; raf = requestAnimationFrame(frame); }

  return {
    /** Midnight while open: the hands reach twelve and the year turns. Returns seconds until twelve. */
    strike() {
      if (reduced) { if (strikeAt == null) { strikeAt = ADVANCE_FINAL; draw(stillTime(), 0); } return 0; }
      if (strikeAt == null) strikeAt = Math.max(t, 2.6);
      // Safe to call again (StrictMode re-runs effects): always the time left until twelve.
      return Math.max(0, strikeAt + SWEEP - t);
    },
    /** When the celebration starts (performance.now() ms), or null when there is none. */
    celebration() {
      const c = celebAt();
      return c == null ? null : start + c * 1000;
    },
    stop() {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      dust = [];
      for (const k of Object.keys(caches) as ThemeId[]) delete caches[k];
    },
  };
}

/**
 * The greeting, letter by letter; words stay together so a line only breaks between words.
 * With `late`, the title words are taken over from the large centre text and only the comma and the name reveal.
 */
function Letters({ title, name, delay, late = false }: { title: string; name: string; delay: number; late?: boolean }) {
  const words = title.split(' ').map((word) => ({ word, italic: false }));
  if (name) { words[words.length - 1].word += ','; words.push({ word: name, italic: true }); }
  const total = words.reduce((n, x) => n + x.word.length, 0);
  const lateTotal = name ? name.length + 1 : 0;
  let i = 0, j = 0;
  return (
    <>
      {words.map(({ word, italic }, wi) => (
        <React.Fragment key={wi}>
          {wi > 0 && ' '}
          <span className={`ny-word${italic ? ' ny-name' : ''}`} aria-hidden="true">
            {[...word].map((ch, ci) => {
              const n = i++;
              const isLate = late && (italic || (ch === ',' && ci === word.length - 1 && wi === words.length - 2));
              const style = (isLate
                ? { '--d': `${(0.1 + j * 0.05).toFixed(3)}s`, '--s': `${(0.1 + lateTotal * 0.05 + 0.3 + j++ * 0.03).toFixed(3)}s` }
                : { '--d': `${(delay + n * 0.036).toFixed(3)}s`, '--s': `${(delay + total * 0.036 + 0.45 + n * 0.024).toFixed(3)}s` }) as React.CSSProperties;
              return <span key={ci} className={`ny-l${isLate ? ' ny-late' : ''}`} style={style}>{ch}</span>;
            })}
          </span>
        </React.Fragment>
      ))}
    </>
  );
}

/** The large "Happy New Year" written in light at the centre; its words later glide into the greeting. */
function BigWords({ title, delay }: { title: string; delay: number }) {
  const words = title.split(' ');
  const total = title.replace(/ /g, '').length;
  let n = 0;
  return (
    <>
      {words.map((word, wi) => (
        <React.Fragment key={wi}>
          {wi > 0 && ' '}
          {wi === 2 && <br className="ny-big-br" />}
          <span className="ny-bw">
            {[...word].map((ch, ci) => {
              const k = n++;
              const style = { '--d': `${(delay + k * 0.05).toFixed(3)}s`, '--s': `${(delay + total * 0.05 + 0.3 + k * 0.032).toFixed(3)}s` } as React.CSSProperties;
              return <span key={ci} className="ny-l" style={style}>{ch}</span>;
            })}
          </span>
        </React.Fragment>
      ))}
    </>
  );
}

type WordPose = { x: number; y: number; f: number };
/**
 * Moves each large word toward the matching word of the final greeting (p 0..1), reading fresh boxes every frame.
 * `follow` < 1 eases the shown pose toward the new one (after a resize), so nothing jumps. Returns how far off it still is.
 */
function glideWords(big: HTMLElement, h1: HTMLElement | null, p: number, poses: WordPose[], follow: number) {
  const inner = big.firstElementChild as HTMLElement | null;
  if (!inner || !h1) return 0;
  const targets = h1.querySelectorAll<HTMLElement>('.ny-word');
  const box = inner.getBoundingClientRect();
  const fb = parseFloat(getComputedStyle(inner).fontSize) || 100;
  const fh = parseFloat(getComputedStyle(h1).fontSize) || 40;
  let off = 0;
  inner.querySelectorAll<HTMLElement>('.ny-bw').forEach((el, i) => {
    const tg = targets[i];
    if (!tg) return;
    const r = tg.getBoundingClientRect();
    const bx = box.left + el.offsetLeft, by = box.top + el.offsetTop;
    const want = { x: bx + (r.left - bx) * p, y: by + (r.top - by) * p, f: fb + (fh - fb) * p };
    const pose = poses[i] ?? want;
    pose.x += (want.x - pose.x) * follow; pose.y += (want.y - pose.y) * follow; pose.f += (want.f - pose.f) * follow;
    poses[i] = pose;
    off = Math.max(off, Math.abs(want.x - pose.x), Math.abs(want.y - pose.y), Math.abs(want.f - pose.f));
    const tx = pose.x - bx, ty = pose.y - by, sc = pose.f / fb;
    el.style.transform = Math.abs(tx) < 0.01 && Math.abs(ty) < 0.01 && Math.abs(sc - 1) < 0.0001 ? '' : `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${sc.toFixed(4)})`;
  });
  return off;
}

const NewYearScene: React.FC<NewYearSceneProps> = ({ name, company, phase, year, onClose, onFail, onReady }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sceneRef = useRef<ReturnType<typeof startScene> | null>(null);
  const [reduced] = useState(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  });
  const [initial] = useState(phase);
  // The phase the words show: after a live midnight it changes when the hands reach twelve.
  const [shown, setShown] = useState<'advance' | 'new-year'>(phase === 'advance' ? 'advance' : 'new-year');
  const [swapped, setSwapped] = useState(false);
  const readyAt = initial === 'new-year' ? 5.7 : 5.0;
  const [ready, setReady] = useState(reduced);
  const [leaving, setLeaving] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const closing = useRef(false);
  const [armedAt] = useState(() => performance.now() + INPUT_GUARD_MS);
  // Celebration (ruby and midnight): 0 none, 1 large centre text and balloons, 2 handed over to the greeting
  const [stage, setStage] = useState<0 | 1 | 2>(() => (!reduced && phase !== 'advance' ? 1 : 0));
  // 1 January: the scene opens in the advance colours and turns violet when the hands reach twelve
  const [violet, setViolet] = useState(phase === 'midnight' && reduced);
  useEffect(() => {
    if (initial !== 'midnight' || violet) return;
    const timer = window.setTimeout(() => setViolet(true), (STRIKE_AT + SWEEP) * 1000 + 100);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [celeb, setCeleb] = useState<{ at: number; d: number } | null>(null);
  const [fadeOld, setFadeOld] = useState(false);
  const [handReady, setHandReady] = useState(false);
  const bigRef = useRef<HTMLDivElement>(null);

  const close = () => {
    if (closing.current || performance.now() < armedAt) return;
    closing.current = true;
    setLeaving(true);
    setTimeout(onClose, reduced ? 150 : 700);
  };

  useEffect(() => {
    try {
      sceneRef.current = startScene(canvasRef.current!, slotRef.current!, reduced, initial, year);
    } catch {
      (onFail || onClose)();
      return;
    }
    onReady?.();
    const at = sceneRef.current.celebration();
    if (at != null) setCeleb({ at, d: (at - performance.now()) / 1000 });
    return () => { sceneRef.current?.stop(); sceneRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  // Midnight while open
  useEffect(() => {
    if (phase === 'advance' || shown === 'new-year') return;
    const wait = sceneRef.current?.strike() ?? 0;
    const at = sceneRef.current?.celebration() ?? null;
    const timers: number[] = [];
    if (at != null) {
      setCeleb({ at, d: (at - performance.now()) / 1000 });
      // the advance greeting fades before twelve, so there are never two greetings
      timers.push(window.setTimeout(() => setFadeOld(true), Math.max(0, wait - 0.6) * 1000));
    }
    timers.push(window.setTimeout(() => {
      setShown('new-year'); setSwapped(true);
      if (at != null) { setStage(1); setFadeOld(false); }
    }, wait * 1000 + 100));
    return () => timers.forEach(clearTimeout);
  }, [phase, shown]);

  useEffect(() => {
    const html = document.documentElement, body = document.body;
    const scrollX = window.scrollX, scrollY = window.scrollY;
    const gutter = Math.max(0, window.innerWidth - html.clientWidth);
    const prevPad = body.style.paddingRight;
    if (gutter) body.style.paddingRight = `${(parseFloat(getComputedStyle(body).paddingRight) || 0) + gutter}px`;
    html.classList.add('ny-scroll-lock');
    rootRef.current?.focus({ preventScroll: true });
    const timer = reduced ? 0 : window.setTimeout(() => setReady(true), readyAt * 1000);
    return () => {
      html.classList.remove('ny-scroll-lock');
      body.style.paddingRight = prevPad;
      window.scrollTo(scrollX, scrollY);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  // The large text: a halo behind it, then its words glide into the greeting and the greeting takes over
  useEffect(() => {
    if (!celeb || stage !== 1) return;
    let raf = 0, resizedAt = -1e9;
    const poses: WordPose[] = [];
    const onResize = () => { resizedAt = performance.now(); };
    window.addEventListener('resize', onResize);
    const tick = () => {
      const now = performance.now();
      const s = (now - celeb.at) / 1000;
      const big = bigRef.current;
      // after a resize the words ease into their new place for a moment instead of snapping
      const follow = now - resizedAt < 600 ? 0.2 : 1;
      let off = 0;
      if (big) {
        big.style.setProperty('--halo', (smooth(span(s, 0.1, 0.9)) * (1 - smooth(span(s, CELEB.glideStart, CELEB.glideEnd - 0.2)))).toFixed(3));
        off = glideWords(big, titleRef.current, easeInOut(span(s, CELEB.glideStart, CELEB.glideEnd)), poses, follow);
      }
      // hand over once the glide is done and the words sit exactly on the greeting (at most 0.5s extra after a resize)
      if (s >= CELEB.glideEnd && (off < 0.5 || s > CELEB.glideEnd + 0.5)) { setStage(2); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, [celeb, stage]);

  useEffect(() => {
    if (stage !== 2) return;
    const timer = window.setTimeout(() => setHandReady(true), 1100);
    return () => clearTimeout(timer);
  }, [stage]);

  // The large text: one line from 600px up, shrunk if needed; two lines on phones
  useLayoutEffect(() => {
    const el = bigRef.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      const base = parseFloat(getComputedStyle(el).fontSize) || 100;
      const avail = window.innerWidth * 0.92;
      if (el.scrollWidth > avail) el.style.fontSize = `${(base * avail) / el.scrollWidth * 0.985}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) fit(); });
    return () => { alive = false; window.removeEventListener('resize', fit); };
  }, [celeb, stage]);

  const isReady = stage === 0 ? ready : stage === 2 && handReady;
  useEffect(() => { if (isReady) continueRef.current?.focus({ preventScroll: true }); }, [isReady]);

  // One line on tablet and desktop: shrink the greeting until it fits. Under 600px the name may take a second line.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      el.style.whiteSpace = 'nowrap';
      const base = parseFloat(getComputedStyle(el).fontSize) || 40;
      const avail = el.parentElement?.clientWidth || window.innerWidth;
      let size = el.scrollWidth > avail ? (base * avail) / el.scrollWidth * 0.985 : base;
      if (window.innerWidth < 600 && size < 28) {
        el.style.whiteSpace = 'normal';
        el.style.fontSize = `${base}px`;
        size = el.scrollWidth > avail ? (base * avail) / el.scrollWidth * 0.985 : base;
      }
      el.style.fontSize = `${size}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) fit(); });
    return () => { alive = false; window.removeEventListener('resize', fit); };
  }, [name, shown]);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return; }
      if (e.key === 'Escape' && !e.repeat) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const late = initial === 'new-year';
  const at = (s: number) => (swapped ? 0 : s + (late ? 0.7 : 0));
  const copy = COPY[shown];
  const theme: ThemeId = initial === 'new-year' ? 'newyear' : initial === 'midnight' ? (violet ? 'midnight' : 'advance') : shown === 'new-year' ? 'midnight' : 'advance';
  const fullTitle = `${copy.title}${name ? `, ${name}` : ''}`;
  return (
    <div ref={rootRef} tabIndex={-1} data-theme={theme} className={`ny-root${reduced ? ' ny-still' : ''}${leaving ? ' ny-leaving' : ''}`}
      role="dialog" aria-modal="true" aria-labelledby="ny-title" aria-describedby="ny-message">
      <canvas ref={canvasRef} className="ny-canvas" aria-hidden="true" />
      <div className="ny-shade" aria-hidden="true" />
      {company && (company.name || (company.logo && logoOk)) && (
        <div className="ny-brand ny-in" style={{ animationDelay: '0.5s' }}>
          {company.logo && logoOk && <span className="ny-logo"><img src={company.logo} alt="" onError={() => setLogoOk(false)} /></span>}
          {company.name && <span>{company.name}</span>}
        </div>
      )}
      <button type="button" className="ny-skip" onClick={close}>Skip</button>
      <div className="ny-stage">
        <div ref={slotRef} className="ny-clock-slot" aria-hidden="true" />
        <section className={`ny-copy${fadeOld ? ' ny-fade-old' : ''}`} aria-live="polite">
          <h1 key={`t-${shown}`} ref={titleRef} id="ny-title" className={`ny-title${stage === 1 ? ' ny-hold' : stage === 2 ? ' ny-handed' : ''}`} aria-label={fullTitle}>
            <Letters title={copy.title} name={name} delay={at(3.9)} late={stage > 0} />
          </h1>
          <p key={`m-${shown}`} id="ny-message" className={`ny-message ${stage === 1 ? 'ny-wait' : 'ny-in'}`}
            style={{ animationDelay: `${stage === 2 ? 0.55 : at(4.5)}s` }}>{copy.message(year)}</p>
          <span key={`c-${stage}`} className={`ny-continue-wrap ${stage === 1 ? 'ny-wait' : 'ny-in'}${isReady ? ' is-ready' : ''}`}
            style={{ animationDelay: `${stage === 2 ? 0.85 : 4.8 + (late ? 0.7 : 0)}s` }}>
            <button ref={continueRef} type="button" className="ny-continue" onClick={close} tabIndex={isReady ? 0 : -1}>
              Continue <ArrowRight size={18} strokeWidth={2.4} />
            </button>
          </span>
        </section>
      </div>
      {celeb && stage < 2 && (
        <div ref={bigRef} className="ny-big" aria-hidden="true">
          <div className="ny-big-text"><BigWords title={COPY['new-year'].title} delay={celeb.d + CELEB.textIn} /></div>
        </div>
      )}
    </div>
  );
};

export default NewYearScene;
