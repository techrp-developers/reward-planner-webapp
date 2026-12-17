# Employee single sign-on (Google Workspace and Microsoft Entra ID)

Status (2026-12-09): the frontend is implemented and **switched off**. It matches the backend SSO contract verified from the backend source on 2026-12-09, and is tested with mocked responses in that format. No real Google or Microsoft sign-in has been tested yet. Nothing in production changes until the steps at the end are done.

## Backend contract (verified from the backend source)

| Step | Request | Response |
|---|---|---|
| Discover | `POST /api/crm/v1/auth/sso/discover` `{ "email": "…" }` | `{ success: true, data: { mode: "none" } }`, or `{ …, data: { mode: "redirect", provider: "google" \| "microsoft", companyId: number } }`, or `{ …, data: { mode: "choose", companies: [ { companyId, companyName, provider } ] } }` |
| Start | Browser navigation to `GET /api/crm/v1/auth/sso/start?email=<email>&company_id=<companyId>` | The backend picks the provider, sets its browser-bound cookie and redirects to Google or Microsoft |
| Return | `<SSO_FRONTEND_URL>/sso/callback#code=<code>` on success; `<SSO_FRONTEND_URL>/login?sso_error=<code>` on failure | |
| Exchange | `POST /api/crm/v1/auth/sso/exchange` `{ "code": "…" }` | The same session payload as OTP sign-in |

## What employees see when it is on

- The login page keeps the OTP form first. Below it: "or continue with", then **Continue with Google Workspace** and **Continue with Microsoft**.
- Choosing a provider asks for the **work email**. The frontend checks only that it looks like an email, then sends it to discover. The company and provider come only from the backend's answer, never from the email domain.
  - **`mode: "none"`:** "Single sign-on is not set up for this email. Please sign in with a one-time code."
  - **`mode: "redirect"` with the provider the employee clicked:** the browser goes straight to start.
  - **`mode: "redirect"` with the other provider:** "Your company signs in with Microsoft." plus that button. The redirect response has no company name.
  - **`mode: "choose"`:** "Choose one", listing each company with the one provider the backend gave it. Nothing starts until the employee picks. If the same `companyId` appears twice, the first entry is kept, since start takes only the company.
  - **Anything else** (an unknown mode, `success` not `true`, a missing or non-numeric `companyId`, an unknown provider, an empty or invalid company list) counts as "unavailable".
  - **Errors:** invalid email (400/422), not set up (404, which also covers the period before the routes are enabled), too many attempts (429), network failure, server error or unexpected response. Each gets a clear message and no backend text, and OTP stays available.
- **Start:** a full-page navigation (not a fetch) to `GET /v1/auth/sso/start?email=<the checked email, URL-encoded>&company_id=<companyId>`, so the backend can set its browser-bound cookie. No provider is sent; the backend selects it. The backend owns state, nonce, PKCE, client IDs and secrets; the frontend sends none of them.
- **Callback:** `/employee-login/sso/callback#code=<one-time code>`.
  - In `src/main.tsx`, before React renders, the code is moved into memory. The `#fragment` is removed with `history.replaceState`, so it does not stay in the address bar or history.
  - The code is exchanged once (`POST /v1/auth/sso/exchange` `{ "code": … }`), even under React StrictMode.
  - The session then starts through the same `establishSession` as OTP sign-in: same storage, refresh, profile loading, terms check and logout. The employee lands on the dashboard (`/`).
  - The code is never written to localStorage or sessionStorage, query parameters, logs or analytics.
  - On failure, the employee sees a friendly message and **Back to sign in**. A reused, expired, missing or malformed code reads "This sign-in link is no longer valid".
- **Failure return:** `/employee-login/login?sso_error=<code>` shows a notice above the OTP form ("cancelled" for `access_denied`, a general message otherwise). The parameter is then removed from the address. The raw value is never displayed.

## Files

| File | Role |
|---|---|
| `src/modules/auth/sso/ssoContract.ts` | **The only place with the backend contract.** Discovery request/response, start parameters, code format and sso_error messages |
| `src/modules/auth/sso/ssoConfig.ts` | `VITE_ENABLE_EMPLOYEE_SSO` switch |
| `src/modules/auth/sso/ssoHandoff.ts` | Code capture, fragment removal, exchange-once guard |
| `src/modules/auth/sso/ssoMessages.ts` | Employee-facing error messages |
| `src/modules/auth/sso/SsoSignIn.tsx`, `SsoErrorNotice.tsx`, `SsoCallbackPage.tsx`, `sso.css` | UI |
| `src/api/ssoApi.ts` | discover / exchange calls (with credentials) and start URL |
| `src/api/endpoints.ts`, `src/api/client.ts` | SSO paths; SSO calls are treated as auth routes (a 401 never triggers session recovery) |
| `src/context/AuthContext.tsx` | `loginWithSso(code)`, reusing `establishSession` |
| `src/router/AppRouter.tsx` | `/sso/callback` route (signed in and signed out) |
| `src/modules/auth/LoginPage.tsx` | Shows the notice and the buttons only when SSO is on |
| `scripts/test-sso.mjs`, `scripts/check-sso-browser.mjs` | Tests |

## Still to confirm with the backend before switching on

The request and response shapes above are verified. These details are not:

1. **Exchange response fields:** the frontend reads `accessToken` (or `token`) and `refreshToken`, at the top level or under `data`, exactly as for OTP sign-in. Optionally it reads `user.email`, used only for the brief name shown before the profile loads.
2. **Exchange error statuses:** the frontend treats 400/401/403/404/410/422 as "link expired or already used", and anything else as "temporarily unavailable".
3. **`sso_error` codes:** only `access_denied` has its own message; every other code gets a general one. Add the backend's codes to `SSO_ERROR_MESSAGES` for specific wording.
4. **Handoff code format:** the frontend accepts 8–2048 URL-safe characters (`A–Z a–z 0–9 . _ ~ + / = -`).
5. **Cookies:** the backend's browser-bound SSO cookie must have a `Path` covering `/api/crm/v1/auth/sso/`, plus `Secure` and `SameSite=Lax`. The existing refresh cookie uses `Path=/v1/auth`, which never matches the public `/api/crm/...` URLs.
6. **Unknown emails:** for an unknown email, does discover answer `mode: "none"` (which doesn't reveal accounts), or an error?

Update `ssoContract.ts` (and `ssoMessages.ts` for statuses) if any of these differ, then rerun the tests.

## Backend configuration (backend team)

- `SSO_FRONTEND_URL=https://rewardplanners.com/employee-login`: the app's base path, with no trailing slash. The backend then redirects to `/employee-login/sso/callback#code=…` and `/employee-login/login?sso_error=…`, which the existing `.htaccess` already sends to the app.
- Google and Microsoft OAuth redirect URIs registered at the providers: the backend callbacks `https://rewardplanners.com/api/crm/v1/auth/sso/google/callback` and `…/microsoft/callback`.
- Client IDs and secrets stay on the backend. Never put them in `VITE_` variables.

## Switching it on

1. Confirm points 1–6 above and adjust `ssoContract.ts` if needed.
2. Test against a staging or local backend with real Google Workspace and Entra ID test tenants. The automated tests use mocked responses only; no real identity-provider sign-in has been tested yet.
3. Build with `VITE_ENABLE_EMPLOYEE_SSO=true` (for example in `.env.production.local`, or in the build environment).
4. Run the checks below, then deploy as usual (see `docs/deployment-employee-login-2026-12-01.md`).

## Tests

```
node --experimental-strip-types --test scripts/test-sso.mjs
SSO_ON_ORIGIN=<dev server with VITE_ENABLE_EMPLOYEE_SSO=true>/employee-login SSO_OFF_ORIGIN=<default dev server>/employee-login node scripts/check-sso-browser.mjs
```

The browser test answers or blocks every backend call. It covers:
- callback success, failures and code handling;
- `sso_error`;
- discovery for `none`, `redirect` (same provider and other provider) and `choose`, the start URL (`email` and `company_id` only), plus each error;
- keyboard use and the layout at 390, 820 and 1440px;
- the off state.
