// src/modules/auth/LoginPage.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import LockOutlined from '@mui/icons-material/LockOutlined';
import VerifiedUserOutlined from '@mui/icons-material/VerifiedUserOutlined';
import { useAuth } from '../../context/AuthContext';
import OtpLoginForm from './OtpLoginForm';
import rpLogo from '../../assets/rp_logo_crisp.png';
import WelcomeFlipCard from './premium/WelcomeFlipCard';
import { EMPLOYEE_SSO_ENABLED } from './sso/ssoConfig';
import SsoSignIn from './sso/SsoSignIn';
import SsoErrorNotice from './sso/SsoErrorNotice';
import { PERSONAL_GMAIL_ENABLED } from './sso/personalGmail';
import PersonalGmailSignIn, { PersonalGmailButton } from './sso/PersonalGmailSignIn';
import './LoginPage.css';
import './premium/LoginPremium.css';

// Employees sign in with their registered mobile number or email and a one-time code only.
export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  // Gmail linking chosen by the employee via "Link this Gmail now" in the not-linked notice.
  const [linkGmail, setLinkGmail] = useState(false);
  const startLinking = () => {
    setLinkGmail(true);
    window.setTimeout(() => document.getElementById('otp-identifier')?.focus(), 0);
  };

  // If already logged in and on a protected redirect route (not explicitly /login), redirect to target
  useEffect(() => {
    if (!authLoading && isAuthenticated && location.pathname !== '/login') {
      const redirectPath = location.state?.from?.pathname || '/';
      navigate(redirectPath, { replace: true });
    }
  }, [isAuthenticated, authLoading, navigate, location]);

  return (
    <div className="rpl">
      <div className="rpl-backdrop" aria-hidden="true">
        <span className="rpl-orb rpl-orb-a" />
        <span className="rpl-orb rpl-orb-b" />
        <span className="rpl-orb rpl-orb-c" />
      </div>

      <main className="rpl-main">
        <div className="rpl-panel">
          {/* Hero: the original Reward Planners R, lit on a pearl stage. The whole welcome panel is a
              two-sided card that turns over to show one testimonial at a time (when any qualify). */}
          <WelcomeFlipCard>
            <div className="rpl-stage">
              <span className="rpl-stage-halo" aria-hidden="true" />
              <span className="rpl-stage-disc" aria-hidden="true" />
              <img src={rpLogo} className="rpl-logo" width={256} height={256} alt="Reward Planners logo" />
              <span className="rpl-stage-floor" aria-hidden="true" />
            </div>
            <div className="rpl-wordmark">Reward Planners</div>
            <h1>Hello, Welcome!</h1>
            <p>Access your corporate perks, rewards and benefits</p>
          </WelcomeFlipCard>

          {/* Sign-in */}
          <section className="rpl-card auth-panel">
            <span className="rpl-pill"><LockOutlined sx={{ fontSize: 14 }} /> Employee sign-in</span>
            <div className="panel-intro">
              <h2>Welcome Back!</h2>
              <p>Login securely with your registered mobile number or email.</p>
            </div>

            {isAuthenticated && (
              <div className="rpl-signed-in">
                <span>
                  Logged in as <strong>{user?.name || user?.email || user?.phone || 'Employee'}</strong>
                </span>
                <button type="button" onClick={() => navigate('/')}>
                  Dashboard →
                </button>
              </div>
            )}

            {/* Single sign-on appears only when VITE_ENABLE_EMPLOYEE_SSO=true, personal Gmail only when
                VITE_ENABLE_PERSONAL_GMAIL=true (and the backend says so); OTP sign-in stays first. */}
            {(EMPLOYEE_SSO_ENABLED || PERSONAL_GMAIL_ENABLED) && (
              <SsoErrorNotice onStartLinking={PERSONAL_GMAIL_ENABLED ? startLinking : undefined} />
            )}

            {PERSONAL_GMAIL_ENABLED && linkGmail ? (
              <OtpLoginForm onSignedIn={() => navigate('/', { replace: true })} linkPersonalGoogle
                onCancelLink={() => setLinkGmail(false)}
                onLinkFailed={(code) => navigate(`/sso/personal-google/linked?status=error&sso_error=${encodeURIComponent(code)}`, { replace: true })} />
            ) : (
              <OtpLoginForm onSignedIn={() => navigate('/', { replace: true })} />
            )}

            {/* With company SSO on, the Gmail "G" sits beside the Microsoft icon in one row. */}
            {EMPLOYEE_SSO_ENABLED ? (
              <SsoSignIn leadingIcons={PERSONAL_GMAIL_ENABLED ? <PersonalGmailButton /> : undefined} />
            ) : PERSONAL_GMAIL_ENABLED && <PersonalGmailSignIn />}

            <p className="rpl-card-note">
              <VerifiedUserOutlined sx={{ fontSize: 15 }} aria-hidden="true" />
              One-time code sign-in. No password needed.
            </p>
          </section>
        </div>
      </main>

      <footer className="rpl-footer">© {new Date().getFullYear()} Reward Planners</footer>
    </div>
  );
};

export default LoginPage;
