// src/api/authApi.js
import api, { getApiSession } from './client';
import { ENDPOINTS, API_BASE_URL } from './endpoints';
import axios from 'axios';

export const loginUser = async ({ identifier, password }) => {
  const cleanId = String(identifier || '').trim();
  const isEmail = cleanId.includes('@');
  const payload = {
    email: isEmail ? cleanId : undefined,
    phone: !isEmail ? cleanId : undefined,
    login: cleanId,
    identifier: cleanId,
    password,
  };
  // withCredentials lets the browser keep the backend's HttpOnly refresh cookie when it issues one.
  const res = await api.post(ENDPOINTS.auth.login, payload, { withCredentials: true });
  return res.data;
};

const identityPayload = (identifier: string) => {
  const cleanId = String(identifier || '').trim();
  return cleanId.includes('@') ? { email: cleanId } : { phone: cleanId };
};

/** Asks the backend to send a sign-in code to an eligible employee account. */
export const requestLoginOtp = async (identifier: string) => {
  const res = await api.post(ENDPOINTS.auth.requestOtp, identityPayload(identifier), { withCredentials: true });
  return res.data;
};

/**
 * Verifies a sign-in code. The session is established from the backend's response only.
 * linkPersonalGoogle (only when the employee explicitly chose to link a personal Gmail) adds
 * link_personal_google: true; the request is otherwise unchanged.
 */
export const verifyLoginOtp = async (identifier: string, otp: string, options?: { linkPersonalGoogle?: boolean }) => {
  const body = { ...identityPayload(identifier), otp, ...(options?.linkPersonalGoogle ? { link_personal_google: true } : {}) };
  const res = await api.post(ENDPOINTS.auth.verifyOtp, body, { withCredentials: true });
  return res.data;
};

/**
 * Tells the backend the session has ended. Sent with the signed-out session's own access token
 * (and the HttpOnly refresh cookie, where the browser holds one), outside the shared interceptors
 * so a newer session can never be affected. Best effort: local sign-out never waits on it.
 */
export const revokeSession = async (accessToken: string | null, refreshToken?: string | null) => {
  // Published contract (AuthLogoutRequest): { refreshToken } identifies the session to revoke.
  await axios.post(`${API_BASE_URL}${ENDPOINTS.auth.logout}`, refreshToken ? { refreshToken } : {}, {
    withCredentials: true,
    timeout: 8000,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
};

export const registerUser = async (payload) => {
  const res = await api.post(ENDPOINTS.auth.register, payload);
  return res.data;
};

export const fetchUserInfo = async () => {
  const res = await api.get(ENDPOINTS.auth.userInfo);
  return res.data;
};

export const activateAccount = async ({ email, phone }: { email?: string; phone?: string } = {}) => {
  const clean = String(email || phone || '').trim();
  const isEmail = clean.includes('@');
  const res = await api.post(ENDPOINTS.auth.activateAccount, {
    email: isEmail ? clean : undefined,
    phone: !isEmail ? clean : undefined,
  });
  return res.data;
};

export const verifyActivationOtp = async ({
  email,
  phone,
  otp,
}: {
  email?: string;
  phone?: string;
  otp: string;
}) => {
  const clean = String(email || phone || '').trim();
  const isEmail = clean.includes('@');
  const res = await api.post(ENDPOINTS.auth.verifyActivationOtp, {
    email: isEmail ? clean : undefined,
    phone: !isEmail ? clean : undefined,
    otp,
  });
  return res.data;
};

export const setPassword = async ({
  email,
  phone,
  password,
}: {
  email?: string;
  phone?: string;
  password: string;
}) => {
  const clean = String(email || phone || '').trim();
  const isEmail = clean.includes('@');
  const res = await api.post(ENDPOINTS.auth.setPassword, {
    email: isEmail ? clean : undefined,
    phone: !isEmail ? clean : undefined,
    password,
  });
  return res.data;
};

export const forgotPassword = async ({ email }) => {
  const res = await api.post(ENDPOINTS.auth.forgotPassword, {
    email: String(email || '').trim(),
  });
  return res.data;
};

export const verifyForgotPasswordOtp = async ({ email, otp }) => {
  const res = await api.post(ENDPOINTS.auth.verifyForgotPasswordOtp, {
    email: String(email || '').trim(),
    otp,
  });
  return res.data;
};

export const resetPassword = async ({ email, newPassword }) => {
  const res = await api.post(ENDPOINTS.auth.resetPassword, {
    email: String(email || '').trim(),
    newPassword,
  });
  return res.data;
};

let termsStatusUnavailable = false;
let pendingTermsStatus: { session: number; promise: Promise<unknown> } | null = null;

export const checkTermsStatus = async (profile?: { terms_accepted?: unknown }) => {
  if (typeof profile?.terms_accepted === 'boolean') return { terms_accepted: profile.terms_accepted };
  // Retain the existing compatibility fallback for backends without this route.
  // Share concurrent checks (including StrictMode hydration) and stop rechecking a missing route.
  if (termsStatusUnavailable) return { terms_accepted: true };
  const session = getApiSession();
  if (pendingTermsStatus?.session !== session) {
    const promise = api.get(ENDPOINTS.terms.status)
      .then((res) => res.data)
      .catch((error: unknown) => {
        if (axios.isAxiosError(error) && error.response?.status === 404) termsStatusUnavailable = true;
        return { terms_accepted: true };
      })
      .finally(() => {
        if (pendingTermsStatus?.session === session) pendingTermsStatus = null;
      });
    pendingTermsStatus = { session, promise };
  }
  return pendingTermsStatus.promise as Promise<{ terms_accepted?: boolean }>;
};

export const acceptTerms = async () => {
  const res = await api.post(ENDPOINTS.terms.accept);
  return res.data;
};

export const updateProfile = async (formData) => {
  const res = await api.put(ENDPOINTS.auth.profile, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return res.data;
};

export const deleteCustomer = async () => {
  const res = await api.delete('/v1/auth/delete-customer');
  return res.data;
};

export const changePassword = async ({ currentPassword, newPassword }) => {
  const res = await api.put(ENDPOINTS.auth.changePassword, {
    currentPassword,
    newPassword,
  });
  return res.data;
};

export const fetchUserAddresses = async () => {
  try {
    const res = await api.get(ENDPOINTS.auth.addresses);
    return res.data;
  } catch (err) {
    return { success: false, data: [] };
  }
};

export const fetchCompanyBirthdays = async (params?: {
  company_id?: string | number;
  user_id?: string | number;
  companyId?: string | number;
  userId?: string | number;
  company_name?: string;
  companyName?: string;
}) => {
  // 1. Direct query to live database via /v1/auth/birthdays on live API server
  try {
    const res = await api.get(ENDPOINTS.auth.birthdays, { params });
    const payload = res?.data?.data || res?.data;
    if (payload && (Array.isArray(payload) || payload.all || payload.upcoming || payload.today)) {
      const today = Array.isArray(payload.today) ? payload.today : [];
      const upcoming = Array.isArray(payload.upcoming) ? payload.upcoming : [];
      const all = Array.isArray(payload.all) ? payload.all : (Array.isArray(payload) ? payload : [...today, ...upcoming]);
      return {
        companyId: payload.companyId || params?.company_id || params?.companyId || null,
        companyName: payload.companyName || params?.company_name || params?.companyName || null,
        today,
        upcoming,
        all,
        todayCount: payload.todayCount ?? today.length,
        upcomingCount: payload.upcomingCount ?? upcoming.length,
      };
    }
  } catch (err) {
    console.warn('Could not fetch from /v1/auth/birthdays:', err);
  }

  // 2. Mobile App Parity: Fetch from /v1/auth/user-info (which returns birthday_employees, today_birthdays, upcoming_birthdays)
  try {
    const infoRes = await api.get(ENDPOINTS.auth.userInfo);
    const infoData = infoRes?.data?.data || infoRes?.data?.user || infoRes?.data;
    if (infoData) {
      const today = Array.isArray(infoData.today_birthdays) ? infoData.today_birthdays : [];
      const upcoming = Array.isArray(infoData.upcoming_birthdays) ? infoData.upcoming_birthdays : [];
      const all = Array.isArray(infoData.birthday_employees)
        ? infoData.birthday_employees
        : [...today, ...upcoming];

      return {
        companyId: infoData.company_id || infoData.company?.id || params?.company_id || null,
        companyName: infoData.company_name || infoData.company?.name || params?.company_name || null,
        today,
        upcoming,
        all,
        todayCount: infoData.today_birthday_count ?? today.length,
        upcomingCount: infoData.upcoming_birthday_count ?? upcoming.length,
      };
    }
  } catch (err) {
    console.warn('Could not fetch birthdays from /v1/auth/user-info:', err);
  }

  return {
    companyId: null,
    companyName: null,
    today: [],
    upcoming: [],
    all: [],
    todayCount: 0,
    upcomingCount: 0,
  };
};

export const sendBirthdayWishApi = async ({
  employeeId,
  recipientUserId,
  message,
}: {
  employeeId?: string | number;
  recipientUserId?: string | number;
  message?: string;
}) => {
  try {
    const res = await api.post(ENDPOINTS.auth.sendBirthdayWish, {
      employeeId,
      recipientUserId,
      message,
    });
    return res.data;
  } catch (err) {
    console.warn('Could not post birthday wish to endpoint:', err);
    return { success: false };
  }
};
