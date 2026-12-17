import { isAxiosError } from 'axios';
import { knownSsoErrorMessage } from './ssoContract';

// Employee-facing messages for SSO failures. The backend's own error text, status details and
// stack traces are never shown.

const status = (error: unknown) => (isAxiosError(error) ? error.response?.status : undefined);
const unreachable = (error: unknown) => isAxiosError(error) && (!error.response || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');

export const SSO_UNAVAILABLE = 'Single sign-on is not available right now. Please sign in with a one-time code.';
export const SSO_NOT_SET_UP = 'Single sign-on is not set up for this email. Please sign in with a one-time code.';

export function discoveryErrorMessage(error: unknown): string {
  if (unreachable(error)) return 'Could not reach the sign-in service. Check your connection and try again.';
  const code = status(error);
  if (code === 400 || code === 422) return 'Enter a valid work email address.';
  // 404 also covers the period before the backend enables its SSO routes.
  if (code === 404) return SSO_NOT_SET_UP;
  if (code === 429) return 'Too many sign-in attempts. Wait a moment and try again.';
  return SSO_UNAVAILABLE;
}

// Exchange failures whose backend code calls for different advice than "sign in again".
const EXCHANGE_CODE_MESSAGES: Record<string, string> = {
  SSO_EMPLOYEE_INACTIVE: 'Your employee account isn’t active. Please contact your HR team.',
  SSO_ACCOUNT_NOT_ACTIVATED: 'Your Reward Planners account isn’t activated yet. Please sign in with a one-time code first.',
  SSO_PERSONAL_GOOGLE_DISABLED: 'Gmail sign-in is not available. Please sign in with a one-time code.',
};

export function exchangeErrorMessage(error: unknown): string {
  if (unreachable(error)) return 'Could not reach the sign-in service. Check your connection, then sign in again.';
  const backendCode = isAxiosError(error) ? (error.response?.data as { code?: unknown } | undefined)?.code : undefined;
  if (typeof backendCode === 'string' && Object.hasOwn(EXCHANGE_CODE_MESSAGES, backendCode)) return EXCHANGE_CODE_MESSAGES[backendCode];
  // Other documented backend codes (e.g. SSO_EMPLOYEE_NOT_FOUND, SSO_IDENTITY_CONFLICT) get their own advice.
  const known = knownSsoErrorMessage(backendCode);
  if (known) return known;
  const code = status(error);
  if (code === 400 || code === 401 || code === 403 || code === 404 || code === 410 || code === 422) {
    return 'This sign-in link has expired or has already been used. Please sign in again.';
  }
  if (code === 429) return 'Too many sign-in attempts. Wait a moment, then sign in again.';
  return 'Single sign-on is temporarily unavailable. Please try again, or sign in with a one-time code.';
}
