/** Shared number / date formatting and form-input helpers (used by the Investments screens). */

const MINUS = '−';

/** ₹1,23,456 (rounded to the rupee). Negative values get a leading minus. */
export const inr = (n: number) => (n < 0 ? MINUS : '') + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');

/** ₹94.26 / ₹2,415.50 — prices, NAVs, per-gram rates. */
export const price = (n: number) =>
  '₹' +
  n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: n < 100 ? 4 : 2,
  });

/** Compact Indian form for big amounts: ₹1.25Cr, ₹8.42L; smaller amounts in full. */
export const compact = (n: number) => {
  const a = Math.abs(n);
  const sign = n < 0 ? MINUS : '';
  if (a >= 10_000_000) return sign + '₹' + (a / 10_000_000).toFixed(2).replace(/\.?0+$/, '') + 'Cr';
  if (a >= 100_000) return sign + '₹' + (a / 100_000).toFixed(2).replace(/\.?0+$/, '') + 'L';
  return inr(n);
};

/** +₹1,240 / −₹560 */
export const signedInr = (n: number) => (n >= 0 ? '+' : MINUS) + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');

/** Fraction → +18.6% / −3.2% */
export const pct = (f: number, digits = 1) => `${f >= 0 ? '+' : MINUS}${Math.abs(f * 100).toFixed(digits)}%`;

/** Fraction → 14.2% (no sign for positives) */
export const pctPlain = (f: number, digits = 1) => `${f < 0 ? MINUS : ''}${Math.abs(f * 100).toFixed(digits)}%`;

/** Units / shares / grams without trailing zeros: 1234.567, 12, 10.5 */
export const qty = (n: number, maxDigits = 3) =>
  n.toLocaleString('en-IN', { maximumFractionDigits: maxDigits });

export const fmtDay = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const fmtFull = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtMonth = (d: Date) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
/** "5 Dec" this year, "5 Dec 2024" otherwise */
export const fmtSmart = (d: Date) =>
  d.getFullYear() === new Date().getFullYear() ? fmtDay(d) : fmtFull(d);

/** "just now", "5 min ago", "2 h ago", "3 days ago" */
export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

/** Whole days from `a` to `b` by calendar date (b later → positive). */
export function daysBetween(a: Date, b: Date): number {
  const da = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const db = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((db - da) / 86_400_000);
}

// ───────────── Form inputs ─────────────

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Date → DD-MM-YYYY */
export const toDmy = (d: Date | string) => {
  const x = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(x.getTime())) return '';
  return `${pad2(x.getDate())}-${pad2(x.getMonth() + 1)}-${x.getFullYear()}`;
};

/** Auto-insert dashes while typing digits: 18062024 → 18-06-2024 */
export const formatDmyInput = (v: string) => {
  const digits = v.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
};

/** Strict DD-MM-YYYY → local midday Date, or null if not a real date. */
export const parseDmy = (v: string): Date | null => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 1970 || year > 2100 || month < 1 || month > 12) return null;
  const d = new Date(year, month - 1, day, 12, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
};

/** "1,23,456.50" → 123456.5; empty → NaN */
export const parseNum = (v: string) => {
  const cleaned = v.replace(/,/g, '').trim();
  if (!cleaned) return NaN;
  return Number(cleaned);
};

/** True when the number is finite and > 0 */
export const isPos = (n: number) => Number.isFinite(n) && n > 0;
