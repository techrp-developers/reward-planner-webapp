import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '../../context/AuthContext';
import { getLoginErrorMessage, invalidCredentialsMessage, LoginResponseError } from './loginErrors';
import { checkIdentifier, sanitizeIdentifierInput, type IdentifierCheck } from './loginIdentifier';
import { suggestEmail } from './emailTypo';
import { submitLinkToken } from './sso/personalGmail';
import { personalGoogleLinkStartUrl } from '../../api/ssoApi';

// Wait before offering Resend. The backend also rate-limits these requests; a 429 lengthens the
// wait to whatever the backend reports.
const RESEND_WAIT_SECONDS = 30;
const sentMessage = 'If your employee account is eligible, a code has been sent.';
const codeRejectedMessage = 'That code is incorrect or has expired. Check it or request a new code.';

function backendWaitSeconds(error: unknown) {
  if (!isAxiosError(error) || error.response?.status !== 429) return undefined;
  const headers = error.response.headers ?? {};
  const value = Number(headers['retry-after'] ?? headers['ratelimit-reset']);
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : 60;
}

type OtpLoginFormProps = {
  onSignedIn: () => void;
  /**
   * Personal Gmail linking, set only when the employee explicitly chose "Link your personal Gmail".
   * The OTP steps are the same; after the code is verified the browser goes to Google to pick the
   * Gmail account. Without it the form behaves exactly as plain OTP sign-in.
   */
  linkPersonalGoogle?: boolean;
  onCancelLink?: () => void;
  /** Signed in, but the backend did not issue a link token (its error code). */
  onLinkFailed?: (code: string) => void;
};

function LinkNotice({ onCancel, disabled }: { onCancel?: () => void; disabled: boolean }) {
  return (
    <div className="rp-pg-link-notice" role="status" data-testid="gmail-link-notice">
      <p><strong>Linking your personal Gmail.</strong> Verify with a one-time code first; you will then choose your Gmail account at Google.</p>
      {onCancel && <button type="button" className="otp-link" disabled={disabled} onClick={onCancel}>Cancel linking</button>}
    </div>
  );
}

/** Email/mobile → OTP → verify. The session starts only after the backend verifies the code. */
export function OtpLoginForm({ onSignedIn, linkPersonalGoogle = false, onCancelLink, onLinkFailed }: OtpLoginFormProps) {
  const { requestOtp, loginWithOtp, loginWithOtpAndLinkGmail } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [identifierTouched, setIdentifierTouched] = useState(false);
  const [identifierNotice, setIdentifierNotice] = useState('');
  // An address the user chose to keep although its domain looked misspelt.
  const [keptEmail, setKeptEmail] = useState('');
  const identifierInput = useRef<HTMLInputElement>(null);
  const [sentTo, setSentTo] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | 'leaving' | null>(null);
  const inFlight = useRef(false);
  const [wait, setWait] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const otpInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const identifierCheck = checkIdentifier(identifier);
  const identifierProblem = identifierCheck.valid ? null : (identifierCheck as Extract<IdentifierCheck, { valid: false }>);
  const identifierInvalid = identifier.trim() !== '' && identifierProblem !== null;
  // Mistakes that can't be fixed by typing more show at once; incomplete input shows after leaving the field.
  const identifierMessage = identifierNotice
    || (identifierInvalid && (identifierProblem.definite || identifierTouched) ? identifierProblem.message : '');
  // A valid email whose domain looks misspelt (e.g. @gmai.com) needs the user's choice before sending.
  const validValue = identifierProblem ? '' : (identifierCheck as Extract<IdentifierCheck, { valid: true }>).value;
  const emailSuggestion = identifierCheck.kind === 'email' && validValue ? suggestEmail(validValue) : null;
  const typoPending = emailSuggestion !== null && validValue !== keptEmail;
  const showTypo = typoPending && identifierTouched;

  const send = async (target: string) => {
    if (inFlight.current || wait > 0) return;
    // Checked again here, immediately before the request: malformed input never reaches the OTP API.
    const check = checkIdentifier(target);
    if (!check.valid) {
      if (check.kind === 'empty') setErrorMsg(check.message);
      else setIdentifierTouched(true);
      return;
    }
    if (check.kind === 'email' && suggestEmail(check.value) && check.value !== keptEmail) {
      setIdentifierTouched(true); // shows "Did you mean ...?" instead of sending
      return;
    }
    inFlight.current = true;
    setBusy('send');
    setErrorMsg('');
    setInfoMsg('');
    try {
      const res = await requestOtp(check.value);
      if (res?.success === false) throw Object.assign(new Error(res.message || 'The code could not be sent.'), { shown: true });
      setSentTo(check.value);
      setOtp('');
      setWait(RESEND_WAIT_SECONDS);
      setInfoMsg(typeof res?.message === 'string' && res.message.trim() ? res.message.trim() : sentMessage);
      window.setTimeout(() => otpInput.current?.focus(), 0);
    } catch (error) {
      const backendWait = backendWaitSeconds(error);
      if (backendWait) setWait(backendWait);
      setErrorMsg((error as { shown?: boolean })?.shown ? (error as Error).message : getLoginErrorMessage(error));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const code = otp.trim();
    if (!/^\d{4,8}$/.test(code)) {
      setErrorMsg('Enter the code you received.');
      return;
    }
    inFlight.current = true;
    setBusy('verify');
    setErrorMsg('');
    try {
      if (linkPersonalGoogle) {
        const outcome = await loginWithOtpAndLinkGmail(sentTo, code);
        if ('linkToken' in outcome) {
          // Straight to the backend in a POST body; the token is not kept anywhere.
          setBusy('leaving');
          submitLinkToken(personalGoogleLinkStartUrl(), outcome.linkToken);
          return;
        }
        onLinkFailed?.(outcome.linkError);
        return;
      }
      await loginWithOtp(sentTo, code);
      onSignedIn();
    } catch (error) {
      setOtp('');
      setInfoMsg('');
      // The backend's own message (e.g. "Invalid or expired OTP") is shown when it sends one.
      const message = getLoginErrorMessage(error);
      setErrorMsg(message === invalidCredentialsMessage && !(error instanceof LoginResponseError) ? codeRejectedMessage : message);
      otpInput.current?.focus();
    } finally {
      inFlight.current = false;
      setBusy((current) => (current === 'leaving' ? current : null));
    }
  };

  if (!sentTo) {
    return (
      <form onSubmit={(event) => { event.preventDefault(); void send(identifier); }} noValidate>
        {linkPersonalGoogle && <LinkNotice onCancel={onCancelLink} disabled={busy !== null} />}
        <div className="form-group">
          <label htmlFor="otp-identifier" className="sr-only">Registered Mobile Number or Email</label>
          <input id="otp-identifier" ref={identifierInput} type="text" inputMode="email" placeholder="Registered Mobile Number or Email" autoComplete="username"
            aria-invalid={identifierMessage ? true : undefined}
            aria-describedby={identifierMessage ? 'otp-identifier-msg' : showTypo ? 'otp-identifier-typo' : undefined}
            value={identifier}
            onBlur={() => setIdentifierTouched(true)}
            // Enter can't submit while Send OTP is disabled, so show why instead.
            onKeyDown={(event) => { if (event.key === 'Enter') setIdentifierTouched(true); }}
            onChange={(event) => {
              const inputType = (event.nativeEvent as InputEvent).inputType ?? '';
              const pasted = inputType === 'insertFromPaste' || inputType === 'insertFromDrop';
              const next = sanitizeIdentifierInput(event.target.value, identifier, pasted);
              setIdentifier(next.value);
              setIdentifierNotice(next.notice);
              setErrorMsg('');
            }} />
        </div>
        {identifierMessage && <p id="otp-identifier-msg" role="alert" className="error message-text">{identifierMessage}</p>}
        {showTypo && (
          <div role="alert">
            <p id="otp-identifier-typo" className="message-text otp-info" style={{ marginBottom: 2, overflowWrap: 'anywhere' }}>
              Did you mean <strong>{emailSuggestion}</strong>?
            </p>
            <div className="options otp-resend" style={{ margin: '0 0 10px', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="otp-link" disabled={busy !== null}
                onClick={() => { setIdentifier(emailSuggestion); setKeptEmail(''); setIdentifierNotice(''); setErrorMsg(''); identifierInput.current?.focus(); }}>
                Use suggested email
              </button>
              <button type="button" className="otp-link" disabled={busy !== null}
                onClick={() => { setKeptEmail(validValue); setErrorMsg(''); identifierInput.current?.focus(); }}>
                Use this email anyway
              </button>
            </div>
          </div>
        )}
        {errorMsg && <p role="alert" className="error message-text">{errorMsg}</p>}
        <button type="submit" className="auth-btn" disabled={busy !== null || wait > 0 || identifierInvalid || typoPending}>
          {busy === 'send' ? 'Sending code...' : wait > 0 ? `Send code in ${wait}s` : 'Send OTP'}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} noValidate>
      {linkPersonalGoogle && <LinkNotice onCancel={busy === null ? onCancelLink : undefined} disabled={busy !== null} />}
      <p className="otp-sent-to">
        Code requested for <strong>{sentTo}</strong>{' '}
        <button type="button" className="otp-link" disabled={busy !== null}
          onClick={() => { setSentTo(''); setOtp(''); setErrorMsg(''); setInfoMsg(''); }}>
          Change
        </button>
      </p>
      <div className="form-group">
        <label htmlFor="login-otp" className="sr-only">One-time code</label>
        <input id="login-otp" ref={otpInput} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8}
          placeholder="Enter OTP" value={otp}
          onChange={(event) => { setOtp(event.target.value.replace(/\D/g, '')); setErrorMsg(''); }} />
      </div>
      {infoMsg && <p role="status" className="message-text otp-info">{infoMsg}</p>}
      {errorMsg && <p role="alert" className="error message-text">{errorMsg}</p>}
      <button type="submit" className="auth-btn" disabled={busy !== null}>
        {busy === 'leaving' ? 'Opening Google...' : busy === 'verify' ? 'Verifying...' : linkPersonalGoogle ? 'Verify & link Gmail' : 'Verify & Login'}
      </button>
      <div className="options otp-resend">
        <button type="button" className="otp-link" disabled={busy !== null || wait > 0} onClick={() => void send(sentTo)}>
          {busy === 'send' ? 'Sending...' : wait > 0 ? `Resend OTP in ${wait}s` : 'Resend OTP'}
        </button>
      </div>
    </form>
  );
}

export default OtpLoginForm;
