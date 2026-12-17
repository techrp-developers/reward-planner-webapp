import { useRef, useState, type ReactNode } from 'react';
import Google from '@mui/icons-material/Google';
import Microsoft from '@mui/icons-material/Microsoft';
import { discoverSso, ssoStartUrl } from '../../../api/ssoApi';
import { checkIdentifier } from '../loginIdentifier';
import { parseDiscovery, SSO_PROVIDER_LABELS, type SsoCompany, type SsoProvider } from './ssoContract';
import { discoveryErrorMessage, SSO_NOT_SET_UP, SSO_UNAVAILABLE } from './ssoMessages';
import './sso.css';

type Step =
  | { kind: 'idle' }
  | { kind: 'email'; provider: SsoProvider }
  | { kind: 'checking'; provider: SsoProvider }
  // The backend's single company uses the other provider: offer that one instead.
  | { kind: 'switch'; provider: SsoProvider; email: string; target: SsoProvider; companyId: number }
  // The backend lists several companies (each with its own provider): the employee picks one.
  | { kind: 'choose'; provider: SsoProvider; email: string; companies: SsoCompany[] }
  | { kind: 'redirecting'; provider: SsoProvider };

const ICONS: Record<SsoProvider, typeof Google> = { google: Google, microsoft: Microsoft };

/** Microsoft's four-colour logo, drawn inline (decorative: the button carries the label). */
function MicrosoftLogo() {
  return (
    <svg className="rp-sso-logo" viewBox="0 0 21 21" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="10" height="10" fill="#F25022" />
      <rect x="11" y="0" width="10" height="10" fill="#7FBA00" />
      <rect x="0" y="11" width="10" height="10" fill="#00A4EF" />
      <rect x="11" y="11" width="10" height="10" fill="#FFB900" />
    </svg>
  );
}

type Props = {
  /** Icon buttons shown before Microsoft in the icon row (the personal Gmail "G"). */
  leadingIcons?: ReactNode;
};

function ProviderIcon({ provider }: { provider: SsoProvider }) {
  const Icon = ICONS[provider];
  return <Icon className={`rp-sso-icon rp-sso-icon-${provider}`} aria-hidden="true" />;
}

/**
 * "Continue with Google Workspace / Microsoft". The employee's work email is checked with the
 * backend first; which company and provider they may use comes only from that answer, never from
 * the email's domain. The browser then goes to the backend's start route with that email and
 * company; the backend picks the provider and handles the sign-in.
 * The only entry button is the Microsoft icon, in one row with any leadingIcons (the personal Gmail
 * "G"). A company on Google Workspace is still reached through the same work-email step: discovery
 * answers with that provider and the panel offers it.
 */
export function SsoSignIn({ leadingIcons }: Props) {
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const emailInput = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);

  const busy = step.kind === 'checking' || step.kind === 'redirecting';

  const chooseProvider = (provider: SsoProvider) => {
    if (busy) return;
    setStep({ kind: 'email', provider });
    setError('');
    window.setTimeout(() => emailInput.current?.focus(), 0);
  };

  // A full page navigation (not a fetch), so the backend can set its browser-bound cookie.
  const start = (email: string, companyId: number, provider: SsoProvider) => {
    setStep({ kind: 'redirecting', provider });
    window.location.assign(ssoStartUrl(email, companyId));
  };

  const discover = async (provider: SsoProvider) => {
    if (inFlight.current) return;
    const check = checkIdentifier(email);
    if (!check.valid || check.kind !== 'email') {
      setError('Enter your work email address.');
      emailInput.current?.focus();
      return;
    }
    inFlight.current = true;
    setStep({ kind: 'checking', provider });
    setError('');
    try {
      const discovery = parseDiscovery(await discoverSso(check.value));
      if (discovery === null) throw Object.assign(new Error(SSO_UNAVAILABLE), { shown: true });
      if (discovery.mode === 'none') throw Object.assign(new Error(SSO_NOT_SET_UP), { shown: true });
      if (discovery.mode === 'redirect') {
        if (discovery.provider === provider) start(check.value, discovery.companyId, provider);
        else setStep({ kind: 'switch', provider, email: check.value, target: discovery.provider, companyId: discovery.companyId });
      } else {
        setStep({ kind: 'choose', provider, email: check.value, companies: discovery.companies });
      }
    } catch (failure) {
      setStep({ kind: 'email', provider });
      setError((failure as { shown?: boolean })?.shown ? (failure as Error).message : discoveryErrorMessage(failure));
    } finally {
      inFlight.current = false;
    }
  };

  const reset = () => {
    setStep({ kind: 'idle' });
    setError('');
  };

  const activeProvider = step.kind === 'idle' ? null : step.provider;

  return (
    <div className="rp-sso" data-testid="sso-sign-in">
      <div className="rp-sso-divider"><span>or continue with</span></div>

      <div className="rp-sso-icons" role="group" aria-label="Other sign-in options">
        {leadingIcons}
        <button type="button" className={`rp-sso-btn rp-sso-icon-btn${activeProvider === 'microsoft' ? ' is-active' : ''}`}
          aria-label="Continue with Microsoft" aria-expanded={activeProvider === 'microsoft' && step.kind !== 'redirecting'}
          aria-controls="rp-sso-panel" aria-busy={(busy && activeProvider === 'microsoft') || undefined}
          disabled={busy} onClick={() => chooseProvider('microsoft')}>
          <MicrosoftLogo />
        </button>
      </div>

      {(step.kind === 'email' || step.kind === 'checking') && (
        <form id="rp-sso-panel" className="rp-sso-panel" noValidate
          onSubmit={(event) => { event.preventDefault(); void discover(step.provider); }}>
          <div className="form-group">
            <label htmlFor="sso-email" className="sr-only">Work email address</label>
            <input id="sso-email" ref={emailInput} type="email" inputMode="email" autoComplete="email" placeholder="Work email address"
              value={email} disabled={step.kind === 'checking'} aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'sso-message' : undefined}
              onChange={(event) => { setEmail(event.target.value.replace(/\s+/g, '')); setError(''); }} />
          </div>
          {error && <p id="sso-message" role="alert" className="error message-text">{error}</p>}
          <button type="submit" className="auth-btn rp-sso-continue" disabled={step.kind === 'checking'}>
            {step.kind === 'checking' ? 'Checking…' : `Continue with ${SSO_PROVIDER_LABELS[step.provider]}`}
          </button>
          <div className="options otp-resend">
            <button type="button" className="otp-link" disabled={step.kind === 'checking'} onClick={reset}>Cancel</button>
          </div>
        </form>
      )}

      {step.kind === 'switch' && (
        <div id="rp-sso-panel" className="rp-sso-panel" role="region" aria-label="Sign in with your company's provider">
          <p className="message-text otp-info" role="status">
            Your company signs in with <strong>{SSO_PROVIDER_LABELS[step.target]}</strong>.
          </p>
          <div className="rp-sso-providers">
            <button type="button" className="rp-sso-btn" onClick={() => start(step.email, step.companyId, step.target)}>
              <ProviderIcon provider={step.target} />
              <span>Continue with {SSO_PROVIDER_LABELS[step.target]}</span>
            </button>
          </div>
          <div className="options otp-resend">
            <button type="button" className="otp-link" onClick={reset}>Cancel</button>
          </div>
        </div>
      )}

      {step.kind === 'choose' && (
        <div id="rp-sso-panel" className="rp-sso-panel" role="region" aria-label="Choose your company">
          <p className="message-text otp-info" role="status">
            {step.companies.length > 1 ? 'Your email belongs to more than one company. Choose one:' : 'Choose your company:'}
          </p>
          <ul className="rp-sso-orgs">
            {step.companies.map((company) => (
              <li key={company.companyId} className="rp-sso-org">
                <span className="rp-sso-org-name">{company.companyName}</span>
                <span className="rp-sso-org-actions">
                  <button type="button" className="rp-sso-btn rp-sso-btn-small" onClick={() => start(step.email, company.companyId, company.provider)}
                    aria-label={`Continue to ${company.companyName} with ${SSO_PROVIDER_LABELS[company.provider]}`}>
                    <ProviderIcon provider={company.provider} />
                    <span>{SSO_PROVIDER_LABELS[company.provider]}</span>
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <div className="options otp-resend">
            <button type="button" className="otp-link" onClick={reset}>Cancel</button>
          </div>
        </div>
      )}

      {step.kind === 'redirecting' && (
        <p id="rp-sso-panel" className="message-text otp-info rp-sso-redirect" role="status">
          Opening {SSO_PROVIDER_LABELS[step.provider]} sign-in…
        </p>
      )}
    </div>
  );
}

export default SsoSignIn;
