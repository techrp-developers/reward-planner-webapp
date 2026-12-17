import { useEffect, useSyncExternalStore } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import rpLogo from '../../../assets/rp_logo_crisp.png';
import { EMPLOYEE_SSO_ENABLED } from './ssoConfig';
import { beginExchange, getExchangeState, getHandoffFlow, subscribeExchange, takeHandoffCode } from './ssoHandoff';
import { PERSONAL_GMAIL_ENABLED } from './personalGmail';
import { exchangeErrorMessage } from './ssoMessages';
import '../premium/LoginPremium.css';
import './sso.css';

/**
 * /sso/callback: where the backend returns after a successful Google Workspace or Microsoft sign-in,
 * or (with flow=personal-google in the fragment) a personal Gmail sign-in. Each flow has its own
 * switch and exchange route.
 * main.tsx has already taken the one-time code out of the address bar. It is exchanged once, the
 * session starts exactly as after OTP sign-in, and the employee goes to the dashboard.
 */
export function SsoCallbackPage() {
  const { loginWithSso, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const exchange = useSyncExternalStore(subscribeExchange, getExchangeState);
  const flow = getHandoffFlow();
  const enabled = flow === 'personal-google' ? PERSONAL_GMAIL_ENABLED : EMPLOYEE_SSO_ENABLED;

  useEffect(() => {
    if (!enabled) return;
    // StrictMode runs this twice; the code can be taken only once and beginExchange runs only once.
    const code = takeHandoffCode();
    if (code) beginExchange(() => loginWithSso(code, flow), exchangeErrorMessage);
  }, [enabled, flow, loginWithSso]);

  if (enabled && (exchange.status === 'success' || (exchange.status === 'idle' && isAuthenticated))) {
    return <Navigate to="/" replace />;
  }

  const backToSignIn = () => navigate('/login', { replace: true });
  let title = 'Signing you in…';
  let detail = '';
  if (!enabled) {
    title = flow === 'personal-google' ? 'Gmail sign-in is not available' : 'Single sign-on is not available';
    detail = 'Please sign in with a one-time code.';
  } else if (exchange.status === 'error') {
    title = 'We couldn’t sign you in';
    detail = exchange.message;
  } else if (exchange.status === 'idle') {
    title = 'This sign-in link is no longer valid';
    detail = 'Sign-in links work once. Please sign in again.';
  }
  const working = enabled && exchange.status === 'pending';

  return (
    <div className="rpl rp-sso-page">
      <div className="rpl-backdrop" aria-hidden="true">
        <span className="rpl-orb rpl-orb-a" />
        <span className="rpl-orb rpl-orb-b" />
      </div>
      <main className="rp-sso-card" data-testid="sso-callback">
        <img src={rpLogo} alt="Reward Planners" width={72} height={72} className="rp-sso-card-logo" />
        <h1>{title}</h1>
        {working ? (
          <div role="status" className="rp-sso-card-status">
            <span className="rp-sso-spinner" aria-hidden="true" />
            <span>Completing your sign-in securely.</span>
          </div>
        ) : (
          <>
            <p role="alert">{detail}</p>
            <button type="button" className="rp-sso-card-btn" onClick={backToSignIn}>Back to sign in</button>
          </>
        )}
      </main>
    </div>
  );
}

export default SsoCallbackPage;
