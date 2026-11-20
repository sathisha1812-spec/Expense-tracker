/**
 * Spend summary notifications: which ones to schedule, when they fire, and what they say.
 * Pure logic only (no phone APIs), so it can be tested on its own. The scheduling lives in spendSummary.ts.
 *
 * Fire times (local time, 9 PM):
 *   daily     every day
 *   weekly    Sunday (weeks run Monday–Sunday)
 *   monthly   last day of the month
 *   quarterly last day of the quarter (Mar 31, Jun 30, Sep 30, Dec 31)
 *
 * A scheduled notification cannot work out its own text when it fires, so the amounts are worked out when it
 * is scheduled and the schedule is rebuilt whenever the ledger changes (app open, new SMS, edits).
 */
import type { Transaction } from '../types';

export type SummaryPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export const SUMMARY_PERIODS: SummaryPeriod[] = ['daily', 'weekly', 'monthly', 'quarterly'];

export type SummaryPrefs = Record<SummaryPeriod, boolean>;
export const DEFAULT_SUMMARY_PREFS: SummaryPrefs = { daily: true, weekly: true, monthly: true, quarterly: true };

/** Local hour the summaries are delivered */
export const SUMMARY_HOUR = 21;

/** How many upcoming notifications to keep scheduled per kind, so they keep coming even if the app is not opened */
const AHEAD: Record<SummaryPeriod, number> = { daily: 7, weekly: 4, monthly: 3, quarterly: 2 };

export interface PlannedSummary {
  /** Stable id (kind + fire date): scheduling the same one twice replaces it instead of duplicating it */
  id: string;
  period: SummaryPeriod;
  fireAt: Date;
  title: string;
  body: string;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

export interface PeriodRange {
  start: Date;
  end: Date;
  /** "10–16 Nov", "November 2026", "Oct–Dec 2026" (empty for a single day) */
  label: string;
}

/** The day / week / month / quarter that contains `anchor`. */
export function rangeFor(period: SummaryPeriod, anchor: Date): PeriodRange {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const d = anchor.getDate();
  if (period === 'daily') return { start: startOfDay(anchor), end: endOfDay(anchor), label: '' };
  if (period === 'weekly') {
    const monday = new Date(y, m, d - ((anchor.getDay() + 6) % 7));
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const label =
      monday.getMonth() === sunday.getMonth()
        ? `${monday.getDate()}–${sunday.getDate()} ${MON[sunday.getMonth()]}`
        : `${monday.getDate()} ${MON[monday.getMonth()]}–${sunday.getDate()} ${MON[sunday.getMonth()]}`;
    return { start: startOfDay(monday), end: endOfDay(sunday), label };
  }
  if (period === 'monthly') {
    return { start: new Date(y, m, 1), end: endOfDay(new Date(y, m + 1, 0)), label: `${MONTH_LONG[m]} ${y}` };
  }
  const qStart = Math.floor(m / 3) * 3;
  return {
    start: new Date(y, qStart, 1),
    end: endOfDay(new Date(y, qStart + 3, 0)),
    label: `${MON[qStart]}–${MON[qStart + 2]} ${y}`,
  };
}

/** The period just before the one containing `anchor`. */
export function previousAnchor(period: SummaryPeriod, anchor: Date): Date {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const d = anchor.getDate();
  if (period === 'daily') return new Date(y, m, d - 1);
  if (period === 'weekly') return new Date(y, m, d - 7);
  if (period === 'monthly') return new Date(y, m - 1, 1);
  return new Date(y, m - 3, 1);
}

/** Upcoming fire moments (9 PM on the last day of the period), soonest first, none in the past. */
export function fireTimes(period: SummaryPeriod, now: Date): Date[] {
  const out: Date[] = [];
  const want = AHEAD[period];
  for (let k = 0; out.length < want && k < want + 3; k++) {
    let anchor: Date;
    if (period === 'daily') anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
    else if (period === 'weekly') anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7 * k);
    else if (period === 'monthly') anchor = new Date(now.getFullYear(), now.getMonth() + k, 1);
    else anchor = new Date(now.getFullYear(), now.getMonth() + 3 * k, 1);
    const last = rangeFor(period, anchor).end;
    const fire = new Date(last.getFullYear(), last.getMonth(), last.getDate(), SUMMARY_HOUR, 0, 0, 0);
    if (fire.getTime() > now.getTime()) out.push(fire);
  }
  return out;
}

export interface SpendFigures {
  total: number;
  count: number;
  top?: { category: string; amount: number };
}

/** Money spent (debits that count toward totals) within [start, end]. */
export function spendBetween(txs: Transaction[], start: Date, end: Date): SpendFigures {
  const from = start.getTime();
  const to = end.getTime();
  let total = 0;
  let count = 0;
  const byCat = new Map<string, number>();
  for (const tx of txs) {
    if (tx.type !== 'debit' || tx.excluded) continue;
    const t = new Date(tx.date).getTime();
    if (t < from || t > to) continue;
    total += tx.amount;
    count++;
    byCat.set(tx.category, (byCat.get(tx.category) ?? 0) + tx.amount);
  }
  let top: SpendFigures['top'];
  for (const [category, amount] of byCat) if (!top || amount > top.amount) top = { category, amount };
  return { total, count, top };
}

const KIND_WORD: Record<SummaryPeriod, string> = { daily: 'today', weekly: 'this week', monthly: 'this month', quarterly: 'this quarter' };
const PREV_WORD: Record<SummaryPeriod, string> = { daily: 'yesterday', weekly: 'last week', monthly: 'last month', quarterly: 'last quarter' };
const TITLE_WORD: Record<SummaryPeriod, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly' };

/** Neutral text for a period that has not started yet: the total is unknown, and it is refreshed once the app runs. */
export function placeholderContent(period: SummaryPeriod, rangeLabel: string): { title: string; body: string } {
  return {
    title: `${TITLE_WORD[period]} spend summary`,
    body: [rangeLabel, `Tap to see how much you spent ${KIND_WORD[period]}`].filter(Boolean).join(' · '),
  };
}

/** The notification text for one period. */
export function summaryContent(
  period: SummaryPeriod,
  figures: SpendFigures,
  previous: SpendFigures,
  rangeLabel: string
): { title: string; body: string } {
  const title =
    period === 'daily'
      ? figures.total > 0 ? `You spent ${inr(figures.total)} today` : 'No spending recorded today'
      : figures.total > 0
        ? `${TITLE_WORD[period]} summary: ${inr(figures.total)} spent`
        : `${TITLE_WORD[period]} summary: no spending recorded`;

  const parts: string[] = [];
  if (rangeLabel) parts.push(rangeLabel);
  if (figures.count > 0) parts.push(`${figures.count} transaction${figures.count === 1 ? '' : 's'}`);
  if (figures.top) parts.push(`Top: ${figures.top.category} ${inr(figures.top.amount)}`);
  if (figures.total > 0 && previous.total > 0) {
    const diff = Math.round(figures.total) - Math.round(previous.total);
    if (diff === 0) parts.push(`same as ${PREV_WORD[period]}`);
    else parts.push(`${inr(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${PREV_WORD[period]}`);
  }
  if (!parts.length) parts.push(`Nothing spent ${KIND_WORD[period]}.`);
  return { title, body: parts.join(' · ') };
}

/** Everything that should be scheduled right now, for the kinds the user has switched on. */
export function planSummaries(txs: Transaction[], prefs: SummaryPrefs, now: Date = new Date()): PlannedSummary[] {
  const plan: PlannedSummary[] = [];
  for (const period of SUMMARY_PERIODS) {
    if (!prefs[period]) continue;
    for (const fireAt of fireTimes(period, now)) {
      const range = rangeFor(period, fireAt);
      const prev = rangeFor(period, previousAnchor(period, fireAt));
      const figures = spendBetween(txs, range.start, range.end);
      const previous = spendBetween(txs, prev.start, prev.end);
      // Only a period that has already begun has real figures (and they are rebuilt on every ledger change)
      const started = range.start.getTime() <= now.getTime();
      const { title, body } = started ? summaryContent(period, figures, previous, range.label) : placeholderContent(period, range.label);
      plan.push({ id: `spend-${period}-${ymd(fireAt)}`, period, fireAt, title, body });
    }
  }
  return plan;
}
