import { isHandoffCode } from './ssoContract';

// The one-time handoff code from /sso/callback#code=... lives only in this module's memory: never
// in storage, query parameters, logs or analytics. It is taken out of the address bar before the
// app renders, and exchanged at most once per page load (React StrictMode runs effects twice).

let captured: string | null = null;

/** Which sign-in the callback belongs to: company SSO (no flow) or personal Gmail (flow=personal-google). */
export type HandoffFlow = 'company' | 'personal-google';
let capturedFlow: HandoffFlow = 'company';

type ExchangeState = { status: 'idle' } | { status: 'pending' } | { status: 'success' } | { status: 'error'; message: string };
let state: ExchangeState = { status: 'idle' };
const listeners = new Set<() => void>();
const setState = (next: ExchangeState) => {
  state = next;
  for (const listener of listeners) listener();
};

/**
 * Call once at start-up, before the router reads the URL. On the callback route it removes the
 * #fragment from the address bar and history (replaceState keeps no entry with the code) and keeps
 * a well-formed code in memory. Elsewhere it does nothing.
 */
export function captureSsoHandoff(
  location: Pick<Location, 'pathname' | 'search' | 'hash'> = window.location,
  history: Pick<History, 'state' | 'replaceState'> = window.history,
  basePath: string = import.meta.env.BASE_URL,
) {
  const callbackPath = `${basePath.replace(/\/+$/, '')}/sso/callback`;
  if (location.pathname.replace(/\/+$/, '') !== callbackPath || !location.hash) return;
  const fragment = new URLSearchParams(location.hash.slice(1));
  const code = fragment.get('code');
  const flow = fragment.get('flow');
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  capturedFlow = flow === 'personal-google' ? 'personal-google' : 'company';
  // An unknown flow value is not guessed at: the code is dropped.
  captured = code && isHandoffCode(code) && (flow === null || flow === 'personal-google') ? code : null;
}

/** The flow named in the callback fragment (company SSO when none was given). */
export const getHandoffFlow = () => capturedFlow;

/** Hands over the captured code once; later calls get null. */
export function takeHandoffCode(): string | null {
  const code = captured;
  captured = null;
  return code;
}

/** Runs the exchange unless one already started in this page load. */
export function beginExchange(run: () => Promise<unknown>, describeError: (error: unknown) => string) {
  if (state.status !== 'idle') return;
  setState({ status: 'pending' });
  run().then(
    () => setState({ status: 'success' }),
    (error) => setState({ status: 'error', message: describeError(error) }),
  );
}

export const getExchangeState = () => state;
export function subscribeExchange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
