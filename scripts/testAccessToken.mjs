// Access token for scripts that drive the app against the live backend.
//
// Never hard-code a token in a script. Sign in on http://localhost:5173/employee-login/ with a
// dedicated test account, then pass the token through the environment for that run only, e.g.
//   RP_TEST_ACCESS_TOKEN=<token> node scripts/verify-sticky-notes.mjs
// or keep it in an untracked file and use `node --env-file=.env.test.local scripts/...`.
// The value is never printed by these scripts.
export function requireTestAccessToken() {
  const token = process.env.RP_TEST_ACCESS_TOKEN?.trim();
  if (!token) {
    console.error('RP_TEST_ACCESS_TOKEN is not set. Provide a test account token through the environment; see scripts/testAccessToken.mjs.');
    process.exit(1);
  }
  return token;
}
