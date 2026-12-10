import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Fails if any tracked or not-ignored project file contains a JWT-shaped value (header.payload).
// Only file names and line numbers are printed, never the value itself.
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => file && !/\.(png|jpe?g|gif|webp|ico|zip|woff2?|ttf|mp4|pdf)$/i.test(file));

const findings = [];
for (const file of files) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  if (!JWT.test(text)) continue;
  text.split('\n').forEach((line, index) => { if (JWT.test(line)) findings.push(`${file}:${index + 1}`); });
}

if (findings.length) {
  console.error(`FAIL token-shaped values found (values not shown):\n  ${findings.join('\n  ')}`);
  process.exit(1);
}
console.log(`PASS no token-shaped values in ${files.length} project files`);
