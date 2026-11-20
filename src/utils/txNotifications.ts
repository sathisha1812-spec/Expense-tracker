import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Transaction } from '../types';
import { NotificationContext, buildTransactionNotifications } from './notificationText';

const CHANNEL_ID = 'new-transactions';

let handlerSet = false;
function ensureHandler() {
  if (handlerSet) return;
  handlerSet = true;
  // Show notifications even while the app is open
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'New transactions',
    description: 'A bank or card SMS was recorded in your ledger',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Ask for notification permission (Android 13+ shows a dialog). */
export async function requestTransactionAlertPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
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

/**
 * Fires one notification straight away, through the same channel the live SMS alerts use, and reports what
 * Android said about it. Settings -> Diagnostics -> "Send test notification".
 */
export async function sendTestNotification(ctx?: NotificationContext): Promise<string> {
  if (Platform.OS !== 'android') return 'Notifications are tested on Android only.';
  try {
    ensureHandler();
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) {
      return 'Not allowed: Android notifications are off for this app. Go to Settings -> Apps -> Smart Expense Tracker -> Notifications and turn on "Allow notifications".';
    }
    await ensureChannel();
    const ch = await Notifications.getNotificationChannelAsync(CHANNEL_ID);
    const importance = ch ? ch.importance : -1;
    // A sample transaction through the real wording, so the test shows exactly what a new SMS will look like
    const now = new Date();
    const sample: Transaction = {
      id: 'test-sample',
      amount: 260,
      currency: 'INR',
      merchant: 'Chicken And Mut',
      category: 'Food',
      type: 'debit',
      isManual: true,
      date: now.toISOString(),
    } as Transaction;
    const real = ctx ?? { all: [], accounts: [] };
    const built = buildTransactionNotifications([sample], { ...real, all: [...real.all, sample], now })[0];
    await Notifications.scheduleNotificationAsync({
      content: { title: built.title, body: built.body, data: { tag: 'test' } },
      trigger: { seconds: 1, channelId: CHANNEL_ID } as any,
    });
    const level =
      importance < 0 ? 'channel missing'
      : importance === 0 ? 'channel BLOCKED (turn it on in the phone settings)'
      : importance <= 2 ? 'channel is quiet (no pop-up / sound)'
      : 'channel will pop up and make a sound';
    return `Sent. Look at your notification shade now.
Android says: ${level} (importance ${importance}).`;
  } catch (e: any) {
    return `Failed: ${e?.name ? e.name + ': ' : ''}${e?.message ?? String(e)}`;
  }
}

/**
 * One notification per new transaction ("−₹260 at Chicken And Mut", with category, account, today / month
 * totals and the category budget left), or a single grouped one when there are several. See notificationText.ts.
 */
export async function notifyNewTransactions(
  txs: Transaction[],
  ctx: NotificationContext
): Promise<{ ok: boolean; detail: string }> {
  if (Platform.OS !== 'android') return { ok: false, detail: 'not Android' };
  if (!txs.length) return { ok: false, detail: 'nothing to notify' };
  try {
    ensureHandler();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return { ok: false, detail: `notification permission not granted (canAskAgain=${perm.canAskAgain})` };
    await ensureChannel();

    // Tell the user what the phone's own settings say about this channel: a muted / blocked channel
    // accepts the notification and shows nothing.
    let channelNote = '';
    try {
      const ch = await Notifications.getNotificationChannelAsync(CHANNEL_ID);
      if (!ch) channelNote = ' · channel missing';
      else channelNote = ` · channel importance=${ch.importance}`;
    } catch {
      /* optional */
    }

    const ids: string[] = [];
    for (const n of buildTransactionNotifications(txs, ctx)) {
      ids.push(
        await Notifications.scheduleNotificationAsync({
          content: {
            title: n.title,
            body: n.body, // Android shows the first line collapsed and every line when expanded
            data: n.transactionId ? { tag: 'new-tx', transactionId: n.transactionId } : { tag: 'new-tx' },
          },
          trigger: { seconds: 1, channelId: CHANNEL_ID } as any,
        })
      );
    }
    return { ok: true, detail: `handed ${ids.length} to Android${channelNote}` };
  } catch (e: any) {
    console.warn('Transaction notification failed:', e);
    return { ok: false, detail: `FAILED: ${e?.name ? e.name + ': ' : ''}${e?.message ?? String(e)}` };
  }
}
