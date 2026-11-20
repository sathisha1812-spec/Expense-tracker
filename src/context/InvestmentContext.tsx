import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import secureStorage from '../security/secureStorage';
import { Investment, InvestmentTxn, InvestmentType, Transaction } from '../types';
import {
  DEFAULT_EPF_RATE,
  epfInterestForYear,
  fyStart,
  holdingStats,
  HoldingStats,
  INVESTMENT_TYPES,
  monthlyDatesBetween,
  nextSipDate,
} from '../utils/investMath';
import { fetchNavHistory, latestNavs, navOn, navsBehind, thinHistory } from '../utils/navService';
import { cancelSipReminders, requestSipReminderPermission, scheduleSipReminders } from '../utils/sipReminders';
import { fetchStockHistory, latestStockQuotes, PriceSource } from '../utils/stockService';
import { fetchGoldRate, isAutoGold } from '../utils/goldService';

const KEYS = {
  ENABLED: '@smart_expense_tracker:invest_enabled',
  SHOW_ON_HOME: '@smart_expense_tracker:invest_show_on_home',
  REMINDERS: '@smart_expense_tracker:invest_sip_reminders',
  AUTO_NAV: '@smart_expense_tracker:invest_auto_nav',
  LAST_NAV: '@smart_expense_tracker:invest_last_nav_refresh',
  LAST_STOCK: '@smart_expense_tracker:invest_last_stock_refresh',
  LAST_GOLD: '@smart_expense_tracker:invest_last_gold_refresh',
  INVESTMENTS: '@smart_expense_tracker:investments_v1',
  TXNS: '@smart_expense_tracker:investment_txns_v1',
};

/** While a fund's NAV is behind, wait at least this long between automatic downloads */
const NAV_RETRY_MS = 3 * 60 * 60 * 1000;
/** Stock closes are refreshed automatically once they are older than this (weekly) */
export const STOCK_PRICE_MAX_AGE_DAYS = 7;
/** Space automatic stock attempts at least this far apart (a failed / blocked try waits a day) */
const STOCK_RETRY_MS = 24 * 60 * 60 * 1000;
/** Keep at most this many price points per holding */
const MAX_HISTORY = 900;

export interface InvestmentView extends Investment {
  stats: HoldingStats;
  /** Next SIP date when a SIP is active */
  nextSip: Date | null;
}

export interface PortfolioSummary {
  invested: number;
  current: number;
  gain: number;
  gainPct: number;
  /** Change since the previous NAV / price for priced holdings */
  dayChange: number | null;
  byType: { type: InvestmentType; invested: number; current: number; count: number }[];
  monthlySip: number;
}

export type NewInvestment = Omit<Investment, 'id' | 'createdAt'>;

export interface NavRefreshResult {
  updated: number;
  missing: number;
  error?: string;
}

export interface StockRefreshResult extends NavRefreshResult {
  /** Exchanges that refused the download (prices came from a fallback source) */
  blocked: PriceSource[];
}

interface InvestmentContextValue {
  /** Feature switch (Settings → Features → Investments). Default OFF. */
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  showOnHome: boolean;
  setShowOnHome: (on: boolean) => void;
  remindersOn: boolean;
  setRemindersOn: (on: boolean) => Promise<boolean>;
  autoNav: boolean;
  setAutoNav: (on: boolean) => void;

  ready: boolean;
  investments: InvestmentView[];
  activeInvestments: InvestmentView[];
  closedInvestments: InvestmentView[];
  txns: InvestmentTxn[];
  summary: PortfolioSummary;
  getInvestment: (id: string) => InvestmentView | undefined;
  txnsFor: (id: string) => InvestmentTxn[];

  addInvestment: (inv: NewInvestment, opening?: Omit<InvestmentTxn, 'id' | 'investmentId'>[]) => Promise<Investment>;
  updateInvestment: (id: string, updates: Partial<Omit<Investment, 'id' | 'createdAt'>>) => Promise<void>;
  deleteInvestment: (id: string) => Promise<void>;
  addTxn: (txn: Omit<InvestmentTxn, 'id'>) => Promise<InvestmentTxn>;
  deleteTxn: (id: string) => Promise<void>;

  /** Pull the latest NAV for every mutual fund from AMFI */
  refreshNavs: (force?: boolean) => Promise<NavRefreshResult>;
  refreshing: boolean;
  lastNavRefresh: number | null;
  /** Download NAV history for a fund's chart (no-op when fresh) */
  loadHistory: (id: string, force?: boolean) => Promise<boolean>;
  /** Pull the latest closing price for every stock with auto-price on (NSE → BSE → Yahoo) */
  refreshStocks: (force?: boolean) => Promise<StockRefreshResult>;
  refreshingStocks: boolean;
  lastStockRefresh: number | null;
  /** Pull the approximate 22K gold rate for gold holdings (free sources, not a jeweller rate) */
  refreshGold: (force?: boolean) => Promise<NavRefreshResult>;
  refreshingGold: boolean;

  /** Called by the SMS bridge: records SIP instalments from matching bank debits. Returns matched ledger ids. */
  matchSmsTransactions: (txs: Transaction[]) => Promise<{ txId: string; exclude: boolean }[]>;
}

const InvestmentContext = createContext<InvestmentContextValue | null>(null);

const uid = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

/** Words in a debit SMS that say "this is a mutual fund / SIP payment". */
const SIP_SMS_WORDS =
  /\b(?:sip|mutual\s*funds?|mf|bse\s*star|bsestarmf|icclmf|indian\s*clearing|nse\s*clearing|nsccl|cams|kfin\w*|karvy|groww|zerodha|kuvera|paytm\s*money|et\s*money|nach|ach\s*d[r]?|mandate|amc)\b/i;

/** Daily price point for history (one per calendar day, newest wins). */
function pushHistory(hist: { date: string; price: number }[] | undefined, date: string, price: number) {
  const list = [...(hist ?? [])];
  const day = date.slice(0, 10);
  const i = list.findIndex(p => p.date.slice(0, 10) === day);
  if (i >= 0) list[i] = { date, price };
  else list.push({ date, price });
  list.sort((a, b) => a.date.localeCompare(b.date));
  return list.slice(-MAX_HISTORY);
}

export function InvestmentProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [showOnHome, setShowOnHomeState] = useState(true);
  const [remindersOn, setRemindersState] = useState(false);
  const [autoNav, setAutoNavState] = useState(true);
  const [lastNavRefresh, setLastNavRefresh] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshingStocks, setRefreshingStocks] = useState(false);
  const [lastStockRefresh, setLastStockRefresh] = useState<number | null>(null);
  const lastStockRef = useRef<number | null>(null);
  const [refreshingGold, setRefreshingGold] = useState(false);
  const lastGoldRef = useRef<number | null>(null);
  const refreshingGoldRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [txns, setTxns] = useState<InvestmentTxn[]>([]);
  const invRef = useRef<Investment[]>([]);
  const txnRef = useRef<InvestmentTxn[]>([]);
  const lastNavRef = useRef<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [e, h, r, a, ln, i, t, ls] = await Promise.all([
          secureStorage.getItem(KEYS.ENABLED),
          secureStorage.getItem(KEYS.SHOW_ON_HOME),
          secureStorage.getItem(KEYS.REMINDERS),
          secureStorage.getItem(KEYS.AUTO_NAV),
          secureStorage.getItem(KEYS.LAST_NAV),
          secureStorage.getItem(KEYS.INVESTMENTS),
          secureStorage.getItem(KEYS.TXNS),
          secureStorage.getItem(KEYS.LAST_STOCK),
        ]);
        if (ls) {
          lastStockRef.current = Number(ls);
          setLastStockRefresh(Number(ls));
        }
        setEnabledState(e === 'true');
        if (h !== null) setShowOnHomeState(h === 'true');
        setRemindersState(r === 'true');
        if (a !== null) setAutoNavState(a === 'true');
        if (ln) {
          lastNavRef.current = Number(ln);
          setLastNavRefresh(Number(ln));
        }
        if (i) {
          invRef.current = JSON.parse(i);
          setInvestments(invRef.current);
        }
        if (t) {
          txnRef.current = JSON.parse(t);
          setTxns(txnRef.current);
        }
      } catch (err) {
        console.error('Failed to load investments:', err);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const persistInvestments = useCallback(async (next: Investment[]) => {
    invRef.current = next;
    setInvestments(next);
    await secureStorage.setItem(KEYS.INVESTMENTS, JSON.stringify(next));
  }, []);

  const persistTxns = useCallback(async (next: InvestmentTxn[]) => {
    txnRef.current = next;
    setTxns(next);
    await secureStorage.setItem(KEYS.TXNS, JSON.stringify(next));
  }, []);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    secureStorage.setItem(KEYS.ENABLED, String(on)).catch(() => {});
  }, []);
  const setShowOnHome = useCallback((on: boolean) => {
    setShowOnHomeState(on);
    secureStorage.setItem(KEYS.SHOW_ON_HOME, String(on)).catch(() => {});
  }, []);
  const setAutoNav = useCallback((on: boolean) => {
    setAutoNavState(on);
    secureStorage.setItem(KEYS.AUTO_NAV, String(on)).catch(() => {});
  }, []);
  const setRemindersOn = useCallback(async (on: boolean) => {
    if (on && !(await requestSipReminderPermission())) return false;
    setRemindersState(on);
    secureStorage.setItem(KEYS.REMINDERS, String(on)).catch(() => {});
    return true;
  }, []);

  // ───────────── Derived ─────────────

  const views = useMemo<InvestmentView[]>(() => {
    const now = new Date();
    return investments.map(inv => ({
      ...inv,
      stats: holdingStats(inv, txns, now),
      nextSip: inv.sip?.active && !inv.closedAt ? nextSipDate(inv.sip.day, now) : null,
    }));
  }, [investments, txns]);

  const isClosed = (v: InvestmentView) =>
    !!v.closedAt || (v.type !== 'fd' && v.type !== 'epf' && v.stats.units <= 0 && v.stats.totalIn > 0);

  const activeInvestments = useMemo(
    () => views.filter(v => !isClosed(v)).sort((a, b) => b.stats.current - a.stats.current),
    [views]
  );
  const closedInvestments = useMemo(() => views.filter(isClosed), [views]);

  const summary = useMemo<PortfolioSummary>(() => {
    let invested = 0;
    let current = 0;
    let dayChange = 0;
    let hasDay = false;
    let monthlySip = 0;
    const byType = INVESTMENT_TYPES.map(type => ({ type, invested: 0, current: 0, count: 0 }));
    for (const v of activeInvestments) {
      invested += v.stats.invested;
      current += v.stats.current;
      const bucket = byType.find(b => b.type === v.type)!;
      bucket.invested += v.stats.invested;
      bucket.current += v.stats.current;
      bucket.count += 1;
      if (v.sip?.active) monthlySip += v.sip.amount;
      const h = v.priceHistory;
      // Stocks update weekly: their day move is only "today's" when the price is from the last few days
      const recentPrice = !!v.priceDate && Date.now() - new Date(v.priceDate).getTime() < 4 * 86_400_000;
      if (v.type === 'stock') {
        if (recentPrice && v.prevClose && v.price && v.stats.units > 0) {
          dayChange += (v.price - v.prevClose) * v.stats.units;
          hasDay = true;
        }
      } else if (v.type === 'mf' && h && h.length >= 2 && v.stats.units > 0) {
        dayChange += (h[h.length - 1].price - h[h.length - 2].price) * v.stats.units;
        hasDay = true;
      }
    }
    const gain = current - invested;
    return {
      invested,
      current,
      gain,
      gainPct: invested > 0 ? gain / invested : 0,
      dayChange: hasDay ? dayChange : null,
      byType: byType.filter(b => b.count > 0),
      monthlySip,
    };
  }, [activeInvestments]);

  // ───────────── CRUD ─────────────

  const addInvestment = useCallback(
    async (data: NewInvestment, opening: Omit<InvestmentTxn, 'id' | 'investmentId'>[] = []) => {
      const inv: Investment = { ...data, id: uid('inv'), createdAt: new Date().toISOString() };
      if (inv.price && !inv.priceHistory) {
        inv.priceHistory = [{ date: inv.priceDate ?? inv.createdAt, price: inv.price }];
      }
      await persistInvestments([...invRef.current, inv]);
      if (opening.length) {
        await persistTxns([...txnRef.current, ...opening.map(o => ({ ...o, id: uid('itx'), investmentId: inv.id }))]);
      }
      return inv;
    },
    [persistInvestments, persistTxns]
  );

  const updateInvestment = useCallback(
    async (id: string, updates: Partial<Omit<Investment, 'id' | 'createdAt'>>) => {
      await persistInvestments(
        invRef.current.map(i => {
          if (i.id !== id) return i;
          const next = { ...i, ...updates };
          if (updates.priceSource === 'manual') next.prevClose = undefined;
          // A manual price change also goes into the chart history
          if (updates.price && updates.price !== i.price) {
            next.priceHistory = pushHistory(i.priceHistory, updates.priceDate ?? new Date().toISOString(), updates.price);
          }
          return next;
        })
      );
    },
    [persistInvestments]
  );

  const deleteInvestment = useCallback(
    async (id: string) => {
      await persistInvestments(invRef.current.filter(i => i.id !== id));
      await persistTxns(txnRef.current.filter(t => t.investmentId !== id));
    },
    [persistInvestments, persistTxns]
  );

  const addTxn = useCallback(
    async (txn: Omit<InvestmentTxn, 'id'>) => {
      const t: InvestmentTxn = { ...txn, id: uid('itx') };
      await persistTxns([...txnRef.current, t]);
      return t;
    },
    [persistTxns]
  );

  const deleteTxn = useCallback(
    async (id: string) => {
      await persistTxns(txnRef.current.filter(t => t.id !== id));
    },
    [persistTxns]
  );

  // ───────────── NAV ─────────────

  const refreshingRef = useRef(false);
  const refreshNavs = useCallback(
    async (force = false): Promise<NavRefreshResult> => {
      const funds = invRef.current.filter(i => i.type === 'mf' && i.schemeCode && !i.closedAt);
      if (!funds.length) return { updated: 0, missing: 0 };
      if (refreshingRef.current) return { updated: 0, missing: 0 };
      refreshingRef.current = true;
      setRefreshing(true);
      try {
        const navs = await latestNavs(funds.map(f => f.schemeCode!), force);
        let updated = 0;
        const next = invRef.current.map(inv => {
          if (inv.type !== 'mf' || !inv.schemeCode) return inv;
          const n = navs.get(inv.schemeCode);
          if (!n) return inv;
          updated++;
          return {
            ...inv,
            price: n.nav,
            priceDate: n.date,
            priceSource: 'amfi' as const,
            priceHistory: pushHistory(inv.priceHistory, n.date, n.nav),
          };
        });
        await persistInvestments(next);
        const at = Date.now();
        lastNavRef.current = at;
        setLastNavRefresh(at);
        secureStorage.setItem(KEYS.LAST_NAV, String(at)).catch(() => {});
        return { updated, missing: funds.length - updated };
      } catch (err: any) {
        return {
          updated: 0,
          missing: funds.length,
          error: err?.name === 'AbortError' ? 'The NAV server took too long to answer.' : 'Could not reach AMFI. Check your internet connection.',
        };
      } finally {
        refreshingRef.current = false;
        setRefreshing(false);
      }
    },
    [persistInvestments]
  );

  const loadHistory = useCallback(
    async (id: string, force = false) => {
      const inv = invRef.current.find(i => i.id === id);
      const isFund = inv?.type === 'mf' && !!inv.schemeCode;
      const isStock = inv?.type === 'stock' && inv.autoPrice !== false && !!(inv.symbol || inv.bseCode);
      if (!inv || (!isFund && !isStock)) return false;
      // Funds: daily. Stocks: weekly, like their price (fewer requests to the unofficial source)
      const maxAge = isStock ? STOCK_PRICE_MAX_AGE_DAYS * 86_400_000 : 24 * 3_600_000;
      const fresh = inv.historyFetchedAt && Date.now() - new Date(inv.historyFetchedAt).getTime() < maxAge;
      if (fresh && !force) return true;
      try {
        const rows = isFund
          ? thinHistory(await fetchNavHistory(inv.schemeCode!))
          : await fetchStockHistory({ id: inv.id, symbol: inv.symbol, exchange: inv.exchange, isin: inv.isin, bseCode: inv.bseCode });
        if (!rows.length) return false;
        // Keep the newest AMFI NAV if it is later than the mirror's last row
        let merged = rows.slice(-MAX_HISTORY);
        if (inv.price && inv.priceDate) merged = pushHistory(merged, inv.priceDate, inv.price);
        await persistInvestments(
          invRef.current.map(i => (i.id === id ? { ...i, priceHistory: merged, historyFetchedAt: new Date().toISOString() } : i))
        );
        return true;
      } catch {
        return false;
      }
    },
    [persistInvestments]
  );

  /**
   * Auto-refresh NAVs when the app opens / comes back, but only when a newer NAV can exist:
   * some fund's NAV is older than the latest one AMFI publishes (each weekday ~9 PM IST).
   * Usually one download per business day; none on weekends. On market holidays the expected
   * NAV never comes, so attempts are spaced at least NAV_RETRY_MS apart.
   */
  const hasFunds = investments.some(i => i.type === 'mf' && i.schemeCode && !i.closedAt);
  useEffect(() => {
    if (!ready || !enabled || !autoNav || !hasFunds) return;
    const maybe = () => {
      const funds = invRef.current.filter(i => i.type === 'mf' && i.schemeCode && !i.closedAt);
      if (!navsBehind(funds.map(f => f.priceDate))) return;
      const last = lastNavRef.current ?? 0;
      if (Date.now() - last < NAV_RETRY_MS) return;
      // force: skip the in-memory file cache, which may hold the previous day's file
      refreshNavs(true).catch(() => {});
    };
    maybe();
    const sub = AppState.addEventListener('change', s => s === 'active' && maybe());
    return () => sub.remove();
  }, [ready, enabled, autoNav, hasFunds, refreshNavs]);

  // ───────────── Stock closing prices ─────────────

  const autoStocks = (list: Investment[]) =>
    list.filter(i => i.type === 'stock' && !i.closedAt && i.autoPrice !== false && (i.symbol || i.bseCode));

  const refreshingStocksRef = useRef(false);
  const refreshStocks = useCallback(
    async (_force = false): Promise<StockRefreshResult> => {
      const stocks = autoStocks(invRef.current);
      if (!stocks.length || refreshingStocksRef.current) return { updated: 0, missing: 0, blocked: [] };
      refreshingStocksRef.current = true;
      setRefreshingStocks(true);
      try {
        const { quotes, blocked } = await latestStockQuotes(
          stocks.map(i => ({ id: i.id, symbol: i.symbol, exchange: i.exchange, isin: i.isin, bseCode: i.bseCode }))
        );
        let updated = 0;
        const next = invRef.current.map(inv => {
          const q = quotes.get(inv.id);
          if (!q) return inv;
          // Never replace a newer price (e.g. one typed in by hand today) with an older close
          if (inv.priceDate && inv.priceDate.slice(0, 10) > q.date.slice(0, 10)) return inv;
          updated++;
          return {
            ...inv,
            price: q.close,
            prevClose: q.prevClose,
            priceDate: q.date,
            priceSource: q.source,
            priceHistory: pushHistory(inv.priceHistory, q.date, q.close),
          };
        });
        if (updated) await persistInvestments(next);
        const at = Date.now();
        lastStockRef.current = at;
        setLastStockRefresh(at);
        secureStorage.setItem(KEYS.LAST_STOCK, String(at)).catch(() => {});
        const missing = stocks.length - quotes.size;
        return {
          updated,
          missing,
          blocked,
          error: quotes.size === 0 ? 'Could not get stock prices from NSE, BSE or Yahoo. Check your internet connection.' : undefined,
        };
      } catch {
        return { updated: 0, missing: stocks.length, blocked: [], error: 'Could not reach the exchanges. Check your internet connection.' };
      } finally {
        refreshingStocksRef.current = false;
        setRefreshingStocks(false);
      }
    },
    [persistInvestments]
  );

  /**
   * Weekly, to keep requests to NSE / BSE rare (they block apps that call often):
   * refresh only when some stock's close is more than STOCK_PRICE_MAX_AGE_DAYS old.
   * After a refresh the newest close is the last trading day, so the next one falls a week later —
   * usually on a weekend, picking up Friday's close. Failed attempts retry at most once a day.
   * The Refresh button still fetches immediately.
   */
  const hasAutoStocks = autoStocks(investments).length > 0;
  useEffect(() => {
    if (!ready || !enabled || !autoNav || !hasAutoStocks) return;
    const maybe = () => {
      const stocks = autoStocks(invRef.current);
      const now = Date.now();
      const due = stocks.some(s => !s.priceDate || now - new Date(s.priceDate).getTime() > STOCK_PRICE_MAX_AGE_DAYS * 86_400_000);
      if (!due) return;
      if (now - (lastStockRef.current ?? 0) < STOCK_RETRY_MS) return;
      refreshStocks().catch(() => {});
    };
    maybe();
    const sub = AppState.addEventListener('change', s => s === 'active' && maybe());
    return () => sub.remove();
  }, [ready, enabled, autoNav, hasAutoStocks, refreshStocks]);

  // ───────────── Gold (approximate 22K rate) ─────────────

  const refreshGold = useCallback(
    async (_force = false): Promise<NavRefreshResult> => {
      const golds = invRef.current.filter(isAutoGold);
      if (!golds.length || refreshingGoldRef.current) return { updated: 0, missing: 0 };
      refreshingGoldRef.current = true;
      setRefreshingGold(true);
      try {
        const rate = await fetchGoldRate();
        const next = invRef.current.map(inv =>
          isAutoGold(inv)
            ? {
                ...inv,
                price: rate.perGram22,
                prevClose: rate.prevPerGram22 ?? inv.prevClose,
                priceDate: rate.date,
                priceSource: 'gold-approx' as const,
                priceHistory: pushHistory(inv.priceHistory, rate.date, rate.perGram22),
              }
            : inv
        );
        await persistInvestments(next);
        const at = Date.now();
        lastGoldRef.current = at;
        secureStorage.setItem(KEYS.LAST_GOLD, String(at)).catch(() => {});
        return { updated: golds.length, missing: 0 };
      } catch (e: any) {
        // Remember the attempt so a failing source isn't retried on every app resume
        lastGoldRef.current = Date.now();
        return { updated: 0, missing: golds.length, error: e?.message ?? 'Could not get the gold price.' };
      } finally {
        refreshingGoldRef.current = false;
        setRefreshingGold(false);
      }
    },
    [persistInvestments]
  );

  /** Once the stored rate is over 6 hours old, refresh when the app opens / comes back (retry gap 1 hour). */
  const hasAutoGold = investments.some(isAutoGold);
  useEffect(() => {
    if (!ready || !enabled || !autoNav || !hasAutoGold) return;
    const maybe = () => {
      const now = Date.now();
      const due = invRef.current.filter(isAutoGold).some(g => !g.priceDate || now - new Date(g.priceDate).getTime() > 6 * 3_600_000);
      if (!due || now - (lastGoldRef.current ?? 0) < 3_600_000) return;
      refreshGold().catch(() => {});
    };
    maybe();
    const sub = AppState.addEventListener('change', s => s === 'active' && maybe());
    return () => sub.remove();
  }, [ready, enabled, autoNav, hasAutoGold, refreshGold]);

  // ───────────── EPF automation ─────────────

  /**
   * - Monthly contribution added on the start date's day each month (when auto-add is on).
   * - Interest for each completed financial year credited on 31 March (EPFO credits it once a year).
   */
  useEffect(() => {
    if (!ready || !enabled) return;
    const now = new Date();
    const epfs = invRef.current.filter(i => i.type === 'epf' && !i.closedAt);
    if (!epfs.length) return;
    const newTxns: InvestmentTxn[] = [];
    const invUpdates = new Map<string, Partial<Investment>>();

    for (const inv of epfs) {
      const mine = txnRef.current.filter(t => t.investmentId === inv.id);
      const startIso = inv.startDate ?? inv.createdAt;
      const day = new Date(startIso).getDate();
      const updates: Partial<Investment> = {};

      if (inv.autoContribute && inv.monthlyContribution && inv.monthlyContribution > 0) {
        const after = new Date(inv.autoContributedTill ?? startIso);
        const months = monthlyDatesBetween(Math.min(day, 28), after, now);
        for (const d of months) {
          newTxns.push({
            id: uid('itx'),
            investmentId: inv.id,
            date: d.toISOString(),
            kind: 'contribution',
            amount: inv.monthlyContribution,
            source: 'auto',
          });
        }
        if (months.length) updates.autoContributedTill = months[months.length - 1].toISOString();
      }

      // Credit interest for financial years that have ended since the balance was entered
      const all = [...mine, ...newTxns.filter(t => t.investmentId === inv.id)].sort((a, b) => a.date.localeCompare(b.date));
      const rate = inv.annualRate ?? DEFAULT_EPF_RATE;
      const firstFy = inv.interestPostedFy
        ? new Date(new Date(inv.interestPostedFy).getFullYear() + 1, 3, 1)
        : fyStart(new Date(startIso));
      const currentFy = fyStart(now);
      let posted = inv.interestPostedFy;
      for (let fy = new Date(firstFy); fy < currentFy; fy = new Date(fy.getFullYear() + 1, 3, 1)) {
        const fyEnd = new Date(fy.getFullYear() + 1, 3, 1);
        const interest = epfInterestForYear(all, rate, fy, fyEnd);
        if (interest > 0.5) {
          const t: InvestmentTxn = {
            id: uid('itx'),
            investmentId: inv.id,
            date: new Date(fy.getFullYear() + 1, 2, 31, 12).toISOString(),
            kind: 'interest',
            amount: Math.round(interest),
            source: 'auto',
            note: `FY ${fy.getFullYear()}-${String((fy.getFullYear() + 1) % 100).padStart(2, '0')} interest @ ${rate}%`,
          };
          newTxns.push(t);
          all.push(t);
          all.sort((a, b) => a.date.localeCompare(b.date));
        }
        posted = fy.toISOString();
      }
      if (posted !== inv.interestPostedFy) updates.interestPostedFy = posted;
      if (Object.keys(updates).length) invUpdates.set(inv.id, updates);
    }

    if (newTxns.length) persistTxns([...txnRef.current, ...newTxns]).catch(() => {});
    if (invUpdates.size) {
      persistInvestments(invRef.current.map(i => (invUpdates.has(i.id) ? { ...i, ...invUpdates.get(i.id) } : i))).catch(
        () => {}
      );
    }
    // Run once per load / when EPF holdings or their settings change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready,
    enabled,
    investments
      .filter(i => i.type === 'epf')
      .map(i => `${i.id}:${i.autoContribute}:${i.monthlyContribution}:${i.annualRate}:${i.autoContributedTill}:${i.interestPostedFy}`)
      .join('|'),
  ]);

  // ───────────── SIP reminders ─────────────

  const sipKey = activeInvestments
    .filter(v => v.sip?.active)
    .map(v => `${v.id}:${v.sip!.day}:${v.sip!.amount}`)
    .join('|');
  useEffect(() => {
    if (!enabled || !remindersOn) {
      cancelSipReminders().catch(() => {});
      return;
    }
    scheduleSipReminders(activeInvestments).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, remindersOn, sipKey]);

  // ───────────── SMS SIP matching ─────────────

  /**
   * A debit SMS counts as a SIP instalment when
   *  - the holding has an active SIP with SMS auto-track on,
   *  - the amount equals the SIP amount (±₹1),
   *  - the SMS uses SIP / mutual-fund / clearing-house wording, or comes from the SIP's debit account
   *    and mentions the fund house,
   *  - the date is within 5 days of the SIP day, and that month's SIP isn't recorded yet.
   * Units = amount ÷ NAV on that day (from history; marked estimated when only today's NAV is known).
   */
  const matchSmsTransactions = useCallback(async (txs: Transaction[]) => {
    const sips = invRef.current.filter(i => i.type === 'mf' && i.sip?.active && i.sip.autoTrackSms && !i.closedAt);
    if (!sips.length || !txs.length) return [];
    const existing = txnRef.current;
    const linked = new Set(existing.map(t => t.transactionId).filter(Boolean));
    const added: InvestmentTxn[] = [];
    const matched: { txId: string; exclude: boolean }[] = [];

    for (const tx of txs) {
      if (tx.type !== 'debit' || !tx.smsBody || linked.has(tx.id)) continue;
      const body = tx.smsBody;
      const txDate = new Date(tx.date);
      const candidates = sips.filter(inv => {
        const sip = inv.sip!;
        if (Math.abs(tx.amount - sip.amount) > 1) return false;
        if (txDate.getTime() < new Date(inv.createdAt).getTime() - 40 * 86_400_000) return false;
        const dayGap = Math.min(
          Math.abs(txDate.getDate() - sip.day),
          31 - Math.abs(txDate.getDate() - sip.day)
        );
        if (dayGap > 5) return false;
        // Fund-house names are often bank names too (HDFC, ICICI, SBI), so they are not used on their own
        if (sip.accountId && tx.accountId && tx.accountId !== sip.accountId) return false;
        return SIP_SMS_WORDS.test(body);
      });
      if (!candidates.length) continue;
      // Several SIPs of the same amount: closest SIP day wins
      candidates.sort((a, b) => Math.abs(txDate.getDate() - a.sip!.day) - Math.abs(txDate.getDate() - b.sip!.day));
      const inv = candidates[0];
      const sameMonth = [...existing, ...added].some(t => {
        if (t.investmentId !== inv.id || t.kind !== 'sip') return false;
        const d = new Date(t.date);
        return d.getFullYear() === txDate.getFullYear() && d.getMonth() === txDate.getMonth();
      });
      if (sameMonth) continue;

      const hist = inv.priceHistory ?? [];
      const navThen = navOn(hist, txDate);
      const nav = navThen ?? inv.price ?? 0;
      const estimated = !navThen || (hist.length > 0 && Math.abs(new Date(hist[0].date).getTime() - txDate.getTime()) > 400 * 86_400_000);
      added.push({
        id: uid('itx'),
        investmentId: inv.id,
        date: tx.date,
        kind: 'sip',
        amount: tx.amount,
        units: nav > 0 ? tx.amount / nav : undefined,
        price: nav > 0 ? nav : undefined,
        estimated: estimated || nav <= 0,
        source: 'sms',
        transactionId: tx.id,
      });
      linked.add(tx.id);
      matched.push({ txId: tx.id, exclude: !!inv.sip!.excludeFromSpends });
    }

    if (added.length) await persistTxns([...txnRef.current, ...added]);
    return matched;
  }, [persistTxns]);

  const value = useMemo<InvestmentContextValue>(
    () => ({
      enabled,
      setEnabled,
      showOnHome,
      setShowOnHome,
      remindersOn,
      setRemindersOn,
      autoNav,
      setAutoNav,
      ready,
      investments: views,
      activeInvestments,
      closedInvestments,
      txns,
      summary,
      getInvestment: id => views.find(v => v.id === id),
      txnsFor: id => txns.filter(t => t.investmentId === id).sort((a, b) => b.date.localeCompare(a.date)),
      addInvestment,
      updateInvestment,
      deleteInvestment,
      addTxn,
      deleteTxn,
      refreshNavs,
      refreshing,
      lastNavRefresh,
      loadHistory,
      refreshStocks,
      refreshingStocks,
      lastStockRefresh,
      refreshGold,
      refreshingGold,
      matchSmsTransactions,
    }),
    [
      enabled, setEnabled, showOnHome, setShowOnHome, remindersOn, setRemindersOn, autoNav, setAutoNav, ready,
      views, activeInvestments, closedInvestments, txns, summary, addInvestment, updateInvestment, deleteInvestment,
      addTxn, deleteTxn, refreshNavs, refreshing, lastNavRefresh, loadHistory, matchSmsTransactions,
      refreshStocks, refreshingStocks, lastStockRefresh,
      refreshGold, refreshingGold,
    ]
  );

  return <InvestmentContext.Provider value={value}>{children}</InvestmentContext.Provider>;
}

export function useInvestments() {
  const ctx = useContext(InvestmentContext);
  if (!ctx) throw new Error('useInvestments must be used inside InvestmentProvider');
  return ctx;
}
