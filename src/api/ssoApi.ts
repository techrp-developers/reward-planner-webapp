
import api from './client';
import { API_BASE_URL, ENDPOINTS } from './endpoints';
import { buildStartUrl, discoveryRequest, exchangeRequest } from '../modules/auth/sso/ssoContract';
import { parsePersonalGoogleConfig } from '../modules/auth/sso/personalGmail';

// Employee single sign-on calls. Cookies are included (withCredentials) so the backend's SSO
// transaction cookie travels with them. Request and response bodies are never logged.

/** Asks the backend how this work email signs in: not at all, one company, or a choice of companies. */
export const discoverSso = async (email: string) => {
  const res = await api.post(
    ENDPOINTS.auth.ssoDiscover,
    discoveryRequest(email),
    { withCredentials: true, timeout: 15000 }
  );
  return res.data as unknown;
};

/** Swaps the one-time handoff code for the session payload (same shape as OTP sign-in). */
export const exchangeSsoCode = async (code: string) => {
  const res = await api.post(
    ENDPOINTS.auth.ssoExchange,
    exchangeRequest(code),
    { withCredentials: true, timeout: 20000 }
  );
  return res.data;
};

/** Personal Gmail: whether the backend has it switched on. Any failure counts as "off". */
export const fetchPersonalGoogleEnabled = async () => {
  const res = await api.get(
    ENDPOINTS.auth.personalGoogleConfig,
    { timeout: 10000 }
  );
  return parsePersonalGoogleConfig(res.data);
};

/** Personal Gmail: swaps the one-time handoff code for the session payload (same as OTP sign-in). */
export const exchangePersonalGoogleCode = async (code: string) => {
  const res = await api.post(
    ENDPOINTS.auth.personalGoogleExchange,
    exchangeRequest(code),
    { withCredentials: true, timeout: 20000 }
  );
  return res.data;
};

// Personal Google OAuth must start on the live backend domain.
// This ensures the OAuth state cookie is created on the same domain
// that receives Google's OAuth callback.
const PERSONAL_GOOGLE_API_BASE_URL = 'https://rewardplanners.com/api/crm';

const personalGoogleAbsolute = (path: string) =>
  `${PERSONAL_GOOGLE_API_BASE_URL}${path}`;

/** Personal Gmail: where the link form posts (top-level form, field link_token). */
export const personalGoogleLinkStartUrl = () =>
  personalGoogleAbsolute(ENDPOINTS.auth.personalGoogleLinkStart);

/** Personal Gmail: where the browser goes to sign in with an already-linked Gmail. */
export const personalGoogleStartUrl = () =>
  personalGoogleAbsolute(ENDPOINTS.auth.personalGoogleStart);

/** Address the browser opens to begin sign-in; the backend picks the provider for the company. */
export const ssoStartUrl = (email: string, companyId: number) =>
  buildStartUrl(
    API_BASE_URL,
    ENDPOINTS.auth.ssoStart,
    email,
    companyId,
    window.location.href
  );
