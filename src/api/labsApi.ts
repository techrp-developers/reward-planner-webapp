import axios from 'axios';
import { api } from './client';
import { ENDPOINTS } from './endpoints';
import { LABS_ENABLED } from '../modules/labs/labsFlag';
import { badLinkFailure, describeLabsError, readLaunchUrl, type LabsFailure } from '../modules/labs/labsLaunch';

/**
 * Asks for a fresh Labs link. The body is always empty: the backend fills in the signed-in employee's details,
 * and it would accept any mobile number sent here without checking who owns it. Call only after the employee agrees.
 * The link signs its holder in to Labs: never store, log or display it. Errors are reduced to a message here so
 * the request and response never travel further. Null means the caller cancelled.
 */
export async function requestLabsLink(signal: AbortSignal): Promise<{ url: string } | { failure: LabsFailure } | null> {
  if (!LABS_ENABLED) return { failure: describeLabsError({ status: 503, code: 'LABSTACK_NOT_CONFIGURED' }) };
  try {
    const { data } = await api.post(ENDPOINTS.labs.widgetToken, {}, { signal });
    if (signal.aborted) return null;
    const url = readLaunchUrl(data);
    return url ? { url } : { failure: badLinkFailure };
  } catch (error) {
    if (signal.aborted) return null;
    // The API client cancels requests that belong to a session that has ended.
    if (axios.isCancel(error)) return { failure: describeLabsError({ status: 401 }) };
    if (!axios.isAxiosError(error)) return { failure: describeLabsError({ status: 500 }) };
    const { response } = error;
    return {
      failure: describeLabsError({
        status: response?.status,
        code: typeof response?.data?.code === 'string' ? response.data.code : undefined,
        missingFields: response?.data?.missingFields,
        maintenance: response?.data?.maintenance === true,
        retryAfter: response?.headers?.['retry-after'],
        timedOut: error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT',
        offline: !navigator.onLine,
      }),
    };
  }
}
