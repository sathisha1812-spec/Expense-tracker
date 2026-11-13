# Production Android Native SMS Receiver Setup

To capture real-time incoming SMS alerts from banks and credit cards on physical Android devices, you must link our JavaScript `smsParser.ts` engine to a native Android `BroadcastReceiver`. 

Follow this guide to configure this in a bare React Native project or an Expo project using a **Custom Development Build (Prebuild)**.

---

## Step 1: Android Manifest Permissions & Receiver Registration

Open `android/app/src/main/AndroidManifest.xml` and add the following lines.

### 1. Declare Permissions
Add these permissions inside the `<manifest>` tag, above the `<application>` tag:

```xml
<!-- Permission to intercept incoming SMS alerts -->
<uses-permission android:name="android.permission.RECEIVE_SMS" />
<!-- Permission to read existing SMS in the inbox (optional, for historical imports) -->
<uses-permission android:name="android.permission.READ_SMS" />
<!-- Permission to start background listening after the device reboots -->
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
```

### 2. Register the Broadcast Receiver
Add the `<receiver>` block inside the `<application>` tag (sibling to the `.MainActivity` `<activity>` block):

```xml
<application ...>
    
    <!-- Real-time SMS interceptor receiver -->
    <receiver
        android:name=".SmsReceiver"
        android:enabled="true"
        android:exported="true"
        android:permission="android.permission.BROADCAST_SMS">
        <intent-filter android:priority="999">
            <action android:name="android.provider.Telephony.SMS_RECEIVED" />
        </intent-filter>
    </receiver>

</application>
```

---

## Step 2: Implement the Kotlin BroadcastReceiver

Create a new file named `SmsReceiver.kt` in your native source folder:
`android/app/src/main/java/com/expensetraker/sms/SmsReceiver.kt` (adjust the package name to match your `app.json` package).

```kotlin
package com.expensetraker.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.telephony.SmsMessage
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == "android.provider.Telephony.SMS_RECEIVED") {
            val bundle = intent.extras
            if (bundle != null) {
                try {
                    val pdus = bundle.get("pdus") as Array<*>
                    val msgs = arrayOfNulls<SmsMessage>(pdus.size)
                    
                    for (i in msgs.indices) {
                        msgs[i] = SmsMessage.createFromPdu(pdus[i] as ByteArray, bundle.getString("format"))
                        val sender = msgs[i]?.originatingAddress ?: "Unknown"
                        val body = msgs[i]?.messageBody ?: ""
                        val timestamp = msgs[i]?.timestampMillis ?: System.currentTimeMillis()
                        
                        Log.d("SmsReceiver", "SMS received from $sender: $body")
                        
                        // Send the SMS payload to React Native thread
                        sendEventToReactNative(context, sender, body, timestamp)
                    }
                } catch (e: Exception) {
                    Log.e("SmsReceiver", "Error parsing incoming SMS: " + e.message)
                }
            }
        }
    }

    private fun sendEventToReactNative(context: Context, sender: String, body: String, timestamp: Long) {
        val reactContext = (context.applicationContext as MainApplication)
            .reactNativeHost
            .reactInstanceManager
            .currentReactContext

        if (reactContext != null && reactContext.hasActiveCatalystInstance()) {
            val params: WritableMap = Arguments.createMap().apply {
                putString("sender", sender)
                putString("body", body)
                putDouble("timestamp", timestamp.toDouble())
            }
            
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("onSMSReceived", params)
        } else {
            Log.w("SmsReceiver", "React Context not active. Triggering background headless service...")
            // OPTIONAL: Dispatch to a HeadlessJS Service for background processing
            val serviceIntent = Intent(context, SmsBackgroundService::class.java).apply {
                putExtra("sender", sender)
                putExtra("body", body)
                putExtra("timestamp", timestamp)
            }
            context.startService(serviceIntent)
        }
    }
}
```

---

## Step 3: Listen to Native Events in React Native (App.tsx)

Now, wire up the foreground receiver listener in your main React Native files (such as `App.tsx` or `src/context/ExpenseContext.tsx`):

```typescript
import { useEffect } from 'react';
import { NativeEventEmitter, DeviceEventEmitter, Platform } from 'react-native';
import { useExpenses } from './src/context/ExpenseContext';

export const useAndroidSmsListener = () => {
  const { processSmsReceived } = useExpenses();

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    // Listen to events broadcasted by our native Kotlin receiver
    const subscription = DeviceEventEmitter.addListener(
      'onSMSReceived',
      async (event: { sender: string; body: string; timestamp: number }) => {
        console.log('Foreground SMS Intercepted:', event);
        try {
          const newTx = await processSmsReceived(event.body, event.sender);
          if (newTx) {
            console.log('Successfully captured transaction from real SMS:', newTx);
            // Optionally dispatch a local Push Notification here to notify the user
          }
        } catch (err) {
          console.error('Error processing incoming native SMS event:', err);
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [processSmsReceived]);
};
```

---

## Step 4: Background HeadlessJS Service (When App is Closed)

To process transactions when the application is entirely closed, register a HeadlessJS Task:

### 1. Register headless service in `android/app/src/main/AndroidManifest.xml`
```xml
<service android:name=".SmsBackgroundService" android:enabled="true" />
```

### 2. Create `SmsBackgroundService.kt`
```kotlin
package com.expensetraker.sms

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class SmsBackgroundService : HeadlessJsTaskService() {
    override fun getTaskConfig(intent: Intent): HeadlessJsTaskConfig? {
        val extras = intent.extras
        return if (extras != null) {
            val bundle = Arguments.fromBundle(extras)
            HeadlessJsTaskConfig(
                "SmsBackgroundProcessor", // JS Task Key
                bundle,
                5000, // Timeout in ms
                true  // Allowed in foreground
            )
        } else {
            null
        }
    }
}
```

### 3. Define the Headless JS Task in React Native (`index.js`)
At the very top of your root entry file (e.g. `index.js` or `App.tsx` before registering the component):

```typescript
import { AppRegistry } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseSMS } from './src/utils/smsParser';

// Background tasks run in an isolated JS thread without UI
const SmsBackgroundProcessor = async (taskData: { sender: string; body: string; timestamp: number }) => {
  console.log('Headless SMS Processor Intercepted Background Alert:', taskData);
  
  const parsed = parseSMS(taskData.body, taskData.sender);
  if (!parsed) return;

  try {
    const STORAGE_KEY = '@smart_expense_tracker:transactions';
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    const list = saved ? JSON.parse(saved) : [];

    const newTx = {
      id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      amount: parsed.amount,
      currency: parsed.currency || 'USD',
      merchant: parsed.merchant,
      category: parsed.category,
      type: parsed.type,
      date: new Date(taskData.timestamp).toISOString(),
      smsBody: taskData.body,
      account: parsed.account,
      isManual: false
    };

    const updated = [newTx, ...list];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    console.log('Background SMS Task successfully appended transaction!');
  } catch (err) {
    console.error('Failed to append background transaction:', err);
  }
};

// Register the Headless Task Key defined in Java/Kotlin
AppRegistry.registerHeadlessTask('SmsBackgroundProcessor', () => SmsBackgroundProcessor);
```

---

## Step 5: Ask for SMS Runtime Permissions

Starting from Android 6.0 (API 23), declaring `<uses-permission>` in `AndroidManifest.xml` is not sufficient; the user must grant permissions at runtime. Call this function in your App onboarding or Dashboard launch:

```typescript
import { PermissionsAndroid } from 'react-native';

export async function requestSmsPermissions() {
  if (Platform.OS !== 'android') return false;

  try {
    const granted = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
      PermissionsAndroid.PERMISSIONS.READ_SMS,
    ]);

    const isReceiveGranted = granted[PermissionsAndroid.PERMISSIONS.RECEIVE_SMS] === PermissionsAndroid.RESULTS.GRANTED;
    const isReadGranted = granted[PermissionsAndroid.PERMISSIONS.READ_SMS] === PermissionsAndroid.RESULTS.GRANTED;

    return isReceiveGranted && isReadGranted;
  } catch (err) {
    console.warn('SMS permission request failed:', err);
    return false;
  }
}
```
