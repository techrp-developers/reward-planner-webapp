// Read-only check of what the backend reports as the signed-in employee's steps, to compare with the
// mobile app.
//
//   PowerShell:  $env:RP_TEST_ACCESS_TOKEN = '<token>'; node scripts/probe-steps.mjs
//
// Sign in on http://localhost:5173/employee-login/ as the employee whose steps you are checking.
// Only GET requests are sent. Prints the step-related fields of each step endpoint the web app uses
// (the header uses /v1/dashboard/today-summary). The token is never printed.
import { requireTestAccessToken } from './testAccessToken.mjs';

const token = requireTestAccessToken();
const api = 'https://rewardplanners.com/api/crm/v1';
const STEP_KEYS = /^(steps|today_steps|goal_steps|total_steps|date|step_date|day|hour|time|source|updated_at|last_synced_at|synced_at|progress_percent|distance_km|calories|active_minutes)$/i;

async function get(path) {
  const response = await fetch(`${api}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  let body;
  try { body = await response.json(); } catch { body = undefined; }
  return { status: response.status, body };
}
const unwrap = (value) => { let v = value; for (let i = 0; i < 3 && v && typeof v === 'object' && !Array.isArray(v) && 'data' in v; i += 1) v = v.data; return v; };
const pick = (record) => Object.fromEntries(Object.entries(record ?? {}).filter(([key]) => STEP_KEYS.test(key)));
const list = (value) => Array.isArray(value) ? value : Object.values(value ?? {}).find(Array.isArray) ?? [];

const now = new Date();
console.log(`Now: ${now.toISOString()} UTC | India date ${now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} | UTC date ${now.toISOString().slice(0, 10)}`);

const me = await get('/auth/user-info');
const user = unwrap(me.body);
console.log(`user-info: HTTP ${me.status}${user?.id != null ? `, employee id ${user.id}` : ''}`);
if (me.status !== 200) { console.log(`message: ${me.body?.message ?? '(none)'}`); process.exit(1); }

const today = await get('/dashboard/today-summary');
console.log(`\n/dashboard/today-summary (used by the header): HTTP ${today.status}`);
console.log('  step fields:', JSON.stringify(pick(unwrap(today.body))), today.status !== 200 ? `| message: ${today.body?.message ?? ''}` : '');
console.log('  all field names:', Object.keys(unwrap(today.body) ?? {}).join(', ') || '(none)');

const dash = await get('/dashboard/');
console.log(`\n/dashboard/: HTTP ${dash.status} | step fields: ${JSON.stringify(pick(unwrap(dash.body)))}`);

const hourly = await get('/stats/today-hourly-stats');
const hours = list(unwrap(hourly.body));
const hourTotal = hours.reduce((sum, row) => sum + (Number(row?.steps) || 0), 0);
console.log(`\n/stats/today-hourly-stats: HTTP ${hourly.status} | ${hours.length} hourly rows | sum of steps ${hourTotal}`);
const lastHours = hours.filter((row) => Number(row?.steps) > 0).slice(-3).map(pick);
if (lastHours.length) console.log('  latest non-zero hours:', JSON.stringify(lastHours));

const weekly = await get('/dashboard/weekly-progress');
console.log(`\n/dashboard/weekly-progress: HTTP ${weekly.status}`);
for (const row of list(unwrap(weekly.body)).slice(-8)) console.log('  ', JSON.stringify(pick(row)));

console.log('\nCompare: if the mobile app shows more steps than today-summary above, the phone has not uploaded them yet');
console.log('(the web app can only show steps that the mobile app has synced to the backend). If the steps appear under');
console.log("yesterday's date in weekly-progress, the backend's \"today\" uses a different day boundary (time zone).");
