/**
 * Mutual fund NAVs.
 *
 *  - Latest NAVs + scheme search: AMFI's official daily file (all schemes, ~1.5 MB, updated each evening)
 *    https://portal.amfiindia.com/spages/NAVAll.txt
 *    Line format: Scheme Code;ISIN Growth;ISIN Reinvest;Scheme Name;Plan;Option;NAV;DD-Mon-YYYY
 *    (older files had 6 fields: Code;ISIN;ISIN;Name;NAV;Date — both are handled).
 *  - NAV history for charts: mfapi.in (free, community mirror of AMFI data)
 *    https://api.mfapi.in/mf/{schemeCode}
 *
 * The parsed AMFI list is kept in memory for the session (re-downloaded after 6 hours).
 */

const AMFI_URL = 'https://portal.amfiindia.com/spages/NAVAll.txt';
const HISTORY_URL = (code: string) => `https://api.mfapi.in/mf/${encodeURIComponent(code)}`;
const CACHE_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 45_000;

export interface SchemeNav {
  code: string;
  name: string;
  fundHouse: string;
  nav: number;
  /** ISO date of the NAV */
  date: string;
}

let cache: { at: number; list: SchemeNav[]; byCode: Map<string, SchemeNav> } | null = null;
let inflight: Promise<SchemeNav[]> | null = null;

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** "13-Nov-2026" or "13-11-2026" → ISO (local midday) */
export function parseNavDate(s: string): string | null {
  const m = /^(\d{1,2})-([A-Za-z]{3}|\d{1,2})-(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const month = /^\d+$/.test(m[2]) ? Number(m[2]) - 1 : MONTHS[m[2].toLowerCase()];
  if (month === undefined || month < 0 || month > 11) return null;
  const d = new Date(Number(m[3]), month, Number(m[1]), 12, 0, 0);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

async function fetchText(url: string): Promise<string> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, { signal: ctrl?.signal as any, headers: { Accept: 'text/plain,application/json,*/*' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Parse the AMFI NAVAll.txt file. Exported for tests. */
export function parseAmfiFile(text: string): SchemeNav[] {
  const out: SchemeNav[] = [];
  let fundHouse = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (!line.includes(';')) {
      // Section headings: "Open Ended Schemes(...)" or a fund house name
      if (!/schemes?\s*\(/i.test(line) && !/^open ended|^close ended|^interval fund/i.test(line)) fundHouse = line;
      continue;
    }
    const f = line.split(';');
    if (!/^\d+$/.test(f[0])) continue; // header row
    let name: string;
    let navText: string;
    let dateText: string;
    if (f.length >= 8) {
      const plan = f[4]?.trim();
      const option = f[5]?.trim();
      name = [f[3].trim(), plan, option].filter(p => p && p !== '-').join(' - ');
      navText = f[6];
      dateText = f[7];
    } else if (f.length >= 6) {
      name = f[3].trim();
      navText = f[4];
      dateText = f[5];
    } else continue;
    const nav = Number(navText);
    const date = parseNavDate(dateText);
    if (!Number.isFinite(nav) || nav <= 0 || !date) continue; // "N.A." NAVs
    out.push({ code: f[0], name, fundHouse, nav, date });
  }
  return out;
}

/** All schemes with their latest NAV (re-uses the downloaded file for 6 h unless forced). */
export async function loadAllNavs(force = false): Promise<SchemeNav[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.list;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const text = await fetchText(AMFI_URL);
      const list = parseAmfiFile(text);
      if (list.length < 100) throw new Error('NAV file looks incomplete');
      cache = { at: Date.now(), list, byCode: new Map(list.map(s => [s.code, s])) };
      return list;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Latest NAV for each scheme code that AMFI lists. */
export async function latestNavs(codes: string[], force = false): Promise<Map<string, SchemeNav>> {
  await loadAllNavs(force);
  const out = new Map<string, SchemeNav>();
  for (const c of codes) {
    const s = cache?.byCode.get(c);
    if (s) out.set(c, s);
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Search schemes by words in the name ("parag flexi direct growth").
 * Growth and Direct plans rank first; IDCW / closed-ended schemes after.
 */
export async function searchSchemes(query: string, limit = 25): Promise<SchemeNav[]> {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const list = await loadAllNavs();
  if (/^\d{5,6}$/.test(query.trim())) {
    const hit = cache?.byCode.get(query.trim());
    return hit ? [hit] : [];
  }
  const latest = list.reduce((m, s) => (s.date > m ? s.date : m), '');
  const recentCut = latest ? new Date(new Date(latest).getTime() - 30 * 86_400_000).toISOString() : '';
  const scored: { s: SchemeNav; score: number }[] = [];
  for (const s of list) {
    const hay = norm(`${s.name} ${s.fundHouse}`);
    if (!words.every(w => hay.includes(w))) continue;
    let score = 0;
    if (/growth/i.test(s.name)) score += 3;
    if (/direct/i.test(s.name)) score += 2;
    if (/idcw|dividend|bonus/i.test(s.name)) score -= 2;
    if (s.date < recentCut) score -= 5; // matured / stale schemes
    if (norm(s.name).startsWith(words[0])) score += 1;
    scored.push({ s, score });
  }
  scored.sort((a, b) => b.score - a.score || a.s.name.length - b.s.name.length);
  return scored.slice(0, limit).map(x => x.s);
}

/** Full NAV history (oldest first). Throws when the history service is unavailable. */
export async function fetchNavHistory(code: string): Promise<{ date: string; price: number }[]> {
  const text = await fetchText(HISTORY_URL(code));
  const json = JSON.parse(text) as { data?: { date: string; nav: string }[] };
  const rows = (json.data ?? [])
    .map(r => ({ date: parseNavDate(r.date), price: Number(r.nav) }))
    .filter((r): r is { date: string; price: number } => !!r.date && Number.isFinite(r.price) && r.price > 0);
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return rows;
}

// ───────────── When is a newer NAV available? ─────────────

/** AMFI publishes each business day's NAV in the evening; treat it as available from 9 PM IST. */
const NAV_PUBLISH_HOUR_IST = 21;
const IST_OFFSET_MIN = 330;

/** Local Y-M-D key of a Date (NAV dates are stored as local midday, so local fields are the NAV date). */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Newest NAV date AMFI could have published by `now` (as YYYY-MM-DD):
 * today after 9 PM IST on a weekday, otherwise the previous weekday.
 * Market holidays aren't known, so on those days this is one day ahead of reality.
 */
export function expectedNavDay(now = new Date()): string {
  // Wall-clock time in India, whatever the phone's time zone
  const ist = new Date(now.getTime() + (IST_OFFSET_MIN + now.getTimezoneOffset()) * 60_000);
  const d = new Date(ist.getFullYear(), ist.getMonth(), ist.getDate(), 12);
  const weekday = d.getDay() >= 1 && d.getDay() <= 5;
  if (!(weekday && ist.getHours() >= NAV_PUBLISH_HOUR_IST)) d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return dayKey(d);
}

/** True when at least one fund's NAV is older than the newest NAV AMFI could have published. */
export function navsBehind(priceDates: (string | undefined)[], now = new Date()): boolean {
  const expected = expectedNavDay(now);
  return priceDates.some(p => !p || dayKey(new Date(p)) < expected);
}

/** NAV on or just before a date, from a sorted history (null if the date is before the first NAV). */
export function navOn(history: { date: string; price: number }[], date: Date): number | null {
  const t = date.getTime();
  let best: number | null = null;
  for (const r of history) {
    if (new Date(r.date).getTime() > t + 12 * 3_600_000) break;
    best = r.price;
  }
  return best;
}

/**
 * Thin a long daily history to keep storage small:
 * daily for the last 400 days, weekly before that.
 */
export function thinHistory(rows: { date: string; price: number }[]): { date: string; price: number }[] {
  const cutoff = Date.now() - 400 * 86_400_000;
  const out: { date: string; price: number }[] = [];
  let lastWeek = -1;
  for (const r of rows) {
    const t = new Date(r.date).getTime();
    if (t >= cutoff) {
      out.push(r);
      continue;
    }
    const week = Math.floor(t / (7 * 86_400_000));
    if (week !== lastWeek) {
      out.push(r);
      lastWeek = week;
    }
  }
  return out;
}
