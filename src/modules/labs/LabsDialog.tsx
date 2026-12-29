import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FlaskConical, LoaderCircle, ShieldCheck } from 'lucide-react';
import { requestLabsLink } from '../../api/labsApi';
import { useAuth } from '../../context/AuthContext';
import { formatWait, slowOpenFailure, type LabsFailure } from './labsLaunch';

/** If Labs has not replaced this page by then, stop and offer Retry. */
const OPEN_LIMIT_MS = 30_000;

type Props = {
  onClose: () => void;
  onComingSoon: () => void;
  /** Time before which the server asked us not to try again. Kept by the parent so reopening does not skip it. */
  waitUntil: number;
  onWait: (until: number) => void;
};

export default function LabsDialog({ onClose, onComingSoon, waitUntil, onWait }: Props) {
  const { logout } = useAuth() as { logout: () => Promise<void> };
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const openTimer = useRef(0);
  const [agreed, setAgreed] = useState(false);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<LabsFailure | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      request.current?.abort();
      request.current = null;
      window.clearTimeout(openTimer.current);
      element?.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);

  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  useEffect(() => {
    if (!wait) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [wait > 0]);

  const openLabs = async () => {
    // The ref blocks a second click before React has re-rendered the disabled button.
    if (!agreed || request.current || Date.now() < waitUntil) return;
    const controller = new AbortController();
    request.current = controller;
    setOpening(true);
    setFailure(null);
    const fail = (reason: LabsFailure) => {
      request.current = null;
      setOpening(false);
      setFailure(reason);
      if (reason.wait) {
        setNow(Date.now());
        onWait(Date.now() + reason.wait * 1000);
      }
      if (reason.comingSoon) onComingSoon();
    };
    const result = await requestLabsLink(controller.signal);
    if (!result || controller.signal.aborted) return;
    if ('failure' in result) return fail(result.failure);
    openTimer.current = window.setTimeout(() => {
      openTimer.current = 0;
      window.stop();
      fail(slowOpenFailure);
    }, OPEN_LIMIT_MS);
    window.location.assign(result.url);
  };

  const close = () => {
    if (openTimer.current) window.stop(); // the browser is already on its way to Labs
    onClose();
  };

  const canOpen = !failure || failure.retry;
  return (
    <dialog ref={dialog} className="labs-dialog" onCancel={close} aria-labelledby="labs-title" aria-describedby="labs-about">
      <div className="labs-head">
        <span aria-hidden="true"><FlaskConical /></span>
        <div>
          <h2 id="labs-title">Labs</h2>
          <p id="labs-about">Book lab tests with our partner LabStack.</p>
        </div>
      </div>
      <p className="labs-notice">
        <ShieldCheck aria-hidden="true" />
        <span>Your name, mobile number, email, date of birth, gender and address will be shared with LabStack.</span>
      </p>
      <label className="labs-agree">
        <input type="checkbox" checked={agreed} disabled={opening} onChange={(event) => setAgreed(event.target.checked)} />
        I agree
      </label>
      {failure && (
        <div className="labs-error" role="alert">
          {failure.message}
          {failure.profile && <> Check <Link to="/profile">your profile</Link> or contact your HR or support team.</>}
        </div>
      )}
      <div className="labs-actions">
        {canOpen && (
          <button type="button" className="labs-primary" onClick={() => void openLabs()} disabled={!agreed || opening || wait > 0} aria-busy={opening}>
            {opening && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {opening ? 'Opening Labs…' : wait > 0 ? `Retry in ${formatWait(wait)}` : failure ? 'Retry' : 'Open Labs'}
          </button>
        )}
        {failure?.signIn && <button type="button" className="labs-primary" onClick={() => void logout()}>Sign in again</button>}
        <button type="button" className="labs-secondary" onClick={close}>Cancel</button>
      </div>
      <span className="sr-only" role="status">{opening ? 'Opening Labs…' : ''}</span>
      <p className="labs-back">To return to Reward Planners, use your browser’s Back button.</p>
    </dialog>
  );
}
