/**
 * Loan maths: EMI, amortisation, months left, principal/interest split.
 * Pure functions — no React, no storage — so they can be unit-tested.
 *
 * Model: standard reducing-balance loan. Interest for a month = outstanding × (rate/12).
 * EMI pays that month's interest first; the rest reduces principal.
 * A prepayment reduces principal straight away and keeps the EMI the same,
 * so the loan finishes earlier (fewer months).
 */

export interface LoanTerms {
  principal: number; // amount borrowed
  annualRate: number; // % per year, e.g. 9.2 (0 = no-cost EMI)
  tenureMonths: number; // original tenure
  emi?: number; // if the lender's EMI differs slightly from the formula, use theirs
}

export interface LoanPaymentLike {
  date: string; // ISO
  amount: number;
  kind: 'emi' | 'prepayment';
}

/** Standard EMI formula. Rounded to the rupee like Indian lenders do. */
export function calculateEmi(principal: number, annualRate: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualRate / 12 / 100;
  if (r === 0) return Math.round(principal / months);
  const f = Math.pow(1 + r, months);
  return Math.round((principal * r * f) / (f - 1));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A leftover smaller than this share of one EMI is folded into the final EMI (rounding residue). */
const FINAL_EMI_SLACK = 0.05;

export interface PaymentSplit {
  date: string;
  amount: number;
  kind: 'emi' | 'prepayment';
  principal: number;
  interest: number;
  /** Outstanding principal after this payment */
  balance: number;
  /** 1-based EMI number (EMIs only) */
  emiNumber?: number;
}

export interface LoanStatus {
  emi: number;
  outstanding: number;
  principalPaid: number;
  interestPaid: number;
  emisPaid: number;
  /** EMIs still to pay at the current EMI, given the current outstanding */
  monthsLeft: number;
  /** Interest still to pay if the remaining EMIs are paid on schedule */
  interestRemaining: number;
  totalPaid: number;
  /** Total interest over the life of the loan (paid + remaining) */
  totalInterest: number;
  /** 0..1 share of the principal repaid */
  progress: number;
  closed: boolean;
  splits: PaymentSplit[];
}

/** Number of EMIs needed to clear `balance` at a fixed EMI. */
export function monthsToClear(balance: number, annualRate: number, emi: number): number {
  if (balance <= 0.5) return 0;
  if (emi <= 0) return Infinity;
  const r = annualRate / 12 / 100;
  if (r === 0) return Math.ceil(balance / emi - FINAL_EMI_SLACK);
  const interest = balance * r;
  if (emi <= interest) return Infinity; // EMI doesn't even cover interest
  // n = -ln(1 - B·r/E) / ln(1 + r); a tiny fractional last month is absorbed into the final EMI
  const n = -Math.log(1 - (balance * r) / emi) / Math.log(1 + r);
  return Math.max(1, Math.ceil(n - FINAL_EMI_SLACK));
}

/** Interest still to come if `balance` is paid off with `emi` per month. */
export function remainingInterest(balance: number, annualRate: number, emi: number): number {
  const r = annualRate / 12 / 100;
  let b = balance;
  let interest = 0;
  for (let i = 0; i < 1200 && b > 0.5; i++) {
    const int = b * r;
    let prin = Math.min(Math.max(emi - int, 0), b);
    if (b - prin <= Math.max(1, emi * FINAL_EMI_SLACK)) prin = b;
    if (prin <= 0) return Infinity;
    interest += int;
    b -= prin;
  }
  return round2(interest);
}

/**
 * Apply recorded payments (in date order) to the loan and work out where it stands now.
 * Every EMI is split into that month's interest + principal on the running balance.
 */
export function loanStatus(terms: LoanTerms, payments: LoanPaymentLike[]): LoanStatus {
  const emi = terms.emi && terms.emi > 0 ? terms.emi : calculateEmi(terms.principal, terms.annualRate, terms.tenureMonths);
  const r = terms.annualRate / 12 / 100;
  const sorted = [...payments].sort((a, b) => a.date.localeCompare(b.date));

  let balance = terms.principal;
  let principalPaid = 0;
  let interestPaid = 0;
  let emisPaid = 0;
  let totalPaid = 0;
  const splits: PaymentSplit[] = [];

  for (const p of sorted) {
    if (balance <= 0.5) {
      splits.push({ ...p, principal: 0, interest: 0, balance: 0 });
      continue;
    }
    let interest = 0;
    let principal: number;
    if (p.kind === 'emi') {
      interest = round2(balance * r);
      principal = round2(Math.min(Math.max(p.amount - interest, 0), balance));
      // Lenders adjust the last EMI to absorb rupee-rounding leftovers
      if (balance - principal <= Math.max(1, emi * FINAL_EMI_SLACK)) principal = balance;
      emisPaid++;
    } else {
      principal = round2(Math.min(p.amount, balance));
    }
    balance = round2(balance - principal);
    principalPaid = round2(principalPaid + principal);
    interestPaid = round2(interestPaid + interest);
    totalPaid = round2(totalPaid + p.amount);
    splits.push({
      date: p.date,
      amount: p.amount,
      kind: p.kind,
      principal,
      interest,
      balance,
      emiNumber: p.kind === 'emi' ? emisPaid : undefined,
    });
  }

  const outstanding = Math.max(balance, 0);
  const closed = outstanding <= 0.5;
  const monthsLeft = closed ? 0 : monthsToClear(outstanding, terms.annualRate, emi);
  const interestRemaining = closed ? 0 : remainingInterest(outstanding, terms.annualRate, emi);

  return {
    emi,
    outstanding: closed ? 0 : outstanding,
    principalPaid,
    interestPaid,
    emisPaid,
    monthsLeft: Number.isFinite(monthsLeft) ? monthsLeft : 0,
    interestRemaining: Number.isFinite(interestRemaining) ? interestRemaining : 0,
    totalPaid,
    totalInterest: round2(interestPaid + (Number.isFinite(interestRemaining) ? interestRemaining : 0)),
    progress: terms.principal > 0 ? Math.min(principalPaid / terms.principal, 1) : 0,
    closed,
    splits,
  };
}

/** Add whole months, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth() + months, 1, date.getHours(), date.getMinutes());
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(date.getDate(), lastDay));
  return d;
}

/**
 * Due date of EMI number `n` (1-based) given the first EMI date.
 */
export function emiDueDate(firstEmiDate: string, n: number): Date {
  return addMonths(new Date(firstEmiDate), n - 1);
}

/** Next unpaid EMI due date (or null if closed). */
export function nextDueDate(firstEmiDate: string, status: Pick<LoanStatus, 'emisPaid' | 'closed'>): Date | null {
  if (status.closed) return null;
  return emiDueDate(firstEmiDate, status.emisPaid + 1);
}

/** Expected closing month at the current pace. */
export function expectedEndDate(firstEmiDate: string, status: Pick<LoanStatus, 'emisPaid' | 'monthsLeft' | 'closed'>): Date | null {
  if (status.closed) return null;
  return emiDueDate(firstEmiDate, status.emisPaid + status.monthsLeft);
}

/** Whole days from today to `d` (negative = overdue). */
export function daysUntil(d: Date, now = new Date()): number {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** Whole calendar months elapsed between two dates (for "how many EMIs should have been paid"). */
export function monthsBetween(from: Date, to: Date): number {
  let m = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) m--;
  return m;
}
