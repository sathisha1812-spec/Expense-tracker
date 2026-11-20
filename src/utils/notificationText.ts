/**
 * Wording for the "new transaction" notification. Pure logic (no phone APIs) so it can be tested on its own.
 * The sending lives in txNotifications.ts.
 *
 * Collapsed:  −₹260 at Chicken And Mut
 *             🍔 Food · HDFC Bank •0931
 * Expanded:   (the two lines above) + Spent today ₹360 · This month ₹12,640 + the category budget left, when one is set
 */
import type { Account, Transaction } from '../types';

export interface NotificationContext {
  /** The whole ledger, including the new transactions (used for today / this month totals) */
  all: Transaction[];
  accounts: Account[];
  /** Saved per-category monthly limits (only categories with a limit above 0 get a budget line) */
  categoryLimits?: Record<string, number>;
  now?: Date;
}

export interface BuiltNotification {
  title: string;
  body: string;
  /** Present for a single transaction: tapping opens it */
  transactionId?: string;
}

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const inr2 = (n: number) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

const EMOJI: Record<string, string> = {
  Food: '🍔',
  Shopping: '🛍️',
  Travel: '✈️',
  Utilities: '💡',
  Others: '🧾',
  Income: '💰',
  Salary: '💼',
  Interest: '🏦',
  Refunds: '↩️',
  Cashback: '🎁',
};
export const categoryEmoji = (category: string) => EMOJI[category] ?? '🏷️';

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const sameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

/** Wide gap between the account and the category on the first line (em spaces survive Android's text layout) */
const GAP = '   ';

/** "HDFC (8504)", or "A/c (931)" when the SMS was not matched to one of your accounts. */
function accountLabel(tx: Transaction, accounts: Account[]): string {
  const acct = tx.accountId ? accounts.find(a => a.id === tx.accountId) : undefined;
  if (acct) return `${acct.name} (${acct.number})`;
  const digits = tx.account ? tx.account.replace(/\D/g, '') : '';
  return digits ? `A/c (${digits})` : '';
}

/** Money in / out of the same kind as `tx`, counting only what counts toward totals. */
function totals(all: Transaction[], tx: Transaction, day: Date) {
  let today = 0;
  let todayCount = 0;
  let month = 0;
  let category = 0;
  for (const t of all) {
    if (t.type !== tx.type || t.excluded) continue;
    const d = new Date(t.date);
    if (sameDay(d, day)) {
      today += t.amount;
      todayCount++;
    }
    if (sameMonth(d, day)) {
      month += t.amount;
      if (t.category === tx.category) category += t.amount;
    }
  }
  return { today, todayCount, month, category };
}

function one(tx: Transaction, ctx: NotificationContext): BuiltNotification {
  const now = ctx.now ?? new Date();
  const when = new Date(tx.date);
  const debit = tx.type !== 'credit';
  const title = debit ? `${inr2(tx.amount)} spent at ${tx.merchant}` : `${inr2(tx.amount)} credited from ${tx.merchant}`;

  // First line: account, then the category pushed to the right with wide spaces (no bullet dots)
  const acct = accountLabel(tx, ctx.accounts);
  const cat = `${categoryEmoji(tx.category)} ${tx.category}`;
  const head = acct ? `${acct}${GAP}${cat}` : cat;

  const sum = totals(ctx.all, tx, when);
  const dayWord = sameDay(when, now)
    ? 'today'
    : `on ${when.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
  // Totals, one per line, after a blank line so they read as their own block when the notification is expanded
  const stats = [`${debit ? 'Spent' : 'Received'} ${dayWord}:  ${inr(sum.today)}`, `This month:  ${inr(sum.month)}`];

  // Budget: only spending, and only when a limit was actually saved for this category
  const limit = debit ? ctx.categoryLimits?.[tx.category] : undefined;
  if (limit && limit > 0) {
    const left = limit - sum.category;
    stats.push(
      left >= 0
        ? `${tx.category} budget:  ${inr(left)} left of ${inr(limit)}`
        : `${tx.category} budget:  over by ${inr(-left)} (limit ${inr(limit)})`
    );
  }
  return { title, body: `${head}\n\n${stats.join('\n')}`, transactionId: tx.id };
}

/** Several at once (e.g. after a scan): one notification that lists them instead of a pile. */
function group(txs: Transaction[], ctx: NotificationContext): BuiltNotification {
  const spent = txs.filter(t => t.type !== 'credit').reduce((s, t) => s + t.amount, 0);
  const received = txs.filter(t => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
  const title = `${txs.length} new transactions`;

  // First line: the two totals, spaced apart. Then a blank line, then one line per transaction.
  const totalsLine = [spent > 0 ? `Spent  ${inr(spent)}` : '', received > 0 ? `Received  ${inr(received)}` : '']
    .filter(Boolean)
    .join(GAP);

  const MAX_LINES = 6;
  const list = txs
    .slice(0, MAX_LINES)
    .map(t => (t.type === 'credit' ? `${inr(t.amount)} credited from ${t.merchant}` : `${inr(t.amount)} spent at ${t.merchant}`));
  if (txs.length > MAX_LINES) list.push(`and ${txs.length - MAX_LINES} more`);
  return { title, body: `${totalsLine}\n\n${list.join('\n')}` };
}

/** What to show for these new transactions: one notification each (up to 3), or one grouped notification. */
export function buildTransactionNotifications(txs: Transaction[], ctx: NotificationContext): BuiltNotification[] {
  if (!txs.length) return [];
  if (txs.length > 3) return [group(txs, ctx)];
  return txs.map(tx => one(tx, ctx));
}
