import { FdCompounding, Investment, InvestmentTxn, InvestmentType } from '../types';
import { daysBetween } from './format';

/**
 * Investment math: holding figures (units, cost, value, returns), FD maturity,
 * EPF accrued interest, XIRR and the value-over-time series used by the charts.
 * Pure functions — no React, no storage.
 */

const DAY = 86_400_000;
const YEAR_DAYS = 365;

/** Asset classes in their fixed display / color order. */
export const INVESTMENT_TYPES: InvestmentType[] = ['mf', 'stock', 'epf', 'fd', 'gold'];

export const INVESTMENT_TYPE_LABEL: Record<InvestmentType, string> = {
  mf: 'Mutual Funds',
  stock: 'Stocks',
  epf: 'EPF',
  fd: 'Fixed Deposits',
  gold: 'Physical Gold',
};

export const INVESTMENT_TYPE_SHORT: Record<InvestmentType, string> = {
  mf: 'MF',
  stock: 'Stocks',
  epf: 'EPF',
  fd: 'FD',
  gold: 'Gold',
};

/** Txn kinds that put money in / take money out of a holding. */
const INFLOW = new Set(['buy', 'sip', 'contribution']);
const OUTFLOW = new Set(['sell', 'withdrawal']);

export interface HoldingStats {
  /** Units / shares / grams held now (MF, stock, gold) */
  units: number;
  /** Cost of what is still held (average-cost method) */
  invested: number;
  /** Market / accrued value today */
  current: number;
  /** current − invested */
  gain: number;
  /** gain / invested (0 when nothing invested) */
  gainPct: number;
  /** Average cost per unit of what is held */
  avgCost: number;
  /** Profit already booked from sells (average-cost method) */
  realised: number;
  /** Dividends / payouts received */
  dividends: number;
  /** Total money put in over the holding's life */
  totalIn: number;
  /** Total money taken out (sells, withdrawals, dividends) */
  totalOut: number;
  /** Annualised return (XIRR) when computable */
  xirr: number | null;
  /** Earliest txn / start date */
  since: Date | null;
  /** FD: value at maturity */
  maturityValue?: number;
  /** FD: days to maturity (negative = matured) */
  daysToMaturity?: number;
  /** EPF: interest accrued this financial year, not yet credited */
  accruedInterest?: number;
  /** Price is older than a few days or missing */
  priceStale: boolean;
}

const sortByDate = (txns: InvestmentTxn[]) => [...txns].sort((a, b) => a.date.localeCompare(b.date));

/** Units held + cost basis after replaying buys and sells with the average-cost method. */
function replayUnits(txns: InvestmentTxn[]) {
  let units = 0;
  let cost = 0;
  let realised = 0;
  for (const tx of sortByDate(txns)) {
    const u = tx.units ?? 0;
    if (INFLOW.has(tx.kind)) {
      units += u;
      cost += tx.amount;
    } else if (tx.kind === 'sell' && u > 0 && units > 0) {
      const sold = Math.min(u, units);
      const avg = cost / units;
      realised += tx.amount - avg * sold;
      cost -= avg * sold;
      units -= sold;
      if (units < 1e-9) {
        units = 0;
        cost = 0;
      }
    }
  }
  return { units, cost, realised };
}

// ───────────── FD ─────────────

const COMPOUND_PER_YEAR: Record<FdCompounding, number> = {
  monthly: 12,
  quarterly: 4,
  half_yearly: 2,
  yearly: 1,
  simple: 0,
};

export const COMPOUNDING_LABEL: Record<FdCompounding, string> = {
  quarterly: 'Quarterly',
  monthly: 'Monthly',
  half_yearly: 'Half-yearly',
  yearly: 'Yearly',
  simple: 'Simple',
};

/** FD value after `days` days. Indian banks compound quarterly by default. */
export function fdValueAfter(principal: number, annualRate: number, days: number, compounding: FdCompounding = 'quarterly') {
  if (principal <= 0 || days <= 0) return Math.max(0, principal);
  const years = days / YEAR_DAYS;
  const r = annualRate / 100;
  const n = COMPOUND_PER_YEAR[compounding];
  if (n === 0) return principal * (1 + r * years);
  return principal * Math.pow(1 + r / n, n * years);
}

export function fdFigures(inv: Investment, now = new Date()) {
  const principal = inv.principal ?? 0;
  const rate = inv.annualRate ?? 0;
  const start = inv.startDate ? new Date(inv.startDate) : now;
  const maturity = inv.maturityDate ? new Date(inv.maturityDate) : now;
  const termDays = Math.max(0, daysBetween(start, maturity));
  const end = inv.closedAt ? new Date(inv.closedAt) : now;
  const elapsed = Math.max(0, Math.min(daysBetween(start, end), termDays));
  return {
    principal,
    current: fdValueAfter(principal, rate, elapsed, inv.compounding),
    maturityValue: fdValueAfter(principal, rate, termDays, inv.compounding),
    termDays,
    elapsedDays: elapsed,
    daysToMaturity: daysBetween(now, maturity),
    progress: termDays > 0 ? elapsed / termDays : 1,
  };
}

// ───────────── EPF ─────────────

/** Start of the Indian financial year (1 April) containing `d`. */
export function fyStart(d: Date) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return new Date(y, 3, 1);
}

const monthsDiff = (a: Date, b: Date) => (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();

/**
 * EPF interest earned in the financial year starting `fy`, counted up to `asOf`
 * (pass the next 1 April for the full year).
 * EPFO computes interest on monthly running balances and credits it once a year:
 * the balance before this FY earns for every elapsed month, each later credit earns
 * from the month after it is made.
 */
export function epfInterestForYear(txns: InvestmentTxn[], annualRate: number, fy: Date, asOf: Date) {
  const monthlyRate = annualRate / 100 / 12;
  if (monthlyRate <= 0 || asOf <= fy) return 0;
  let opening = 0;
  let interest = 0;
  for (const tx of txns) {
    const d = new Date(tx.date);
    if (d < fy) opening += signedEpf(tx);
    else if (d < asOf && tx.kind !== 'interest') {
      // A passbook balance earns from its own month; new contributions from the month after
      // (a balance dated after the 1st — e.g. 31 March — starts earning next month)
      const lag = tx.source === 'opening' && d.getDate() === 1 ? 0 : 1;
      interest += signedEpf(tx) * monthlyRate * Math.max(0, monthsDiff(d, asOf) - lag);
    }
  }
  interest += opening * monthlyRate * Math.max(0, monthsDiff(fy, asOf));
  return Math.max(0, interest);
}

/** Interest accrued so far in the current FY (credited by EPFO after 31 March). */
function epfAccruedInterest(txns: InvestmentTxn[], annualRate: number, now: Date) {
  return epfInterestForYear(txns, annualRate, fyStart(now), now);
}

const signedEpf = (tx: InvestmentTxn) =>
  tx.kind === 'withdrawal' ? -tx.amount : tx.kind === 'contribution' || tx.kind === 'interest' || tx.kind === 'buy' ? tx.amount : 0;

// ───────────── XIRR ─────────────

export interface CashFlow {
  date: Date;
  /** Money out of pocket is negative, money received / current value positive */
  amount: number;
}

/** Annualised internal rate of return for irregular cash flows (Newton + bisection fallback). */
export function xirr(flows: CashFlow[]): number | null {
  const cf = flows.filter(f => Number.isFinite(f.amount) && f.amount !== 0);
  if (cf.length < 2) return null;
  if (!cf.some(f => f.amount < 0) || !cf.some(f => f.amount > 0)) return null;
  const t0 = Math.min(...cf.map(f => f.date.getTime()));
  const span = (Math.max(...cf.map(f => f.date.getTime())) - t0) / DAY;
  if (span < 1) return null;
  const years = cf.map(f => (f.date.getTime() - t0) / DAY / YEAR_DAYS);
  const npv = (r: number) => cf.reduce((s, f, i) => s + f.amount / Math.pow(1 + r, years[i]), 0);
  const dnpv = (r: number) => cf.reduce((s, f, i) => s - (years[i] * f.amount) / Math.pow(1 + r, years[i] + 1), 0);

  let r = 0.1;
  for (let i = 0; i < 60; i++) {
    const v = npv(r);
    const d = dnpv(r);
    if (!Number.isFinite(v) || !Number.isFinite(d) || d === 0) break;
    const next = r - v / d;
    if (!Number.isFinite(next) || next <= -0.999) break;
    if (Math.abs(next - r) < 1e-7) return next;
    r = next;
  }
  // Bisection between −99.9% and +1000%
  let lo = -0.999;
  let hi = 10;
  let flo = npv(lo);
  const fhi = npv(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (Math.abs(fm) < 1e-6) return mid;
    if (flo * fm < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** Cash flows of a holding as seen by the investor, plus today's value as the closing inflow. */
export function holdingCashFlows(inv: Investment, txns: InvestmentTxn[], current: number, now = new Date()): CashFlow[] {
  const flows: CashFlow[] = [];
  if (inv.type === 'fd') {
    if (inv.startDate && inv.principal) flows.push({ date: new Date(inv.startDate), amount: -inv.principal });
  } else {
    for (const tx of txns) {
      if (tx.kind === 'interest') continue; // EPF interest stays inside the balance
      const d = new Date(tx.date);
      if (INFLOW.has(tx.kind)) flows.push({ date: d, amount: -tx.amount });
      else if (OUTFLOW.has(tx.kind) || tx.kind === 'dividend') flows.push({ date: d, amount: tx.amount });
    }
  }
  if (current > 0) flows.push({ date: inv.closedAt ? new Date(inv.closedAt) : now, amount: current });
  return flows;
}

// ───────────── Holding figures ─────────────

const STALE_DAYS = 4;

export function holdingStats(inv: Investment, txns: InvestmentTxn[], now = new Date()): HoldingStats {
  const mine = txns.filter(t => t.investmentId === inv.id);
  const sorted = sortByDate(mine);
  const dividends = mine.filter(t => t.kind === 'dividend').reduce((s, t) => s + t.amount, 0);
  const totalIn = mine.filter(t => INFLOW.has(t.kind)).reduce((s, t) => s + t.amount, 0);
  const totalOut = mine.filter(t => OUTFLOW.has(t.kind)).reduce((s, t) => s + t.amount, 0) + dividends;
  const firstDate = sorted.length ? new Date(sorted[0].date) : null;
  const priceAge = inv.priceDate ? daysBetween(new Date(inv.priceDate), now) : Infinity;

  const base = {
    dividends,
    totalOut,
    priceStale: false,
  };

  if (inv.type === 'fd') {
    const fd = fdFigures(inv, now);
    const closed = !!inv.closedAt;
    const invested = closed ? 0 : fd.principal;
    const current = closed ? 0 : fd.current;
    const gain = fd.current - fd.principal;
    const flows = holdingCashFlows(inv, mine, fd.current, now);
    return {
      ...base,
      units: 0,
      invested,
      current,
      gain: closed ? 0 : gain,
      gainPct: fd.principal > 0 ? gain / fd.principal : 0,
      avgCost: 0,
      realised: closed ? gain : 0,
      totalIn: fd.principal,
      xirr: fd.elapsedDays >= 30 ? xirr(flows) : (inv.annualRate ?? 0) / 100,
      since: inv.startDate ? new Date(inv.startDate) : null,
      maturityValue: fd.maturityValue,
      daysToMaturity: fd.daysToMaturity,
    };
  }

  if (inv.type === 'epf') {
    // Balance = everything put in + credited interest − withdrawals
    const balance = mine.reduce((s, t) => s + signedEpf(t), 0);
    const contributed = mine.filter(t => t.kind === 'contribution' || t.kind === 'buy').reduce((s, t) => s + t.amount, 0);
    const withdrawn = mine.filter(t => t.kind === 'withdrawal').reduce((s, t) => s + t.amount, 0);
    const accrued = epfAccruedInterest(mine, inv.annualRate ?? 0, now);
    const current = Math.max(0, balance + accrued);
    const invested = Math.max(0, contributed - withdrawn);
    const gain = current - invested;
    return {
      ...base,
      units: 0,
      invested,
      current,
      gain,
      gainPct: invested > 0 ? gain / invested : 0,
      avgCost: 0,
      realised: 0,
      totalIn: contributed,
      totalOut: withdrawn,
      xirr: xirr(holdingCashFlows(inv, mine, current, now)),
      since: firstDate,
      accruedInterest: accrued,
    };
  }

  // MF / stock / gold — unit based
  const { units, cost, realised } = replayUnits(mine);
  const p = inv.price ?? 0;
  const current = units * p;
  const gain = current - cost;
  const flows = holdingCashFlows(inv, mine, current, now);
  return {
    ...base,
    units,
    invested: cost,
    current,
    gain,
    gainPct: cost > 0 ? gain / cost : 0,
    avgCost: units > 0 ? cost / units : 0,
    realised,
    totalIn,
    xirr: xirr(flows),
    since: firstDate,
    // Funds: 4 days (covers a weekend + one holiday). Stocks update weekly → old after 10 days. Gold: a month
    priceStale:
      units > 0 &&
      (!inv.price || priceAge > (inv.type === 'gold' ? 30 : inv.type === 'stock' ? 10 : STALE_DAYS)),
  };
}

// ───────────── Value over time ─────────────

export interface ValuePoint {
  date: Date;
  invested: number;
  value: number;
}

/** Price on or before `date` from a sorted history (falls back to the earliest). */
function priceAt(history: { date: string; price: number }[], date: Date, fallback: number) {
  if (!history.length) return fallback;
  const t = date.getTime();
  let lo = 0;
  let hi = history.length - 1;
  if (new Date(history[0].date).getTime() > t) return history[0].price;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (new Date(history[mid].date).getTime() <= t) lo = mid;
    else hi = mid - 1;
  }
  return history[lo].price;
}

/** Evenly spaced sample dates from `from` to `to` (inclusive), at most `count`. */
export function sampleDates(from: Date, to: Date, count: number): Date[] {
  const a = from.getTime();
  const b = to.getTime();
  if (b <= a) return [to];
  const n = Math.max(2, count);
  return Array.from({ length: n }, (_, i) => new Date(a + ((b - a) * i) / (n - 1)));
}

/**
 * Invested vs value of one holding at each date. Value uses the price history where
 * there is one; without history, intermediate points use cost (flat) and the last point uses today's price.
 */
export function holdingSeries(inv: Investment, txns: InvestmentTxn[], dates: Date[]): ValuePoint[] {
  const mine = sortByDate(txns.filter(t => t.investmentId === inv.id));
  const history = inv.priceHistory ?? [];
  const now = new Date();

  return dates.map(date => {
    const end = date.getTime();
    if (inv.type === 'fd') {
      const start = inv.startDate ? new Date(inv.startDate) : null;
      if (!start || start.getTime() > end) return { date, invested: 0, value: 0 };
      if (inv.closedAt && new Date(inv.closedAt).getTime() <= end) return { date, invested: 0, value: 0 };
      const f = fdFigures({ ...inv, closedAt: undefined }, date);
      return { date, invested: f.principal, value: f.current };
    }
    const upto = mine.filter(t => new Date(t.date).getTime() <= end);
    if (inv.type === 'epf') {
      const s = holdingStats(inv, upto, date);
      return { date, invested: s.invested, value: s.current };
    }
    const { units, cost } = replayUnits(upto);
    if (units <= 0) return { date, invested: 0, value: 0 };
    const isLast = Math.abs(end - now.getTime()) < DAY;
    const p = isLast && inv.price ? inv.price : priceAt(history, date, history.length ? 0 : cost / units);
    return { date, invested: cost, value: units * (p || cost / units) };
  });
}

/** Sum of holdingSeries over many holdings. */
export function portfolioSeries(invs: Investment[], txns: InvestmentTxn[], dates: Date[]): ValuePoint[] {
  const totals = dates.map(date => ({ date, invested: 0, value: 0 }));
  for (const inv of invs) {
    holdingSeries(inv, txns, dates).forEach((p, i) => {
      totals[i].invested += p.invested;
      totals[i].value += p.value;
    });
  }
  return totals;
}

// ───────────── SIP ─────────────

/** Next SIP date for a monthly day-of-month (1–28) on/after today. */
export function nextSipDate(day: number, now = new Date()): Date {
  const d = Math.max(1, Math.min(28, Math.round(day)));
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), d, 9, 0, 0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (thisMonth >= today) return thisMonth;
  return new Date(now.getFullYear(), now.getMonth() + 1, d, 9, 0, 0);
}

/** First of each month from `from` (exclusive of months ≤ `after`) up to `now`, on the given day. */
export function monthlyDatesBetween(day: number, after: Date, now = new Date()): Date[] {
  const out: Date[] = [];
  const d = Math.max(1, Math.min(28, day));
  let y = after.getFullYear();
  let m = after.getMonth() + 1;
  if (m > 11) {
    m = 0;
    y++;
  }
  for (let guard = 0; guard < 600; guard++) {
    const at = new Date(y, m, d, 12, 0, 0);
    if (at > now) break;
    out.push(at);
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return out;
}

/** Default EPF rate (FY 2024-25, declared by EPFO). Editable per holding. */
export const DEFAULT_EPF_RATE = 8.25;
