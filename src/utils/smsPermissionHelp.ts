import { Alert, Platform } from 'react-native';
import { openAppSettings, SmsPermissionError } from './smsReader';

/**
 * Explain why SMS access is missing and offer the fix.
 *
 * Android 13+ marks SMS as a "restricted setting" for apps installed from an APK file
 * (browser, Drive, WhatsApp, file manager — anything but an app store). No permission dialog
 * appears and the SMS toggle is greyed out until the user allows restricted settings for the app.
 * OnePlus / OxygenOS, Samsung and Pixel all do this.
 */
export function showSmsPermissionHelp(err: unknown): boolean {
  if (!(err instanceof SmsPermissionError)) return false;

  if (err.status === 'denied') {
    Alert.alert(
      'SMS permission needed',
      'Allow SMS access so the app can read your bank alerts. Tap Scan again and choose Allow.'
    );
    return true;
  }

  const restricted = Platform.OS === 'android' && Number(Platform.Version) >= 33;

  Alert.alert(
    'Turn on SMS access',
    restricted
      ? 'Android blocks SMS for apps installed from an APK file until you allow it:\n\n' +
          '1. Tap "Open settings" below → Permissions → SMS, and tap "Allow". ' +
          'A "Restricted setting" message appears — tap OK. (This step unlocks the next one.)\n\n' +
          '2. Go back to the App info page, tap ⋮ (top-right) → "Allow restricted settings", ' +
          'and confirm with your PIN or fingerprint.\n\n' +
          '3. Open Permissions → SMS again and choose "Allow".\n\n' +
          '4. Come back here — the scan starts automatically.\n\n' +
          'No ⋮ option? Uninstall the app, reinstall the APK, and try again from step 1.'
      : 'Tap "Open settings" below → Permissions → SMS → Allow, then come back and tap Scan.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open settings', onPress: openAppSettings },
    ]
  );
  return true;
}
