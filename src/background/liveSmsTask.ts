import secureStorage from '../security/secureStorage';
import { DeviceEventEmitter } from 'react-native';
import { Account, MerchantRule, Transaction } from '../types';
import { STORAGE_KEYS, TRANSACTIONS_CHANGED_EVENT } from '../utils/storageKeys';
import { importSmsMessages } from '../utils/smsImport';
import { notifyNewTransactions } from '../utils/txNotifications';
import { log, logError } from '../utils/debugLog';
import { loadSummaryPrefs, syncSpendSummaries } from '../utils/spendSummary';

/** Name the native SmsReceiver starts (see plugins/withLiveSms.js). */
export const LIVE_SMS_TASK = 'LiveSmsTask';

/** Payload from the native receiver: one entry per SMS (multi-part messages already joined). */
interface LiveSmsPayload {
  messages?: { id?: string; sender?: string; body?: string; timestamp?: number }[];
}

const readJson = async <T,>(key: string, fallback: T): Promise<T> => {
  try {
    const raw = await secureStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

/**
 * Runs when a new SMS arrives — also when the app is closed (Android starts a headless JS task).
 * Parses it with the same rules as inbox scans; if it is a bank / card transaction, saves it
 * to the ledger and posts a notification that opens the transaction when tapped.
 */
export async function liveSmsTask(payload: LiveSmsPayload): Promise<void> {
  log('live-sms', `task started, ${payload?.messages?.length ?? 0} message(s) from the receiver`);
  try {
    const enabled = (await secureStorage.getItem(STORAGE_KEYS.LIVE_ALERTS)) !== 'false';
    if (!enabled) {
      log('live-sms', 'skipped: live alerts are turned off in Settings');
      return;
    }

    const messages = (payload?.messages ?? [])
      .filter(m => !!m.body)
      .map((m, i) => ({
        // The inbox _id isn't known yet; the scan later recognises the same SMS by its text
        id: m.id || `live${i}`,
        sender: String(m.sender ?? ''),
        body: String(m.body),
        timestamp: typeof m.timestamp === 'number' && m.timestamp > 0 ? m.timestamp : Date.now(),
      }));
    if (!messages.length) {
      log('live-sms', 'skipped: no message text in the payload');
      return;
    }

    const [transactions, accounts, rules] = await Promise.all([
      readJson<Transaction[]>(STORAGE_KEYS.TRANSACTIONS, []),
      readJson<Account[]>(STORAGE_KEYS.ACCOUNTS, []),
      readJson<Record<string, MerchantRule>>(STORAGE_KEYS.MERCHANT_RULES, {}),
    ]);

    const ignorePersonal = (await secureStorage.getItem(STORAGE_KEYS.IGNORE_PERSONAL_SENDERS)) !== 'false';
    const outcome = importSmsMessages(messages, { transactions, accounts, rules, ignorePersonalSenders: ignorePersonal });
    if (!outcome.imported.length) {
      // not a transaction, or already recorded
      log('live-sms', `nothing to add (not a transaction: ${outcome.notTransaction}, already recorded: ${outcome.duplicates}, from a personal number: ${outcome.personalSkipped}); ledger has ${transactions.length}`);
      return;
    }

    await secureStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(outcome.merged));
    log('live-sms', `saved ${outcome.imported.length} new transaction(s); ledger now ${outcome.merged.length}`);
    // If the app is open, refresh its ledger
    DeviceEventEmitter.emit(TRANSACTIONS_CHANGED_EVENT);
    // Refresh the scheduled spend summaries so tonight's total includes this transaction
    try {
      const prefs = await loadSummaryPrefs();
      if (prefs.enabled) await syncSpendSummaries(outcome.merged, prefs);
    } catch {
      /* summaries are a bonus: never let them block the alert */
    }
    const budget = await readJson<{ categoryLimits?: Record<string, number> }>(STORAGE_KEYS.BUDGET, {});
    const note = await notifyNewTransactions(outcome.imported, {
      all: outcome.merged,
      accounts,
      categoryLimits: budget.categoryLimits,
    });
    log('live-sms', note.ok ? `notification: ${note.detail}` : `NOTIFICATION NOT SHOWN: ${note.detail}`);
  } catch (e) {
    console.warn('Live SMS task failed:', e);
    logError('live-sms', e);
  }
}
