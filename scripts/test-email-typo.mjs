import assert from 'node:assert/strict';
import test from 'node:test';
import { suggestEmail, typoDistance } from '../src/modules/auth/emailTypo.ts';

// Run: node --experimental-strip-types --test scripts/test-email-typo.mjs

test('common provider typos get a suggestion', () => {
  const cases = {
    'employee@gmai.com': 'employee@gmail.com',
    'employee@gmial.com': 'employee@gmail.com',
    'employee@gmail.con': 'employee@gmail.com',
    'employee@gamil.com': 'employee@gmail.com',
    'employee@gmal.com': 'employee@gmail.com',
    'employee@gnail.com': 'employee@gmail.com',
    'employee@gmaill.com': 'employee@gmail.com',
    'employee@gmail.co': 'employee@gmail.com',
    'employee@gmail.cmo': 'employee@gmail.com',
    'employee@gmail.in': 'employee@gmail.com',
    'employee@gmai.con': 'employee@gmail.com',
    'employee@googlemial.com': 'employee@googlemail.com',
    'employee@yaho.com': 'employee@yahoo.com',
    'employee@yahooo.com': 'employee@yahoo.com',
    'employee@yahoo.con': 'employee@yahoo.com',
    'employee@yahooo.co.in': 'employee@yahoo.co.in',
    'employee@outlok.com': 'employee@outlook.com',
    'employee@outlook.cm': 'employee@outlook.com',
    'employee@hotmial.com': 'employee@hotmail.com',
    'employee@hotmal.com': 'employee@hotmail.com',
    'employee@icloud.con': 'employee@icloud.com',
    'employee@iclod.com': 'employee@icloud.com',
    'employee@redifmail.com': 'employee@rediffmail.com',
    'employee@protonmial.com': 'employee@protonmail.com',
  };
  for (const [typed, expected] of Object.entries(cases)) assert.equal(suggestEmail(typed), expected, typed);
});

test('the name part is kept exactly; only the domain is corrected', () => {
  assert.equal(suggestEmail('First.Last+HR@GMAI.COM'), 'First.Last+HR@gmail.com');
  assert.equal(suggestEmail('  employee@gmai.com '), 'employee@gmail.com');
});

test('correct provider addresses, including regional ones, get no suggestion', () => {
  for (const email of ['employee@gmail.com', 'employee@GMAIL.COM', 'employee@yahoo.co.in', 'employee@yahoo.in', 'employee@yahoo.ca',
    'employee@yahoo.es', 'employee@outlook.in', 'employee@hotmail.co.uk', 'employee@hotmail.de', 'employee@live.com', 'employee@ymail.com',
    'employee@icloud.com', 'employee@me.com', 'employee@rediffmail.com', 'employee@proton.me', 'employee@gmail.com.au', 'employee@email.com', 'employee@mail.com']) {
    assert.equal(suggestEmail(email), null, email);
  }
});

test('corporate and other custom domains are never questioned', () => {
  for (const email of ['employee@rewardplanners.com', 'employee@company.com', 'employee@infosys.com', 'employee@tcs.com', 'employee@gail.co.in',
    'employee@gm.com', 'employee@gmr.in', 'employee@hotstar.com', 'employee@hotmart.com', 'employee@cloud.com', 'employee@yahoo-inc.com',
    'employee@outlookgroup.com', 'employee@mail.example.co.in', 'employee@company.co', 'employee@company.in', 'employee@company.net',
    'employee@sub.company.org', 'employee@gmx.de', 'employee@company.cm', 'employee@company.om']) {
    assert.equal(suggestEmail(email), null, email);
  }
});

test('a mistyped .com on a custom domain is questioned', () => {
  assert.equal(suggestEmail('employee@company.con'), 'employee@company.com');
  assert.equal(suggestEmail('employee@rewardplanners.cmo'), 'employee@rewardplanners.com');
});

test('typo distance counts a swap of neighbouring letters as one edit', () => {
  assert.equal(typoDistance('gmial', 'gmail'), 1);
  assert.equal(typoDistance('gmai', 'gmail'), 1);
  assert.equal(typoDistance('gmail', 'gmail'), 0);
  assert.equal(typoDistance('hotmart', 'hotmail'), 2);
});
