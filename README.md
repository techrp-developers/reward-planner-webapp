# Reward Planner Web App

## Local development

### Prerequisites

- Node.js `20.19+` or `22.12+`
- npm
- The Reward Planner CRM backend running at `http://localhost:5000` for API-backed features

The backend is not part of this repository. Without it, the frontend can start, but sign-in and other CRM-backed features will not work.

### Start the app

```powershell
npm ci
npm run dev
```

Open the URL Vite prints in the terminal (the app is served under `/employee-login/`).

The checked-in [`.env.example`](./.env.example) configures the CRM and mutual-fund clients to use Vite's local `/api/crm` proxy, which forwards requests to `http://localhost:5000`. The active local [`.env`](./.env) uses the same settings and is ignored by Git. For a fresh checkout, copy `.env.example` to `.env`; keep any existing `.env.development.local` settings, as Vite gives that file higher priority.

For example, the local API settings are:

```dotenv
VITE_API_URL=/api/crm
VITE_MF_API_URL=/api/crm/v1/
VITE_MF_CATEGORY_ID=4
```

Restart Vite after changing environment variables. Do not put backend secrets or OAuth credentials in `VITE_` variables; they are exposed to the browser. SSO flags remain disabled by default.

Some integrations, including insurer and bus-booking services, still use their configured external providers; this setup only points the CRM API clients at the local backend.

### Checks

```powershell
npm run typecheck
npm run build
npm run lint
```
