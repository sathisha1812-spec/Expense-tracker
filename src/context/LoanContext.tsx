import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import secureStorage from '../security/secureStorage';
import { Loan, LoanPayment, Transaction } from '../types';
import { daysUntil, emiDueDate, expectedEndDate, loanStatus, LoanStatus, monthsBetween, nextDueDate } from '../utils/loanMath';
import { cancelEmiReminders, requestReminderPermission, scheduleEmiReminders } from '../utils/emiReminders';

const KEYS = {
  ENABLED: '@smart_expense_tracker:loans_enabled',
  SHOW_ON_HOME: '@smart_expense_tracker:loans_show_on_home',
  REMINDERS: '@smart_expense_tracker:loans_reminders',
  LOANS: '@smart_expense_tracker:loans_v1',
  PAYMENTS: '@smart_expense_tracker:loan_payments_v1',
};

export const LOAN_COLORS = ['#2563EB', '#EA580C', '#0EA5E9', '#8B5CF6', '#059669', '#DB2777', '#CA8A04', '#475569'];

export interface LoanView extends Loan {
  status: LoanStatus;
  nextDue: Date | null;
  dueInDays: number | null;
  endDate: Date | null;
}

export type NewLoan = Omit<Loan, 'id' | 'createdAt'> & {
  /** EMIs already paid before the loan was added to the app (back-filled as 'opening' payments) */
  emisAlreadyPaid?: number;
};

interface LoanContextValue {
  /** Feature switch (Settings → Features → Loan Tracker). Default OFF. */
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  showOnHome: boolean;
  setShowOnHome: (on: boolean) => void;
  remindersOn: boolean;
  setRemindersOn: (on: boolean) => Promise<boolean>;

  loans: LoanView[];
  activeLoans: LoanView[];
  closedLoans: LoanView[];
  payments: LoanPayment[];
  getLoan: (id: string) => LoanView | undefined;

  addLoan: (loan: NewLoan) => Promise<Loan>;
  updateLoan: (id: string, updates: Partial<Omit<Loan, 'id' | 'createdAt'>>) => Promise<void>;
  deleteLoan: (id: string) => Promise<void>;
  addPayment: (payment: Omit<LoanPayment, 'id'>) => Promise<LoanPayment>;
  deletePayment: (id: string) => Promise<void>;
  /** Called by the SMS scan: marks EMIs paid when a debit SMS matches a tracked loan */
  matchSmsTransactions: (txs: Transaction[]) => Promise<number>;
}

const LoanContext = createContext<LoanContextValue | null>(null);

const uid = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

/** Words in an SMS that say "this debit is a loan repayment". */
const LOAN_SMS_WORDS = /\b(?:emi|loan|ln\s*no|loan\s*a\/?c|instal+ment|nach|ecs|repayment|auto[\s-]*debit)\b/i;

export function LoanProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [showOnHome, setShowOnHomeState] = useState(true);
  const [remindersOn, setRemindersState] = useState(false);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [payments, setPayments] = useState<LoanPayment[]>([]);
  const loansRef = useRef<Loan[]>([]);
  const paymentsRef = useRef<LoanPayment[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const [e, h, r, l, p] = await Promise.all([
          secureStorage.getItem(KEYS.ENABLED),
          secureStorage.getItem(KEYS.SHOW_ON_HOME),
          secureStorage.getItem(KEYS.REMINDERS),
          secureStorage.getItem(KEYS.LOANS),
          secureStorage.getItem(KEYS.PAYMENTS),
        ]);
        setEnabledState(e === 'true');
        if (h !== null) setShowOnHomeState(h === 'true');
        setRemindersState(r === 'true');
        if (l) {
          const parsed = JSON.parse(l);
          loansRef.current = parsed;
          setLoans(parsed);
        }
        if (p) {
          const parsed = JSON.parse(p);
          paymentsRef.current = parsed;
          setPayments(parsed);
        }
      } catch (err) {
        console.error('Failed to load loans:', err);
      }
    })();
  }, []);

  const persistLoans = useCallback(async (next: Loan[]) => {
    loansRef.current = next;
    setLoans(next);
    await secureStorage.setItem(KEYS.LOANS, JSON.stringify(next));
  }, []);

  const persistPayments = useCallback(async (next: LoanPayment[]) => {
    paymentsRef.current = next;
    setPayments(next);
    await secureStorage.setItem(KEYS.PAYMENTS, JSON.stringify(next));
  }, []);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    secureStorage.setItem(KEYS.ENABLED, String(on)).catch(() => {});
  }, []);

  const setShowOnHome = useCallback((on: boolean) => {
    setShowOnHomeState(on);
    secureStorage.setItem(KEYS.SHOW_ON_HOME, String(on)).catch(() => {});
  }, []);

  // Derived views (status, next due, months left…)
  const views = useMemo<LoanView[]>(() => {
    const now = new Date();
    return loans.map(loan => {
      const status = loanStatus(
        { principal: loan.principal, annualRate: loan.annualRate, tenureMonths: loan.tenureMonths, emi: loan.emi },
        payments.filter(p => p.loanId === loan.id)
      );
      const closed = status.closed || !!loan.closedAt;
      const s = closed ? { ...status, closed: true, monthsLeft: 0 } : status;
      const nextDue = nextDueDate(loan.firstEmiDate, s);
      return {
        ...loan,
        status: s,
        nextDue,
        dueInDays: nextDue ? daysUntil(nextDue, now) : null,
        endDate: expectedEndDate(loan.firstEmiDate, s),
      };
    });
  }, [loans, payments]);

  const activeLoans = useMemo(
    () =>
      views
        .filter(v => !v.status.closed)
        .sort((a, b) => (a.nextDue?.getTime() ?? Infinity) - (b.nextDue?.getTime() ?? Infinity)),
    [views]
  );
  const closedLoans = useMemo(() => views.filter(v => v.status.closed), [views]);

  // Keep reminder notifications in sync with the schedule
  useEffect(() => {
    if (!enabled || !remindersOn) {
      cancelEmiReminders().catch(() => {});
      return;
    }
    scheduleEmiReminders(activeLoans).catch(() => {});
  }, [enabled, remindersOn, activeLoans]);

  const setRemindersOn = useCallback(async (on: boolean) => {
    if (on) {
      const granted = await requestReminderPermission();
      if (!granted) return false;
    }
    setRemindersState(on);
    secureStorage.setItem(KEYS.REMINDERS, String(on)).catch(() => {});
    return true;
  }, []);

  const addLoan = useCallback(
    async ({ emisAlreadyPaid = 0, ...data }: NewLoan) => {
      const loan: Loan = { ...data, id: uid('loan'), createdAt: new Date().toISOString() };
      await persistLoans([...loansRef.current, loan]);

      // Back-fill EMIs that were paid before the loan was added, so months-left / outstanding are right
      const count = Math.max(0, Math.min(Math.floor(emisAlreadyPaid), loan.tenureMonths));
      if (count > 0) {
        const opening: LoanPayment[] = Array.from({ length: count }, (_, i) => ({
          id: uid('lp'),
          loanId: loan.id,
          date: emiDueDate(loan.firstEmiDate, i + 1).toISOString(),
          amount: loan.emi,
          kind: 'emi',
          source: 'opening',
        }));
        await persistPayments([...paymentsRef.current, ...opening]);
      }
      return loan;
    },
    [persistLoans, persistPayments]
  );

  const updateLoan = useCallback(
    async (id: string, updates: Partial<Omit<Loan, 'id' | 'createdAt'>>) => {
      await persistLoans(loansRef.current.map(l => (l.id === id ? { ...l, ...updates } : l)));
    },
    [persistLoans]
  );

  const deleteLoan = useCallback(
    async (id: string) => {
      await persistLoans(loansRef.current.filter(l => l.id !== id));
      await persistPayments(paymentsRef.current.filter(p => p.loanId !== id));
    },
    [persistLoans, persistPayments]
  );

  const addPayment = useCallback(
    async (payment: Omit<LoanPayment, 'id'>) => {
      const p: LoanPayment = { ...payment, id: uid('lp') };
      await persistPayments([...paymentsRef.current, p]);
      return p;
    },
    [persistPayments]
  );

  const deletePayment = useCallback(
    async (id: string) => {
      await persistPayments(paymentsRef.current.filter(p => p.id !== id));
    },
    [persistPayments]
  );

  /**
   * Auto-track: a debit SMS counts as this loan's EMI when
   *  - the loan has auto-track on and is not closed, and
   *  - the amount equals the EMI (±₹1), and
   *  - the SMS mentions the loan ref, OR it is from the loan's pay-from account and uses EMI/loan wording,
   *  - and that month's EMI isn't already recorded.
   */
  const matchSmsTransactions = useCallback(
    async (txs: Transaction[]) => {
      const tracked = loansRef.current.filter(l => l.autoTrackSms && !l.closedAt);
      if (!tracked.length || !txs.length) return 0;
      const existing = paymentsRef.current;
      const linkedTxIds = new Set(existing.map(p => p.transactionId).filter(Boolean));
      const added: LoanPayment[] = [];

      for (const tx of txs) {
        if (tx.type !== 'debit' || !tx.smsBody || linkedTxIds.has(tx.id)) continue;
        const body = tx.smsBody;
        const bodyCompact = body.replace(/\s+/g, '').toLowerCase();
        const txDate = new Date(tx.date);

        const loan = tracked.find(l => {
          if (Math.abs(tx.amount - l.emi) > 1) return false;
          if (txDate < new Date(new Date(l.firstEmiDate).getTime() - 10 * 86_400_000)) return false;
          const ref = (l.loanRef || '').replace(/\s+/g, '').toLowerCase();
          const refHit = ref.length >= 4 && (bodyCompact.includes(ref) || bodyCompact.includes(ref.slice(-4)));
          const acctHit = !!l.accountId && tx.accountId === l.accountId && LOAN_SMS_WORDS.test(body);
          return refHit || acctHit || (!l.loanRef && !l.accountId && LOAN_SMS_WORDS.test(body));
        });
        if (!loan) continue;

        // One EMI per calendar month per loan
        const sameMonth = [...existing, ...added].some(p => {
          if (p.loanId !== loan.id || p.kind !== 'emi') return false;
          const d = new Date(p.date);
          return d.getFullYear() === txDate.getFullYear() && d.getMonth() === txDate.getMonth();
        });
        if (sameMonth) continue;

        added.push({
          id: uid('lp'),
          loanId: loan.id,
          date: tx.date,
          amount: tx.amount,
          kind: 'emi',
          source: 'sms',
          transactionId: tx.id,
        });
        linkedTxIds.add(tx.id);
      }

      if (added.length) await persistPayments([...paymentsRef.current, ...added]);
      return added.length;
    },
    [persistPayments]
  );

  const value = useMemo<LoanContextValue>(
    () => ({
      enabled,
      setEnabled,
      showOnHome,
      setShowOnHome,
      remindersOn,
      setRemindersOn,
      loans: views,
      activeLoans,
      closedLoans,
      payments,
      getLoan: id => views.find(v => v.id === id),
      addLoan,
      updateLoan,
      deleteLoan,
      addPayment,
      deletePayment,
      matchSmsTransactions,
    }),
    [enabled, setEnabled, showOnHome, setShowOnHome, remindersOn, setRemindersOn, views, activeLoans, closedLoans, payments, addLoan, updateLoan, deleteLoan, addPayment, deletePayment, matchSmsTransactions]
  );

  return <LoanContext.Provider value={value}>{children}</LoanContext.Provider>;
}

export function useLoans() {
  const ctx = useContext(LoanContext);
  if (!ctx) throw new Error('useLoans must be used inside LoanProvider');
  return ctx;
}

/** EMIs that should have been paid by now but aren't recorded (for an "overdue" hint). */
export function overdueCount(loan: LoanView, now = new Date()): number {
  if (loan.status.closed) return 0;
  const first = new Date(loan.firstEmiDate);
  if (now < first) return 0;
  const due = Math.min(monthsBetween(first, now) + 1, loan.tenureMonths);
  return Math.max(0, due - loan.status.emisPaid);
}

export const LOAN_TYPE_LABEL: Record<Loan['type'], string> = {
  home: 'Home',
  vehicle: 'Vehicle',
  personal: 'Personal',
  emi: 'EMI / BNPL',
  education: 'Education',
  gold: 'Gold',
  other: 'Other',
};
