# Personal Gmail sign-in (frontend)

Status (2026-12-09):
- Implemented in the frontend and **switched off** (`VITE_ENABLE_PERSONAL_GMAIL=false` by default).
- Built against the backend source in `RewardsPlannerBackend/reward-planners/server`: `personalGoogleController.js`, `personalGoogleService.js`, `authRoute.js` and `authController.verifyActivationOTP`.
- Tested only with mocked backend responses. **No real Google sign-in, linking or security review has been done.**

Company SSO (Google Workspace / Microsoft, `VITE_ENABLE_EMPLOYEE_SSO`, see `employee-sso.md`) is separate and unchanged.

## What employees see when it is on

The option appears only when the build has `VITE_ENABLE_PERSONAL_GMAIL=true` **and** `GET /v1/auth/sso/personal-google/config` answers `{ success: true, data: { enabled: true } }`. Any other answer, a 404 or a network failure hides it.

Under the OTP form (and under the company SSO buttons if those are on):
- **Continue with personal Gmail:** a full-page `GET /v1/auth/sso/personal-google/start` with no parameters. Google's account chooser follows (`prompt=select_account`).
- **Link your personal Gmail**, for first use, chosen explicitly by the employee:
  1. The OTP form switches to linking mode, with a notice and "Cancel linking". The OTP steps are the same.
  2. Verify sends `POST /v1/auth/verify-otp` with `link_personal_google: true`. The backend issues a link token only after a real OTP; the test-account bypass code gets `SSO_LINK_OTP_REQUIRED`.
  3. The response signs the employee in as usual, through the same `establishSession` as OTP sign-in: same storage and refresh.
  4. `personalGoogleLink.linkToken` is immediately submitted by a **top-level HTML form POST** (field `link_token`, `application/x-www-form-urlencoded`) to `/v1/auth/sso/personal-google/link/start`. It is never fetched, and never in a URL, fragment, storage, log or analytics. The token exists in memory only between the response and the form submission.
  5. Google → backend → `/sso/personal-google/linked?status=success` ("Your personal Gmail is linked", Continue to dashboard), or `?status=error&sso_error=<code>`.
  6. If verify-otp returns `personalGoogleLink.error`, no `personalGoogleLink` (backend feature off), or a token that fails the backend's own format check, nothing is submitted. The employee, already signed in, sees the result page with the reason.
- **Signing in with a linked Gmail:** the backend returns to `/sso/callback#code=<code>&flow=personal-google`.
  - The fragment is removed before the app renders.
  - `flow=personal-google` selects `POST /v1/auth/sso/personal-google/exchange` `{ code }`, exchanged once even under StrictMode. The session then starts exactly as after OTP sign-in.
  - A callback with no `flow` is company SSO, unchanged. An unknown `flow` value is never exchanged.
- **Failures sent to `/login?sso_error=<code>`** show a notice above the OTP form. Only known codes get specific text, and the raw code is never shown.

| Code | Message |
|---|---|
| `SSO_PERSONAL_NOT_LINKED` | This Gmail isn't linked yet: sign in with a one-time code, then choose "Link your personal Gmail" |
| `SSO_PERSONAL_WORKSPACE_ACCOUNT` | That is a company Google account: use company sign-in or a one-time code |
| `SSO_PERSONAL_NOT_GMAIL` | Choose a personal @gmail.com account |
| `SSO_LINK_INVALID` | The linking request expired or was already used: sign in with a code again to link |
| `SSO_LINK_ORIGIN_INVALID` | The linking request could not be verified: start again from the sign-in page |
| `SSO_LINK_OTP_REQUIRED` | Linking needs a one-time code sent to you |
| also | `SSO_IDENTITY_CONFLICT`, `SSO_LINK_UNAVAILABLE`, `SSO_PERSONAL_GOOGLE_DISABLED`, `SSO_EMAIL_UNVERIFIED`, `SSO_PROVIDER_DENIED`, `SSO_STATE_INVALID`, `SSO_EMPLOYEE_INACTIVE`, `SSO_ACCOUNT_NOT_ACTIVATED` |

## Differences from the original description

- The callback fragment is `#code=<code>&flow=personal-google` (`personalGoogleController.callback`). The frontend reads `flow` from the fragment.
- `link/start` also accepts JSON, but the frontend uses the form POST as required, since it must be a top-level navigation for the cookie and redirect.
- `link/start` rejects requests whose `Origin` (or `Referer`) does not match the origin of `SSO_FRONTEND_URL` (`SSO_LINK_ORIGIN_INVALID`). From a local dev server (`http://localhost:…`), linking against the production backend will therefore always fail with that code. This is expected.
- `verify-otp` with `link_personal_google: true` **also signs the employee in**, with the normal tokens. Linking is an addition to a normal OTP sign-in, not a separate step.

## Files

| File | Role |
|---|---|
| `src/modules/auth/sso/personalGmail.ts` | Flag, config parsing, link outcome, link-token check, top-level form submission, result-page parameters |
| `src/modules/auth/sso/PersonalGmailSignIn.tsx`, `personalGmail.css` | Button and "Link your personal Gmail" |
| `src/modules/auth/sso/PersonalGmailLinkedPage.tsx` | `/sso/personal-google/linked` |
| `src/modules/auth/OtpLoginForm.tsx` | Optional linking mode (unchanged without it) |
| `src/context/AuthContext.tsx` | `loginWithOtpAndLinkGmail`; `loginWithSso(code, flow)` |
| `src/api/authApi.ts` | `verifyLoginOtp(…, { linkPersonalGoogle })` adds `link_personal_google: true` only then |
| `src/api/ssoApi.ts`, `src/api/endpoints.ts`, `src/api/client.ts` | Routes; the personal exchange is treated as an auth route |
| `src/modules/auth/sso/ssoHandoff.ts`, `SsoCallbackPage.tsx` | `flow` from the fragment; the personal exchange and switch |
| `src/modules/auth/sso/ssoContract.ts`, `ssoMessages.ts` | Error messages |
| `src/modules/auth/LoginPage.tsx`, `src/router/AppRouter.tsx` | Placement; the result-page route (signed in and signed out) |

## Before switching on (backend and operations)

1. The backend has `SSO_PERSONAL_GOOGLE_ENABLED=true` and its Google client set. That client ID and secret live only on the backend, never in this repository or in `VITE_` variables.
2. `SSO_FRONTEND_URL=https://rewardplanners.com/employee-login`. The link origin check compares against its origin, `https://rewardplanners.com`.
3. Google OAuth redirect URI: `https://rewardplanners.com/api/crm/v1/auth/sso/personal-google/callback`.
4. The personal Google database migration (`migrations/20261209_01_create_personal_google_sso.sql`) is applied.
5. Test end to end with real Gmail and Workspace test accounts on staging: link, sign in, not-linked, Workspace account, non-Gmail account, expired link token, replayed code. Get a security review.
6. Build with `VITE_ENABLE_PERSONAL_GMAIL=true`, then run the checks below.

## Tests

```
node --experimental-strip-types --test scripts/test-personal-gmail.mjs
PG_ON_ORIGIN=<dev server with VITE_ENABLE_PERSONAL_GMAIL=true>/employee-login PG_BOTH_ORIGIN=<both flags on>/employee-login PG_OFF_ORIGIN=<default>/employee-login node scripts/check-personal-gmail-browser.mjs
```

The browser test answers or blocks every backend call. It covers:
- the off state and config visibility;
- linking success, the token never leaving the form POST, and linking refusals (bypass, feature off, malformed token, expired or replayed token, wrong origin, conflict);
- the result page with injected codes, cancelling a link, and sign-in with a linked Gmail;
- callback failures and replay, an unknown flow, and the login-page notices;
- the layout at 390, 820 and 1440px, and coexistence with company SSO.
