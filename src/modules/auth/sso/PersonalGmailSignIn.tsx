import { useEffect, useState } from 'react';
import { fetchPersonalGoogleEnabled, personalGoogleStartUrl } from '../../../api/ssoApi';
import './sso.css';
import './personalGmail.css';

/** Google's four-colour "G" mark, drawn inline (decorative: the button carries the label). */
function GoogleGIcon() {
  return (
    <svg className="rp-pg-icon" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function usePersonalGmailEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    fetchPersonalGoogleEnabled().then((on) => { if (active) setEnabled(on); }, () => undefined);
    return () => { active = false; };
  }, []);
  return enabled;
}

/**
 * "Continue with personal Gmail": the icon-only Google button on its own, for a row of sign-in icons
 * (SsoSignIn puts it beside Microsoft). For employees who already linked a Gmail account; linking
 * starts from the not-linked notice ("Link this Gmail now", SsoErrorNotice). Shown only when the
 * backend's config says the feature is on; any doubt hides it.
 */
export function PersonalGmailButton() {
  const enabled = usePersonalGmailEnabled();
  const [leaving, setLeaving] = useState(false);

  if (!enabled) return null;

  const signIn = () => {
    setLeaving(true);
    // A full page navigation, so the backend can set its browser-bound cookie and redirect to Google.
    window.location.assign(personalGoogleStartUrl());
  };

  return (
    <>
      <button type="button" className="rp-sso-btn rp-sso-icon-btn rp-pg-btn" onClick={signIn} disabled={leaving}
        aria-label="Continue with personal Gmail" aria-busy={leaving || undefined} data-testid="personal-gmail">
        <GoogleGIcon />
      </button>
      <span className="sr-only" role="status">{leaving ? 'Opening Google…' : ''}</span>
    </>
  );
}

/** The Gmail button with its own "or continue with" divider, for when company SSO is off. */
export function PersonalGmailSignIn() {
  const enabled = usePersonalGmailEnabled();
  if (!enabled) return null;
  return (
    <div className="rp-sso rp-pg">
      <div className="rp-sso-divider"><span>or continue with</span></div>
      <div className="rp-sso-icons"><PersonalGmailButton /></div>
    </div>
  );
}

export default PersonalGmailSignIn;
