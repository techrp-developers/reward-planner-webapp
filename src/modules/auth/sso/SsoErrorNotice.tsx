import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ssoErrorMessage } from './ssoContract';
import './sso.css';

/**
 * Shows why single sign-on did not finish when the backend returns to /login?sso_error=<code>, then
 * removes the parameter from the address. The raw code is never displayed; OTP sign-in stays usable.
 */
export function SsoErrorNotice() {
  const location = useLocation();
  const navigate = useNavigate();
  const [message, setMessage] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get('sso_error');
    if (code === null) return;
    setMessage(ssoErrorMessage(code));
    params.delete('sso_error');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state });
  }, [location, navigate]);

  if (!message) return null;
  return (
    <div className="rp-sso-notice" role="alert" data-testid="sso-error">
      <p>{message}</p>
      <button type="button" className="otp-link" onClick={() => setMessage('')}>Dismiss</button>
    </div>
  );
}

export default SsoErrorNotice;
