import { Platform, PermissionsAndroid, NativeModules, Linking } from 'react-native';

export interface DeviceSms {
  id: string;
  sender: string;
  body: string;
  timestamp: number;
}

export type SmsPermissionStatus = 'granted' | 'denied' | 'blocked' | 'unavailable';

/**
 * Ask for READ_SMS (the only permission the inbox scan needs).
 * - 'granted'  → OK
 * - 'denied'   → user tapped Deny; asking again will show the dialog again
 * - 'blocked'  → Android won't show the dialog any more ("Don't ask again", or the
 *                 permission is restricted for side-loaded apps on Android 13+).
 *                 The user must allow it from the app's settings page.
 */
export async function requestSmsPermission(): Promise<SmsPermissionStatus> {
  if (Platform.OS !== 'android') return 'unavailable';
  try {
    if (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS)) {
      // Older installs only had READ_SMS; live alerts also need RECEIVE_SMS
      await requestReceiveSmsPermission();
      return 'granted';
    }
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
      title: 'Allow SMS access',
      message:
        'Smart Expense Tracker reads bank and card SMS alerts on this phone to record your transactions. ' +
        'Messages never leave your phone.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      await requestReceiveSmsPermission();
      return 'granted';
    }
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
    return 'denied';
  } catch (err) {
    console.warn('SMS permission request error:', err);
    return 'blocked';
  }
}

/**
 * RECEIVE_SMS lets Android hand each new SMS to the app as it arrives (live alerts, also with the
 * app closed). It is a separate runtime permission from READ_SMS: since Android 8 granting one
 * does not grant the other, but once READ_SMS is allowed this request is approved without a dialog.
 */
export async function requestReceiveSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    if (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS)) return true;
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

/** True if new SMS will reach the app as they arrive. */
export async function hasReceiveSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
  } catch {
    return false;
  }
}

/** Open this app's page in Android Settings (Permissions / "Allow restricted settings" menu). */
export function openAppSettings() {
  Linking.openSettings().catch(() => {});
}

/** Error thrown by the scan when SMS access is missing, so the UI can offer the right fix. */
export class SmsPermissionError extends Error {
  status: SmsPermissionStatus;
  constructor(status: SmsPermissionStatus) {
    super(
      status === 'blocked'
        ? 'SMS access is turned off for this app. Open the app settings and allow SMS.'
        : 'SMS permission was not granted.'
    );
    this.name = 'SmsPermissionError';
    this.status = status;
  }
}

/**
 * Check if SMS read permission is currently granted.
 */
export async function hasSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }

  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
  } catch {
    return false;
  }
}

const PAGE_SIZE = 500;

/**
 * Fetch SMS from the device inbox (newest first), reading in pages so large inboxes
 * don't produce one huge JSON payload across the native bridge.
 *
 * @param minDate Only messages received at/after this time (epoch ms). Omit = every SMS on the phone.
 */
export async function getAllDeviceInboxSms(minDate?: number): Promise<DeviceSms[]> {
  if (Platform.OS !== 'android') {
    console.log('Device SMS reading is only supported on Android devices.');
    return [];
  }

  // Ensure permission is granted (checked once, not per page)
  const status = await requestSmsPermission();
  if (status !== 'granted') {
    throw new SmsPermissionError(status);
  }

  const all: DeviceSms[] = [];
  let indexFrom = 0;
  while (true) {
    const page = await listInboxPage(PAGE_SIZE, indexFrom, minDate);
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
    indexFrom += PAGE_SIZE;
  }
  return all;
}

/** Read one page of the inbox via react-native-get-sms-android. */
function listInboxPage(maxCount: number, indexFrom: number, minDate?: number): Promise<DeviceSms[]> {
  const Sms = NativeModules.Sms;
  if (!Sms || typeof Sms.list !== 'function') {
    console.warn('Native SMS module (react-native-get-sms-android) is not available in this environment.');
    return Promise.resolve([]);
  }

  const filter: Record<string, unknown> = { box: 'inbox', maxCount, indexFrom };
  // Only app-open scans pass a date; full scans read every SMS
  if (minDate !== undefined && minDate > 0) filter.minDate = minDate;

  return new Promise((resolve, reject) => {
    Sms.list(
      JSON.stringify(filter),
      (fail: string) => {
        console.error('Failed to read device SMS:', fail);
        reject(new Error(fail || 'Failed to read SMS inbox from device.'));
      },
      (_count: number, smsList: string) => {
        try {
          const rawItems = JSON.parse(smsList || '[]');
          const formatted: DeviceSms[] = rawItems.map((item: any) => ({
            id: String(item._id || item.id || `sms-${item.date}-${Math.random()}`),
            sender: String(item.address || 'Unknown'),
            body: String(item.body || ''),
            timestamp: typeof item.date === 'number' ? item.date : parseInt(item.date, 10) || Date.now(),
          }));
          resolve(formatted);
        } catch (err: any) {
          console.error('Error parsing device SMS list JSON:', err);
          reject(err);
        }
      }
    );
  });
}
