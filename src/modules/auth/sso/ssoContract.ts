// Everything the frontend has to know about the backend's employee single sign-on (SSO) contract
// lives in this file, so it can be checked and corrected in one place. See docs/employee-sso.md.
//
// Matches the backend source (verified 2026-12-09):
//   POST /v1/auth/sso/discover  { email }
//     -> { success: true, data: { mode: "none" } }
//     -> { success: true, data: { mode: "redirect", provider: "google" | "microsoft", companyId: number } }
//     -> { success: true, data: { mode: "choose", companies: [{ companyId, companyName, provider }] } }
//   GET  /v1/auth/sso/start?email=<email>&company_id=<companyId>   (browser navigation; the backend
//        picks the provider, sets its browser-bound cookie and redirects to Google or Microsoft)
//   Success -> <SSO_FRONTEND_URL>/sso/callback#code=<code>; failure -> <SSO_FRONTEND_URL>/login?sso_error=<code>
//   POST /v1/auth/sso/exchange  { code }  -> the same session payload as OTP sign-in
// Anything that doesn't match fails closed: the employee is told to use a one-time code.

export type SsoProvider = 'google' | 'microsoft';
export const SSO_PROVIDERS: readonly SsoProvider[] = ['google', 'microsoft'];
export const SSO_PROVIDER_LABELS: Record<SsoProvider, string> = { google: 'Google Workspace', microsoft: 'Microsoft' };

export type SsoCompany = { companyId: number; companyName: string; provider: SsoProvider };
export type SsoDiscovery =
  | { mode: 'none' }
  | { mode: 'redirect'; provider: SsoProvider; companyId: number }
  | { mode: 'choose'; companies: SsoCompany[] };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isProvider = (value: unknown): value is SsoProvider => value === 'google' || value === 'microsoft';
const isCompanyId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** Discovery request body: the employee's work email. */
export const discoveryRequest = (email: string) => ({ email });

/**
 * Reads the discovery response. Which company and provider an employee may use comes only from
 * here, never from the email's domain. Returns null for anything that is not one of the three
 * documented answers (treated as "SSO unavailable").
 * "choose": entries without a valid id, name or provider are dropped, and a company listed twice
 * keeps its first entry (the start route takes only the company, so a second entry could not differ).
 */
export function parseDiscovery(body: unknown): SsoDiscovery | null {
  if (!isObject(body) || body.success !== true || !isObject(body.data)) return null;
  const data = body.data;
  if (data.mode === 'none') return { mode: 'none' };
  if (data.mode === 'redirect') {
    return isProvider(data.provider) && isCompanyId(data.companyId) ? { mode: 'redirect', provider: data.provider, companyId: data.companyId } : null;
  }
  if (data.mode === 'choose' && Array.isArray(data.companies)) {
    const companies: SsoCompany[] = [];
    for (const entry of data.companies.slice(0, 20)) {
      if (!isObject(entry) || !isCompanyId(entry.companyId) || !isProvider(entry.provider)) continue;
      const companyName = typeof entry.companyName === 'string' ? entry.companyName.trim().slice(0, 120) : '';
      if (companyName && !companies.some((company) => company.companyId === entry.companyId)) {
        companies.push({ companyId: entry.companyId, companyName, provider: entry.provider });
      }
    }
    return companies.length ? { mode: 'choose', companies } : null;
  }
  return null;
}

/**
 * GET /v1/auth/sso/start query parameters. The browser navigates there (a full page load, not a
 * fetch) so the backend can set its browser-bound cookie; the backend selects the provider and
 * creates state, nonce and PKCE. The frontend sends no provider, secrets or OAuth values.
 */
export const START_PARAMS = { email: 'email', company: 'company_id' } as const;

export function buildStartUrl(apiBaseUrl: string, startPath: string, email: string, companyId: number, pageUrl?: string): string {
  // pageUrl resolves a relative API base (e.g. a dev proxy); an absolute base ignores it.
  const url = new URL(`${apiBaseUrl.replace(/\/+$/, '')}${startPath}`, pageUrl);
  url.searchParams.set(START_PARAMS.email, email);
  url.searchParams.set(START_PARAMS.company, String(companyId));
  return url.toString();
}

/** Exchange request body. */
export const exchangeRequest = (code: string) => ({ code });

/**
 * The handoff code is treated as an opaque string (format not specified by the backend). This only rejects values
 * that cannot be a code (empty, very long, or with characters a URL-safe token never contains).
 */
export const isHandoffCode = (value: string) => /^[A-Za-z0-9._~+/=-]{8,2048}$/.test(value);

// Messages for ?sso_error= codes (keys upper-case; matching ignores case). The codes are the
// backend's (ssoController.js / personalGoogleController.js); the wording is the web app's own.
// Unknown codes get the general message.
const SSO_ERROR_MESSAGES: Record<string, string> = {
  // Standard OAuth 2.0 error (RFC 6749) for "the user declined or cancelled".
  ACCESS_DENIED: 'Single sign-on was cancelled. You can try again, or sign in with a one-time code below.',
  SSO_PROVIDER_DENIED: 'Sign-in was cancelled. You can try again, or sign in with a one-time code below.',
  // Company SSO (ssoController.js / ssoService.js): start and callback failures redirect here.
  SSO_NOT_CONFIGURED: 'Single sign-on is not set up for this email. Please sign in with a one-time code below.',
  SSO_INVALID_EMAIL: 'Enter a valid work email address, or sign in with a one-time code below.',
  SSO_INVALID_REQUEST: 'That sign-in request was not valid. Please try again, or sign in with a one-time code below.',
  SSO_COMPANY_MISMATCH: 'The selected company does not use single sign-on for this email. Please try again, or sign in with a one-time code below.',
  SSO_DOMAIN_AMBIGUOUS: 'This email is used by more than one company. Please start again and choose your company.',
  SSO_PROVIDER_UNAVAILABLE: 'Your sign-in provider is unavailable right now. Please try again shortly, or sign in with a one-time code below.',
  SSO_TOKEN_INVALID: 'We couldn’t verify your sign-in. Please try again, or sign in with a one-time code below.',
  SSO_HANDOFF_INVALID: 'This sign-in link has expired or has already been used. Please sign in again.',
  SSO_EMAIL_MISSING: 'Your sign-in provider did not share a work email address. Please sign in with a one-time code below.',
  SSO_WRONG_ORGANIZATION: 'Please sign in with your company work account, not a personal one.',
  SSO_WRONG_COMPANY: 'This account belongs to a different company on Reward Planners. Please sign in with a one-time code below.',
  SSO_EMPLOYEE_NOT_FOUND: 'We couldn’t find an employee account for this email. Please contact your HR team, or sign in with a one-time code below.',
  SSO_ACCOUNT_AMBIGUOUS: 'More than one employee record uses this email. Please contact your HR team.',
  // Personal Gmail
  SSO_PERSONAL_NOT_LINKED: 'This Gmail account isn’t linked to a Reward Planners account yet. Choose “Link this Gmail now”, then verify with a one-time code. A plain one-time code sign-in does not link it.',
  SSO_PERSONAL_WORKSPACE_ACCOUNT: 'That is a company Google account, not a personal Gmail. Use your company sign-in, or sign in with a one-time code.',
  SSO_PERSONAL_NOT_GMAIL: 'Please choose a personal Gmail account (an @gmail.com address).',
  SSO_LINK_INVALID: 'Your Gmail linking request expired or was already used. Sign in with a one-time code again to link your Gmail.',
  SSO_LINK_ORIGIN_INVALID: 'The Gmail linking request could not be verified. Please start again from the sign-in page.',
  SSO_LINK_OTP_REQUIRED: 'Linking a Gmail account needs a one-time code sent to you. Please sign in with a code to link it.',
  // Web-app code: verify-otp succeeded with link_personal_google but returned no personalGoogleLink.
  SSO_LINK_TOKEN_MISSING: 'You are signed in, but your Gmail was not linked: the server did not return a Gmail linking token. To try again, use the Google button on the sign-in page, then choose “Link this Gmail now” and verify with a new one-time code.',
  SSO_LINK_UNAVAILABLE: 'Gmail linking is not available right now. You are signed in; you can try linking again later.',
  SSO_IDENTITY_CONFLICT: 'This Gmail account can’t be linked: it is already linked to another account, or your account already has a different Gmail linked. Please contact support.',
  SSO_PERSONAL_GOOGLE_DISABLED: 'Gmail sign-in is not available. Please sign in with a one-time code.',
  SSO_EMAIL_UNVERIFIED: 'Google hasn’t verified this Gmail address. Please choose a verified Gmail account.',
  SSO_STATE_INVALID: 'Your sign-in session expired. Please try again.',
  SSO_EMPLOYEE_INACTIVE: 'Your employee account isn’t active. Please contact your HR team.',
  SSO_ACCOUNT_NOT_ACTIVATED: 'Your Reward Planners account isn’t activated yet. Please sign in with a one-time code first.',
};
export const SSO_ERROR_GENERIC = 'Single sign-on could not be completed. You can try again, or sign in with a one-time code below.';

/** The message for a known backend SSO code, or null. */
export function knownSsoErrorMessage(code: unknown): string | null {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_.-]{1,64}$/.test(code)) return null;
  const key = code.toUpperCase();
  return Object.hasOwn(SSO_ERROR_MESSAGES, key) ? SSO_ERROR_MESSAGES[key] : null;
}

/** The message for a ?sso_error= value. The raw value is never displayed. */
export function ssoErrorMessage(code: string): string {
  const key = /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code.toUpperCase() : '';
  return Object.hasOwn(SSO_ERROR_MESSAGES, key) ? SSO_ERROR_MESSAGES[key] : SSO_ERROR_GENERIC;
}
