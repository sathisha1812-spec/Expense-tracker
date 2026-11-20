import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { InvestmentView } from '../context/InvestmentContext';
import { nextSipDate } from './investMath';

const CHANNEL_ID = 'sip-reminders';
const TAG = 'sip-reminder';
/** Remind the day before the SIP date, at 9 AM */
const DAYS_BEFORE = 1;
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
    name: 'SIP reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

export async function requestSipReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    ensureHandler();
    await ensureChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Remove all SIP reminders scheduled by this app. */
export async function cancelSipReminders() {
  if (Platform.OS === 'web') return;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter(n => (n.content.data as any)?.tag === TAG)
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

/** One reminder per active SIP for its next date. */
export async function scheduleSipReminders(investments: InvestmentView[]) {
  if (Platform.OS === 'web') return;
  ensureHandler();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await ensureChannel();
  await cancelSipReminders();

  const now = new Date();
  for (const inv of investments) {
    const sip = inv.sip;
    if (!sip?.active || inv.closedAt) continue;
    let due = nextSipDate(sip.day, now);
    let at = new Date(due);
    at.setDate(at.getDate() - DAYS_BEFORE);
    at.setHours(REMIND_HOUR, 0, 0, 0);
    if (at.getTime() <= now.getTime()) {
      // Too late for this month's reminder → next month's
      due = new Date(due.getFullYear(), due.getMonth() + 1, due.getDate(), 9);
      at = new Date(due);
      at.setDate(at.getDate() - DAYS_BEFORE);
      at.setHours(REMIND_HOUR, 0, 0, 0);
    }
    const amount = '₹' + Math.round(sip.amount).toLocaleString('en-IN');
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `SIP tomorrow · ${amount}`,
        body: `${inv.name} on ${due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Keep the balance ready.`,
        data: { tag: TAG, investmentId: inv.id },
      },
      trigger: { date: at, channelId: CHANNEL_ID } as any,
    });
  }
}
