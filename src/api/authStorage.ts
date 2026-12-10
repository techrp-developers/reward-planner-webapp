// Persistent sign-in record shared by every tab, plus a per-tab working copy.
//
// The server decides whether a session is valid: these tokens are only ever renewed through
// /v1/auth/refresh, and a rejected refresh ends the session. The client additionally refuses to
// keep a session longer than MAX_SESSION_AGE_MS after sign-in. That limit can only shorten a
// session, never extend one past what the server authorises.
//
// Passwords and OTPs are never written here.

export const MAX_SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const RECORD_KEY = 'rp_auth_session';
const TAB_SESSION_KEY = 'rp_auth_session_id';
const ACCESS_KEY = 'rp_access_token';
const REFRESH_KEY = 'rp_refresh_token';
const PROFILE_KEY = 'rp_user_profile';

type SessionRecord = { id: string; startedAt: number; accessToken: string; refreshToken?: string };

const safe = <T>(read: () => T, fallback: T): T => {
  try {
    return read();
  } catch {
    return fallback;
  }
};

function readRecord(): SessionRecord | null {
  return safe(() => {
    const value = JSON.parse(localStorage.getItem(RECORD_KEY) ?? 'null');
    if (!value || typeof value.id !== 'string' || typeof value.accessToken !== 'string' || !value.accessToken ||
      !Number.isFinite(value.startedAt)) return null;
    return {
      id: value.id, startedAt: value.startedAt, accessToken: value.accessToken,
      refreshToken: typeof value.refreshToken === 'string' && value.refreshToken ? value.refreshToken : undefined,
    };
  }, null);
}

function writeRecord(record: SessionRecord) {
  safe(() => localStorage.setItem(RECORD_KEY, JSON.stringify(record)), undefined);
}

function copyToTab(record: SessionRecord) {
  safe(() => {
    sessionStorage.setItem(TAB_SESSION_KEY, record.id);
    sessionStorage.setItem(ACCESS_KEY, record.accessToken);
    if (record.refreshToken) sessionStorage.setItem(REFRESH_KEY, record.refreshToken);
    else sessionStorage.removeItem(REFRESH_KEY);
  }, undefined);
}

const newSessionId = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export const readAccessToken = () => safe(() => sessionStorage.getItem(ACCESS_KEY), null);
export const readRefreshToken = () => safe(() => sessionStorage.getItem(REFRESH_KEY), null);

/** Stores a freshly verified sign-in (password or OTP) for this and future tabs. */
export function persistSignIn(accessToken: string, refreshToken?: string, now = Date.now()) {
  const record = { id: newSessionId(), startedAt: now, accessToken, refreshToken: refreshToken || undefined };
  safe(() => sessionStorage.removeItem(PROFILE_KEY), undefined);
  writeRecord(record);
  copyToTab(record);
}

/** Stores tokens issued by /v1/auth/refresh, keeping the original sign-in time. */
export function persistRenewal(accessToken: string, refreshToken?: string) {
  safe(() => {
    sessionStorage.setItem(ACCESS_KEY, accessToken);
    if (refreshToken) sessionStorage.setItem(REFRESH_KEY, refreshToken);
  }, undefined);
  const record = readRecord();
  const tabSession = safe(() => sessionStorage.getItem(TAB_SESSION_KEY), null);
  if (record && record.id === tabSession) {
    writeRecord({ ...record, accessToken, refreshToken: refreshToken || record.refreshToken });
  }
}

/** True once the persisted sign-in is older than the 30-day limit. */
export function isSessionPastMaxAge(now = Date.now()) {
  const record = readRecord();
  return Boolean(record && now - record.startedAt >= MAX_SESSION_AGE_MS);
}

export function clearStoredSession() {
  safe(() => {
    for (const key of [RECORD_KEY, ACCESS_KEY, REFRESH_KEY, PROFILE_KEY]) localStorage.removeItem(key);
    for (const key of [TAB_SESSION_KEY, ACCESS_KEY, REFRESH_KEY, PROFILE_KEY]) sessionStorage.removeItem(key);
  }, undefined);
}

/**
 * Runs once on start-up: drops legacy loose localStorage tokens (never trusted), ends a session
 * past the 30-day limit, and gives a new tab or a restarted browser the persisted sign-in.
 * Returns the access token this tab should use.
 */
export function restoreStoredSession(now = Date.now()): string | null {
  safe(() => {
    for (const key of [ACCESS_KEY, REFRESH_KEY, PROFILE_KEY]) localStorage.removeItem(key);
  }, undefined);
  const record = readRecord();
  if (record && now - record.startedAt >= MAX_SESSION_AGE_MS) {
    clearStoredSession();
    return null;
  }
  const tabSession = safe(() => sessionStorage.getItem(TAB_SESSION_KEY), null);
  if (record && (record.id !== tabSession || !readAccessToken())) {
    if (record.id !== tabSession) safe(() => sessionStorage.removeItem(PROFILE_KEY), undefined);
    copyToTab(record);
  }
  return readAccessToken();
}

export type StoredSessionChange = 'signed-out' | 'switched' | 'renewed' | null;

/**
 * Applies a change another tab made to the shared record (sign-out, a different sign-in, or
 * renewed tokens) to this tab's working copy.
 */
export function syncStoredSession(): StoredSessionChange {
  const record = readRecord();
  const tabSession = safe(() => sessionStorage.getItem(TAB_SESSION_KEY), null);
  if (!record) {
    if (!tabSession) return null;
    clearStoredSession();
    return 'signed-out';
  }
  if (record.id !== tabSession) {
    safe(() => sessionStorage.removeItem(PROFILE_KEY), undefined);
    copyToTab(record);
    return 'switched';
  }
  if (record.accessToken === readAccessToken() && (record.refreshToken ?? null) === readRefreshToken()) return null;
  copyToTab(record);
  return 'renewed';
}

export const STORED_SESSION_KEY = RECORD_KEY;
