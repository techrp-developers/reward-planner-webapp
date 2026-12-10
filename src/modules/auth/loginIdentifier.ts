// Rules for the single "Registered Mobile Number or Email" field on the OTP sign-in form.
// Pure functions only: no network, no session or OTP logic.
//
// How the field decides what is being typed:
//   - any letter or "@" -> email (letters may follow digits while an email is still being typed;
//     it is only accepted once it is a complete, valid address);
//   - otherwise         -> Indian mobile number: digits only, at most 10.

export const MOBILE_LENGTH = 10;
export const EMAIL_MAX_LENGTH = 254;

export type IdentifierKind = 'empty' | 'mobile' | 'email';

export type IdentifierCheck =
  | { valid: true; kind: 'mobile' | 'email'; value: string }
  | { valid: false; kind: IdentifierKind; message: string; /** wrong however the user continues */ definite: boolean };

export const emptyMessage = 'Enter your registered mobile number or email.';
export const mobileDigitsOnlyMessage = 'Mobile numbers can contain digits only.';
export const mobileTooLongMessage = 'Mobile numbers have exactly 10 digits.';
export const mobilePrefixMessage = 'Indian mobile numbers start with 6, 7, 8 or 9.';
export const mobileWithLettersMessage = 'Mobile numbers can contain digits only. For an email, enter the full address, e.g. name@company.com.';
export const emailSpacesMessage = "Email addresses can't contain spaces.";
export const emailMissingAtMessage = 'Email address is missing "@", e.g. name@company.com.';
export const emailMissingDomainMessage = 'Enter the email domain after "@", e.g. name@company.com.';
export const emailInvalidMessage = 'Enter a valid email address, e.g. name@company.com.';
export const mobileIncompleteMessage = (digits: number) => `Enter all 10 digits of your mobile number (${digits}/10).`;

const hasLetter = /[A-Za-z]/;
const MOBILE = /^[6-9]\d{9}$/;
const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

export function identifierKind(raw: string): IdentifierKind {
  const value = raw.trim();
  if (!value) return 'empty';
  return value.includes('@') || hasLetter.test(value) ? 'email' : 'mobile';
}

function isValidEmail(value: string) {
  if (value.length > EMAIL_MAX_LENGTH) return false;
  const at = value.lastIndexOf('@');
  if (at <= 0 || value.indexOf('@') !== at) return false;
  const local = value.slice(0, at);
  const labels = value.slice(at + 1).split('.');
  return local.length <= 64 && LOCAL.test(local) && labels.length >= 2
    && labels.every((label) => LABEL.test(label)) && /^[A-Za-z]{2,}$/.test(labels[labels.length - 1]);
}

/** Validates the field. `value` on success is what may be sent to the existing OTP request. */
export function checkIdentifier(raw: string): IdentifierCheck {
  const value = raw.trim();
  const kind = identifierKind(value);
  if (kind === 'empty') return { valid: false, kind, message: emptyMessage, definite: false };

  if (kind === 'mobile') {
    if (!/^\d+$/.test(value)) return { valid: false, kind, message: mobileDigitsOnlyMessage, definite: true };
    if (!/^[6-9]/.test(value)) return { valid: false, kind, message: mobilePrefixMessage, definite: true };
    if (value.length > MOBILE_LENGTH) return { valid: false, kind, message: mobileTooLongMessage, definite: true };
    if (!MOBILE.test(value)) return { valid: false, kind, message: mobileIncompleteMessage(value.length), definite: false };
    return { valid: true, kind, value };
  }

  if (/\s/.test(value)) return { valid: false, kind, message: emailSpacesMessage, definite: true };
  if (!value.includes('@')) {
    // Digits followed by letters: most likely a mobile number with stray letters.
    const message = /^\d/.test(value) ? mobileWithLettersMessage : emailMissingAtMessage;
    return { valid: false, kind, message, definite: false };
  }
  if (isValidEmail(value)) return { valid: true, kind, value };
  const domain = value.slice(value.lastIndexOf('@') + 1);
  const message = !domain || !domain.includes('.') ? emailMissingDomainMessage : emailInvalidMessage;
  return { valid: false, kind, message, definite: (value.match(/@/g) ?? []).length > 1 };
}

/**
 * Applies the typing rules to a new field value. Email text is kept exactly as typed; mobile input
 * keeps digits only and never exceeds 10 digits. A pasted number may include spaces, dashes,
 * brackets or a leading +91, which are removed; a pasted number that is still too long is refused
 * rather than cut short (a cut-down number could belong to someone else).
 */
export function sanitizeIdentifierInput(next: string, previous: string, pasted: boolean): { value: string; notice: string } {
  if (identifierKind(next) === 'email') return { value: next.length > EMAIL_MAX_LENGTH ? previous : next, notice: '' };
  if (!next.trim()) return { value: '', notice: '' };

  let candidate = next;
  if (pasted) {
    const compact = next.trim().replace(/[\s().-]/g, '');
    if (/^\+?\d+$/.test(compact)) candidate = compact.startsWith('+91') && compact.length === 13 ? compact.slice(3) : compact;
  }
  const digits = candidate.replace(/\D/g, '');
  const notice = digits !== candidate ? mobileDigitsOnlyMessage : '';
  if (digits.length > MOBILE_LENGTH) return { value: previous, notice: mobileTooLongMessage };
  return { value: digits, notice };
}
