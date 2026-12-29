// Rules for opening Labs (LabStack): which links are accepted and what each failure tells the employee.
// No imports, so scripts/test-labs-launch.mjs can run it directly. Server messages are never shown: some
// name server settings, and LabStack's own can be technical.

export type LabsErrorInput = {
  status?: number;
  code?: string;
  missingFields?: unknown;
  retryAfter?: unknown;
  maintenance?: boolean;
  timedOut?: boolean;
  offline?: boolean;
};

export type LabsFailure = {
  message: string;
  /** Trying again can help. */
  retry: boolean;
  /** Seconds to wait before trying again. */
  wait?: number;
  /** Personal details need attention: link to the profile page. */
  profile?: boolean;
  /** The sign-in is no longer accepted. */
  signIn?: boolean;
  /** Labs is not switched on for this server. */
  comingSoon?: boolean;
};

const DEFAULT_WAIT_SECONDS = 60;
const UNAVAILABLE = 'Labs is unavailable right now. Please try again.';
const GENERIC = 'Something went wrong. Please try again.';

/** The launch link, only when it is a plain https address. */
export function readLaunchUrl(body: unknown): string | null {
  const link = (body as { launchUrl?: unknown } | null | undefined)?.launchUrl;
  if (typeof link !== 'string') return null;
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** Retry-After as whole seconds: a number of seconds or an HTTP date. Null when missing or unreadable. */
export function readRetryAfter(value: unknown, now = Date.now()): number | null {
  const text = String(value ?? '').trim();
  if (/^\d+$/.test(text)) return Math.max(1, Number(text));
  const at = /[a-z]/i.test(text) ? Date.parse(text) : NaN;
  return Number.isFinite(at) ? Math.max(1, Math.ceil((at - now) / 1000)) : null;
}

export const formatWait = (seconds: number) => (seconds < 120 ? `${seconds}s` : `${Math.ceil(seconds / 60)} min`);

function missingDetails(fields: unknown) {
  const labels: Record<string, string> = { name: 'name', mobile: 'mobile number' };
  const known = Array.isArray(fields) ? fields.map((field) => labels[String(field)]).filter(Boolean) : [];
  return (known.length ? [...new Set(known)] : ['name', 'mobile number']).join(' and ');
}

const INVALID_DETAIL: Record<string, string> = {
  INVALID_MOBILE: 'mobile number',
  INVALID_DATE: 'date of birth',
  INVALID_EMAIL: 'email address',
  INVALID_GENDER: 'gender',
  INVALID_ADDRESS_ID: 'address',
  ADDRESS_NOT_FOUND: 'address',
  INVALID_DEPENDENTS: 'family member details',
  INVALID_POLICIES: 'policy details',
};

const describe = (error: LabsErrorInput): LabsFailure => {
  const { status, code = '' } = error;
  if (!status) {
    if (error.offline) return { message: 'You’re offline. Reconnect and try again.', retry: true };
    if (error.timedOut) return { message: 'This is taking too long. Please try again.', retry: true };
    return { message: 'We couldn’t connect. Check your internet and try again.', retry: true };
  }
  if (status === 401) return { message: 'Your session has expired. Please sign in again.', retry: false, signIn: true };
  if (status === 403) {
    if (code === 'USER_INACTIVE') return { message: 'Your account is inactive. Please contact your HR.', retry: false };
    if (code === 'FORBIDDEN_MEMBER_UNIQUE_ID') return { message: 'You can only open Labs for your own account.', retry: false };
    return { message: 'Your account can’t open Labs. Please contact support.', retry: false };
  }
  if (status === 429) {
    return {
      message: code === 'LABSTACK_RATE_LIMITED' ? 'Labs is busy right now. Please try again shortly.' : 'Too many requests. Please try again shortly.',
      retry: true,
      wait: DEFAULT_WAIT_SECONDS,
    };
  }
  if (code === 'MEMBER_DETAILS_INCOMPLETE') {
    return { message: `Your ${missingDetails(error.missingFields)} must be added before Labs can open.`, retry: true, profile: true };
  }
  if (INVALID_DETAIL[code]) return { message: `Labs couldn’t use your ${INVALID_DETAIL[code]}.`, retry: true, profile: true };
  if (code === 'USER_NOT_FOUND') return { message: 'We couldn’t find your profile. Please contact support.', retry: false };
  if (code === 'LABSTACK_BAD_REQUEST') return { message: 'We couldn’t open Labs for this profile.', retry: true, profile: true };
  if (code === 'LABSTACK_NOT_CONFIGURED') return { message: 'Labs is coming soon.', retry: false, comingSoon: true };
  if (code === 'LABSTACK_TIMEOUT' || status === 504) return { message: 'This is taking too long. Please try again.', retry: true };
  if (code === 'DATABASE_UNAVAILABLE') return { message: 'Service temporarily unavailable. Please try again shortly.', retry: true };
  if (error.maintenance) return { message: 'Reward Planners is under maintenance. Please try again later.', retry: true };
  if (code.startsWith('LABSTACK_') || status === 502 || status === 503) return { message: UNAVAILABLE, retry: true };
  return { message: GENERIC, retry: true };
};

export function describeLabsError(error: LabsErrorInput, now = Date.now()): LabsFailure {
  const failure = describe(error);
  const wait = failure.retry ? readRetryAfter(error.retryAfter, now) : null;
  return wait === null ? failure : { ...failure, wait };
}

/** A 200 answer without a usable https link. */
export const badLinkFailure: LabsFailure = { message: UNAVAILABLE, retry: true };
export const slowOpenFailure: LabsFailure = { message: 'Labs is taking too long to open. Please try again.', retry: true };
