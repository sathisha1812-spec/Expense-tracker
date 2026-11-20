/**
 * Approximate gold rate per gram in INR, from free sources (no API key).
 *
 *   gold (USD per troy ounce)  — gold-api.com, falling back to Yahoo Finance GC=F
 *   USD → INR                  — Yahoo Finance INR=X, falling back to open.er-api.com
 *
 *   24K ₹/g = USD/oz × USD/INR ÷ 31.1035 × (1 + markup)
 *
 * Only the 22K rate is exposed (24K × 22/24).
 * This is NOT the jeweller's / IBJA rate: it ignores local premiums, making charges and GST,
 * and the duty is a fixed estimate. Always show it as approximate.
 */

const TIMEOUT_MS = 20_000;
const GRAMS_PER_OZ = 31.1035;
/** Indian markup over the international price (import duty + GST + local premium).
 *  Calibrated on 18 Nov 2026: 22K = ₹12,215/g when spot was $3,782/oz and USD/INR 93.4 → 1.173.
 *  Re-tune if the app drifts from the market rate (e.g. after a duty change). */
export const GOLD_MARKUP = 0.173;

export const GOLD_DISCLAIMER =
  'Approximate rate worked out from international gold prices and the USD/INR rate. It can differ from your jeweller\'s rate (local premium, making charges, GST). Use it as a guide and edit the rate if you know the exact one.';

export interface GoldRate {
  /** ₹ per gram, 22K */
  perGram22: number;
  /** Previous day's 22K rate, when the source gave one */
  prevPerGram22?: number;
  /** ISO time of the quote */
  date: string;
  usdPerOz: number;
  usdInr: number;
}

/** Only 22K is tracked for now (24K / 18K holdings keep a hand-entered rate). */
export const TRACKED_PURITY = '22K';
const K22 = 22 / 24;

/** True when this gold holding gets the automatic approximate rate. */
export const isAutoGold = (inv: { type: string; purity?: string; autoPrice?: boolean; closedAt?: string }) =>
  inv.type === 'gold' && inv.purity === TRACKED_PURITY && inv.autoPrice !== false && !inv.closedAt;

async function getJson(url: string): Promise<any> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, { signal: ctrl?.signal as any, headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14)' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const num = (v: any) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

async function yahooQuote(symbol: string): Promise<{ price: number; prev?: number } | null> {
  const j = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`);
  const meta = j?.chart?.result?.[0]?.meta;
  const price = num(meta?.regularMarketPrice);
  if (!price) return null;
  return { price, prev: num(meta?.chartPreviousClose) ?? undefined };
}

async function goldUsd(): Promise<{ price: number; prev?: number } | null> {
  try {
    const j = await getJson('https://api.gold-api.com/price/XAU');
    const price = num(j?.price);
    if (price) {
      // gold-api has no previous close: take it from Yahoo when available (best effort)
      let prev: number | undefined;
      try { prev = (await yahooQuote('GC=F'))?.prev; } catch {}
      return { price, prev };
    }
  } catch {}
  try { return await yahooQuote('GC=F'); } catch { return null; }
}

async function usdInr(): Promise<number | null> {
  try {
    const q = await yahooQuote('INR=X');
    if (q) return q.price;
  } catch {}
  try {
    const j = await getJson('https://open.er-api.com/v6/latest/USD');
    return num(j?.rates?.INR);
  } catch {}
  return null;
}

/** Latest approximate 24K gold rate per gram in INR. Throws if no source answers. */
export async function fetchGoldRate(): Promise<GoldRate> {
  const [gold, fx] = await Promise.all([goldUsd(), usdInr()]);
  if (!gold || !fx) throw new Error('Could not get the gold price. Check your internet connection.');
  const perGram = (usd: number) => (usd * fx) / GRAMS_PER_OZ * (1 + GOLD_MARKUP);
  const r2 = (n: number) => Math.round(n * K22 * 100) / 100;
  return {
    perGram22: r2(perGram(gold.price)),
    prevPerGram22: gold.prev ? r2(perGram(gold.prev)) : undefined,
    date: new Date().toISOString(),
    usdPerOz: gold.price,
    usdInr: fx,
  };
}
