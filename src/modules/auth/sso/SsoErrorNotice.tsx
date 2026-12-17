import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ssoErrorMessage } from './ssoContract';
import './sso.css';

type Props = {
  /**
   * Puts the OTP form into "link your personal Gmail" mode. When given, the not-linked notice offers
   * it directly, so the employee does not sign in with a plain code (which never links).
   */
  onStartLinking?: () => void;
};

/**
 * Shows why single sign-on did not finish when the backend returns to /login?sso_error=<code>, then
 * removes the parameter from the address. The raw code is never displayed; OTP sign-in stays usable.
 */
export function SsoErrorNotice({ onStartLinking }: Props = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [notLinked, setNotLinked] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get('sso_error');
    if (code === null) return;
    setMessage(ssoErrorMessage(code));
    setNotLinked(code.toUpperCase() === 'SSO_PERSONAL_NOT_LINKED');
    params.delete('sso_error');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state });
  }, [location, navigate]);

  if (!message) return null;
  const startLinking = notLinked && onStartLinking ? () => { setMessage(''); onStartLinking(); } : null;
  return (
    <div className="rp-sso-notice" role="alert" data-testid="sso-error">
      <p>{message}</p>
      {startLinking && <button type="button" className="otp-link" onClick={startLinking}>Link this Gmail now</button>}
      <button type="button" className="otp-link" onClick={() => setMessage('')}>Dismiss</button>
    </div>
  );
}

export default SsoErrorNotice;
