import { useEffect, useRef } from 'react';
import { useExpenses } from './ExpenseContext';
import { useLoans } from './LoanContext';

/**
 * Auto-tracks EMIs: whenever new SMS-imported debit transactions appear (inbox scan,
 * live SMS), offer them to the loan matcher. Renders nothing.
 * Keeps ExpenseContext and LoanContext independent of each other.
 */
export default function LoanSmsBridge() {
  const { transactions } = useExpenses();
  const { enabled, loans, matchSmsTransactions } = useLoans();
  const seen = useRef<Set<string> | null>(null);
  const hasAutoTrack = loans.some(l => l.autoTrackSms && !l.status.closed);

  useEffect(() => {
    if (!enabled || !hasAutoTrack) {
      seen.current = null; // re-check everything when it's switched back on
      return;
    }
    const smsDebits = transactions.filter(tx => !tx.isManual && tx.type === 'debit' && !!tx.smsBody);
    // First pass after enabling: look at everything (matcher ignores months already paid
    // and dates before the first EMI). Afterwards only new transactions.
    const fresh = seen.current ? smsDebits.filter(tx => !seen.current!.has(tx.id)) : smsDebits;
    seen.current = new Set(smsDebits.map(tx => tx.id));
    if (fresh.length) matchSmsTransactions(fresh).catch(() => {});
  }, [enabled, hasAutoTrack, transactions, matchSmsTransactions]);

  return null;
}
