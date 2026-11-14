import { Platform, PermissionsAndroid, NativeModules } from 'react-native';

export interface DeviceSms {
  id: string;
  sender: string;
  body: string;
  timestamp: number;
}

/**
 * Request runtime SMS permissions on Android devices (READ_SMS & RECEIVE_SMS).
 */
export async function requestSmsPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }

  try {
    const granted = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.READ_SMS,
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
    ]);

    const isReadGranted =
      granted[PermissionsAndroid.PERMISSIONS.READ_SMS] === PermissionsAndroid.RESULTS.GRANTED;
    const isReceiveGranted =
      granted[PermissionsAndroid.PERMISSIONS.RECEIVE_SMS] === PermissionsAndroid.RESULTS.GRANTED;

    return isReadGranted && isReceiveGranted;
  } catch (err) {
    console.warn('SMS permission request error:', err);
    return false;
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

/**
 * Fetch real SMS messages from physical Android device's SMS inbox.
 */
export async function getDeviceInboxSms(maxCount: number = 200): Promise<DeviceSms[]> {
  if (Platform.OS !== 'android') {
    console.log('Device SMS reading is only supported on Android devices.');
    return [];
  }

  // Ensure permissions are granted
  let permitted = await hasSmsPermission();
  if (!permitted) {
    permitted = await requestSmsPermissions();
    if (!permitted) {
      throw new Error('SMS permissions were not granted. Please allow SMS permissions in device Settings to scan your inbox.');
    }
  }

  const Sms = NativeModules.Sms;
  if (!Sms || typeof Sms.list !== 'function') {
    console.warn('Native SMS module (react-native-get-sms-android) is not available in this environment.');
    return [];
  }

  const filter = {
    box: 'inbox',
    maxCount,
    indexFrom: 0,
  };

  return new Promise((resolve, reject) => {
    Sms.list(
      JSON.stringify(filter),
      (fail: string) => {
        console.error('Failed to read device SMS:', fail);
        reject(new Error(fail || 'Failed to read SMS inbox from device.'));
      },
      (count: number, smsList: string) => {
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
