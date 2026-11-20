import { AppRegistry, Platform } from 'react-native';
import { registerRootComponent } from 'expo';
// Must run before any screen renders: caps how far the phone's font size setting enlarges text
import './src/theme/fontScaling';
import App from './App';
import { LIVE_SMS_TASK, liveSmsTask } from './src/background/liveSmsTask';

// Background task the native SMS receiver starts for each incoming SMS (works with the app closed).
// Android only: react-native-web has no registerHeadlessTask, and calling it there stops the app from loading.
if (Platform.OS === 'android') {
  AppRegistry.registerHeadlessTask(LIVE_SMS_TASK, () => liveSmsTask);
}

registerRootComponent(App);
