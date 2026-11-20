import { Alert, Platform } from 'react-native';

/**
 * Cross-platform yes/no dialog. Resolves true for the confirm button, false for
 * cancel or for dismissing the dialog (back button / tapping outside on Android).
 *
 * Use this instead of the browser-only global `confirm()`, which does not exist
 * in React Native on Android/iOS and throws a ReferenceError.
 */
export function confirmAsync(
  title: string,
  message: string,
  confirmText: string = 'OK',
  cancelText: string = 'Cancel',
  destructive: boolean = false
): Promise<boolean> {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line no-alert
    return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`));
  }

  return new Promise(resolve => {
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    Alert.alert(
      title,
      message,
      [
        { text: cancelText, style: 'cancel', onPress: () => done(false) },
        { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => done(true) },
      ],
      { cancelable: true, onDismiss: () => done(false) }
    );
  });
}
