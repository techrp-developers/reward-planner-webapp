// Suggests a correction when an email's domain looks like a misspelt well-known provider
// (e.g. name@gmai.com -> name@gmail.com). Pure functions only. The suggestion is never applied
// automatically: the sign-in form asks the user to pick it or to keep what they typed.
//
// Corporate domains are left alone. A domain is only questioned when:
//   - its name is one typo away from a provider's name (two for names of 8+ letters), starts with
//     the same letter, and ends in ".com" (or a typo of it) or a real regional ending of that
//     provider (yahooo.co.in -> yahoo.co.in); or
//   - its ending is a clear typo of ".com" such as ".con" or ".cmo".

/** Domains that are always accepted as typed. */
const KNOWN_DOMAINS = new Set([
  'gmail.com', 'googlemail.com',
  'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'yahoo.co.uk', 'yahoo.ca', 'yahoo.com.au', 'yahoo.fr', 'yahoo.de', 'ymail.com', 'rocketmail.com',
  'outlook.com', 'outlook.in', 'outlook.co.uk', 'hotmail.com', 'hotmail.co.uk', 'hotmail.fr', 'hotmail.de', 'hotmail.it', 'live.com', 'live.in', 'live.co.uk', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'rediffmail.com', 'rediff.com', 'protonmail.com', 'proton.me', 'pm.me',
  'zoho.com', 'zohomail.in', 'gmx.com', 'gmx.net', 'mail.com', 'email.com', 'yandex.com', 'fastmail.com',
]);

/** Provider names checked for misspellings, with the domain suggested for each. */
const PROVIDERS: Record<string, string> = {
  gmail: 'gmail.com',
  googlemail: 'googlemail.com',
  yahoo: 'yahoo.com',
  outlook: 'outlook.com',
  hotmail: 'hotmail.com',
  icloud: 'icloud.com',
  rediffmail: 'rediffmail.com',
  protonmail: 'protonmail.com',
};

/** Endings that are typos of ".com" for any domain (none of these is a real top-level domain). */
const COM_TYPOS = new Set(['con', 'cmo', 'ocm', 'vom', 'xom', 'cpm', 'cim', 'coom', 'comm', 'c0m', 'cok', 'comn', 'cpom', 'clm', 'dom']);
/** Further endings treated as ".com" typos only for provider domains (they are real endings elsewhere). */
const PROVIDER_COM_TYPOS = new Set(['co', 'cm', 'om', 'net', 'org', 'in']);

/** Edit distance counting a swap of two neighbouring letters as one edit ("gmial" -> "gmail"). */
export function typoDistance(a: string, b: string) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

function closestProvider(name: string) {
  if (PROVIDERS[name]) return name;
  let best = '';
  let bestDistance = Infinity;
  let tie = false;
  for (const provider of Object.keys(PROVIDERS)) {
    if (provider[0] !== name[0]) continue;
    const distance = typoDistance(name, provider);
    if (distance > (provider.length >= 8 ? 2 : 1)) continue;
    if (distance < bestDistance) { best = provider; bestDistance = distance; tie = false; }
    else if (distance === bestDistance) tie = true;
  }
  return best && !tie ? best : '';
}

/**
 * Returns the suggested address when the domain looks misspelt, otherwise null.
 * Expects an address that already passed the format check (one "@", dotted domain).
 */
export function suggestEmail(email: string): string | null {
  const value = email.trim();
  const at = value.lastIndexOf('@');
  if (at <= 0) return null;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1).toLowerCase();
  if (KNOWN_DOMAINS.has(domain)) return null;

  const dot = domain.indexOf('.');
  if (dot <= 0) return null;
  const name = domain.slice(0, dot);
  const ending = domain.slice(dot + 1);
  const provider = closestProvider(name);

  if (!provider) {
    // Unknown (e.g. corporate) domain: only an obviously mistyped ".com" is questioned.
    return COM_TYPOS.has(ending) ? `${local}@${name}.com` : null;
  }
  const regional = `${provider}.${ending}`;
  if (provider === name) {
    // Exact provider name: only a mistyped ending is questioned (yahoo.es is a real domain).
    return COM_TYPOS.has(ending) || PROVIDER_COM_TYPOS.has(ending) ? `${local}@${PROVIDERS[provider]}` : null;
  }
  // Misspelt provider name: only on ".com" (or its typos) or a real regional domain of that
  // provider, so corporate domains such as gail.co.in are never questioned.
  if (ending === 'com' || COM_TYPOS.has(ending)) return `${local}@${PROVIDERS[provider]}`;
  return KNOWN_DOMAINS.has(regional) ? `${local}@${regional}` : null;
}
