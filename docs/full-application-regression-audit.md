# Reward Planners Web App — Full Application Regression Audit

Date: 28 November 2026 · Branch: `pradip-code` (uncommitted working tree) · Local: `http://localhost:5173/employee-login/`

## How to read this report

Every result has an evidence label:

| Label | Meaning |
|---|---|
| **Mocked browser** | Real app in Chrome (Playwright) against the local dev server; every API call answered by test fixtures, every write blocked or mocked. |
| **Unit** | Node tests running the real modules with mocked network. |
| **Static review** | Code read; behaviour inferred, not executed. |
| **Live read-only** | Request to the real backend without credentials (route existence, CORS, cookies, public spec). No account, order, payment, wallet or Wishlist data was touched. |
| **Unverified** | Needs a signed-in employee, Razorpay test mode or the backend team. |

Mocked tests prove the frontend behaves correctly against the assumed API contract. They do not prove the live backend behaves that way, so no module below is declared production-ready on mocked evidence alone.

---

## Status update (28 Nov 2026, after the audit)

C2, C3, H1 and M1 (shopping checkout) have been fixed in `CheckoutPage.tsx`, with a new `shoppingPayment.ts` helper and an optional request config on the shopping payment helpers in `cartCheckoutApi.ts`. They are verified by `scripts/check-shopping-payment-browser.mjs` (12 sections) and `scripts/test-shopping-payment.mjs`, **with mocked payments only**. A live check in Razorpay test mode is still needed, and so is the backend's real `/v1/payment/*` response format (not in the published spec).

H2, H3, H4 and M2 have also been fixed:
- **H2:** cart variant IDs are never substituted.
- **H3:** the Service Detail sidebar is sticky again, and the global header stays fixed on that page.
- **H4:** sticky notes are stored per employee.
- **M2:** the welcome note starts closed, and the account menu sits above notes.

They are verified by `scripts/check-cart-variants-notes-browser.mjs` (7 sections, mocked) and the now-passing `check-services-browser`.

Saved for Later and Games local data are now also kept per employee:
- Both use the server-verified profile ID (`src/utils/employeeKeys.ts`, `src/context/employeeIdentity.ts`).
- Games no longer fall back to employee 37 or the name "Sakshi Chavan". Without a confirmed ID they show a notice, record nothing, and match no one.
- A leaderboard request cancelled by an account switch no longer repaints the previous employee's data.

Verified by `scripts/check-employee-isolation-browser.mjs` (8 sections, mocked) and `scripts/test-games-identity.mjs`. The remaining findings below are unchanged.

### Legacy shared browser data: migration and removal strategy (decision needed, nothing deleted)

These browser-wide keys are **no longer read** by the app. Their data is left in place, because nobody can tell which employee wrote it:

| Key | Old content |
|---|---|
| `rp_sticky_notes_data_v1` | Sticky notes |
| `rp_saved_for_later_v1` | Cart Saved for Later |
| `rp_quiz_user_stats`, `rp_quiz_dynamic_leaderboard` | Local Quiz stats and leaderboard cache |
| `rp_sudoku_user_stats`, `rp_sudoku_dynamic_leaderboard` | Local Sudoku stats and leaderboard cache |

Options, in order of safety:
1. **Leave as is (current state).** Nothing is shown or moved. The data stays readable on that device through browser developer tools.
2. **Opt-in import (sticky notes and Saved for Later only).** After a verified sign-in, if a legacy key exists, ask: "Notes saved on this device before [date] were not linked to an account. Add them to your notes?", with **Add to my notes**, **Delete them** and **Not now**. Import only on an explicit choice, then delete the legacy key. On shared devices anyone signing in could claim them, so this suits personal devices only.
3. **Scheduled removal (recommended for the game keys and for shared devices).** In a later release, delete the legacy keys on start-up, after announcing it to employees. The game keys hold cached and locally invented scores, not employee content, so they can be removed without import.

Deleting or importing any of this needs explicit approval. Removal is one `localStorage.removeItem` per key in `restoreStoredSession` (`src/api/authStorage.ts`), next to the existing legacy-token clean-up.

## 1. Executive summary

- **Automated regression is green apart from one real UI bug.** All 63 unit tests pass. Of the 12 mocked browser suites, 11 pass. `check-services-browser` fails on the Service Detail sidebar (H3). One of the 11, the order-details suite, needed a re-run because of a flaky timeline tolerance (L1), and the insurance suite passes only after test-only fixes (L3). Full and Services TypeScript checks report 0 errors, ESLint is clean on all source files, and the production build succeeds.
- **A route sweep found no crashes or layout breakage.** It covered 28 routes × 3 widths (84 page loads). There were no uncaught errors, no blank or error screens, no horizontal overflow, no failed assets and no unexpected sign-outs.
- **Most serious finding (security):** a 365-day customer access token for employee user 37 is hard-coded in 22 git-tracked scripts and 2 tracked build bundles, and it is in git history.
- **Most serious functional risks:** in **shopping (product) checkout**, static review found that payment success can be shown without backend confirmation, and that an order is cancelled while Razorpay still lets the customer retry payment. Services checkout already handles both correctly.
- **Confirmed UI regression:** the Service Detail booking sidebar no longer stays in view while scrolling. A merge (`c530b16`) removed the page root element its CSS depends on.
- **Not a frontend bug:** the CORS failure seen during this audit came from a temporary preview server on port 4317 (§8.4).

## 2. Modules audited

Authentication (OTP-only, session, refresh, multi-tab, logout); Products, variants and Wishlist; Cart and shopping checkout; Shopping Orders; Services (catalogue, cart, checkout, Razorpay boundary, post-payment redirect, documents, timeline, support and cancellation, insurance quotes); BBPS orders and operators; Profile navigation; Wallet and fitness (data layer and rendering); responsiveness, console errors and request volume; tooling.

## 3. Results

| Area | Result | Evidence |
|---|---|---|
| OTP-only login, Send/Verify, wrong/expired code, rate limit, duplicate requests | Pass | Mocked browser (12 sections), unit |
| Session refresh, browser restart, multi-tab, token renewal (single shared refresh), logout, Back after logout, account switch | Pass | Mocked browser, unit (21 auth tests) |
| Real OTP login on :5173 | Pass (reported by the user) | Live, signed in |
| Products: listing, details, variants, images | Pass (render only) | Route sweep (empty data); data mapping only via Wishlist and order fixtures |
| Wishlist: add, remove, list, heart sync, Profile modal, View Product, refresh, restart, per-user isolation | Pass | Mocked browser (9 sections), unit |
| Wishlist against the live backend | Unverified | Routes confirmed live (401 without token); response shapes unknown |
| Cart and shopping checkout | **Fail (static review)** | No automated test exists; see C2, C3, H1, H2, M1 |
| Shopping Orders incl. ORD-163 (₹1626.07 + ₹33 − ₹162 = ₹1497.07, cancelled; no refund assumed) | Pass | Mocked browser (`check-order-categories`) |
| Services: payment success dialog, redirect, highlight, View Order, documents, submission dialog, timeline, support/cancel, parent/child mapping | Pass | Mocked browser (`check-service-postpayment` 12 sections, order history and details suites) |
| Marriage Certificate fixture (parent `d6dc9064-…`, child 137 / `SP-ORD-1137`, 3 docs, Documents Submitted) | Pass | Unit (`verify-marriage-certificate-order`) and mocked browser (same shape, placeholder parent ID) |
| Services: catalogue, category, search, caching | Pass | `check-services` |
| **Service Detail booking sidebar** | **Fail** | Mocked browser and layout probe (H3) |
| Insurance quotes (Health, Super Top-Up, Personal Accident) | Pass after test fixes | Mocked browser; test was stale (L3) |
| BBPS: history, search/filters, pagination, details, statuses, distinct refunds, Back, retry; operators and FASTag | Pass | Mocked browser |
| Profile navigation matrix, Wishlist entry, direct URL, refresh, Back/Forward, isolation | Pass | Mocked browser (5 sections), unit |
| Wallet, Step Counter, fitness profile data normalisation | Pass | Unit |
| Wallet and fitness pages render (no crash) | Pass | Route sweep |
| Wallet and fitness with real data | Unverified | Needs a signed-in employee |
| Responsive 390 / 820 / 1440 px | Pass | Route sweep plus per-suite overflow checks |
| Chat | Blocked | WebSocket cannot be mocked by the current harness (M4) |
| Legacy `verify-*` / `capture-*` scripts | Not run (deliberately) | They use the hard-coded live token (C1) |

## 4. Bugs identified

### Critical

**C1 — Hard-coded long-lived employee access token in the repository** *(Live read-only: claims decoded only; the token was not used)*
- Where: 22 tracked files in `scripts/` (e.g. `verify-r-logo-account-menu.mjs`, `capture-final-chat.mjs`, `test-chat-module.mjs`) and 2 tracked bundles in `scratch/quiz-clarity-build/assets/` (`authApi-*.js`, `index-*.js`). Also in git history (`8428aad`, `2d5b729`, `d37782c`, …).
- Claims: `user_id 37`, `role customer`, `company_id 1`, issued 2026-10-27, **expires 2027-10-27 (365 days)**.
- Why it matters: anyone with repository access can act as that employee until October 2027. The old bundle shows a past build of the app shipped with a token compiled into `authApi`. It also suggests the backend issues year-long access tokens (see §8.2).
- ~~Current `src/` and `dist/` contain no tokens.~~ Correction (2026-12-01): the committed HEAD still has it in `src/modules/chat/services/chatApi.ts` (`DEV_FALLBACK_TOKEN`, used when no session exists and in the chat WebSocket URL) and in `dist/assets/index-BdBwPQ39.js`. **The live site serves that bundle**: `https://rewardplanners.com/employee-login/assets/index-BdBwPQ39.js` contained the token on 2026-12-01 (checked by match only). The token is on GitHub in `origin/main` and `origin/pradip-code`, first committed in `23d771e` (2026-10-29), and also appears in `0f24a22`, `4fb7b86`, `6a692ac` and the checkpoint commits.
- Fix: (backend) revoke this token or rotate the signing secret. Remove the token from the scripts and replace it with mocked sessions or an environment variable that is never committed. Delete `scratch/quiz-clarity-build`. Consider purging the token from git history.
- **Status (2026-12-01): cleaned in the working tree; backend revocation and redeploy pending.**
  - The 21 legacy scripts now read `RP_TEST_ACCESS_TOKEN` through `scripts/testAccessToken.mjs` and exit if it's unset.
  - The token was blanked in the 2 `scratch/quiz-clarity-build` bundles and the untracked `.tmp/` build. The working-tree `chatApi.ts` already has no fallback. The new `dist` build contains no token.
  - `npm run check:secrets` (`scripts/check-no-committed-tokens.mjs`) fails if a JWT-shaped value appears in any tracked or unignored file. `.gitignore` now covers `/.env.local`, `/.env.*.local` and `/.tmp/`.
  - Still open (admin action):
    1. Invalidate the access token. `POST /v1/auth/logout-all` is documented to invalidate refresh tokens only, so a stateless JWT stays valid until 2027-10-27 unless the backend denylists it (or bumps a per-user token version for user 37) or rotates the JWT signing secret. Rotating the secret signs everyone out.
    2. Deploy a build from the cleaned tree so the live bundle stops serving it.
    3. Shorten access-token lifetime (365 days → minutes or hours, with refresh).
    4. Optionally purge history (needs approval and a force-push, and every clone and fork keeps a copy, so revocation is what actually protects the account).

**C2 — Shopping checkout reports payment success without backend confirmation** *(Static review)*
- Where: `src/modules/ecommerce/CheckoutPage.tsx:411` and `:424`.
- `verifyRes?.success !== false` treats any verify response that doesn't explicitly say `false` (e.g. `{}`) as paid, then empties the cart and navigates to success. The fallback accepts `statusRes?.success === true` even when the payment status is `pending`.
- Also: no check that the Razorpay order ID in the callback matches the created order, duplicate callbacks aren't guarded, and there's no session-change guard.
- Fix: reuse the Services rule (`isServicePaymentVerified` in `src/api/servicePaymentStatus.ts`): success only on an explicit paid/captured/verified status for the same order; guard duplicate callbacks and session changes.
- Testing: a mocked browser suite modelled on `check-service-postpayment`.

**C3 — Shopping order cancelled while Razorpay still allows retry** *(Static review; confirm with Razorpay test mode)*
- Where: `CheckoutPage.tsx:445-451`.
- On `payment.failed`, the app calls `cancelPendingPaymentOrder(orderId)` immediately. Razorpay keeps its checkout open after a failed attempt so the customer can retry, so a successful retry could capture money for an order already cancelled.
- Fix: don't cancel on `payment.failed`; cancel (or leave pending for the backend to expire) only on dismissal, matching Services checkout.

### High

**H1 — Zero-payable shortcut trusts a client-side amount** *(Static review)*
- Where: `CheckoutPage.tsx:335`, `:375`.
- If the fresh quote has no payable field, `latestPayable` falls back to the amount shown on screen. If that is ₹0, the order is treated as fully covered by RP Coins and the success page opens without any payment step or backend confirmation.
- Fix: decide from the order-creation response (or the backend's payment status), never from a client fallback; treat a missing payable amount as an error.

**H2 — Cart can add the wrong variant** *(Static review)*
- Where: `src/context/CartContext.tsx:146-155` (falls back to `Number(product_id) || 1`); `src/components/product/ProductCard.tsx` (Add to Cart falls back to `item.id`, `id`, `1`).
- When no variant ID is available, the **product ID is sent as `variant_id`**. Variant IDs are global (product 1606 has variant 1855), so this can add a different product's variant or fail silently. Failures only `console.error`; the card shows no error.
- Fix: require a real variant ID (open the product to choose otherwise); show add-to-cart failures.

**H3 — Service Detail booking sidebar no longer stays in view** *(Mocked browser and layout probe; reproducible)*
- Symptom: `check-services-browser` fails "Sidebar ending remains anchored while document continues scrolling". On `/services/detail/2` at 1280×600 the sidebar scrolls away with the page (top 160 → −1040 px over 1200 px of scrolling).
- Root cause: merge commit `c530b16` ("merging code conflicts") replaced the page root `<div ref={detailRootRef} className="service-detail …">` with a plain wrapper (`ServiceDetailPage.tsx:415`). Without `.service-detail`:
  1. `--service-sticky-top` is undefined, so `top: min(var(--service-sticky-top), …)` is invalid and computes to `auto` (no sticking);
  2. the `body:has(.service-detail)` rule that switches ancestors from `overflow-x: hidden` to `clip` never applies, so `main` and two wrappers become non-scrolling scroll containers;
  3. `detailRootRef` is never attached, so header and sidebar height measurement is skipped.
- Fix (small, not applied): put `ref={detailRootRef}` and `service-detail` back on the root wrapper at `ServiceDetailPage.tsx:415`. Review visually, because `.service-detail` also sets a page background.
- Testing: re-run `check-services-browser`.

**H4 — Sticky notes leak between employees on a shared browser** *(Static review)*
- Where: `src/components/stickyNotes/StickyNotesContext.tsx` stores all notes under one key (`rp_sticky_notes_data_v1`) in `localStorage`, not scoped to the employee and not cleared on logout.
- The next employee who signs in on the same browser sees the previous employee's notes.
- Fix: scope the key by user ID (or store notes server-side) and clear on logout; decide whether notes count as personal data.

### Medium

- **M1 — Shopping checkout has no synchronous double-submit guard or session guard** *(Static review)*. `handleProceedToPayment` relies on React state (`loading`) only; Services checkout uses a synchronous gate and session checks. A rapid repeat activation in the same tick could create two orders; a payment callback after logout isn't ignored.
- **M2 — Default sticky note covers page controls for first-time users** *(Mocked browser, verified)*. With no saved notes, an open 320×340 px note (`z-index` 9980) appears top-right. In the insurance flow it intercepted the click on "Edit details" at 1280 px. At 390 px it covers most of the width. Fix: start closed (or minimised) for new users.
- **M3 — Refresh cookie path mismatch (backend)** *(Live read-only, re-verified today)*. `/api/crm/v1/auth/refresh` sets `rp_customer_refresh` with `Path=/v1/auth`, which never matches `/api/crm/v1/auth/*`, so browsers never send the HttpOnly cookie. The app renews with the body refresh token instead (stored in browser storage, a weaker option).
- **M4 — Chat WebSocket could not be verified.** The handshake to `wss://rewardplanners.com/ws/chat` returned 404 (dev) and 500 (preview) with a fake token. The harness cannot mock WebSockets, so it's unknown whether a real token connects. Verify on :5173 while signed in.
- **M5 — Backend returns 500 for a CORS preflight from a non-allowed origin** (should be a clean rejection). Minor backend hygiene; see §8.4.

### Low

- **L1 — Flaky layout assertion.** `check-service-order-details-ui` requires two timeline steps to be within 1 px vertically. It failed once under parallel load (1.1 px) and passed twice when run alone. Allow ~2 px.
- **L2 — Lint tooling.** `eslint .` reports 617 errors, all in build output under `.tmp/` and `scratch/`; source files are clean (0). Add both folders to `globalIgnores`. `.ts/.tsx` files aren't linted at all (no TypeScript ESLint parser); `tsc` is the only check.
- **L3 — Stale insurance test (fixed during the audit, test-only).** `scripts/check-insurance-browser.mjs` predated the `/employee-login/` base (commit `62ca3a8`), mocked the retired `/v1/terms/status` route (the published spec and live backend use `/v1/terms/current-status`), and didn't close the default sticky note. Paths, the mock and note seeding were updated; it now passes fully. No app code changed.
- **L4 — Repeated GETs in dev only.** The dev server shows 3× notification badge/list requests and 4× addresses/user-info/categories per load. That's React StrictMode's double effects; the production preview build showed **no** repeats on 20 loads. No action needed.
- **L5 — Large bundles.** `index` 492 kB, `FirebaseService` 420 kB, `card-chart` 337 kB, `ChatPage` 254 kB (minified). Consider lazy-loading Firebase and charts.
- **L6 — Whitespace.** `git diff --check` flags trailing whitespace in `src/modules/chat/components/ChatConversation.tsx` (lines 1146, 1552).

## 5–6. Root causes, files and routes

| ID | Root cause | Files | Routes |
|---|---|---|---|
| C1 | Test scripts written with a real session token; an old build compiled one in | `scripts/*` (22), `scratch/quiz-clarity-build/assets/*` | — |
| C2, C3, H1, M1 | Shopping checkout predates the hardened Services payment flow | `src/modules/ecommerce/CheckoutPage.tsx`, `src/api/cartCheckoutApi.ts` | `/checkout` |
| H2 | Defensive fallbacks substitute product ID for variant ID | `src/context/CartContext.tsx`, `src/components/product/ProductCard.tsx` | `/store`, `/product/:id`, `/cart` |
| H3 | Page root lost in merge `c530b16` | `src/modules/services/ServiceDetailPage.tsx`, `ServiceDetailPage.css` | `/services/detail/:id` |
| H4, M2 | Global, unscoped, open-by-default sticky note state | `src/components/stickyNotes/StickyNotesContext.tsx` | all |

## 7. API problems

- **Wishlist**: routes exist and require auth (live 401). Response bodies are undocumented in the spec; the reader fails visibly on unknown shapes. `check`, `badge` and `move-to-cart` are unused.
- **Terms**: the working tree correctly uses `/v1/terms/current-status` and `/v1/terms/accept-terms` (spec and live); HEAD still has the retired `/v1/terms/status`.
- **Spec coverage**: the published Swagger (`/api/crm/api-docs/`) documents a response body for 1 of 192 operations.

## 8. Authentication and security

### 8.1 Verified (mocked browser and unit)
OTP-only UI everywhere (no password field, switch or forgot link); a session starts only from backend-issued tokens; renewal is single-flight; network errors never sign out; a 403 never signs out; renewal requires both refresh and access token to be refused before ending the session; 30-day client cap; multi-tab sync of logout, switch and renewal; logout clears local state first and sends `{ refreshToken }` to `/v1/auth/logout` (per the published `AuthLogoutRequest`); Back after logout shows the login page.

### 8.2 Backend items still open
- **Session lifetime**: the frontend caps sessions at 30 days from sign-in. The server's lifetimes are unconfirmed. The token in C1 had a **365-day** access lifetime; if current tokens are similar, a leaked access token stays valid for a year whatever the frontend does.
- **Server-side revocation**: logout now sends the refresh token per the spec. Whether the backend revokes it, and whether stateless access tokens can be revoked at all, is unverified.
- **Refresh cookie path**: see M3.

### 8.3 Security items to action
C1 (token in repository), H4 (sticky note leak), M3 (cookie path).

### 8.4 CORS incident during this audit — environment issue, not a frontend bug
- To compare production request counts, the audit ran `vite preview` on port **4317**. `vite.config.ts` sets `server.open: true`, which `vite preview` also uses, so a browser opened at `http://localhost:4317/employee-login/`.
- The live backend's CORS allows `http://localhost:5173` (preflight 204 with matching `Access-Control-Allow-Origin` and credentials) and rejects `http://localhost:4317` (preflight **500**). The live OTP request from that tab was therefore blocked.
- Nothing was changed in CORS, authentication, cookies or configuration. The preview server was stopped; later previews use `--open false` and mocked APIs only. Authorised live checks should use :5173.

## 9. Responsive findings

- Route sweep (mocked, empty data), 28 routes at 390/820/1440 px: no horizontal overflow, no blank pages, no error screens, no uncaught errors, no failed assets.
- Suite-level checks at 390/820/1440 px (orders, services, Wishlist, Profile, login): pass. Insurance at 320/375/768/1280/1440 px: pass.
- Issue: the default sticky note covers content, worst at 390 px (M2).
- Limitation: empty mock data checks layout chrome and empty states, not dense real data.

## 10. Tests and build

| Check | Result |
|---|---|
| Unit (`node --test`, 12 files: auth, chat auth/features/voice, login errors, navigation, profile navigation, Wishlist ×2, wallet, step counter, fitness profile) | 63 / 63 pass |
| `check-auth-browser` | 12 / 12 pass |
| `check-profile-navigation-browser` | 5 / 5 pass |
| `check-wishlist-heart-browser` | 9 / 9 pass |
| `check-order-categories` (Shopping incl. ORD-163, Service, BBPS) | 3 / 3 pass |
| `check-service-postpayment` | 12 / 12 pass |
| `check-service-order-history-ui` | 7 / 7 pass |
| `check-service-order-details-ui` | Pass when run alone (×2); flaky under load (L1) |
| `check-services` | Pass |
| `check-services-browser` | **Fail: H3** |
| `check-bbps-operators-browser` | Pass |
| `check-insurance-browser` | Pass after test-only fixes (L3) |
| `verify-marriage-certificate-order` | Pass |
| `audit-route-sweep` (new, mocked) dev | 84 loads: no crashes/overflow; dev-only repeated GETs |
| `audit-route-sweep` production preview | 20 loads: 0 findings |
| `tsc --noEmit` / `tsc -p tsconfig.services.json` | 0 errors / 0 errors |
| ESLint (source) | 0 errors (617 only in build output, L2) |
| `npm run build` | Success |

Not run: `check-mutualfund-browser*` and `check-calculator-layout-browser` (they need an external Chrome with remote debugging on :9223); legacy unmocked `verify-*` / `capture-*` / `inspect-*` scripts (they use the C1 token against the live backend).

Files changed by this audit (test and report only, no app code): `scripts/check-insurance-browser.mjs` (L3), new `scripts/audit-route-sweep.mjs`, this report.

## 11. Critical and high-priority fixes (approval needed)

1. C1: revoke or rotate the token; remove it from scripts and bundles.
2. C2, C3, H1, M1: harden shopping checkout using the Services checkout pattern, with a new mocked browser suite.
3. H3: restore the Service Detail root element and ref (small change; visual review needed).
4. H2: stop substituting product IDs for variant IDs; show add-to-cart errors.
5. H4: scope sticky notes per employee and clear them on logout.

## 12. Medium and low-priority improvements

M2 sticky note closed by default · M4 verify chat WebSocket live on :5173 · L1 loosen the timeline tolerance · L2 ESLint ignores and a TS lint setup · L5 code-split Firebase and charts · L6 whitespace.

## 13. Backend limitations

Refresh cookie path (M3); token lifetimes and the 365-day token evidence (§8.2); server-side revocation on logout; Wishlist response bodies undocumented; CORS preflight 500 for disallowed origins (M5); chat WebSocket behaviour unverified (M4); spec documents almost no responses.

## 14. Recommended next actions

1. Today: revoke the C1 token; decide on the shopping checkout hardening (C2, C3, H1).
2. With approval: the H3 one-line fix, then H2 and H4.
3. Signed-in check on :5173 (read-only): Wishlist list response, chat connection, Wallet and fitness with real data.
4. With Razorpay test mode: confirm C3 and verify the hardened shopping checkout end to end.
5. Backend team: cookie path, token lifetimes, logout revocation, CORS preflight status, response schemas in the spec.
