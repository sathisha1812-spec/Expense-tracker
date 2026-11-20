/**
 * Small on-device event log for troubleshooting (Settings → Diagnostics).
 *
 * - Survives app restarts and also records what the background SMS task does while the app is closed
 *   (that task runs in its own JS context, so entries are saved to storage, not just kept in memory).
 * - Privacy: callers log COUNTS and STATUSES only, never SMS text, merchants or amounts.
 * - Stored under a key outside the app's data prefix, so it is not included in backups and a restore
 *   or "Clear all data" does not touch it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@debug_log_v1';
const MAX_ENTRIES = 300;
const MAX_MSG = 300;

interface Entry {
  t: string;
  tag: string;
  msg: string;
}

// Writes are queued so entries from one context never overwrite each other
let chain: Promise<void> = Promise.resolve();

export function log(tag: string, msg: string): void {
  const entry: Entry = { t: new Date().toISOString(), tag, msg: String(msg).slice(0, MAX_MSG) };
  if (__DEV__) console.log(`[${tag}] ${entry.msg}`);
  chain = chain.then(async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const list: Entry[] = raw ? JSON.parse(raw) : [];
      list.push(entry);
      await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_ENTRIES)));
    } catch {
      /* logging must never break the app */
    }
  });
}

export function logError(tag: string, err: unknown): void {
  const e = err as any;
  log(tag, `ERROR ${e?.name ? e.name + ': ' : ''}${e?.message ?? String(err)}`);
}

const pad = (n: number) => String(n).padStart(2, '0');
const localTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** The log as plain text, oldest first. */
export async function getLogText(newestFirst = false): Promise<string> {
  await chain; // include anything still being written
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list: Entry[] = raw ? JSON.parse(raw) : [];
    if (!list.length) return 'The log is empty.';
    const ordered = newestFirst ? [...list].reverse() : list;
    return ordered.map(e => `${localTime(e.t)}  [${e.tag}] ${e.msg}`).join('\n');
  } catch {
    return 'Could not read the log.';
  }
}

export async function clearLog(): Promise<void> {
  await chain;
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
