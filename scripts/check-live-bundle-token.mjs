import { createHash } from 'node:crypto';

// Read-only check that a deployed copy of the app no longer serves the leaked employee token (C1).
//   node scripts/check-live-bundle-token.mjs [https://rewardplanners.com/employee-login/]
// It downloads index.html and every JS/CSS file reachable from it (GET only, no credentials), and
// compares each JWT-shaped value against the leaked token's SHA-256 fingerprint. The token itself is
// not stored here and nothing found is ever printed, only file names.
const LEAKED_TOKEN_SHA256 = '096b11ca7240b8dfaa716aca0fd26644f2d5599ab3b597c281554f31b475ccb3';
const OLD_LEAKED_BUNDLE = 'assets/index-BdBwPQ39.js';
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g;
const ASSET = /assets\/[A-Za-z0-9._%-]+\.(?:js|css)/g;

const base = new URL(process.argv[2] || 'https://rewardplanners.com/employee-login/');
if (!base.pathname.endsWith('/')) base.pathname += '/';
const get = (url) => fetch(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

let failed = false;
const leaked = [];
const otherTokens = [];
const scan = (name, text) => {
  for (const [match] of text.matchAll(JWT)) (sha256(match) === LEAKED_TOKEN_SHA256 ? leaked : otherTokens).push(name);
};

const page = await get(base);
const html = await page.text();
console.log(`index.html: HTTP ${page.status}, cache-control: ${page.headers.get('cache-control') ?? '(none)'}`);
scan('index.html', html);

const queue = [...new Set(html.match(ASSET) ?? [])];
const seen = new Set(queue);
for (let i = 0; i < queue.length; i += 1) {
  const response = await get(new URL(queue[i], base));
  if (!response.ok) { console.log(`FAIL ${queue[i]}: HTTP ${response.status}`); failed = true; continue; }
  const text = await response.text();
  scan(queue[i], text);
  for (const next of text.match(ASSET) ?? []) if (!seen.has(next)) { seen.add(next); queue.push(next); }
}
console.log(`Scanned ${queue.length} JS/CSS files reachable from index.html (entry: ${(html.match(/assets\/index-[\w-]+\.js/) ?? ['?'])[0]})`);

const old = await get(new URL(OLD_LEAKED_BUNDLE, base));
const oldText = old.ok ? await old.text() : '';
const oldStillHasToken = [...oldText.matchAll(JWT)].some(([match]) => sha256(match) === LEAKED_TOKEN_SHA256);
console.log(`Old leaked bundle ${OLD_LEAKED_BUNDLE}: HTTP ${old.status}${oldStillHasToken ? ' and STILL contains the leaked token' : ''}`);

if (leaked.length) { console.log(`FAIL leaked token served by: ${[...new Set(leaked)].join(', ')}`); failed = true; }
else console.log('PASS the leaked token is not in any file the current app loads');
if (otherTokens.length) { console.log(`FAIL other token-shaped values in: ${[...new Set(otherTokens)].join(', ')} (values not shown)`); failed = true; }
if (oldStillHasToken) { console.log('FAIL the old bundle is still downloadable; delete it from the server'); failed = true; }
else if (old.status !== 404) console.log(`WARN expected 404 for the old bundle, got ${old.status}`);
process.exit(failed ? 1 : 0);
