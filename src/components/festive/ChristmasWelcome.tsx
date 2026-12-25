// src/components/festive/ChristmasWelcome.tsx
// Christmas greeting after sign-in. Same trigger as DiwaliWelcome (signed in, session loaded, terms
// accepted), shown after every sign-in on the dates below: once per sign-in, user and India-time day, so
// a reload, page change, new tab or token refresh does not bring it back. Once open it stays until Skip,
// Escape or Continue. This file is only the gate: the scene is lazy-loaded (fetched early, on the login
// screen) and only a scene that really fails to load lets the dashboard open without it.
import React, { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { IMAGE_BASE_URL } from '../../api/endpoints';

/** The only place the dates live: month-day in India time, every year. */
export const CHRISTMAS_WELCOME = {
  days: ['12-25', '12-26'],
  timeZone: 'Asia/Kolkata',
} as const;

// One shared download: started on the login screen so the scene is ready by the time login finishes.
let scenePromise: Promise<typeof import('./ChristmasScene')> | null = null;
const loadScene = () => {
  if (!scenePromise) scenePromise = import('./ChristmasScene').catch((error) => { scenePromise = null; throw error; });
  return scenePromise;
};
const ChristmasScene = lazy(loadScene);

/** Fetches the scene code and warms its serif font. Never waited on: the font swaps in when it arrives. */
export const preloadChristmasWelcome = () => {
  void loadScene().catch(() => undefined);
  try {
    void document.fonts?.load('600 40px "Cormorant Garamond"').catch(() => undefined);
    void document.fonts?.load('italic 600 40px "Cormorant Garamond"').catch(() => undefined);
  } catch { /* no font loading API: the CSS loads it anyway */ }
};

const indiaDay = () => {
  try {
    // en-CA formats as YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone: CHRISTMAS_WELCOME.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return '';
  }
};

const readLocal = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const writeLocal = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* storage blocked: it just closes for this page view */ }
};

const SEEN_PREFIX = 'rp_xmas_welcome:';
/** The id authStorage gives each sign-in (password, OTP, SSO). It survives reloads and token refreshes and is
 * copied to new tabs, but every new sign-in gets a new one, so the welcome comes back after each login. */
const SIGN_IN_ID_KEY = 'rp_auth_session_id';
const readSignInId = () => {
  try { return sessionStorage.getItem(SIGN_IN_ID_KEY) || ''; } catch { return ''; }
};
/** Signed out (login screen shown): forget every "seen" flag, so the next login shows the welcome again. */
const clearSeen = () => {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(SEEN_PREFIX)) localStorage.removeItem(key);
    }
  } catch { /* storage blocked: nothing was saved either */ }
};

/** Dev only: ?xmas-preview (optionally &name=Asha) shows the scene now, signed in or not, ignoring date and "seen". */
const previewParams = () => {
  if (!import.meta.env.DEV) return null;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has('xmas-preview') ? params : null;
  } catch {
    return null;
  }
};

/** The signed-in user's id from the access token itself, so the gate does not wait for /auth/user-info. */
const tokenUserId = (token: string | null): string | number | undefined => {
  if (!token) return undefined;
  try {
    const part = token.split('.')[1];
    if (!part) return undefined;
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')));
    return payload?.user_id ?? payload?.userId ?? payload?.id ?? undefined;
  } catch {
    return undefined;
  }
};

/** How long the dark cover may hold the dashboard back while the scene loads. Once it is showing, no limit. */
const SCENE_LOAD_LIMIT_MS = 8000;
/** Matches the scene's own fade-in, so the cover leaves only once the scene fully covers the page. */
const SCENE_FADE_IN_MS = 650;
const coverStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none',
  background: 'linear-gradient(180deg, #06231c 0%, #061d22 45%, #071426 100%)',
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

export const ChristmasWelcome: React.FC<{ previewOnly?: boolean }> = ({ previewOnly = false }) => {
  const { token, user, loading, termsAccepted } = useAuth() as { token: string | null; user: any; loading: boolean; termsAccepted: boolean };
  const [preview] = useState(previewParams);
  const [closed, setClosed] = useState(false);
  // A failed or slow load gives up for this page view only; it is never saved as "seen".
  const [gaveUp, setGaveUp] = useState(false);
  const [ready, setReady] = useState(false);
  const [coverOff, setCoverOff] = useState(false);
  const day = indiaDay();
  // Right after an OTP/password/SSO login the profile is only a placeholder (no id) until /auth/user-info
  // answers, so the id comes from the profile when present and otherwise from the access token.
  const userId = user?.user_id ?? user?.id ?? user?.employee_id ?? tokenUserId(token);
  const signInId = token ? readSignInId() : '';
  const seenKey = userId != null && day ? `${SEEN_PREFIX}${userId}:${day}:${signInId || 'session'}` : null;

  const isDay = (CHRISTMAS_WELCOME.days as readonly string[]).includes(day.slice(5));
  const eligible = !preview && !previewOnly && Boolean(token && !loading && termsAccepted && isDay && seenKey && !readLocal(seenKey));

  // One run per sign-in. It starts in the same render the dashboard first appears (so the dashboard never
  // flashes), and later profile updates, token refreshes or route changes neither restart nor close it.
  const runTag = token ? signInId || 'session' : '';
  const [run, setRun] = useState<{ tag: string; seenKey: string | null } | null>(null);
  if (!preview && runTag && run?.tag !== runTag && eligible) {
    setRun({ tag: runTag, seenKey });
    setClosed(false); setGaveUp(false); setReady(false); setCoverOff(false);
  } else if (!preview && !runTag && run) {
    setRun(null);
  }
  const open = !closed && !gaveUp && (preview ? true : Boolean(run));

  // Seen is saved only here: Skip, Escape or Continue, for the sign-in it opened for. The preview never saves it.
  const runSeenKey = run?.seenKey;
  const close = useCallback(() => {
    if (runSeenKey && !preview) writeLocal(runSeenKey, '1');
    setClosed(true);
  }, [runSeenKey, preview]);
  const giveUp = useCallback(() => setGaveUp(true), []);
  const onReady = useCallback(() => setReady(true), []);

  // On the dates, fetch the scene and font early: on the login screen this instance is mounted too.
  useEffect(() => {
    if (isDay || preview) preloadChristmasWelcome();
  }, [isDay, preview]);

  // Logged out or session expired: the login screen is showing, so the next login starts fresh.
  useEffect(() => {
    if (!token && !loading) clearSeen();
  }, [token, loading]);

  // Only while the scene has never started: if it is not running within the limit, open the dashboard.
  // Once it is running, nothing but Skip, Escape or Continue closes it.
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

  const name = cleanFirstName(preview?.get('name') ?? (user?.first_name || user?.name));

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

  if (!open) return null;
  return (
    <>
      {/* Painted in the same commit as the dashboard, so the dashboard never flashes before the scene. */}
      {!coverOff && <div className="xm-cover" style={coverStyle} aria-hidden="true" />}
      <SceneBoundary onFail={giveUp}>
        <Suspense fallback={null}>
          <ChristmasScene name={name} company={company} onClose={close} onFail={giveUp} onReady={onReady} />
        </Suspense>
      </SceneBoundary>
    </>
  );
};

export default ChristmasWelcome;
