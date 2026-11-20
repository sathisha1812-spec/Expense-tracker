import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { LoanView } from '../context/LoanContext';

const CHANNEL_ID = 'emi-reminders';
const TAG = 'emi-reminder';
/** Remind this many days before the due date, at 9 AM */
const DAYS_BEFORE = 2;
const REMIND_HOUR = 9;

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
    name: 'EMI reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Ask for notification permission (Android 13+ needs it). */
export async function requestReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    ensureHandler();
    await ensureChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const res = await Notifications.requestPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

/** Remove all EMI reminders scheduled by this app. */
export async function cancelEmiReminders() {
  if (Platform.OS === 'web') return;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter(n => (n.content.data as any)?.tag === TAG)
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

/** Re-schedule one reminder per active loan for its next EMI. */
export async function scheduleEmiReminders(loans: LoanView[]) {
  if (Platform.OS === 'web') return;
  ensureHandler();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await ensureChannel();
  await cancelEmiReminders();

  const now = Date.now();
  for (const loan of loans) {
    if (!loan.nextDue || loan.status.closed) continue;
    const at = new Date(loan.nextDue);
    at.setDate(at.getDate() - DAYS_BEFORE);
    at.setHours(REMIND_HOUR, 0, 0, 0);
    if (at.getTime() <= now) continue; // already past the reminder time
    const amount = '₹' + loan.status.emi.toLocaleString('en-IN');
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${loan.name} EMI due in ${DAYS_BEFORE} days`,
        body: `${amount} to ${loan.lender} on ${loan.nextDue.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
        data: { tag: TAG, loanId: loan.id },
      },
      trigger: { date: at, channelId: CHANNEL_ID } as any,
    });
  }
}
