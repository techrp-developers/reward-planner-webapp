// src/context/AuthContext.jsx
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { loginUser, registerUser, fetchUserInfo, checkTermsStatus, acceptTerms, requestLoginOtp, verifyLoginOtp, revokeSession } from '../api/authApi';
import { exchangePersonalGoogleCode, exchangeSsoCode } from '../api/ssoApi';
import { readLinkOutcome, type LinkOutcome } from '../modules/auth/sso/personalGmail';
import type { HandoffFlow } from '../modules/auth/sso/ssoHandoff';
import api, { advanceApiSession, getApiSession } from '../api/client';
import {
  clearStoredSession, isSessionPastMaxAge, persistSignIn, readAccessToken, readRefreshToken, restoreStoredSession,
  STORED_SESSION_KEY, syncStoredSession,
} from '../api/authStorage';
import { queryClient } from '../queryClient';
import { invalidCredentialsMessage, loginUnavailableMessage, LoginResponseError } from '../modules/auth/loginErrors';

const AuthContext = createContext(null);

const readCachedProfile = () => {
  try {
    const cached = sessionStorage.getItem('rp_user_profile');
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  // Restores the persisted sign-in (new tab or browser restart) before anything renders or fetches.
  const [token, setToken] = useState(() => restoreStoredSession());
  const [user, setUser] = useState(readCachedProfile);
  const [loading, setLoading] = useState(() => Boolean(readAccessToken()));
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [stepCounterSession, setStepCounterSession] = useState(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalView, setAuthModalView] = useState('login'); // 'login' | 'register' | 'otp' | 'forgot' | 'terms'

  const hydrateUser = useCallback(async () => {
    const session = getApiSession();
    const storedToken = readAccessToken();

    if (!storedToken) {
      queryClient.removeQueries({ queryKey: ['step-counter'] });
      setToken(null);
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      // 15-second timeout for session hydration to allow live database queries to complete reliably
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Session hydration timeout')), 15000)
      );
      const res = await Promise.race([fetchUserInfo(), timeoutPromise]);
      if (session !== getApiSession()) return;

      if (res?.success || res?.data) {
        const userData = res.data || res.user || res;
        setUser(userData);
        try {
          sessionStorage.setItem('rp_user_profile', JSON.stringify(userData));
        } catch {}

        // Check terms
        try {
          const termsRes = await checkTermsStatus(userData);
          if (session !== getApiSession()) return;
          if (termsRes && termsRes.terms_accepted === false) {
            setTermsAccepted(false);
            setAuthModalView('terms');
            setAuthModalOpen(true);
          } else {
            setTermsAccepted(true);
          }
        } catch {
          if (session === getApiSession()) setTermsAccepted(true);
        }
      }
    } catch (err) {
      // The API client ends the session (and notifies via rp_session_expired) only when the
      // backend rejects it; a timeout or dropped connection keeps the employee signed in.
      if (session === getApiSession()) console.warn('Session hydration failed.', err?.response?.status);
    } finally {
      if (session === getApiSession()) setLoading(false);
    }
  }, []);

  const resetSignedOutState = useCallback(() => {
    void queryClient.cancelQueries();
    queryClient.clear();
    setStepCounterSession((session) => session + 1);
    delete api.defaults.headers.common.Authorization;
    setToken(null);
    setUser(null);
    setLoading(false);
    setTermsAccepted(true);
  }, []);

  useEffect(() => {
    hydrateUser();

    const handleSessionExpired = () => {
      clearStoredSession();
      resetSignedOutState();
      setAuthModalView('login');
      setAuthModalOpen(true);
    };

    // Sign-out, a different sign-in, or renewed tokens in another tab.
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORED_SESSION_KEY) return;
      const change = syncStoredSession();
      if (change === 'signed-out') {
        advanceApiSession();
        resetSignedOutState();
      } else if (change === 'switched') {
        advanceApiSession();
        void queryClient.cancelQueries();
        queryClient.clear();
        setStepCounterSession((session) => session + 1);
        setToken(readAccessToken());
        setUser(null);
        setLoading(true);
        void hydrateUser();
      }
    };

    // A session that reaches the 30-day limit while the page stays open ends without waiting for a request.
    const ageCheck = window.setInterval(() => {
      if (readAccessToken() && isSessionPastMaxAge()) {
        advanceApiSession();
        handleSessionExpired();
      }
    }, 60_000);

    // A profile that could not load while offline loads once the connection returns.
    const handleOnline = () => {
      if (readAccessToken() && !sessionStorage.getItem('rp_user_profile')) void hydrateUser();
    };

    window.addEventListener('rp_session_expired', handleSessionExpired);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('rp_session_expired', handleSessionExpired);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(ageCheck);
    };
  }, [hydrateUser, resetSignedOutState]);

  // Starts a session only from tokens the backend issued after verifying the credentials or OTP.
  const establishSession = async (res, identifier) => {
    const accessToken = res?.accessToken || res?.token || res?.data?.accessToken || res?.data?.token;
    const refreshToken = res?.refreshToken || res?.data?.refreshToken;

    if (typeof accessToken !== 'string' || !accessToken) {
      if (res?.success === false || res?.status === false) {
        const detail = typeof res.message === 'string' ? res.message.trim() : '';
        throw new LoginResponseError(detail || invalidCredentialsMessage);
      }
      throw new LoginResponseError(loginUnavailableMessage);
    }

    advanceApiSession();
    void queryClient.cancelQueries();
    queryClient.clear();
    setStepCounterSession((session) => session + 1);
    persistSignIn(accessToken, typeof refreshToken === 'string' ? refreshToken : undefined);
    setToken(accessToken);
    api.defaults.headers.common.Authorization = `Bearer ${accessToken}`;

    // Set immediate basic fallback user profile while hydration completes
    const cleanId = String(identifier || '').trim();
    setUser({
      name: cleanId.includes('@') ? cleanId.split('@')[0] : cleanId,
      email: cleanId.includes('@') ? cleanId : undefined,
      phone: !cleanId.includes('@') ? cleanId : undefined,
    });

    const session = getApiSession();
    await hydrateUser();
    if (session === getApiSession()) setAuthModalOpen(false);
    return res;
  };

  const login = async (identifier, password) => establishSession(await loginUser({ identifier, password }), identifier);

  const requestOtp = (identifier: string) => requestLoginOtp(identifier);

  const loginWithOtp = async (identifier: string, otp: string) => establishSession(await verifyLoginOtp(identifier, otp), identifier);

  // Single sign-on: the backend's one-time handoff code is exchanged for the same session payload
  // as OTP sign-in, and the session starts through the same path.
  // flow 'personal-google' (personal Gmail) uses its own exchange route; the payload is the same.
  const loginWithSso = async (code: string, flow: HandoffFlow = 'company') => {
    const res = flow === 'personal-google' ? await exchangePersonalGoogleCode(code) : await exchangeSsoCode(code);
    const email = [res?.user?.email, res?.data?.user?.email, res?.data?.email, res?.email]
      .find((value) => typeof value === 'string' && value.includes('@'));
    return establishSession(res, email ?? '');
  };

  // OTP sign-in that also asks to link a personal Gmail (only when the employee chose to). The
  // employee is signed in exactly as by loginWithOtp. The one-time link token is returned to the
  // caller, which submits it straight away; it is never stored here. The session is saved before
  // this returns, so it survives the trip to Google; the profile keeps loading in the background.
  const loginWithOtpAndLinkGmail = async (identifier: string, otp: string): Promise<LinkOutcome> => {
    const res = await verifyLoginOtp(identifier, otp, { linkPersonalGoogle: true });
    const outcome = readLinkOutcome(res);
    const accessToken = res?.accessToken || res?.token || res?.data?.accessToken || res?.data?.token;
    if (!('linkToken' in outcome) || typeof accessToken !== 'string' || !accessToken) {
      await establishSession(res, identifier);
      return outcome;
    }
    establishSession(res, identifier).catch(() => undefined);
    return outcome;
  };

  const register = async (payload) => {
    const res = await registerUser(payload);
    return res;
  };

  // Ends the session here first, so no pending request or refresh can restore it, then asks the
  // backend to end it too.
  const logout = async () => {
    const accessToken = readAccessToken();
    const refreshToken = readRefreshToken();
    advanceApiSession();
    clearStoredSession();
    resetSignedOutState();
    if (accessToken || refreshToken) await revokeSession(accessToken, refreshToken).catch(() => undefined);
  };

  const handleAcceptTerms = async () => {
    try {
      await acceptTerms();
      setTermsAccepted(true);
      setAuthModalOpen(false);
    } catch (err) {
      console.error('Failed to accept terms', err);
    }
  };

  const openAuth = (view = 'login') => {
    setAuthModalView(view);
    setAuthModalOpen(true);
  };

  const closeAuth = () => {
    if (!termsAccepted && token) return; // Prevent closing if terms must be accepted
    setAuthModalOpen(false);
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading,
        isAuthenticated: Boolean(token),
        stepCounterSession,
        termsAccepted,
        authModalOpen,
        authModalView,
        login,
        requestOtp,
        loginWithOtp,
        loginWithSso,
        loginWithOtpAndLinkGmail,
        register,
        logout,
        hydrateUser,
        handleAcceptTerms,
        openAuth,
        closeAuth,
        setAuthModalView,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
