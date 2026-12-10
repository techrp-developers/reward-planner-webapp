# Fitness release readiness

Step Counter, Measurements, and My Plan are ready for read-only staging smoke tests. Sign-off for saving measurements and goals requires an explicitly approved staging test on a designated employee account. The staging write plan below is pending.

## Verified behavior

The signed-in production preview returned HTTP 200 for all nine Step Counter GETs and for `GET /v1/profile/plan`, `GET /v1/profile/goal`, and `GET /v1/profile/status`. Browser assertions matched today's steps, BMI, all four weekly targets, the saved step goal, and onboarding status to the responses. The preceding authenticated regression also matched the daily activity target. Measurements leaves saved height and weight unavailable because the API omits them.

The earlier isolated browser regression exercised the real forms, Axios client, and React Query hooks with in-memory responses. It verified exact write payloads, input ranges, refetches after success, cache removal on logout and account switch, and cancellation of an earlier account's pending refresh. It sent zero network writes.

An isolated browser session against the production preview verified navigation through Step Counter, Wallet, Profile, and Services at 390, 768, and 1440 px. Direct browser loads of those four routes plus Measurements and My Plan mounted the requested route under `/employee-login/`. The browser observed 68 first-party asset paths without asset or runtime errors. Separate HTTP checks confirmed the entry HTML at seven URLs, including the base, and correct response types for 97 JavaScript and CSS assets from the build manifest.

## Write review

| Route | Request and success validation | Cache after confirmation |
| --- | --- | --- |
| `POST /v1/profile/basic` | `gender` is a supported option, `age` is a whole number from 13 to 120, and `goal_type` is `weight_loss`, `weight_gain`, or `stay_healthy`. Expects `success: true` and `Profile updated`. | Invalidates the employee's fitness profile queries. An active plan query refetches. |
| `POST /v1/profile/body` | `height_cm` is 80–250 and `weight_kg` is 20–300, inclusive. Both accept finite decimals. Expects `Body profile updated`. | Invalidates the employee's fitness profile queries. BMI is read again from the plan. |
| `POST /v1/profile/select-goals` | `daily_steps` is a whole number from 1,000 to 30,000. Expects `Goal set successfully`. | Invalidates the employee's plan, saved goal, onboarding status, and Step Counter queries within the fitness cache. |

Forms prevent duplicate submissions while saving. Validation errors and authorization failures have separate feedback. Errors or unconfirmed responses bypass success invalidation. Mutation retries are disabled by React Query. The shared Axios client still supports its authenticated 401 refresh flow.

## Controlled staging write test

**Prerequisites.** Obtain explicit approval for each route in scope. Use a dedicated staging employee with a known fixture and an approved reset procedure. Confirm the browser's API host is staging. Route fitness notifications to a test sink before testing goal selection. Record status codes and sanitized field names, and keep credentials and employee details out of test evidence.

1. **Baseline.** Use read-only GETs to capture onboarding status, saved goal, and plan state. For a fresh fixture, expect incomplete onboarding, JSON `null` from the goal route, and the documented `Profile not found` plan response. Open Step Counter and My Plan to warm the relevant caches.
2. **Create the profile.** Confirm an out-of-range age is blocked in the form. After approval, submit one valid setup with `{"gender":"other","age":30,"goal_type":"stay_healthy"}`. Check the success confirmation, automatic plan refetch, and transition to the measurement inputs. Check that the saved goal and onboarding status remain at baseline.
3. **Save measurements.** Confirm the form blocks out-of-range height and weight. After approval, submit `{"height_cm":175,"weight_kg":70}` once. Verify the acknowledgement and refetched plan BMI of approximately 22.86. Reload the page and compare BMI again. The backend update acknowledges the request without checking a matched row, so the acknowledgement alone is insufficient evidence of persistence.
4. **Save a daily goal.** Confirm whole-number and range validation. After approval, submit `{"daily_steps":6200}` once. Verify the goal and plan reads return 6,200 steps, the plan supplies the saved start date, and onboarding becomes complete. Revisit Step Counter and confirm the goal refreshes. Check the staging notification and Wallet for unintended changes.
5. **Failure and reset.** Use the staging fixture or a controlled adapter to verify rejected validation and authorization requests show errors without success feedback. After a timeout or ambiguous response, read the current state before retrying. Goal selection inserts a row and triggers a notification. Finish with the approved staging reset and confirm sign-out clears the fitness cache.

## Backend read contracts still needed

| Capability | Required response |
| --- | --- |
| Saved height and weight | The employee's latest stored height and weight, units, measurement time, and explicit missing-value behavior. These fields could be returned by an authenticated measurement read or an agreed profile response extension. |
| Measurement history | Dated records with metric type, value, unit, timezone, and agreed filtering or pagination. |
| Plan-specific progress | A persisted plan identifier or equivalent association, progress dates and units, and definitions for targets and progress. The current weekly schedule is a recommendation. Step activity is available separately through Step Counter. |

## Bundle and validation

The production entry measures **643.2 kB minified** and **180.4 kB gzip**. The statically imported JavaScript graph totals approximately **878.6 kB minified**. Source map attribution identifies the following candidates. The estimates measure code presently mapped to the entry and are not predicted savings.

| Candidate | Approximate entry contribution | Safe next check |
| --- | ---: | --- |
| Profile and Orders UI | 56.6 kB | Lazy-load the authenticated Profile route under the existing Suspense boundary. Consider deferring Orders to dialog open. |
| Product Detail, Cart, and Checkout | 49.2 kB | Lazy-load these route-only pages as a separate change and smoke-test deep links, cart state, and checkout navigation. |
| Policies and Customer Support | 51.9 kB combined | Defer the routes after adding or reusing a Suspense boundary for signed-out visitors. Keep public direct links working. |
| Notifications page and header panel | 18.4 kB and 20.3 kB | Defer the full page. Consider loading panel content on open while keeping the header trigger and unread behavior available. |

The fitness pages already load by route. React DOM alone accounts for approximately 174.7 kB of the entry. Evaluate changes against entry and initial import bytes, with the Vite warning threshold held constant.

- **Passed** 23 fitness profile, Step Counter, Wallet, and navigation tests. Repository TypeScript and ESLint checks passed.
- **Passed** the production build. Vite's 500 kB chunk-size warning remains. The analysis build also reported a Tailwind source-map diagnostic.
- ESLint excludes only the generated `scratch/quiz-clarity-build/assets/**` subtree in addition to the existing ignores. Other scratch scripts and application source stay under the existing lint configuration.
- The build and router use `/employee-login/`. Hosting must serve the built assets at that prefix and return the app HTML for client routes. Target hosting configuration remains outside this audit.
