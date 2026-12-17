// Personal Gmail sign-in for employees who already have a verified Reward Planners account.
// Contract from the backend source (personalGoogleController.js / personalGoogleService.js):
//   GET  /v1/auth/sso/personal-google/config           -> { success: true, data: { enabled: boolean } }
//   POST /v1/auth/verify-otp  { ..., link_personal_google: true }
//        -> the normal sign-in response plus personalGoogleLink: { linkToken, expiresInSeconds } | { error }
//   POST /v1/auth/sso/personal-google/link/start   (top-level HTML form, field link_token; the backend
//        checks the Origin/Referer against SSO_FRONTEND_URL, then redirects to Google)
//        -> back to /sso/personal-google/linked?status=success | ?status=error&sso_error=<code>
//   GET  /v1/auth/sso/personal-google/start        (top-level navigation; already-linked Gmail sign-in)
//        -> /sso/callback#code=<code>&flow=personal-google, or /login?sso_error=<code>
//   POST /v1/auth/sso/personal-google/exchange { code } -> the same session payload as OTP sign-in
//
// Linking is only ever started by the employee, and only after a real OTP verification. The backend
// links the Google account to the user the OTP proved, never by email. The link token is held only
// in memory for the instant it takes to submit the form: never in a URL, storage, logs or analytics.

// Off unless the build sets VITE_ENABLE_PERSONAL_GMAIL=true; the backend config must also say enabled.
export const PERSONAL_GMAIL_ENABLED = import.meta.env.VITE_ENABLE_PERSONAL_GMAIL === 'true';

export const PERSONAL_GOOGLE_FLOW = 'personal-google';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The backend's answer to GET config: true only for { success: true, data: { enabled: true } }. */
export const parsePersonalGoogleConfig = (body: unknown) =>
  isObject(body) && body.success === true && isObject(body.data) && body.data.enabled === true;

/** Same rule the backend applies before consuming a link token. */
export const isLinkToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{40,128}$/.test(value);

/** Backend error codes are upper-case identifiers; anything else is not treated as a code. */
const isErrorCode = (value: unknown): value is string => typeof value === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(value);

export type LinkOutcome = { linkToken: string } | { linkError: string };

/** Reads personalGoogleLink from the verify-otp response. */
export function readLinkOutcome(response: unknown): LinkOutcome {
  const link = isObject(response) ? response.personalGoogleLink : undefined;
  if (isObject(link) && isLinkToken(link.linkToken)) return { linkToken: link.linkToken };
  if (isObject(link) && isErrorCode(link.error)) return { linkError: link.error };
  // No personalGoogleLink at all: linking was asked for but the backend returned no token (feature
  // off there, or the request was ignored). Web-app code: the backend never sends it.
  return { linkError: link === undefined ? 'SSO_LINK_TOKEN_MISSING' : 'SSO_LINK_UNAVAILABLE' };
}

/**
 * Sends the browser to the backend with the link token in a POST body: a real top-level form
 * submission (not a fetch), so the backend can set its browser-bound cookie and redirect to Google.
 * The form exists only for this submission.
 */
export function submitLinkToken(action: string, linkToken: string, doc: Document = document) {
  if (!isLinkToken(linkToken)) throw new Error('Invalid link token');
  const form = doc.createElement('form');
  form.method = 'post';
  form.action = action;
  form.target = '_self';
  form.enctype = 'application/x-www-form-urlencoded';
  form.style.display = 'none';
  form.setAttribute('aria-hidden', 'true');
  const input = doc.createElement('input');
  input.type = 'hidden';
  input.name = 'link_token';
  input.value = linkToken;
  form.appendChild(input);
  doc.body.appendChild(form);
  form.submit();
}

export type LinkResult = { status: 'success' } | { status: 'error'; code: string | null };

/** Reads ?status=success | ?status=error&sso_error=<code> on /sso/personal-google/linked. */
export function readLinkResult(search: string): LinkResult | null {
  const params = new URLSearchParams(search);
  const status = params.get('status');
  if (status === 'success') return { status: 'success' };
  if (status === 'error') {
    const code = params.get('sso_error');
    return { status: 'error', code: isErrorCode(code) ? code : null };
  }
  return null;
}
