import { useEffect, useRef } from 'react';
import { useExpenses } from './ExpenseContext';
import { useInvestments } from './InvestmentContext';

/**
 * Auto-tracks SIPs: whenever new SMS-imported debits appear, offer them to the SIP matcher.
 * Matched debits can be left out of spending totals (per-SIP setting). Renders nothing.
 */
export default function InvestmentSmsBridge() {
  const { transactions, setTransactionExcluded } = useExpenses();
  const { enabled, ready, investments, matchSmsTransactions } = useInvestments();
  const seen = useRef<Set<string> | null>(null);
  const hasAutoTrack = investments.some(i => i.sip?.active && i.sip.autoTrackSms && !i.closedAt);

  useEffect(() => {
    if (!ready || !enabled || !hasAutoTrack) {
      seen.current = null;
      return;
    }
    const smsDebits = transactions.filter(tx => !tx.isManual && tx.type === 'debit' && !!tx.smsBody);
    const fresh = seen.current ? smsDebits.filter(tx => !seen.current!.has(tx.id)) : smsDebits;
    seen.current = new Set(smsDebits.map(tx => tx.id));
    if (!fresh.length) return;
    (async () => {
      const matched = await matchSmsTransactions(fresh);
      for (const m of matched) {
        if (m.exclude) await setTransactionExcluded(m.txId, true);
      }
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, enabled, hasAutoTrack, transactions, matchSmsTransactions]);

  return null;
}
