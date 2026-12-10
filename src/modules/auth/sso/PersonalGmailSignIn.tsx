import { useEffect, useState } from 'react';
import Google from '@mui/icons-material/Google';
import { fetchPersonalGoogleEnabled, personalGoogleStartUrl } from '../../../api/ssoApi';
import './sso.css';
import './personalGmail.css';

type Props = {
  /** The company SSO block (with its "or continue with" divider) is not shown above this one. */
  showDivider: boolean;
  /** The OTP form is currently in "link your personal Gmail" mode. */
  linking: boolean;
  onStartLinking: () => void;
};

/**
 * "Continue with personal Gmail" for employees who already linked a Gmail account, plus the
 * explicit "Link your personal Gmail" choice that puts the OTP form into linking mode. Shown only
 * when the backend's config says the feature is on; any doubt hides it.
 */
export function PersonalGmailSignIn({ showDivider, linking, onStartLinking }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPersonalGoogleEnabled().then((on) => { if (active) setEnabled(on); }, () => undefined);
    return () => { active = false; };
  }, []);

  if (!enabled) return null;

  const signIn = () => {
    setLeaving(true);
    // A full page navigation, so the backend can set its browser-bound cookie and redirect to Google.
    window.location.assign(personalGoogleStartUrl());
  };

  const startLinking = () => {
    onStartLinking();
    window.setTimeout(() => document.getElementById('otp-identifier')?.focus(), 0);
  };

  return (
    <div className="rp-sso rp-pg" data-testid="personal-gmail">
      {showDivider && <div className="rp-sso-divider"><span>or continue with</span></div>}
      <button type="button" className="rp-sso-btn rp-pg-btn" onClick={signIn} disabled={leaving}>
        <Google className="rp-sso-icon rp-pg-icon" aria-hidden="true" />
        <span>{leaving ? 'Opening Google…' : 'Continue with personal Gmail'}</span>
      </button>
      {!linking && (
        <p className="rp-pg-link-prompt">
          First time with Gmail?{' '}
          <button type="button" className="otp-link" onClick={startLinking} disabled={leaving}>Link your personal Gmail</button>
        </p>
      )}
    </div>
  );
}

export default PersonalGmailSignIn;
