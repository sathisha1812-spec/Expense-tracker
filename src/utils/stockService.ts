/**
 * End-of-day stock prices, with fallbacks.
 *
 *  1. NSE daily bhavcopy (official, ~400 KB, all NSE securities)
 *     https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_DDMMYYYY.csv
 *     Columns: SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN, HIGH, LOW, LAST, CLOSE, …   (404 on holidays)
 *  2. BSE daily bhavcopy (official, ~880 KB, all BSE stocks, includes ISIN) — used when NSE blocks
 *     https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_YYYYMMDD_F_0000.CSV
 *     (on holidays BSE answers 200 with its HTML home page, so the content is checked)
 *  3. Yahoo Finance chart API (unofficial) — last resort, one request per stock; also gives 1 year
 *     of daily closes for the chart:  https://query1.finance.yahoo.com/v8/finance/chart/RELIANCE.NS
 *
 * NSE and BSE reject requests that don't look like a browser, so a browser User-Agent is sent.
 * None of these allow browser (web build) requests — stock auto-prices work on Android only.
 *
 * The company list for search comes from NSE's EQUITY_L.csv (~190 KB), falling back to the
 * BSE bhavcopy (which also carries names).
 */

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const TIMEOUT_MS = 45_000;
/** Look this many calendar days back for the latest trading day's file */
const MAX_LOOKBACK_DAYS = 7;
const LIST_CACHE_MS = 24 * 3_600_000;

const pad2 = (n: number) => String(n).padStart(2, '0');

export type PriceSource = 'nse' | 'bse' | 'yahoo';

export interface StockQuote {
  close: number;
  prevClose?: number;
  /** ISO date of the close (local midday) */
  date: string;
  source: PriceSource;
}

export interface StockInfo {
  symbol: string; // NSE symbol, or BSE ticker for BSE-only stocks
  name: string;
  isin?: string;
  exchange: 'NSE' | 'BSE';
  bseCode?: string;
}

/** What the app needs to look a holding up in the files. */
export interface StockRef {
  id: string;
  symbol?: string;
  exchange?: 'NSE' | 'BSE';
  isin?: string;
  bseCode?: string;
}

export class BlockedError extends Error {}

async function fetchText(url: string, browser = true): Promise<{ status: number; text: string; type: string }> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, {
      signal: ctrl?.signal as any,
      headers: browser
        ? { 'User-Agent': BROWSER_UA, Accept: 'text/csv,text/plain,application/json,*/*', 'Accept-Language': 'en-IN,en;q=0.9' }
        : { Accept: 'application/json' },
    });
    const text = res.ok ? await res.text() : '';
    return { status: res.status, text, type: res.headers.get('content-type') ?? '' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Local-midday Date for a calendar day, as ISO */
const dayIso = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).toISOString();

/** Recent weekdays (newest first), starting today or yesterday depending on whether today's file can be out yet. */
function candidateDays(now = new Date()): Date[] {
  // Exchanges publish the day's bhavcopy in the evening (NSE ~7–8:30 PM IST); try today only after 6 PM IST
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60_000);
  const d = new Date(ist.getFullYear(), ist.getMonth(), ist.getDate(), 12);
  if (ist.getHours() < 18) d.setDate(d.getDate() - 1);
  const out: Date[] = [];
  for (let i = 0; i < MAX_LOOKBACK_DAYS && out.length < 5; i++) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    if (x.getDay() !== 0 && x.getDay() !== 6) out.push(x);
  }
  return out;
}

// ───────────── NSE ─────────────

const nseUrl = (d: Date) =>
  `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${pad2(d.getDate())}${pad2(d.getMonth() + 1)}${d.getFullYear()}.csv`;

/** symbol → quote (EQ / BE / BZ / SM / ST series; EQ wins) */
export function parseNseBhav(text: string, date: Date): Map<string, StockQuote> {
  const out = new Map<string, StockQuote>();
  const lines = text.split(/\r?\n/);
  if (!/^SYMBOL\s*,\s*SERIES/i.test(lines[0] ?? '')) return out;
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(',').map(x => x.trim());
    if (f.length < 9) continue;
    const series = f[1];
    if (!['EQ', 'BE', 'BZ', 'SM', 'ST'].includes(series)) continue;
    const close = Number(f[8]);
    const prev = Number(f[3]);
    if (!Number.isFinite(close) || close <= 0) continue;
    if (out.has(f[0]) && series !== 'EQ') continue;
    out.set(f[0], { close, prevClose: Number.isFinite(prev) && prev > 0 ? prev : undefined, date: dayIso(date), source: 'nse' });
  }
  return out;
}

// ───────────── BSE ─────────────

const bseUrl = (d: Date) =>
  `https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_F_0000.CSV`;

interface BseRow extends StockQuote {
  code: string;
  isin: string;
  ticker: string;
  name: string;
}

/** Parse the BSE bhavcopy (UDiFF format). Returns [] for the HTML page BSE serves on holidays. */
export function parseBseBhav(text: string, date: Date): BseRow[] {
  const lines = text.split(/\r?\n/);
  const head = (lines[0] ?? '').split(',');
  const col = (n: string) => head.indexOf(n);
  const iTp = col('FinInstrmTp');
  const iCode = col('FinInstrmId');
  const iIsin = col('ISIN');
  const iTkr = col('TckrSymb');
  const iName = col('FinInstrmNm');
  const iClose = col('ClsPric');
  const iPrev = col('PrvsClsgPric');
  if ([iTp, iCode, iIsin, iTkr, iClose].some(i => i < 0)) return [];
  const out: BseRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(',');
    if (f[iTp] !== 'STK') continue;
    const close = Number(f[iClose]);
    if (!Number.isFinite(close) || close <= 0) continue;
    const prev = Number(f[iPrev]);
    out.push({
      code: f[iCode],
      isin: f[iIsin],
      ticker: f[iTkr],
      name: f[iName] ?? f[iTkr],
      close,
      prevClose: Number.isFinite(prev) && prev > 0 ? prev : undefined,
      date: dayIso(date),
      source: 'bse',
    });
  }
  return out;
}

// ───────────── Yahoo (last resort) ─────────────

const yahooSymbol = (r: StockRef) =>
  r.exchange === 'BSE' ? `${r.bseCode || r.symbol}.BO` : `${r.symbol}.NS`;

interface YahooChart {
  quote: StockQuote;
  history: { date: string; price: number }[];
}

export async function fetchYahooChart(r: StockRef, range: '5d' | '1y' | '2y' = '5d'): Promise<YahooChart | null> {
  if (!r.symbol && !r.bseCode) return null;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(r))}?range=${range}&interval=1d`;
  const { status, text } = await fetchText(url, false);
  if (status !== 200 || !text) return null;
  const res = JSON.parse(text)?.chart?.result?.[0];
  const ts: number[] = res?.timestamp ?? [];
  const closes: (number | null)[] = res?.indicators?.quote?.[0]?.close ?? [];
  const offset = (res?.meta?.gmtoffset ?? 19800) * 1000;
  const history: { date: string; price: number }[] = [];
  ts.forEach((t, i) => {
    const c = closes[i];
    if (c == null || !Number.isFinite(c) || c <= 0) return;
    const local = new Date(t * 1000 + offset); // exchange-local calendar day
    history.push({ date: new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 12).toISOString(), price: Math.round(c * 100) / 100 });
  });
  if (!history.length) return null;
  const last = history[history.length - 1];
  const prev = history.length > 1 ? history[history.length - 2].price : undefined;
  return { quote: { close: last.price, prevClose: prev, date: last.date, source: 'yahoo' }, history };
}

// ───────────── Latest closes for holdings ─────────────

export interface QuoteResult {
  quotes: Map<string, StockQuote>; // by holding id
  /** Sources that refused the request (shown as a hint in the UI) */
  blocked: PriceSource[];
}

/** Latest-trading-day NSE file (null = no file found in the look-back window). */
async function latestNse(): Promise<{ map: Map<string, StockQuote> } | null> {
  for (const d of candidateDays()) {
    const r = await fetchText(nseUrl(d));
    if (r.status === 404) continue; // holiday / not published yet
    if (r.status === 401 || r.status === 403 || r.status === 0) throw new BlockedError('nse');
    if (r.status !== 200) throw new Error(`NSE HTTP ${r.status}`);
    const map = parseNseBhav(r.text, d);
    if (map.size < 100) throw new BlockedError('nse'); // HTML / captcha instead of CSV
    return { map };
  }
  return null;
}

async function latestBse(): Promise<BseRow[] | null> {
  for (const d of candidateDays()) {
    const r = await fetchText(bseUrl(d));
    if (r.status === 401 || r.status === 403) throw new BlockedError('bse');
    if (r.status === 404) continue;
    if (r.status !== 200) throw new Error(`BSE HTTP ${r.status}`);
    const rows = parseBseBhav(r.text, d);
    if (rows.length > 100) return rows;
    // BSE answers holidays with its HTML home page → try the day before
  }
  return null;
}

/**
 * Latest close for each holding. NSE file first; holdings it doesn't cover (BSE-only, or NSE blocked)
 * go to the BSE file (matched by ISIN, then BSE code, then ticker); anything still missing goes to Yahoo.
 */
export async function latestStockQuotes(refs: StockRef[]): Promise<QuoteResult> {
  const quotes = new Map<string, StockQuote>();
  const blocked: PriceSource[] = [];
  let pending = refs.filter(r => r.symbol || r.isin || r.bseCode);

  // 1. NSE
  if (pending.some(r => r.exchange !== 'BSE' && r.symbol)) {
    try {
      const nse = await latestNse();
      if (nse) {
        for (const r of pending) {
          if (r.exchange === 'BSE' || !r.symbol) continue;
          const q = nse.map.get(r.symbol.toUpperCase());
          if (q) quotes.set(r.id, q);
        }
      }
    } catch (e) {
      if (e instanceof BlockedError) blocked.push('nse');
    }
    pending = pending.filter(r => !quotes.has(r.id));
  }

  // 2. BSE
  if (pending.length) {
    try {
      const rows = await latestBse();
      if (rows) {
        const byIsin = new Map(rows.map(x => [x.isin, x]));
        const byCode = new Map(rows.map(x => [x.code, x]));
        const byTicker = new Map(rows.map(x => [x.ticker.toUpperCase(), x]));
        for (const r of pending) {
          const hit =
            (r.isin && byIsin.get(r.isin)) || (r.bseCode && byCode.get(r.bseCode)) || (r.symbol && byTicker.get(r.symbol.toUpperCase()));
          if (hit) quotes.set(r.id, { close: hit.close, prevClose: hit.prevClose, date: hit.date, source: 'bse' });
        }
      }
    } catch (e) {
      if (e instanceof BlockedError) blocked.push('bse');
    }
    pending = pending.filter(r => !quotes.has(r.id));
  }

  // 3. Yahoo, one by one
  for (const r of pending) {
    try {
      const y = await fetchYahooChart(r, '5d');
      if (y) quotes.set(r.id, y.quote);
    } catch {
      /* keep the last price */
    }
  }
  return { quotes, blocked };
}

/** ~1 year of daily closes for the chart (Yahoo only; the exchanges publish one file per day). */
export async function fetchStockHistory(r: StockRef): Promise<{ date: string; price: number }[]> {
  const y = await fetchYahooChart(r, '1y');
  return y?.history ?? [];
}

// ───────────── Company list (search) ─────────────

let listCache: { at: number; list: StockInfo[] } | null = null;
let listInflight: Promise<StockInfo[]> | null = null;

export function parseNseEquityList(text: string): StockInfo[] {
  const lines = text.split(/\r?\n/);
  if (!/^SYMBOL\s*,\s*NAME OF COMPANY/i.test(lines[0] ?? '')) return [];
  const out: StockInfo[] = [];
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(',').map(x => x.trim());
    if (f.length < 7 || !f[0]) continue;
    out.push({ symbol: f[0], name: f[1], isin: f[6] || undefined, exchange: 'NSE' });
  }
  return out;
}

async function loadList(): Promise<StockInfo[]> {
  if (listCache && Date.now() - listCache.at < LIST_CACHE_MS) return listCache.list;
  if (listInflight) return listInflight;
  listInflight = (async () => {
    try {
      let list: StockInfo[] = [];
      try {
        const r = await fetchText('https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv');
        if (r.status === 200) list = parseNseEquityList(r.text);
      } catch {
        /* fall through to BSE */
      }
      // Add BSE-only companies (and everything, if NSE was blocked)
      try {
        const rows = await latestBse();
        if (rows) {
          const nseIsins = new Set(list.map(s => s.isin).filter(Boolean));
          for (const x of rows) {
            if (nseIsins.has(x.isin)) {
              const s = list.find(l => l.isin === x.isin);
              if (s) s.bseCode = x.code;
              continue;
            }
            list.push({ symbol: x.ticker, name: titleCase(x.name), isin: x.isin, exchange: 'BSE', bseCode: x.code });
          }
        }
      } catch {
        /* NSE list alone is fine */
      }
      if (!list.length) throw new Error('Could not load the stock list');
      listCache = { at: Date.now(), list };
      return list;
    } finally {
      listInflight = null;
    }
  })();
  return listInflight;
}

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b([a-z])/g, m => m.toUpperCase())
    .replace(/\bLtd\b\.?/g, 'Ltd');

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Search by symbol or words in the company name. Exact symbol first, NSE before BSE-only. */
export async function searchStocks(query: string, limit = 20): Promise<StockInfo[]> {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(' ');
  const list = await loadList();
  const sym = query.trim().toUpperCase();
  const scored: { s: StockInfo; score: number }[] = [];
  for (const s of list) {
    const hay = norm(`${s.symbol} ${s.name}`);
    if (!words.every(w => hay.includes(w))) continue;
    let score = 0;
    if (s.symbol.toUpperCase() === sym) score += 10;
    else if (s.symbol.toUpperCase().startsWith(sym)) score += 4;
    if (norm(s.name).startsWith(words[0])) score += 2;
    if (s.exchange === 'NSE') score += 1;
    scored.push({ s, score });
  }
  scored.sort((a, b) => b.score - a.score || a.s.name.length - b.s.name.length);
  return scored.slice(0, limit).map(x => x.s);
}

/** Drop the in-memory company list (it is only needed while searching). */
export function releaseStockList() {
  listCache = null;
}

// ───────────── When is a newer close available? ─────────────

/** Exchanges publish the close in the evening; treat it as available from 7 PM IST. */
const CLOSE_HOUR_IST = 19;

/** Newest close date (YYYY-MM-DD) that could exist by `now`: today after 7 PM IST on a weekday, else the previous weekday. */
export function expectedCloseDay(now = new Date()): string {
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60_000);
  const d = new Date(ist.getFullYear(), ist.getMonth(), ist.getDate(), 12);
  const weekday = d.getDay() >= 1 && d.getDay() <= 5;
  if (!(weekday && ist.getHours() >= CLOSE_HOUR_IST)) d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function closesBehind(priceDates: (string | undefined)[], now = new Date()): boolean {
  const expected = expectedCloseDay(now);
  return priceDates.some(p => {
    if (!p) return true;
    const d = new Date(p);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` < expected;
  });
}
