/**
 * Spend summary notifications (daily / weekly / monthly / quarterly) — the phone side.
 * The planning and wording are in spendSummaryCore.ts; this file saves the on/off choices and schedules
 * the notifications with Android.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import secureStorage from '../security/secureStorage';
import type { Transaction } from '../types';
import { DEFAULT_SUMMARY_PREFS, SummaryPrefs, planSummaries } from './spendSummaryCore';
import { log, logError } from './debugLog';

export { SUMMARY_PERIODS, DEFAULT_SUMMARY_PREFS } from './spendSummaryCore';
export type { SummaryPeriod, SummaryPrefs } from './spendSummaryCore';

const CHANNEL_ID = 'spend-summary';
const TAG = 'spend-summary';
/** "Spend summaries" master switch + which kinds are on. Phone-specific, so it is kept outside backups. */
const PREFS_KEY = '@spend_summary_prefs_v1';

let handlerSet = false;
function ensureHandler() {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Spend summaries',
    description: 'Daily, weekly, monthly and quarterly spending summaries',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

export async function loadSummaryPrefs(): Promise<SummaryPrefs & { enabled: boolean }> {
  try {
    const raw = await secureStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return { ...DEFAULT_SUMMARY_PREFS, ...p.kinds, enabled: !!p.enabled };
    }
  } catch {
    /* fall through to defaults */
  }
  // Off until the user turns it on (asking for notification permission needs a deliberate tap)
  return { ...DEFAULT_SUMMARY_PREFS, enabled: false };
}

export async function saveSummaryPrefs(prefs: SummaryPrefs & { enabled: boolean }): Promise<void> {
  const { enabled, ...kinds } = prefs;
  await secureStorage.setItem(PREFS_KEY, JSON.stringify({ enabled, kinds }));
}

/** Ask for notification permission (Android 13+ shows a dialog). */
export async function requestSummaryPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    ensureHandler();
    await ensureChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Remove every spend summary this app has scheduled. */
export async function cancelSpendSummaries(): Promise<void> {
  if (Platform.OS === 'web') return;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter(n => (n.content.data as any)?.tag === TAG)
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

let running: Promise<void> | null = null;
let rerun = false;

/**
 * Rebuild the schedule from the current ledger: cancel what was scheduled before and schedule the upcoming
 * summaries with fresh amounts. Call it after the ledger or the on/off choices change. Overlapping calls are
 * merged (the last request wins), so a burst of changes cannot interleave and leave duplicates behind.
 */
export function syncSpendSummaries(txs: Transaction[], prefs: SummaryPrefs & { enabled: boolean }): Promise<void> {
  latest = { txs, prefs };
  if (running) {
    rerun = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        rerun = false;
        const { txs: t, prefs: p } = latest!;
        await doSync(t, p);
      } while (rerun);
    } finally {
      running = null;
    }
  })();
  return running;
}
let latest: { txs: Transaction[]; prefs: SummaryPrefs & { enabled: boolean } } | null = null;

async function doSync(txs: Transaction[], prefs: SummaryPrefs & { enabled: boolean }): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    ensureHandler();
    await cancelSpendSummaries();
    if (!prefs.enabled) return;
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) {
      log('summary', 'not scheduled: notification permission is off');
      return;
    }
    await ensureChannel();
    const plan = planSummaries(txs, prefs);
    for (const item of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: { title: item.title, body: item.body, data: { tag: TAG, period: item.period } },
        trigger: { date: item.fireAt, channelId: CHANNEL_ID } as any,
      });
    }
    log('summary', `scheduled ${plan.length} (next: ${plan[0] ? plan[0].period + ' ' + plan[0].fireAt.toLocaleString('en-IN') : 'none'})`);
  } catch (e) {
    logError('summary', e);
  }
}
