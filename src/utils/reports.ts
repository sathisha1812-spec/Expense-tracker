/**
 * Reports: PDF (HTML → expo-print) and Excel (.xlsx), for chosen sections and a date range.
 * Everything is built on the phone from the app's own data; nothing is uploaded.
 */
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { Platform } from 'react-native';
import { Account, Transaction } from '../types';
import { LoanPayment } from '../types';
import type { LoanView } from '../context/LoanContext';
import type { InvestmentView } from '../context/InvestmentContext';
import { INVESTMENT_TYPE_LABEL } from './investMath';
import { buildXlsx, XlsxRow, XlsxSheet } from './xlsx';
import { toBase64 } from './bytes';
import { GOLD_DISCLAIMER } from './goldService';

export type ReportSection = 'summary' | 'transactions' | 'investments' | 'loans';
export type ReportFormat = 'pdf' | 'xlsx';

export interface ReportRange {
  /** Inclusive, local time. null = no limit on that side. */
  from: Date | null;
  to: Date | null;
  label: string;
}

export interface ReportInput {
  sections: ReportSection[];
  range: ReportRange;
  transactions: Transaction[];
  accounts: Account[];
  budgetLimits: Record<string, number>;
  loans: LoanView[];
  loanPayments: LoanPayment[];
  investments: InvestmentView[];
  profileName?: string;
}

const MINUS = '−';
const inr = (n: number) => (n < 0 ? MINUS : '') + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');
const fdate = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PALETTE = ['#4F46E5', '#06B6D4', '#F59E0B', '#10B981', '#EF4444', '#8B5CF6', '#64748B', '#EC4899'];

// ───────────── date ranges ─────────────

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

export type RangePreset = 'thisMonth' | 'lastMonth' | 'last3' | 'thisFy' | 'lastFy' | 'all' | 'custom';

export const RANGE_PRESET_LABEL: Record<RangePreset, string> = {
  thisMonth: 'This month',
  lastMonth: 'Last month',
  last3: 'Last 3 months',
  thisFy: 'This financial year',
  lastFy: 'Last financial year',
  all: 'All time',
  custom: 'Custom dates',
};

/** Parse YYYY-MM-DD (also accepts DD-MM-YYYY). Null if not a real date. */
export function parseDateInput(s: string): Date | null {
  const t = s.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(t))) [d, m, y] = [+r[1], +r[2], +r[3]];
  else return null;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

export function resolveRange(preset: RangePreset, customFrom?: string, customTo?: string, now = new Date()): ReportRange | string {
  const y = now.getFullYear();
  const m = now.getMonth();
  const fyStartYear = m >= 3 ? y : y - 1; // Indian financial year starts 1 April
  switch (preset) {
    case 'thisMonth':
      return { from: new Date(y, m, 1), to: endOfDay(now), label: now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) };
    case 'lastMonth': {
      const a = new Date(y, m - 1, 1);
      return { from: a, to: endOfDay(new Date(y, m, 0)), label: a.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) };
    }
    case 'last3': {
      const a = new Date(y, m - 2, 1);
      return { from: a, to: endOfDay(now), label: `${fdate(a)} – ${fdate(now)}` };
    }
    case 'thisFy':
      return { from: new Date(fyStartYear, 3, 1), to: endOfDay(now), label: `FY ${fyStartYear}–${String(fyStartYear + 1).slice(2)}` };
    case 'lastFy':
      return { from: new Date(fyStartYear - 1, 3, 1), to: endOfDay(new Date(fyStartYear, 2, 31)), label: `FY ${fyStartYear - 1}–${String(fyStartYear).slice(2)}` };
    case 'all':
      return { from: null, to: null, label: 'All time' };
    case 'custom': {
      const a = parseDateInput(customFrom ?? '');
      const b = parseDateInput(customTo ?? '');
      if (!a || !b) return 'Enter both dates as YYYY-MM-DD, e.g. 2026-04-01.';
      if (a > b) return 'The start date is after the end date.';
      return { from: startOfDay(a), to: endOfDay(b), label: `${fdate(a)} – ${fdate(b)}` };
    }
  }
}

const inRange = (iso: string, r: ReportRange) => {
  const t = new Date(iso).getTime();
  return (!r.from || t >= r.from.getTime()) && (!r.to || t <= r.to.getTime());
};

// ───────────── numbers behind the report ─────────────

interface Computed {
  txs: Transaction[];
  counted: Transaction[];
  income: number;
  spent: number;
  byCategory: { name: string; spent: number; budget?: number }[];
  merchants: { name: string; count: number; total: number }[];
  daily: { day: number; spent: number }[] | null;
  accountName: (tx: Transaction) => string;
  loanRows: {
    loan: LoanView;
    paidInRange: number;
    emisInRange: number;
  }[];
}

function compute(input: ReportInput): Computed {
  const { range } = input;
  const txs = input.transactions
    .filter(t => inRange(t.date, range))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const counted = txs.filter(t => !t.excluded);
  const spent = counted.filter(t => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
  const income = counted.filter(t => t.type === 'credit').reduce((s, t) => s + t.amount, 0);

  const cat = new Map<string, number>();
  counted.filter(t => t.type === 'debit').forEach(t => cat.set(t.category, (cat.get(t.category) ?? 0) + t.amount));
  // Budgets are monthly: only compare when the report covers exactly one calendar month
  const oneMonth =
    !!range.from && !!range.to && range.from.getDate() === 1 && range.from.getFullYear() === range.to.getFullYear() && range.from.getMonth() === range.to.getMonth();
  const byCategory = [...cat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) => ({ name, spent: v, budget: oneMonth && input.budgetLimits[name] > 0 ? input.budgetLimits[name] : undefined }));

  const mer = new Map<string, { count: number; total: number }>();
  counted.filter(t => t.type === 'debit').forEach(t => {
    const e = mer.get(t.merchant) ?? { count: 0, total: 0 };
    e.count++;
    e.total += t.amount;
    mer.set(t.merchant, e);
  });
  const merchants = [...mer.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 8).map(([name, v]) => ({ name, ...v }));

  let daily: Computed['daily'] = null;
  if (oneMonth) {
    const days = new Date(range.from!.getFullYear(), range.from!.getMonth() + 1, 0).getDate();
    daily = Array.from({ length: days }, (_, i) => ({
      day: i + 1,
      spent: counted.filter(t => t.type === 'debit' && new Date(t.date).getDate() === i + 1).reduce((s, t) => s + t.amount, 0),
    }));
  }

  const accountName = (tx: Transaction) => {
    const a = tx.accountId ? input.accounts.find(x => x.id === tx.accountId) : undefined;
    return a ? `${a.name} x${a.number}` : tx.account ?? '';
  };

  const loanRows = input.loans.map(loan => {
    const ps = input.loanPayments.filter(p => p.loanId === loan.id && inRange(p.date, range));
    return { loan, paidInRange: ps.reduce((s, p) => s + p.amount, 0), emisInRange: ps.filter(p => p.kind === 'emi').length };
  });

  return { txs, counted, income, spent, byCategory, merchants, daily, accountName, loanRows };
}

const SECTION_TITLE: Record<ReportSection, string> = {
  summary: 'Summary',
  transactions: 'Transactions',
  investments: 'Investments',
  loans: 'Loans',
};

const hasGold = (inv: InvestmentView[]) => inv.some(i => i.type === 'gold' && i.priceSource === 'gold-approx');

// ───────────── PDF ─────────────

const CSS = `@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Roboto,Arial,sans-serif;color:#111827;font-size:11px;margin:0}
.hero{background:linear-gradient(120deg,#4F46E5,#7C3AED);color:#fff;border-radius:14px;padding:18px 22px}
.hero h1{margin:0;font-size:20px}.hero p{margin:4px 0 0;opacity:.85}
.kpis{display:flex;gap:10px;margin:14px 0}.k{flex:1;background:#EEF2FF;border-radius:10px;padding:10px 12px}.k b{display:block;font-size:16px;margin-top:3px}
h2{font-size:13px;margin:18px 0 8px;color:#4F46E5}.row{display:flex;gap:16px;align-items:center}
table{width:100%;border-collapse:collapse}th{background:#4F46E5;color:#fff;text-align:left;padding:6px 8px;font-size:10px}td{padding:5px 8px;border-bottom:1px solid #E5E7EB}
td.n,th.n{text-align:right}.cr{color:#16A34A;font-weight:600}.dr{color:#DC2626}tr:nth-child(even) td{background:#F9FAFB}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}.bar{height:6px;background:#E5E7EB;border-radius:3px;width:90px;display:inline-block;vertical-align:middle}.bar i{display:block;height:6px;border-radius:3px}
.note{margin-top:8px;font-size:9.5px;color:#6B7280}.foot{margin-top:16px;font-size:9px;color:#9CA3AF;border-top:1px solid #E5E7EB;padding-top:8px}.pb{page-break-before:always}
tr{page-break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}`;

function summaryHtml(c: Computed): string {
  const net = c.income - c.spent;
  const rate = c.income > 0 ? (net / c.income) * 100 : null;
  const R = 54;
  const C = 2 * Math.PI * R;
  let acc = 0;
  const donut = c.byCategory
    .map((x, i) => {
      const f = c.spent > 0 ? x.spent / c.spent : 0;
      const o = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="22" stroke-dasharray="${f * C} ${C}" stroke-dashoffset="${-acc * C}" transform="rotate(-90 70 70)"/>`;
      acc += f;
      return o;
    })
    .join('');
  const rows = c.byCategory
    .map((x, i) => {
      const p = x.budget ? x.spent / x.budget : 0;
      const bud = x.budget
        ? `<span class="bar"><i style="width:${Math.min(100, p * 100)}%;background:${p > 1 ? '#DC2626' : '#6366F1'}"></i></span> <span style="color:${p > 1 ? '#DC2626' : '#6B7280'}">${(p * 100).toFixed(0)}%</span>`
        : '—';
      return `<tr><td><span class="dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${esc(x.name)}</td><td class="n">${inr(x.spent)}</td><td class="n">${c.spent > 0 ? ((x.spent / c.spent) * 100).toFixed(0) : 0}%</td><td>${bud}</td></tr>`;
    })
    .join('');
  let chart = '';
  if (c.daily && c.daily.length) {
    const mx = Math.max(1, ...c.daily.map(d => d.spent));
    const w = 410 / c.daily.length;
    chart = `<h2>Daily spending</h2><svg width="100%" viewBox="0 0 410 96">${c.daily
      .map((d, i) => `<rect x="${i * w + 2}" y="${90 - (d.spent / mx) * 85}" width="${Math.max(2, w - 4)}" height="${(d.spent / mx) * 85}" rx="2" fill="#6366F1"/>`)
      .join('')}</svg>`;
  }
  return (
    `<div class="kpis"><div class="k">Income<b style="color:#16A34A">${inr(c.income)}</b></div><div class="k">Spent<b style="color:#DC2626">${inr(c.spent)}</b></div>` +
    `<div class="k">Net savings<b>${inr(net)}</b></div><div class="k">Savings rate<b>${rate === null ? '—' : rate.toFixed(1) + '%'}</b></div></div>` +
    (c.byCategory.length
      ? `<h2>Where your money went</h2><div class="row"><svg width="140" height="140" viewBox="0 0 140 140">${donut}<text x="70" y="66" text-anchor="middle" font-size="9" fill="#6B7280">Spent</text><text x="70" y="82" text-anchor="middle" font-size="13" font-weight="700">${inr(c.spent)}</text></svg>` +
        `<table style="flex:1"><tr><th>Category</th><th class="n">Spent</th><th class="n">Share</th><th>Budget</th></tr>${rows}</table></div>`
      : '<p class="note">No spending in this period.</p>') +
    chart +
    (c.merchants.length
      ? `<h2>Top merchants</h2><table><tr><th>Merchant</th><th class="n">Times</th><th class="n">Total</th></tr>${c.merchants.map(m => `<tr><td>${esc(m.name)}</td><td class="n">${m.count}</td><td class="n">${inr(m.total)}</td></tr>`).join('')}</table>`
      : '') +
    '<p class="note">Transactions marked "not counted" (e.g. self-transfers, card bill payments) are left out of these totals.</p>'
  );
}

function transactionsHtml(c: Computed): string {
  if (!c.txs.length) return '<p class="note">No transactions in this period.</p>';
  return (
    `<table><tr><th>Date</th><th>Merchant</th><th>Category</th><th>Account</th><th class="n">Amount</th></tr>` +
    c.txs
      .map(
        x =>
          `<tr><td>${fdate(new Date(x.date))}</td><td>${esc(x.merchant)}${x.excluded ? ' <span style="color:#9CA3AF">(not counted)</span>' : ''}</td><td>${esc(x.category)}</td><td>${esc(c.accountName(x))}</td><td class="n ${x.type === 'credit' ? 'cr' : 'dr'}">${x.type === 'credit' ? '+' : MINUS}${inr(x.amount).replace(MINUS, '')}</td></tr>`
      )
      .join('') +
    '</table>'
  );
}

function investmentsHtml(list: InvestmentView[]): string {
  if (!list.length) return '<p class="note">No investments added.</p>';
  const tot = list.reduce((a, i) => ({ inv: a.inv + i.stats.invested, cur: a.cur + i.stats.current }), { inv: 0, cur: 0 });
  const gain = tot.cur - tot.inv;
  const rows = list
    .map(i => {
      const g = i.stats.gain;
      return `<tr><td>${esc(i.name)}${i.type === 'gold' && i.purity ? ' (' + i.purity + ')' : ''}</td><td>${INVESTMENT_TYPE_LABEL[i.type]}</td><td class="n">${inr(i.stats.invested)}</td><td class="n">${inr(i.stats.current)}</td><td class="n ${g >= 0 ? 'cr' : 'dr'}">${g >= 0 ? '+' : ''}${inr(g)}</td><td class="n">${i.stats.invested > 0 ? (i.stats.gainPct * 100).toFixed(1) + '%' : '—'}</td></tr>`;
    })
    .join('');
  return (
    `<div class="kpis"><div class="k">Invested<b>${inr(tot.inv)}</b></div><div class="k">Current value<b>${inr(tot.cur)}</b></div><div class="k">Gain / loss<b class="${gain >= 0 ? 'cr' : 'dr'}">${gain >= 0 ? '+' : ''}${inr(gain)}</b></div></div>` +
    `<table><tr><th>Holding</th><th>Type</th><th class="n">Invested</th><th class="n">Current</th><th class="n">Gain</th><th class="n">Gain %</th></tr>${rows}</table>` +
    `<p class="note">Values are as of ${fdate(new Date())}, not for the chosen dates. ${hasGold(list) ? esc(GOLD_DISCLAIMER) : ''}</p>`
  );
}

function loansHtml(c: Computed): string {
  if (!c.loanRows.length) return '<p class="note">No loans added.</p>';
  const out = c.loanRows.reduce((s, r) => s + r.loan.status.outstanding, 0);
  const emi = c.loanRows.filter(r => !r.loan.status.closed).reduce((s, r) => s + r.loan.status.emi, 0);
  const rows = c.loanRows
    .map(({ loan, paidInRange, emisInRange }) => {
      const s = loan.status;
      return `<tr><td>${esc(loan.name)}<br><span style="color:#9CA3AF">${esc(loan.lender)}</span></td><td class="n">${inr(loan.principal)}</td><td class="n">${loan.annualRate}%</td><td class="n">${inr(s.emi)}</td><td class="n">${inr(s.outstanding)}</td><td class="n">${s.closed ? 'Closed' : s.monthsLeft + ' EMIs'}</td><td class="n">${inr(paidInRange)}${emisInRange ? ` (${emisInRange})` : ''}</td></tr>`;
    })
    .join('');
  return (
    `<div class="kpis"><div class="k">Outstanding<b class="dr">${inr(out)}</b></div><div class="k">Monthly EMIs<b>${inr(emi)}</b></div><div class="k">Loans<b>${c.loanRows.length}</b></div></div>` +
    `<table><tr><th>Loan</th><th class="n">Principal</th><th class="n">Rate</th><th class="n">EMI</th><th class="n">Outstanding</th><th class="n">Left</th><th class="n">Paid in period</th></tr>${rows}</table>`
  );
}

export function buildReportHtml(input: ReportInput): string {
  const c = compute(input);
  const names = input.sections.length > 2 ? 'Full report' : input.sections.map(s => SECTION_TITLE[s]).join(' · ');
  const parts: string[] = [];
  let first = true;
  const block = (title: string, body: string) => {
    parts.push(`${first ? '' : '<div class="pb"></div>'}<h2>${title}</h2>${body}`);
    first = false;
  };
  for (const s of input.sections) {
    if (s === 'summary') {
      parts.push(summaryHtml(c));
      first = false;
    } else if (s === 'transactions') block('Transactions', transactionsHtml(c));
    else if (s === 'investments') block('Investments', investmentsHtml(input.investments));
    else if (s === 'loans') block('Loans', loansHtml(c));
  }
  return (
    `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>` +
    `<div class="hero"><h1>${esc(names)} — ${esc(input.range.label)}</h1><p>Smart Expense Tracker${input.profileName ? ' · ' + esc(input.profileName) : ''} · generated ${fdate(new Date())}</p></div>` +
    parts.join('') +
    `<div class="foot">Generated by Smart Expense Tracker from your bank SMS and entries. Check against your bank statements before relying on it.</div></body></html>`
  );
}

// ───────────── Excel ─────────────

export function buildReportSheets(input: ReportInput): XlsxSheet[] {
  const c = compute(input);
  const sheets: XlsxSheet[] = [];
  const stamp = `${input.range.label}  ·  generated ${fdate(new Date())}`;

  if (input.sections.includes('summary')) {
    const net = c.income - c.spent;
    const rows: XlsxRow[] = [
      [{ v: 'Smart Expense Tracker — Summary', s: 'title' }],
      [{ v: stamp, s: 'muted' }],
      [],
      [{ v: 'Total income', s: 'kpiLabel' }, { v: c.income, s: 'kpiValue' }],
      [{ v: 'Total spent', s: 'kpiLabel' }, { v: c.spent, s: 'kpiValue' }],
      [{ v: 'Net savings', s: 'kpiLabel' }, { v: net, s: 'kpiValue' }],
      [{ v: 'Savings rate', s: 'kpiLabel' }, c.income > 0 ? { v: net / c.income, s: 'percent' } : '—'],
      [],
      [{ v: 'Category', s: 'header' }, { v: 'Spent', s: 'header' }, { v: 'Budget', s: 'header' }, { v: '% of budget', s: 'header' }],
    ];
    const first = rows.length + 1;
    c.byCategory.forEach(x => {
      const r = rows.length + 1;
      rows.push([x.name, { v: x.spent, s: 'rupee' }, x.budget ? { v: x.budget, s: 'rupee' } : '', x.budget ? { f: `B${r}/C${r}`, v: x.spent / x.budget, s: 'percent' } : '']);
    });
    if (c.byCategory.length) rows.push([{ v: 'Total', s: 'bold' }, { f: `SUM(B${first}:B${rows.length})`, v: c.spent, s: 'rupeeBold' }]);
    rows.push([], [{ v: 'Totals leave out transactions marked "not counted" (self-transfers, card bill payments).', s: 'muted' }]);
    sheets.push({ name: 'Summary', widths: [30, 16, 16, 14], rows, merges: ['A1:D1'] });
  }

  if (input.sections.includes('transactions')) {
    const rows: XlsxRow[] = [
      ['Date', 'Merchant', 'Category', 'Type', 'Account', 'Amount (₹)', 'Counted'].map(v => ({ v, s: 'header' as const })),
    ];
    c.txs.forEach(x =>
      rows.push([
        { v: new Date(x.date), s: 'date' },
        x.merchant,
        x.category,
        x.type === 'debit' ? 'Spent' : 'Received',
        c.accountName(x),
        { v: x.type === 'debit' ? -x.amount : x.amount, s: x.type === 'credit' ? 'credit' : 'rupeeSigned' },
        x.excluded ? 'No' : 'Yes',
      ])
    );
    if (c.txs.length) {
      const last = rows.length;
      rows.push(['', '', '', '', { v: 'Net (counted)', s: 'bold' }, { f: `SUMIF(G2:G${last},"Yes",F2:F${last})`, v: c.income - c.spent, s: 'rupeeBold' }]);
    }
    sheets.push({ name: 'Transactions', widths: [13, 28, 16, 10, 26, 15, 9], rows, freezeRows: 1, filterRow: 1 });
  }

  if (input.sections.includes('investments')) {
    const rows: XlsxRow[] = [
      ['Holding', 'Type', 'Units / grams', 'Invested', 'Current value', 'Gain', 'Gain %', 'XIRR', 'Since'].map(v => ({ v, s: 'header' as const })),
    ];
    input.investments.forEach(i => {
      const r = rows.length + 1;
      rows.push([
        i.name + (i.type === 'gold' && i.purity ? ` (${i.purity})` : ''),
        INVESTMENT_TYPE_LABEL[i.type],
        i.type === 'mf' || i.type === 'stock' || i.type === 'gold' ? { v: i.stats.units, s: 'number' } : '',
        { v: i.stats.invested, s: 'rupee' },
        { v: i.stats.current, s: 'rupee' },
        { f: `E${r}-D${r}`, v: i.stats.gain, s: 'rupeeSigned' },
        i.stats.invested > 0 ? { f: `F${r}/D${r}`, v: i.stats.gain / i.stats.invested, s: 'percent' } : '',
        i.stats.xirr !== null && Number.isFinite(i.stats.xirr) ? { v: i.stats.xirr, s: 'percent' } : '',
        i.stats.since ? { v: i.stats.since, s: 'date' } : '',
      ]);
    });
    if (input.investments.length) {
      const last = rows.length;
      rows.push(['', { v: 'Total', s: 'bold' }, '', { f: `SUM(D2:D${last})`, v: input.investments.reduce((s, i) => s + i.stats.invested, 0), s: 'rupeeBold' }, { f: `SUM(E2:E${last})`, v: input.investments.reduce((s, i) => s + i.stats.current, 0), s: 'rupeeBold' }, { f: `SUM(F2:F${last})`, v: input.investments.reduce((s, i) => s + i.stats.gain, 0), s: 'rupeeBold' }]);
    }
    rows.push([], [{ v: `Values as of ${fdate(new Date())} (not for the chosen dates).`, s: 'muted' }]);
    if (hasGold(input.investments)) rows.push([{ v: GOLD_DISCLAIMER, s: 'muted' }]);
    sheets.push({ name: 'Investments', widths: [30, 16, 14, 15, 15, 15, 10, 9, 13], rows, freezeRows: 1 });
  }

  if (input.sections.includes('loans')) {
    const rows: XlsxRow[] = [
      ['Loan', 'Lender', 'Principal', 'Rate %', 'EMI', 'Outstanding', 'EMIs left', 'Interest paid', 'Paid in period', 'Status'].map(v => ({ v, s: 'header' as const })),
    ];
    c.loanRows.forEach(({ loan, paidInRange }) => {
      const s = loan.status;
      rows.push([
        loan.name,
        loan.lender,
        { v: loan.principal, s: 'rupee' },
        loan.annualRate,
        { v: s.emi, s: 'rupee' },
        { v: s.outstanding, s: 'rupee' },
        s.closed ? '' : Number.isFinite(s.monthsLeft) ? s.monthsLeft : '',
        { v: s.interestPaid, s: 'rupee' },
        { v: paidInRange, s: 'rupee' },
        s.closed ? 'Closed' : 'Active',
      ]);
    });
    if (c.loanRows.length) {
      const last = rows.length;
      rows.push(['', { v: 'Total', s: 'bold' }, { f: `SUM(C2:C${last})`, v: c.loanRows.reduce((s, r) => s + r.loan.principal, 0), s: 'rupeeBold' }, '', '', { f: `SUM(F2:F${last})`, v: c.loanRows.reduce((s, r) => s + r.loan.status.outstanding, 0), s: 'rupeeBold' }]);
    }
    sheets.push({ name: 'Loans', widths: [26, 22, 14, 9, 13, 15, 10, 14, 15, 10], rows, freezeRows: 1 });

    // Every payment in the period, one line each
    const pay: XlsxRow[] = [['Date', 'Loan', 'Type', 'Amount', 'Source'].map(v => ({ v, s: 'header' as const }))];
    input.loanPayments
      .filter(p => inRange(p.date, input.range))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .forEach(p =>
        pay.push([
          { v: new Date(p.date), s: 'date' },
          input.loans.find(l => l.id === p.loanId)?.name ?? '',
          p.kind === 'emi' ? 'EMI' : 'Prepayment',
          { v: p.amount, s: 'rupee' },
          p.source === 'sms' ? 'SMS' : p.source === 'opening' ? 'Opening' : 'Manual',
        ])
      );
    sheets.push({ name: 'Loan payments', widths: [13, 28, 13, 14, 10], rows: pay, freezeRows: 1, filterRow: 1 });
  }
  return sheets;
}

// ───────────── create + share ─────────────

const stampName = (range: ReportRange) =>
  'expense-report-' + range.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export class ReportError extends Error {}

/** Web: save bytes as a normal browser download. */
function downloadInBrowser(data: Uint8Array, fileName: string, mime: string) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Web: print the report from a hidden frame. (expo-print on web prints the current page, which is
 * why it showed the filters screen.) The browser's print dialog has "Save as PDF".
 */
function printInBrowser(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const done = () => setTimeout(() => frame.remove(), 1000);
    frame.onload = () => {
      try {
        const win = frame.contentWindow!;
        win.focus();
        win.print();
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        done();
      }
    };
    frame.srcdoc = html;
  });
}

export type ReportDelivery = 'download' | 'share';

const MIME: Record<ReportFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** Android: let the user pick a folder and save the file there. Returns false if they cancelled. */
async function saveToFolder(cachePath: string, base: string, format: ReportFormat): Promise<boolean> {
  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!perm.granted) return false;
  const content = await FileSystem.readAsStringAsync(cachePath, { encoding: FileSystem.EncodingType.Base64 });
  // Android adds the extension from the mime type
  const target = await FileSystem.StorageAccessFramework.createFileAsync(perm.directoryUri, base, MIME[format]);
  await FileSystem.writeAsStringAsync(target, content, { encoding: FileSystem.EncodingType.Base64 });
  return true;
}

/**
 * Build the report file, then either save it to a folder ("download", Android) or open the share sheet
 * (Drive, WhatsApp, e-mail…). Returns false only when the user cancelled the folder picker.
 */
export async function exportReport(input: ReportInput, format: ReportFormat, delivery: ReportDelivery = 'share'): Promise<boolean> {
  if (!input.sections.length) throw new ReportError('Pick at least one section.');
  if (Platform.OS === 'web') {
    if (format === 'pdf') {
      await printInBrowser(buildReportHtml(input));
    } else {
      downloadInBrowser(
        buildXlsx(buildReportSheets(input)),
        stampName(input.range) + '.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    }
    return true;
  }
  // Only Android can save into a chosen folder; on iOS the share sheet already has "Save to Files"
  const download = delivery === 'download' && Platform.OS === 'android';
  if (!download && !(await Sharing.isAvailableAsync())) throw new ReportError('Sharing is not available on this phone.');
  const base = stampName(input.range);
  const dest = FileSystem.cacheDirectory + base + (format === 'pdf' ? '.pdf' : '.xlsx');

  if (format === 'pdf') {
    const { uri } = await Print.printToFileAsync({ html: buildReportHtml(input), base64: false });
    await FileSystem.deleteAsync(dest, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: dest });
  } else {
    const bytes = buildXlsx(buildReportSheets(input));
    await FileSystem.writeAsStringAsync(dest, toBase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
  }

  try {
    if (download) return await saveToFolder(dest, base, format);
    await Sharing.shareAsync(dest, {
      mimeType: MIME[format],
      dialogTitle: format === 'pdf' ? 'Share report (PDF)' : 'Share report (Excel)',
      UTI: format === 'pdf' ? 'com.adobe.pdf' : 'org.openxmlformats.spreadsheetml.sheet',
    });
    return true;
  } finally {
    // The copy in the cache is only a temporary file (the share sheet has finished reading it by now)
    if (download) FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
  }
}
