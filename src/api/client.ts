// src/api/client.js
import axios from 'axios';
import type { AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL, IMAGE_BASE_URL, ENDPOINTS } from './endpoints';
import { clearStoredSession, isSessionPastMaxAge, persistRenewal, syncStoredSession } from './authStorage';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

export type AuthenticatedRequestConfig = AxiosRequestConfig & { authSession: number; requiresSession: true };
type SessionRequest = InternalAxiosRequestConfig & Partial<AuthenticatedRequestConfig> & {
  _retry?: boolean;
  /** Session check request: its own 401 is the answer, not something to recover from. */
  _sessionCheck?: boolean;
};
type Recovery = 'renewed' | 'valid';
let authSession = 0;
let pendingRecovery: { session: number; promise: Promise<Recovery> } | undefined;
let pendingCheck: { session: number; promise: Promise<void> } | undefined;

export const getApiSession = () => authSession;
export const advanceApiSession = () => { authSession += 1; };

const storedToken = (key: string) => sessionStorage.getItem(key) || localStorage.getItem(key);
const sessionChanged = () => new axios.CanceledError('The signed-in session changed.');
/** Only the auth endpoints' own 401/403 prove a credential is no longer accepted. */
const credentialRejected = (error: unknown) => [401, 403].includes((error as { response?: { status?: number } })?.response?.status);
const authRoutes = [ENDPOINTS.auth.login, ENDPOINTS.auth.refresh, ENDPOINTS.auth.logout, ENDPOINTS.auth.requestOtp, ENDPOINTS.auth.verifyOtp,
  ENDPOINTS.auth.ssoDiscover, ENDPOINTS.auth.ssoExchange, ENDPOINTS.auth.personalGoogleExchange];

api.interceptors.request.use((config) => {
  const request = config as SessionRequest;
  if (request.authSession !== undefined && request.authSession !== authSession) throw sessionChanged();
  if (isSessionPastMaxAge()) {
    expireSession();
    throw sessionChanged();
  }
  request.authSession = authSession;
  const token = request.requiresSession ? sessionStorage.getItem('rp_access_token') : storedToken('rp_access_token');
  if (request.requiresSession && !token) throw sessionChanged();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function expireSession() {
  advanceApiSession();
  clearStoredSession();
  delete api.defaults.headers.common.Authorization;
  window.dispatchEvent(new CustomEvent('rp_session_expired'));
}

/**
 * Asks the server whether the current access token is still accepted. Ends the session only when
 * /user-info itself rejects it; network failures and server errors leave the session in place.
 * One check runs at a time per session.
 */
function confirmSession(session: number) {
  if (pendingCheck?.session !== session) {
    const promise = api.get(ENDPOINTS.auth.userInfo, { _sessionCheck: true } as AxiosRequestConfig)
      .then(() => undefined, (error) => {
        if (session === authSession && credentialRejected(error)) expireSession();
        throw error;
      })
      .finally(() => { if (pendingCheck?.session === session) pendingCheck = undefined; });
    pendingCheck = { session, promise };
  }
  return pendingCheck.promise;
}

async function recoverSession(session: number, refreshToken: string | null): Promise<Recovery> {
  try {
    if (refreshToken) {
      try {
        // withCredentials also sends the backend's HttpOnly refresh cookie where the browser holds one.
        const res = await axios.post(`${API_BASE_URL}${ENDPOINTS.auth.refresh}`, { refreshToken }, { withCredentials: true, timeout: 15000 });
        if (session !== authSession) throw sessionChanged();
        const newToken = res.data?.accessToken || res.data?.data?.accessToken;
        if (typeof newToken !== 'string' || !newToken) throw new Error('No new token in refresh response');
        const rotated = res.data?.refreshToken || res.data?.data?.refreshToken;
        persistRenewal(newToken, typeof rotated === 'string' ? rotated : undefined);
        api.defaults.headers.common.Authorization = `Bearer ${newToken}`;
        return 'renewed';
      } catch (error) {
        if (session !== authSession) throw sessionChanged();
        // A dropped connection or server error says nothing about the session: keep it.
        if (!credentialRejected(error)) throw error;
        // Another tab may already have renewed the session with this refresh token.
        const synced = syncStoredSession();
        if (synced === 'renewed') return 'renewed';
        if (synced) throw sessionChanged();
      }
    }
    // No renewable credential, or it was rejected: the access token may still be valid.
    await confirmSession(session);
    if (session !== authSession) throw sessionChanged();
    return 'valid';
  } finally {
    if (pendingRecovery?.session === session) pendingRecovery = undefined;
  }
}

api.interceptors.response.use(
  (response) => {
    if ((response.config as SessionRequest).authSession !== authSession) throw sessionChanged();
    return response;
  },
  async (error) => {
    const request = error.config as SessionRequest | undefined;
    if (request && request.authSession !== authSession) throw sessionChanged();
    if (error.response?.status !== 401 || !request || request._sessionCheck) throw error;
    const url = request.url || '';
    if (authRoutes.some((route) => url.includes(route))) throw error;
    const session = authSession;
    const token = storedToken('rp_access_token');
    const sentAuthorization = request.headers.get('Authorization');
    if (!token && !sentAuthorization) throw error;
    if (request._retry) {
      // The session was just renewed or confirmed, yet this endpoint still refuses it. Check once
      // more with /user-info rather than signing the employee out because of one endpoint.
      if (token && sentAuthorization === `Bearer ${token}`) await confirmSession(session).catch(() => undefined);
      throw error;
    }
    request._retry = true;

    // A concurrent request (or another tab) may already have renewed the access token.
    if (token && sentAuthorization && sentAuthorization !== `Bearer ${token}`) return api(request);
    if (!token) throw error;

    if (pendingRecovery?.session !== session) {
      const refreshToken = request.requiresSession ? sessionStorage.getItem('rp_refresh_token') : storedToken('rp_refresh_token');
      pendingRecovery = { session, promise: recoverSession(session, refreshToken) };
    }
    const outcome = await pendingRecovery.promise.catch((reason) => {
      throw axios.isCancel(reason) ? reason : error;
    });
    if (outcome === 'valid') throw error;
    return api(request);
  }
);

export const IMAGE_PLACEHOLDER_URL = `${import.meta.env.BASE_URL}placeholder.svg`;

export function applyImagePlaceholder({ currentTarget }: { currentTarget: HTMLImageElement }) {
  if (currentTarget.getAttribute('src') !== IMAGE_PLACEHOLDER_URL) {
    currentTarget.src = IMAGE_PLACEHOLDER_URL;
  }
}

export const getImageUrl = (imagePath: unknown): string => {
  if (typeof imagePath !== 'string') return IMAGE_PLACEHOLDER_URL;
  const trimmed = imagePath.trim();
  if (!trimmed || trimmed === IMAGE_PLACEHOLDER_URL || trimmed === '/placeholder.svg' || trimmed === '/placeholder.png') {
    return IMAGE_PLACEHOLDER_URL;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const clean = trimmed.replace(/^\/+/, '');
  return `${IMAGE_BASE_URL}/${encodeURI(clean)}`;
};

/**
 * Normalizes an avatar or profile image to a full CDN URL.
 * Automatically resolves R2 storage keys (e.g. public/customers/10/profile-xxx.jpg)
 * to https://cdn.rewardplanners.com/public/customers/10/profile-xxx.jpg.
 * Strips invalid/null/undefined/ui-avatars so consumers can render clean initial badges.
 */
export const resolveAvatarUrl = (avatar?: unknown): string => {
  if (!avatar || typeof avatar !== 'string') return '';
  const trimmed = avatar.trim();
  if (
    !trimmed ||
    trimmed === 'null' ||
    trimmed === 'undefined' ||
    trimmed.includes('undefined') ||
    trimmed.includes('null') ||
    trimmed.includes('ui-avatars.com') ||
    trimmed === '/placeholder.svg' ||
    trimmed === IMAGE_PLACEHOLDER_URL
  ) {
    return '';
  }
  if (/^(https?|blob|data):/i.test(trimmed)) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\/+/, '');
  return `${IMAGE_BASE_URL}/${encodeURI(clean)}`;
};

export default api;

