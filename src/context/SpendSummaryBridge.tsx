import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useExpenses } from './ExpenseContext';
import {
  DEFAULT_SUMMARY_PREFS,
  SummaryPeriod,
  loadSummaryPrefs,
  requestSummaryPermission,
  saveSummaryPrefs,
  syncSpendSummaries,
} from '../utils/spendSummary';

type Prefs = typeof DEFAULT_SUMMARY_PREFS & { enabled: boolean };

interface SpendSummaryValue {
  /** Master switch */
  enabled: boolean;
  /** Which kinds are on (only matter while the master switch is on) */
  kinds: Record<SummaryPeriod, boolean>;
  /** Returns false when the phone's notification permission was refused */
  setEnabled: (on: boolean) => Promise<boolean>;
  setKind: (kind: SummaryPeriod, on: boolean) => void;
}

const Ctx = createContext<SpendSummaryValue | null>(null);

/**
 * Keeps the scheduled spend summaries in step with the ledger and the on/off choices. Must sit inside
 * ExpenseProvider. Re-plans a moment after the ledger stops changing, so a scan that adds many
 * transactions causes one rebuild, not hundreds.
 */
export function SpendSummaryProvider({ children }: { children: React.ReactNode }) {
  const { transactions, ready } = useExpenses();
  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT_SUMMARY_PREFS, enabled: false });
  const [loaded, setLoaded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadSummaryPrefs()
      .then(p => setPrefs(p))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded || !ready) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      syncSpendSummaries(transactions, prefs).catch(() => {});
    }, 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [loaded, ready, transactions, prefs]);

  const persist = useCallback((next: Prefs) => {
    setPrefs(next);
    saveSummaryPrefs(next).catch(() => {});
  }, []);

  const setEnabled = useCallback(
    async (on: boolean) => {
      if (on && !(await requestSummaryPermission())) return false;
      persist({ ...prefs, enabled: on });
      return true;
    },
    [prefs, persist]
  );

  const setKind = useCallback(
    (kind: SummaryPeriod, on: boolean) => persist({ ...prefs, [kind]: on }),
    [prefs, persist]
  );

  const value = useMemo<SpendSummaryValue>(
    () => ({
      enabled: prefs.enabled,
      kinds: { daily: prefs.daily, weekly: prefs.weekly, monthly: prefs.monthly, quarterly: prefs.quarterly },
      setEnabled,
      setKind,
    }),
    [prefs, setEnabled, setKind]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSpendSummary(): SpendSummaryValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSpendSummary must be used inside SpendSummaryProvider');
  return v;
}
