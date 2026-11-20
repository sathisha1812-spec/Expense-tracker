/**
 * Time buckets for the Trend page: the last N days / weeks / months / quarters, oldest first.
 * Weeks run Monday–Sunday, quarters are calendar quarters (Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec).
 */
export type TrendPeriod = 'day' | 'week' | 'month' | 'quarter';

export const TREND_PERIODS: TrendPeriod[] = ['day', 'week', 'month', 'quarter'];

export const TREND_PERIOD_LABEL: Record<TrendPeriod, string> = {
  day: 'Day',
  week: 'Week',
  month: 'Month',
  quarter: 'Quarter',
};

export const TREND_PERIOD_RANGE_HINT: Record<TrendPeriod, string> = {
  day: 'Last 14 days',
  week: 'Last 8 weeks',
  month: 'Last 6 months',
  quarter: 'Last 4 quarters',
};

export const TREND_PERIOD_AVG_LABEL: Record<TrendPeriod, string> = {
  day: 'Average / day',
  week: 'Average / week',
  month: 'Average / month',
  quarter: 'Average / quarter',
};

const COUNT: Record<TrendPeriod, number> = { day: 14, week: 8, month: 6, quarter: 4 };

export interface TrendBucket {
  key: string;
  /** Short text under the bar, e.g. "Nov", "10 Nov", "Q3 26", "18" */
  label: string;
  /** Full name shown on the detail card and the Ledger button, e.g. "10–16 Nov 26" */
  title: string;
  start: Date;
  /** Last moment of the period (inclusive) */
  end: Date;
  spent: number;
  income: number;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const yy = (d: Date) => String(d.getFullYear()).slice(-2);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

/** Local YYYY-MM-DD (what the Ledger's custom date range expects) */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const bucket = (label: string, title: string, start: Date, end: Date): TrendBucket => ({
  key: ymd(start),
  label,
  title,
  start: startOfDay(start),
  end: endOfDay(end),
  spent: 0,
  income: 0,
});

function weekTitle(a: Date, b: Date): string {
  if (a.getFullYear() !== b.getFullYear()) {
    return `${a.getDate()} ${MON[a.getMonth()]} ${yy(a)}–${b.getDate()} ${MON[b.getMonth()]} ${yy(b)}`;
  }
  if (a.getMonth() !== b.getMonth()) {
    return `${a.getDate()} ${MON[a.getMonth()]}–${b.getDate()} ${MON[b.getMonth()]} ${yy(b)}`;
  }
  return `${a.getDate()}–${b.getDate()} ${MON[b.getMonth()]} ${yy(b)}`;
}

/** Empty buckets (spent / income = 0) for the chosen period, oldest first, ending with the current one. */
export function buildBuckets(period: TrendPeriod, now: Date = new Date()): TrendBucket[] {
  const out: TrendBucket[] = [];
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  for (let i = COUNT[period] - 1; i >= 0; i--) {
    if (period === 'day') {
      const day = new Date(y, m, d - i);
      out.push(bucket(String(day.getDate()), `${day.getDate()} ${MON[day.getMonth()]} ${yy(day)}`, day, day));
    } else if (period === 'week') {
      const monday = new Date(y, m, d - ((now.getDay() + 6) % 7) - i * 7);
      const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
      out.push(bucket(`${monday.getDate()} ${MON[monday.getMonth()]}`, weekTitle(monday, sunday), monday, sunday));
    } else if (period === 'month') {
      const first = new Date(y, m - i, 1);
      const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
      out.push(bucket(MON[first.getMonth()], `${MON[first.getMonth()]} ${yy(first)}`, first, last));
    } else {
      const first = new Date(y, (Math.floor(m / 3) - i) * 3, 1);
      const last = new Date(first.getFullYear(), first.getMonth() + 3, 0);
      const q = Math.floor(first.getMonth() / 3) + 1;
      out.push(
        bucket(`Q${q} ${yy(first)}`, `${MON[first.getMonth()]}–${MON[last.getMonth()]} ${yy(first)}`, first, last)
      );
    }
  }
  return out;
}

/** A custom range shows one bar per month; more than this and the bars get too thin to read. */
export const CUSTOM_MAX_MONTHS = 36;

/** How many calendar months the range covers, both ends included (Sep 24 → Nov 26 = 27). */
export const monthSpan = (from: Date, to: Date): number =>
  (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + 1;

/**
 * One bucket per calendar month from `from`'s month to `to`'s month, oldest first.
 * The first bar and every January carry the year ("Jan 25") so a long range stays readable.
 */
export function buildMonthRange(from: Date, to: Date): TrendBucket[] {
  const out: TrendBucket[] = [];
  const total = Math.min(Math.max(monthSpan(from, to), 0), CUSTOM_MAX_MONTHS);
  for (let i = 0; i < total; i++) {
    const first = new Date(from.getFullYear(), from.getMonth() + i, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const label = i === 0 || first.getMonth() === 0 ? `${MON[first.getMonth()]} ${yy(first)}` : MON[first.getMonth()];
    out.push(bucket(label, `${MON[first.getMonth()]} ${yy(first)}`, first, last));
  }
  return out;
}

/** Short text for a range, e.g. "Sep 24 – Nov 26". */
export const formatMonthRange = (from: Date, to: Date): string =>
  `${MON[from.getMonth()]} ${yy(from)} – ${MON[to.getMonth()]} ${yy(to)}`;

/** Which bucket a moment falls in, or -1 when it is outside all of them. */
export function bucketIndex(buckets: TrendBucket[], time: number): number {
  for (let i = 0; i < buckets.length; i++) {
    if (time >= buckets[i].start.getTime() && time <= buckets[i].end.getTime()) return i;
  }
  return -1;
}
