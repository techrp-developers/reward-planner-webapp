# Reward Planners Measurements and My Plan API contracts

## Verification scope

The routes and response fields below are verified against the Express source in `C:\Projects\RewardsPlannerBackend\reward-planners\server` at checkout `2d09b93`. The Reward Planners React Native source was unavailable in the locations and archives inspected. Exact mobile screen paths, call sequences, base URL, token storage, and refresh implementation remain unverified.

The server mounts the Step Counter router at `/v1` and its fitness profile router at `/profile`. The web client defaults to `https://rewardplanners.com/api/crm` and supports a `VITE_API_URL` override. The three profile GETs returned HTTP 401 without credentials and HTTP 200 in the signed-in local web app using the configured API base:

| Route | Authenticated response observed |
| --- | --- |
| `GET /v1/profile/status` | Boolean `success` and `is_completed` |
| `GET /v1/profile/plan` | Direct plan object with string `bmi`, numeric recommendations and reward, an object with numeric `current_goal.daily_steps` and string `start_date`, and an array of numeric week and step entries |
| `GET /v1/profile/goal` | Direct object with numeric `daily_steps` and `daily_active_minutes` |

The POST contracts were inspected in source only.

The JSON below uses illustrative values. Field names and response envelopes come from the source.

## Measurements

All paths are relative to the API base. The authenticated user is selected by the server. The routes below take no query parameters.

| Feature | Method and path | Request | Success response | Mobile consumer |
| --- | --- | --- | --- | --- |
| Store current height and weight | `POST /v1/profile/body` | JSON `height_cm` and `weight_kg`, both required | HTTP 200, `{"message":"Body profile updated"}` | Unverified |
| Create or update the underlying fitness profile | `POST /v1/profile/basic` | JSON `gender`, `age`, and `goal_type`, all required | HTTP 200, `{"success":true,"message":"Profile updated"}` | Unverified |
| Read the stored BMI used for the plan | `GET /v1/profile/plan` | No body | HTTP 200, direct plan object with `bmi`. Full shape below. | Unverified |

### Body profile validation and persistence

- `height_cm` accepts values from 80 through 250, inclusive. `weight_kg` accepts values from 20 through 300, inclusive. The service uses JavaScript numeric conversion and accepts in-range numeric strings. Use finite numbers in JSON requests.
- The server computes BMI as weight in kilograms divided by height in metres squared. It updates the existing `fitness_profiles` row for that user. The handler returns a message only and does not check whether the update matched a row. The basic profile upsert creates the row needed by the body update.
- `POST /v1/profile/basic` accepts `male`, `female`, or `other` after trimming and lowercasing gender. It range-checks age from 13 through 120. The accepted goal types are `weight_loss`, `weight_gain`, and `stay_healthy`.
- The inspected backend exposes BMI through the plan response. It selects stored height and weight internally and omits both from the response. No read route for latest height or weight, measurement history, other body metrics, or measurement-specific targets was found in the fitness router.

Example request for `POST /v1/profile/body`:

```json
{
  "height_cm": 175,
  "weight_kg": 70
}
```

## My Plan

These routes also use the authenticated user and take no query parameters.

| Feature | Method and path | Request | Success response | Mobile consumer |
| --- | --- | --- | --- | --- |
| Plan recommendation and saved step target | `GET /v1/profile/plan` | No body | HTTP 200, direct object with BMI, recommendation, current goal, reward preview, and a four-week ramp | Unverified |
| Latest saved goal | `GET /v1/profile/goal` | No body | HTTP 200, direct `{daily_steps, daily_active_minutes}` object or JSON `null` | Unverified |
| Fitness onboarding status | `GET /v1/profile/status` | No body | HTTP 200, `{"success":true,"is_completed":true}` or the same object with `is_completed:false` | Unverified |
| Save a daily step goal | `POST /v1/profile/select-goals` | JSON with required `daily_steps` | HTTP 200, `{"message":"Goal set successfully"}` | Unverified |

### `GET /v1/profile/plan` fields

| Field | Source behavior |
| --- | --- |
| `bmi` | Raw stored value. The service forwards the database value without coercion. The authenticated response used a numeric string. |
| `category` | `underweight`, `normal`, `overweight`, or `obese`. The thresholds in source are 18.5, 25, and 30. |
| `recommended_steps` | Number. The corresponding category recommendations are 5000, 7000, 8000, and 9000. |
| `recommended_minutes` | Number. The inspected source sets it to 45. |
| `goal` | Label string, one of `Weight Loss`, `Weight Gain`, or `Stay Healthy`. The fallback is `Stay Healthy`. |
| `current_goal` | `null` when no goal exists. Otherwise an object with the latest saved `daily_steps` and `start_date`, formatted with `toLocaleDateString("en-CA")` and intended as `YYYY-MM-DD`. |
| `daily_reward_coins` | Number from the enabled `goal_daily` reward configuration. The service falls back to 5. |
| `weekly_plan` | Four recommendation entries with numeric `week` and `steps`. These are progressively increasing step targets generated from the recommended steps. |

```json
{
  "bmi": 22.86,
  "category": "normal",
  "recommended_steps": 7000,
  "recommended_minutes": 45,
  "goal": "Stay Healthy",
  "current_goal": {
    "daily_steps": 6000,
    "start_date": "2026-11-01"
  },
  "daily_reward_coins": 5,
  "weekly_plan": [
    { "week": 1, "steps": 5000 },
    { "week": 2, "steps": 5500 },
    { "week": 3, "steps": 6500 },
    { "week": 4, "steps": 7000 }
  ]
}
```

- A missing fitness profile produces HTTP 400 with `{"success":false,"message":"Profile not found"}`. The source checks for an existing profile without checking that its BMI is present before comparing category thresholds. A null BMI can therefore enter the underweight branch. The UI should treat missing BMI as unavailable.
- The latest saved goal comes from the highest `goal_id`. `GET /v1/profile/goal` returns the stored `daily_steps` and `daily_active_minutes` as selected from the database, without numeric normalization. It returns JSON `null` if no row exists. The exact deployed column types and nullability are unverified.
- Goal selection range-checks `daily_steps` from 1000 through 30000, inclusive, using numeric conversion. It inserts a new `fitness_goals` row with the database's current date, sets the customer's onboarding flag, and triggers a fitness-goal notification. The request accepts the daily step target. It does not set `daily_active_minutes`.
- The weekly ramp is a recommendation. No plan ID, plan lifecycle status, end date, per-plan progress, workout or activity assignment, or plan history endpoint was found in the fitness profile router.

### Related activity reads

The backend exposes these step activity reads. A prior authenticated web audit observed their response formats. The mobile source is needed to establish whether My Plan uses any of them.

| Method and path | Query | Success response |
| --- | --- | --- |
| `GET /v1/dashboard/today-summary` | None | Direct object with `steps`, `goal_steps`, `progress_percent`, `distance_km`, `calories`, and `active_minutes`. The authenticated web response used numeric strings for distance and calories. |
| `GET /v1/dashboard/weekly-progress` | None | Direct seven-day list of `{date, steps}`. The backend fills unrecorded dates with zero. |
| `GET /v1/stats` | Optional `range`. `30days` selects 30 days and other values select 7. | Direct list of `{date, steps, distance_km, calories}`. The backend fills unrecorded dates with zero. |
| `GET /v1/progress/calendar` | Optional `month` in `YYYY-MM`. Omission defaults to the current UTC month in the controller. | Object with `success`, `month`, `month_label`, `summary`, and date-keyed `calendar`. Each day contains `status`, `steps`, `goal_steps`, `distance_km`, `calories`, `active_minutes`, and `progress_percent`. Summary fields are `completed_days`, `missed_days`, `total_steps`, `total_calories`, `total_distance_km`, and `total_active_minutes`. |

These reads describe activity. They do not expose historical body measurements or progress attached to a distinct plan.

## Authentication and web reuse

- Every route listed is protected by the shared backend auth middleware. It expects `Authorization: Bearer <access token>`. The middleware resolves the account, verifies that it is active, and sets `req.user`. Controllers scope data to `req.user.user_id`; no employee ID appears in the route, query, or request body.
- The middleware returns 401 for missing or rejected authentication and 403 with `code: "USER_INACTIVE"` for an inactive account. The fitness profile controllers return `{success:false,message}` for validation and unexpected service errors, commonly with HTTP 400 or 500 respectively.
- The local backend checkout contains a development token-decoding fallback. Its production deployment status was not verified. Web reuse requires only the existing authenticated Axios client and server-side authentication. It does not require implementing JWT decoding in the browser or copying credentials from the mobile app.
- The web client's request interceptor already attaches its own access token and its response interceptor handles 401 refresh. Once the routes are authenticated against the deployed web base, use relative paths with that client. Read the plan and goal from Axios `response.data`. The plan is a direct object and the goal can be literal JSON `null`.
- Scope any future React Query cache to the signed-in employee. When authorized writes are implemented, invalidate the plan, goal, and onboarding queries affected by each successful write after validating the corresponding response.

## Source references and remaining evidence

Backend paths below are relative to the inspected `server` directory:

- `app.js` and `app/step-counter/v1/routes/indexRoute.js` define the route mounts.
- `app/step-counter/v1/routes/onboardingRoute.js` lists the six protected fitness profile routes.
- `app/step-counter/v1/controllers/fitnessController.js` defines input keys, HTTP responses, and auth scoping.
- `app/step-counter/v1/service/fitnessService.js` and `app/step-counter/v1/models/fitnessModel.js` define validation, persistence, recommendations, and reward configuration.
- `app/step-counter/v1/routes/dashboardRoute.js`, `statsRoute.js`, and `progressRoute.js` define the related activity reads.
- `app/common/middlewares/auth.js` and `app/step-counter/v1/utils/errorResponse.js` define authentication and error behavior.

Web source references are `src/api/client.ts` and `src/api/endpoints.ts`. The outstanding mobile evidence is the actual React Native checkout or archive containing the Measurements and My Plan screens and their API and authentication clients. Displaying saved height and weight requires an authenticated read contract for those values and their units.
