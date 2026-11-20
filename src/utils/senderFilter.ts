/**
 * Is this SMS sender a person's phone number (as opposed to a bank / service header)?
 *
 *   JM-HDFCBK-S, AD-HDFCBK-T, VM-ABCABH-S, JD-620020-P   → headers (they contain letters)     → not personal
 *   56161, 1909, 140                                      → short codes                         → not personal
 *   18002586161, 02212345678                              → toll-free / landline                → not personal
 *   9876543210, 09876543210, +91 98765 43210, 919876543210, +14155550123  → mobile numbers      → personal
 *
 * Pure logic, no phone APIs, so it can be tested on its own.
 */
export function isPersonalNumber(sender: string | null | undefined): boolean {
  const s = (sender ?? '').trim();
  if (!s) return false;

  // Any letter means a sender header (banks and services register letter headers), never a person
  if (/[A-Za-z]/.test(s)) return false;

  const compact = s.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(compact)) return false; // masked or odd text such as "******0425"

  const digits = compact.replace('+', '');
  // An international number written with a plus sign: +91…, +1…, +44…
  if (compact.startsWith('+')) return digits.length >= 8 && digits.length <= 15;

  // Indian mobile: 10 digits starting 6-9, optionally written with 0, 91 or 0091 in front
  return (
    /^[6-9]\d{9}$/.test(digits) ||
    /^0[6-9]\d{9}$/.test(digits) ||
    /^91[6-9]\d{9}$/.test(digits) ||
    /^0091[6-9]\d{9}$/.test(digits)
  );
}
