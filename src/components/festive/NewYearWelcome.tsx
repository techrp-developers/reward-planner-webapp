// src/components/festive/NewYearWelcome.tsx
// New Year greeting after sign-in, with the same trigger rules as ChristmasWelcome: signed in, session loaded,
// terms accepted; shown after every sign-in during the phases below, once per sign-in, user and phase, so a
// reload, page change, new tab or token refresh does not bring it back. Once open it stays until Skip, Escape
// or Continue. Three phases by India time: advance (30-31 Dec), midnight (1 Jan, violet), new-year (2 Jan, ruby).
// An open "advance" greeting turns violet at midnight. A sign-in that saw 1 January's greeting skips 2 January's.
// This file is only the gate: the scene is lazy-loaded (fetched early, on the login screen).
import React, { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { IMAGE_BASE_URL } from '../../api/endpoints';
import type { NewYearPhase } from './NewYearScene';

/** The only place the dates live. Each phase runs from `start` (inclusive) to `end` (exclusive), India time. */
export const NEW_YEAR_WELCOME = {
  timeZone: 'Asia/Kolkata',
  year: 2027,
  phases: [
    { id: 'advance', start: '2026-12-30T00:00:00+05:30', end: '2027-01-01T00:00:00+05:30' },
    { id: 'midnight', start: '2027-01-01T00:00:00+05:30', end: '2027-01-02T00:00:00+05:30' },
    { id: 'new-year', start: '2027-01-02T00:00:00+05:30', end: '2027-01-03T00:00:00+05:30' },
  ],
} as const satisfies { timeZone: string; year: number; phases: readonly { id: NewYearPhase; start: string; end: string }[] };

const PHASES = NEW_YEAR_WELCOME.phases.map((p) => ({ id: p.id as NewYearPhase, start: Date.parse(p.start), end: Date.parse(p.end) }));
const phaseAt = (ms: number): NewYearPhase | null => PHASES.find((p) => ms >= p.start && ms < p.end)?.id ?? null;
/** The next moment the phase can change (a start or an end still ahead), or null when the season is over. */
const nextBoundary = (ms: number) => {
  const ahead = PHASES.flatMap((p) => [p.start, p.end]).filter((t) => t > ms);
  return ahead.length ? Math.min(...ahead) : null;
};

let scenePromise: Promise<typeof import('./NewYearScene')> | null = null;
const loadScene = () => {
  if (!scenePromise) scenePromise = import('./NewYearScene').catch((error) => { scenePromise = null; throw error; });
  return scenePromise;
};
const NewYearScene = lazy(loadScene);

/** Fetches the scene code and warms its serif font. Never waited on. */
export const preloadNewYearWelcome = () => {
  void loadScene().catch(() => undefined);
  try {
    void document.fonts?.load('600 40px "Cormorant Garamond"').catch(() => undefined);
    void document.fonts?.load('italic 600 40px "Cormorant Garamond"').catch(() => undefined);
  } catch { /* no font loading API */ }
};

const readLocal = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeLocal = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

const SEEN_PREFIX = 'rp_newyear_welcome:';
/** authStorage's per-sign-in id: kept across reloads, token refreshes and new tabs; new on every sign-in. */
const SIGN_IN_ID_KEY = 'rp_auth_session_id';
const readSignInId = () => { try { return sessionStorage.getItem(SIGN_IN_ID_KEY) || ''; } catch { return ''; } };
const clearSeen = () => {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(SEEN_PREFIX)) localStorage.removeItem(key);
    }
  } catch { /* storage blocked */ }
};

type Preview = { phase: NewYearPhase; midnight: boolean; name: string | null };
/**
 * Dev only, ignoring dates and "seen" (optionally &name=Asha): ?ny-preview=advance | jan1 (violet) | new-year (ruby),
 * or midnight (an advance greeting left open as twelve strikes).
 */
const previewParams = (): Preview | null => {
  if (!import.meta.env.DEV) return null;
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('ny-preview')) return null;
    const v = params.get('ny-preview');
    return { phase: v === 'new-year' ? 'new-year' : v === 'jan1' ? 'midnight' : 'advance', midnight: v === 'midnight', name: params.get('name') };
  } catch { return null; }
};
/** How long after opening the midnight preview strikes twelve. */
const PREVIEW_MIDNIGHT_MS = 4200;

const tokenUserId = (token: string | null): string | number | undefined => {
  if (!token) return undefined;
  try {
    const part = token.split('.')[1];
    if (!part) return undefined;
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')));
    return payload?.user_id ?? payload?.userId ?? payload?.id ?? undefined;
  } catch { return undefined; }
};

const SCENE_LOAD_LIMIT_MS = 8000;
const SCENE_FADE_IN_MS = 650;
const coverStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none',
  background: 'linear-gradient(180deg, #050817 0%, #0b1030 45%, #1d0f30 100%)',
};

const cleanFirstName = (raw: unknown) => {
  const name = String(raw || '').trim().split(/\s+/)[0] || '';
  return /^[\p{L}][\p{L}'-]*$/u.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : '';
};

class SceneBoundary extends Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** The current phase by the clock, updated exactly at each boundary (and re-checked every minute, e.g. after sleep). */
function useLivePhase() {
  const [phase, setPhase] = useState(() => phaseAt(Date.now()));
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const now = Date.now();
      setPhase(phaseAt(now));
      const next = nextBoundary(now);
      if (next == null) return;
      timer = window.setTimeout(tick, Math.max(250, Math.min(60000, next - now + 50)));
    };
    tick();
    return () => clearTimeout(timer);
  }, []);
  return phase;
}

export const NewYearWelcome: React.FC<{ previewOnly?: boolean }> = ({ previewOnly = false }) => {
  const { token, user, loading, termsAccepted } = useAuth() as { token: string | null; user: any; loading: boolean; termsAccepted: boolean };
  const [preview] = useState(previewParams);
  const [previewPhase, setPreviewPhase] = useState<NewYearPhase | null>(preview?.phase ?? null);
  const livePhase = useLivePhase();
  const phase = preview ? previewPhase : livePhase;
  const [closed, setClosed] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const [ready, setReady] = useState(false);
  const [coverOff, setCoverOff] = useState(false);

  const userId = user?.user_id ?? user?.id ?? user?.employee_id ?? tokenUserId(token);
  const signInId = token ? readSignInId() : '';
  const keyFor = (p: NewYearPhase | null) => (userId != null && p ? `${SEEN_PREFIX}${userId}:${p}:${signInId || 'session'}` : null);
  const seenKey = keyFor(phase);
  // 2 January: a sign-in that already saw 1 January's greeting (or one that turned violet while open) skips it
  const sawJan1 = phase === 'new-year' && Boolean(keyFor('midnight') && readLocal(keyFor('midnight')!));
  const eligible = !preview && !previewOnly && Boolean(token && !loading && termsAccepted && phase && seenKey && !readLocal(seenKey) && !sawJan1);

  // One run per sign-in, latched in the render the dashboard first appears; later changes never restart or close it.
  const runTag = token ? signInId || 'session' : '';
  const [run, setRun] = useState<{ tag: string } | null>(null);
  // The phase it opened in and the phase it closes in are both marked seen (they differ if midnight passed while open).
  const [openedIn, setOpenedIn] = useState<NewYearPhase | null>(null);
  if (!preview && runTag && run?.tag !== runTag && eligible) {
    setRun({ tag: runTag });
    setClosed(false); setGaveUp(false); setReady(false); setCoverOff(false); setOpenedIn(phase);
  } else if (!preview && !runTag && run) {
    setRun(null);
  }
  const open = !closed && !gaveUp && (preview ? Boolean(previewPhase) : Boolean(run));

  if (preview && open && !openedIn && phase) setOpenedIn(phase);
  const openedKey = keyFor(openedIn);
  const close = useCallback(() => {
    if (!preview) {
      if (openedKey) writeLocal(openedKey, '1');
      if (seenKey) writeLocal(seenKey, '1');
    }
    setClosed(true);
  }, [preview, openedKey, seenKey]);
  const giveUp = useCallback(() => setGaveUp(true), []);
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => { if (livePhase || preview) preloadNewYearWelcome(); }, [livePhase, preview]);
  useEffect(() => { if (!token && !loading) clearSeen(); }, [token, loading]);

  // Dev preview of the midnight change: opens in the advance phase, then strikes twelve.
  useEffect(() => {
    if (!preview?.midnight) return;
    const timer = window.setTimeout(() => setPreviewPhase('midnight'), PREVIEW_MIDNIGHT_MS);
    return () => clearTimeout(timer);
  }, [preview]);

  useEffect(() => {
    if (!open || ready) return;
    const timer = window.setTimeout(giveUp, SCENE_LOAD_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [open, ready, giveUp]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => setCoverOff(true), SCENE_FADE_IN_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  const name = cleanFirstName(preview?.name ?? (user?.first_name || user?.name));
  const company = useMemo(() => {
    const companyName = String(user?.company?.name || user?.company_name || (typeof user?.company === 'string' ? user.company : '') || user?.employeeInfo?.company || user?.employer?.name || '').trim();
    const raw = user?.company?.logo || user?.company?.logo_url || user?.company_logo || user?.companyLogo || user?.employeeInfo?.company_logo || user?.employer?.logo;
    let logo: string | null = null;
    if (typeof raw === 'string' && raw.trim()) {
      const clean = raw.trim();
      logo = /^https?:\/\//i.test(clean) ? clean : `${IMAGE_BASE_URL}/${encodeURI(clean.replace(/^\/+/, ''))}`;
    }
    return companyName || logo ? { name: companyName, logo } : null;
  }, [user]);

  // After the season (phase null) an open greeting keeps its last phase until it is closed.
  const shownPhase: NewYearPhase = phase ?? openedIn ?? 'new-year';
  if (!open) return null;
  return (
    <>
      {!coverOff && <div className="ny-cover" style={coverStyle} aria-hidden="true" />}
      <SceneBoundary onFail={giveUp}>
        <Suspense fallback={null}>
          <NewYearScene name={name} company={company} phase={shownPhase} year={NEW_YEAR_WELCOME.year}
            onClose={close} onFail={giveUp} onReady={onReady} />
        </Suspense>
      </SceneBoundary>
    </>
  );
};

export default NewYearWelcome;
