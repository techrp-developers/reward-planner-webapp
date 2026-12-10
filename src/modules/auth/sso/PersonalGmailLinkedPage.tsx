import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import rpLogo from '../../../assets/rp_logo_crisp.png';
import { PERSONAL_GMAIL_ENABLED, readLinkResult } from './personalGmail';
import { ssoErrorMessage, SSO_ERROR_GENERIC } from './ssoContract';
import '../premium/LoginPremium.css';
import './sso.css';

const LINK_FAILED_GENERIC = 'Your Gmail account could not be linked. Please try again from the sign-in page.';

/**
 * /sso/personal-google/linked: where the backend returns after a Gmail linking attempt, with
 * ?status=success or ?status=error&sso_error=<code>. Only known codes get specific text; the raw
 * code is never shown.
 */
export function PersonalGmailLinkedPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const result = useMemo(() => readLinkResult(location.search), [location.search]);

  let title: string;
  let detail: string;
  let ok = false;
  if (!PERSONAL_GMAIL_ENABLED) {
    title = 'Gmail sign-in is not available';
    detail = 'Please sign in with a one-time code.';
  } else if (result?.status === 'success') {
    ok = true;
    title = 'Your personal Gmail is linked';
    detail = 'Next time, choose “Continue with personal Gmail” on the sign-in page.';
  } else {
    title = 'Your Gmail wasn’t linked';
    const message = result?.status === 'error' && result.code ? ssoErrorMessage(result.code) : SSO_ERROR_GENERIC;
    detail = message === SSO_ERROR_GENERIC ? LINK_FAILED_GENERIC : message;
  }

  return (
    <div className="rpl rp-sso-page">
      <div className="rpl-backdrop" aria-hidden="true">
        <span className="rpl-orb rpl-orb-a" />
        <span className="rpl-orb rpl-orb-b" />
      </div>
      <main className="rp-sso-card" data-testid="gmail-linked">
        <img src={rpLogo} alt="Reward Planners" width={72} height={72} className="rp-sso-card-logo" />
        <h1>{title}</h1>
        <p role={ok ? 'status' : 'alert'}>{detail}</p>
        {isAuthenticated ? (
          <button type="button" className="rp-sso-card-btn" onClick={() => navigate('/', { replace: true })}>Continue to dashboard</button>
        ) : (
          <button type="button" className="rp-sso-card-btn" onClick={() => navigate('/login', { replace: true })}>Back to sign in</button>
        )}
      </main>
    </div>
  );
}

export default PersonalGmailLinkedPage;
