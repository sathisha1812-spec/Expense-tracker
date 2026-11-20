/**
 * "Run SMS check": looks at everything that has to be in place for new bank SMS to reach the ledger,
 * and does a DRY RUN of a scan (nothing is saved). Output is counts and statuses only, no message text.
 */
import { Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import { Account, Transaction } from '../types';
import { importSmsMessages } from './smsImport';
import { getAllDeviceInboxSms } from './smsReader';
import { log, logError } from './debugLog';

export interface DiagnosticsInput {
  transactions: Transaction[];
  accounts: Account[];
  liveAlertsEnabled: boolean;
  autoScanEnabled: boolean;
  ignorePersonalSenders: boolean;
  lastScanTime: string | null;
}

/**
 * What the native SMS receiver did, written by the Android code itself (see plugins/withLiveSms.js).
 * If a new SMS leaves NO line here, Android never delivered it to the app (battery restriction, RCS chat…).
 */
export async function getNativeReceiverLog(maxLines = 40): Promise<string> {
  if (Platform.OS !== 'android') return '';
  try {
    const uri = (FileSystem.documentDirectory ?? '') + 'livesms-receiver.log';
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return '(empty: Android has not handed any SMS to the app since this build was installed)';
    const lines = (await FileSystem.readAsStringAsync(uri)).trim().split('\n');
    return lines.slice(-maxLines).join('\n');
  } catch {
    return '(could not read the receiver log)';
  }
}

/** Open Android's battery-optimisation list so the app can be set to "Unrestricted". */
export async function openBatterySettings(): Promise<void> {
  try {
    await Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
  } catch {
    Linking.openSettings().catch(() => {});
  }
}

const yn = (v: boolean) => (v ? 'YES' : 'NO  <-- problem');

async function perm(name: string | undefined): Promise<boolean> {
  try {
    return name ? await PermissionsAndroid.check(name as any) : false;
  } catch {
    return false;
  }
}

const when = (ms: number) => (ms > 0 ? new Date(ms).toLocaleString('en-IN') : 'n/a');

export async function runDiagnostics(input: DiagnosticsInput): Promise<string> {
  const out: string[] = [];
  const add = (s: string) => out.push(s);

  add(`Platform: ${Platform.OS} ${Platform.Version}`);
  add(`Ledger: ${input.transactions.length} transactions, ${input.accounts.length} accounts`);
  add(`Last scan: ${input.lastScanTime ?? 'never'}`);
  add('');

  if (Platform.OS !== 'android') {
    add('SMS features only work on Android.');
  } else {
    add('SETTINGS');
    add(`  Live alerts on:      ${yn(input.liveAlertsEnabled)}`);
    add(`  Auto scan on:        ${yn(input.autoScanEnabled)}`);
    add(`  Ignore personal numbers: ${input.ignorePersonalSenders ? 'ON (SMS from mobile numbers are skipped)' : 'off'}`);
    add('');
    add('PERMISSIONS');
    const P = PermissionsAndroid.PERMISSIONS as Record<string, string>;
    add(`  Read SMS:            ${yn(await perm(P.READ_SMS))}`);
    add(`  Receive SMS:         ${yn(await perm(P.RECEIVE_SMS))}   (needed for instant, app-closed alerts)`);
    add(`  Notifications:       ${yn(await perm(P.POST_NOTIFICATIONS))}`);
    try {
      const n = await Notifications.getPermissionsAsync();
      add(`  Notif. (expo):       ${yn(!!n.granted)}`);
    } catch {
      add('  Notif. (expo):       could not check');
    }
    add(`  SMS reader module:   ${yn(!!(NativeModules as any).Sms && typeof (NativeModules as any).Sms.list === 'function')}`);
    add('');

    add('NEW-SMS RECEIVER (written by the Android code, newest last)');
    for (const line of (await getNativeReceiverLog(15)).split('\n')) add('  ' + line);
    add('');

    add('DRY-RUN SCAN OF THE LAST 3 DAYS (nothing is saved)');
    try {
      const since = Date.now() - 3 * 24 * 3_600_000;
      const t0 = Date.now();
      const msgs = await getAllDeviceInboxSms(since);
      add(`  SMS read from inbox: ${msgs.length}  (${Date.now() - t0} ms)`);
      if (msgs.length) {
        const newest = msgs.reduce((m, x) => Math.max(m, x.timestamp), 0);
        add(`  Newest SMS received: ${when(newest)}`);
      }
      const o = importSmsMessages(msgs, { transactions: input.transactions, accounts: input.accounts, rules: {}, trace: true, ignorePersonalSenders: input.ignorePersonalSenders });
      add(`  Look like bank SMS:  ${o.bankLike}`);
      add(`  Already in ledger:   ${o.duplicates}`);
      add(`  Not a transaction:   ${o.notTransaction}`);
      if (input.ignorePersonalSenders) add(`  From personal numbers: ${o.personalSkipped}`);
      add(`  WOULD BE NEW:        ${o.imported.length}`);

      // The 15 newest messages, one line each: time, sender, and WHY the app decided what it did
      const REASON: Record<string, string> = {
        new: 'would be added',
        'dup-id': 'already in ledger (same SMS id)',
        'dup-text': 'skipped: same text as a ledger entry',
        'dup-ref': 'skipped: same reference number + amount as a ledger entry',
        'dup-sameday': 'skipped: same amount + merchant + day as a ledger entry',
        'not-transaction': 'skipped: parser says NOT a transaction',
        'receipt-duplicate': 'skipped: repeats a bank debit (lender receipt)',
        'personal-sender': 'skipped: sent from a personal mobile number',
      };
      const recent = [...(o.verdicts ?? [])].sort((a, b) => b.timestamp - a.timestamp).slice(0, 15);
      add('');
      add('NEWEST 15 SMS (sender only, no text)');
      for (const v of recent) {
        const d = new Date(v.timestamp);
        const hm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const m = v.matchTime ? ` (ledger entry dated ${new Date(v.matchTime).toLocaleString('en-IN')})` : '';
        add(`  ${hm}  ${v.sender.slice(0, 14).padEnd(14)} ${v.bankLike ? 'bank-like' : 'other    '}  ${REASON[v.verdict]}${m}`);
      }
      add('');
      if (o.imported.length) {
        add('  -> These are in your SMS inbox but NOT in the ledger yet. A normal Scan should add them.');
      } else if (msgs.length === 0) {
        add('  -> The app got no SMS from the inbox. Check the Read SMS permission, or that your SMS are in the phone\'s own inbox.');
      }
    } catch (e: any) {
      add(`  FAILED: ${e?.message ?? String(e)}`);
      logError('diag', e);
    }
  }

  const text = out.join('\n');
  log('diag', 'SMS check run:\n' + text);
  return text;
}
