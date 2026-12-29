// Indian mobile numbers used as the contact on orders and bookings.

/** All one digit, or counting straight down: the sample numbers this app once filled in. Never someone's own number. */
const isSampleNumber = (digits: string) => {
  const steps = new Set([...digits].slice(1).map((digit, i) => Number(digits[i]) - Number(digit)));
  return steps.size === 1 && (steps.has(0) || steps.has(1));
};

/** The 10-digit number without +91 or a leading 0, or '' when it is not a usable mobile number. */
export function readMobile(value: unknown): string {
  const digits = String(value ?? '').replace(/\D/g, '').replace(/^(?:91(?=\d{10}$)|0(?=\d{10}$))/, '');
  return /^[6-9]\d{9}$/.test(digits) && !isSampleNumber(digits) ? digits : '';
}

export const MOBILE_ERROR = 'Enter a valid 10-digit mobile number';
