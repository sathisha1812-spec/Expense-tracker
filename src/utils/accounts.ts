import { Account, Transaction } from '../types';

/** Every card/account number this account has had: current first, then older (expired) ones. */
export const allNumbersOf = (account: Account): string[] => [
  account.number,
  ...(account.previousNumbers ?? []).map(p => p.number),
];

/** Account whose current or earlier number matches these last digits (e.g. "7441" → the 9843 card). */
export function findAccountByNumber(accounts: Account[], digits: string): Account | undefined {
  if (!digits) return undefined;
  return (
    accounts.find(a => a.number === digits) ??
    accounts.find(a => (a.previousNumbers ?? []).some(p => p.number === digits))
  );
}

/**
 * Account named in an SMS that quotes no card number ("Your Pluxee Card has been credited…").
 * Matches the full account name first, then its distinctive first word (e.g. "Pluxee");
 * only returns a result when exactly one card/wallet account matches.
 */
export function findAccountByNameInText(accounts: Account[], text: string): Account | undefined {
  const body = text.toLowerCase();
  const generic = new Set(['card', 'credit', 'debit', 'bank', 'account', 'wallet', 'my', 'the', 'cash']);
  const candidates = accounts.filter(a => a.type !== 'cash');
  const full = candidates.filter(a => a.name && body.includes(a.name.trim().toLowerCase()));
  if (full.length === 1) return full[0];
  if (full.length > 1) return undefined;
  const byWord = candidates.filter(a => {
    const word = a.name?.trim().toLowerCase().split(/\s+/).find(w => w.length >= 4 && !generic.has(w));
    return !!word && new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(body);
  });
  return byWord.length === 1 ? byWord[0] : undefined;
}

/** Last digits a transaction's SMS quoted ("x7441" → "7441"), if any. */
export const txCardDigits = (tx: Pick<Transaction, 'account'>): string =>
  (tx.account ?? '').replace(/\D/g, '');

/**
 * Which card number a transaction was made on, and whether that card has since been replaced.
 * Used to show "•7441 (expired) → now •9843" on old transactions.
 */
export function cardNumberInfo(account: Account, tx: Pick<Transaction, 'account'>) {
  const digits = txCardDigits(tx);
  const old = (account.previousNumbers ?? []).find(p => p.number === digits);
  return old
    ? { number: old.number, expired: true, replacedAt: old.replacedAt, current: account.number }
    : { number: account.number, expired: false, replacedAt: undefined, current: account.number };
}

/** Moment from which transactions move the balance (see Account.balanceAsOf). */
export function balanceStartTime(account: Account): number {
  if (account.balanceAsOf) {
    const t = new Date(account.balanceAsOf).getTime();
    if (!isNaN(t)) return t;
  }
  const m = /^acct-(\d{12,})-/.exec(account.id);
  return m ? Number(m[1]) : -Infinity;
}

export interface AccountFigures {
  /** Bank: current balance. Card: available limit (limit − outstanding). */
  balance: number;
  /** Cards only: amount currently owed */
  outstanding: number;
  /** Cards only: total credit limit */
  limit: number;
}

/**
 * Balance / outstanding from the figures entered on `balanceAsOf` plus every transaction after it.
 * Bank: opening balance + credits − debits.
 * Card: outstanding = opening outstanding + spends (debits) − payments/refunds (credits);
 *       available = limit − outstanding.
 */
export function accountFigures(account: Account, transactions: Transaction[]): AccountFigures {
  const asOf = balanceStartTime(account);
  let debits = 0;
  let credits = 0;
  for (const tx of transactions) {
    if (tx.accountId !== account.id || new Date(tx.date).getTime() <= asOf) continue;
    // Switched off ("not counted"): leaves the balance too. Transfers and card-bill payments still move it.
    if (tx.excluded && !tx.transfer && tx.category !== 'Card Payment') continue;
    if (tx.type === 'debit') debits += tx.amount;
    else credits += tx.amount;
  }

  if (account.type !== 'credit_card') {
    return { balance: account.openingBalance + credits - debits, outstanding: 0, limit: 0 };
  }
  const limit = account.totalLimit || 0;
  const outstanding = (account.openingOutstanding ?? 0) + debits - credits;
  return { balance: limit - outstanding, outstanding, limit };
}
