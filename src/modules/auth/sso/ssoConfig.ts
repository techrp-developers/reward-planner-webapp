// Employee SSO stays off unless the build sets VITE_ENABLE_EMPLOYEE_SSO=true. Turn it on only after
// the backend routes are live and the contract in ssoContract.ts is confirmed (docs/employee-sso.md).
// OAuth client IDs and secrets never belong in VITE_ variables: the backend owns them.
export const EMPLOYEE_SSO_ENABLED = import.meta.env.VITE_ENABLE_EMPLOYEE_SSO === 'true';
