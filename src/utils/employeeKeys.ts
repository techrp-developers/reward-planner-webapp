// Pure helpers for per-employee data (no React). See src/context/employeeIdentity.ts for the hook.

type ProfileLike = { user_id?: unknown; id?: unknown; customer_id?: unknown } | null | undefined;

/** The employee id from a backend-returned profile, or null. There is no fallback id. */
export function verifiedEmployeeId(user: ProfileLike): string | null {
  const id = user?.user_id ?? user?.id ?? user?.customer_id;
  return (typeof id === 'number' || typeof id === 'string') && String(id).trim() ? String(id).trim() : null;
}

/** A storage key for one employee. It holds a hash of the id, not the id itself. */
export function employeeStorageKey(prefix: string, employeeId: string): string {
  let hash = 0x811c9dc5;
  for (const char of employeeId) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${prefix}${hash.toString(36)}`;
}
