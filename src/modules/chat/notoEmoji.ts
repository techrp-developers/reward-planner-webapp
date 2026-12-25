// src/modules/chat/notoEmoji.ts
// Noto Color Emoji for the chat page, from Google Fonts (the service the app already
// loads its text fonts from). Google serves Chrome/Firefox a vector COLRv1 build split by
// unicode-range, so only the subsets actually on screen download.
//
// The chat switches to Noto only after this browser has proved it can draw it: some
// builds of the font use a colour format a browser may not render, which would show
// blank glyphs. Until then (or if it fails) the system emoji font stays in use.
import { useEffect, useState } from 'react';

export const NOTO_EMOJI_CSS = 'https://fonts.googleapis.com/css2?family=Noto+Color+Emoji&display=swap';

let stylesheet: Promise<boolean> | null = null;

/** Adds the Noto stylesheet once (non-blocking). Resolves false if it fails to load. */
export function ensureNotoEmojiStylesheet(): Promise<boolean> {
  if (stylesheet) return stylesheet;
  if (typeof document === 'undefined') return Promise.resolve(false);
  stylesheet = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLLinkElement>(`link[href="${NOTO_EMOJI_CSS}"]`);
    if (existing?.sheet) return resolve(true);
    const link = existing ?? document.createElement('link');
    link.addEventListener('load', () => resolve(true), { once: true });
    link.addEventListener('error', () => resolve(false), { once: true });
    if (!existing) {
      link.rel = 'stylesheet';
      link.href = NOTO_EMOJI_CSS;
      document.head.appendChild(link);
    }
  });
  return stylesheet;
}

// Draw one emoji with Noto alone and look for coloured pixels.
function drawsInColour(): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.font = '32px "Noto Color Emoji"';
  ctx.textBaseline = 'top';
  ctx.fillText('\u{1F600}', 2, 2);
  const { data } = ctx.getImageData(0, 0, 40, 40);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a > 128 && Math.max(r, g, b) - Math.min(r, g, b) > 60) return true;
  }
  return false;
}

let support: Promise<boolean> | null = null;

/** True once Noto Color Emoji has loaded and this browser renders it in colour. */
export function detectNotoEmoji(): Promise<boolean> {
  if (support) return support;
  support = (async () => {
    if (!(await ensureNotoEmojiStylesheet()) || !document.fonts?.load) return false;
    const faces = await document.fonts.load('32px "Noto Color Emoji"', '\u{1F600}');
    return faces.length > 0 && drawsInColour();
  })().catch(() => false);
  return support;
}

/** Starts loading on mount; true when the chat may switch its emoji to Noto. */
export function useNotoEmoji(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    detectNotoEmoji().then((ok) => { if (alive) setReady(ok); });
    return () => { alive = false; };
  }, []);
  return ready;
}
