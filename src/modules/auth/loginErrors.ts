import { isAxiosError } from 'axios';

export const invalidCredentialsMessage = 'Invalid email/phone or password. Please try again.';
export const loginUnavailableMessage = 'The sign-in service is temporarily unavailable. Please try again.';

export class LoginResponseError extends Error {}

export function getLoginErrorMessage(error: unknown): string {
  if (error instanceof LoginResponseError) return error.message;
  if (!isAxiosError(error)) return loginUnavailableMessage;

  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return 'Sign-in timed out. Please try again.';
  }

  const response = error.response;
  if (!response) return 'Could not reach the sign-in service. Check your connection and try again.';
  if (response.status === 429) return 'Too many sign-in attempts. Wait a moment and try again.';
  if (![400, 401, 403, 422].includes(response.status)) return loginUnavailableMessage;

  const data = response.data;
  const detail = data?.message || data?.error;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  if (response.status === 401) return invalidCredentialsMessage;
  if (response.status === 403) return 'This account does not have access to sign in.';
  return 'Check the sign-in details and try again.';
}
