import { useEffect, useState } from 'react';
import { Dumbbell, FlaskConical, HeartPulse, Stethoscope } from 'lucide-react';
import LabsDialog from './LabsDialog';
import { LABS_ENABLED } from './labsFlag';
import './labs.css';

/** Health & Wellness row above the Step Counter banner. Same pattern as the Essentials row. */
export default function WellnessNav() {
  const [open, setOpen] = useState(false);
  const [comingSoon, setComingSoon] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);

  // Back from Labs can restore this page exactly as it was left ("Opening Labs…"), so close the popup.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) setOpen(false); };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const soon = (label: string, Icon: typeof Dumbbell) => (
    <span key={label} className="wellness-item is-soon" aria-disabled="true">
      <i aria-hidden="true"><Icon /></i>{label}<em>Coming soon</em>
    </span>
  );

  return (
    <>
      <nav className="wellness-row" aria-label="Health & Wellness">
        {!LABS_ENABLED || comingSoon ? soon('Labs', FlaskConical) : (
          <button type="button" className="wellness-item is-labs" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <i aria-hidden="true"><FlaskConical /></i>Labs
          </button>
        )}
        <span className="wellness-item" aria-current="page"><i aria-hidden="true"><HeartPulse /></i>Wellness</span>
        {soon('Gym', Dumbbell)}
        {soon('Consultancy', Stethoscope)}
      </nav>
      {LABS_ENABLED && open && (
        <LabsDialog
          onClose={() => setOpen(false)}
          onComingSoon={() => setComingSoon(true)}
          waitUntil={waitUntil}
          onWait={setWaitUntil}
        />
      )}
    </>
  );
}
