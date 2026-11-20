/**
 * Expo config plugin: live SMS alerts.
 *
 * Adds a native BroadcastReceiver for android.provider.Telephony.SMS_RECEIVED. For every incoming
 * SMS it starts a HeadlessJsTaskService, which runs the JS task "LiveSmsTask"
 * (src/background/liveSmsTask.ts) — also when the app is closed. The JS side parses the SMS,
 * saves bank / card transactions and posts a notification.
 *
 * Generated on every `npx expo prebuild`, so the native code survives regenerating ./android.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const RECEIVER = '.livesms.SmsReceiver';
const SERVICE = '.livesms.LiveSmsTaskService';

const receiverKt = pkg => `package ${pkg}.livesms

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Telephony
import android.util.Log
import androidx.core.app.NotificationCompat
import com.facebook.react.HeadlessJsTaskService

/**
 * Receives each incoming SMS and hands it to the JS task "LiveSmsTask" — but only SMS that
 * look like a bank / card alert. Personal messages, chats etc. are dropped here, so the app
 * isn't woken up for them. The JS parser does the real check (OTPs, offers… are ignored there).
 */
class SmsReceiver : BroadcastReceiver() {
  companion object {
    // Words that appear in bank / card / UPI alerts. Kept broad on purpose: a false match only
    // costs a short wake-up, a missed one loses a transaction (the next app-open scan still finds it).
    private val BANK_HINT = Regex(
      """(?i)\\b(?:debit(?:ed)?|credit(?:ed)?|spent|paid|sent|withdrawn|withdrawal|purchase|transfer(?:red)?|trf|txn|transaction|payment|refund(?:ed)?|received|deposited|charged|deducted|upi|neft|imps|rtgs|a/c|acct|account|card|avl\\.?\\s*bal)\\b"""
    )
    private val HAS_DIGIT = Regex("""\\d""")

    fun looksLikeBankAlert(body: String): Boolean =
      HAS_DIGIT.containsMatchIn(body) && BANK_HINT.containsMatchIn(body)

    private const val TAG = "LiveSms"
    private const val FALLBACK_CHANNEL = "new-transactions-fallback"
    private const val LOG_FILE = "livesms-receiver.log"
    private const val LOG_MAX_BYTES = 20000L

    /**
     * Plain-text trail of what Android handed to this receiver: counts and flags only, never message
     * text. Settings -> Diagnostics reads it, so a missing alert can be traced without a USB cable.
     */
    fun nativeLog(context: Context, line: String) {
      try {
        val f = java.io.File(context.filesDir, LOG_FILE)
        if (f.exists() && f.length() > LOG_MAX_BYTES) {
          val keep = f.readLines().takeLast(60)
          f.writeText(keep.joinToString(System.lineSeparator()) + System.lineSeparator())
        }
        val ts = java.text.SimpleDateFormat("dd-MM HH:mm:ss", java.util.Locale.US).format(java.util.Date())
        f.appendText(ts + "  " + line + System.lineSeparator())
      } catch (e: Throwable) {
        Log.w(TAG, "native log failed", e)
      }
    }

    /** Phone numbers show only their last 4 digits; bank headers such as JM-HDFCBK-S are kept as they are. */
    fun maskSender(s: String): String =
      if (s.length > 4 && s.count { it.isDigit() } >= s.length - 1) "******" + s.takeLast(4) else s

    /** Used when the JS task cannot be started (app asleep / restricted): the user is still told. */
    fun postFallbackNotification(context: Context, count: Int) {
      try {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          nm.createNotificationChannel(
            NotificationChannel(FALLBACK_CHANNEL, "New bank SMS", NotificationManager.IMPORTANCE_HIGH)
          )
        }
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pi = PendingIntent.getActivity(context, 0, launch, flags)
        val n = NotificationCompat.Builder(context, FALLBACK_CHANNEL)
          .setSmallIcon(context.applicationInfo.icon)
          .setContentTitle(if (count > 1) "$count new bank messages" else "New bank message")
          .setContentText("Tap to open the app and record the transaction")
          .setAutoCancel(true)
          .setContentIntent(pi)
          .setPriority(NotificationCompat.PRIORITY_HIGH)
          .build()
        nm.notify(System.currentTimeMillis().toInt(), n)
      } catch (e: Throwable) {
        Log.w(TAG, "Fallback notification failed", e)
      }
    }
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val parts = try { Telephony.Sms.Intents.getMessagesFromIntent(intent) } catch (e: Exception) { null }
    if (parts.isNullOrEmpty()) {
      nativeLog(context, "SMS_RECEIVED but no readable message parts")
      return
    }
    nativeLog(context, "SMS_RECEIVED " + parts.size + " part(s)")

    // A long SMS arrives in several parts: join them per sender
    val bySender = LinkedHashMap<String, StringBuilder>()
    val timeBySender = HashMap<String, Long>()
    for (p in parts) {
      if (p == null) continue
      val sender = p.originatingAddress ?: ""
      bySender.getOrPut(sender) { StringBuilder() }.append(p.messageBody ?: "")
      timeBySender[sender] = p.timestampMillis
    }

    val bodies = ArrayList<String>()
    val senders = ArrayList<String>()
    val timeList = ArrayList<Long>()
    for ((sender, body) in bySender) {
      val text = body.toString()
      val bank = looksLikeBankAlert(text)
      nativeLog(context, "  from " + maskSender(sender) + ": " + text.length + " chars, bank-like=" + bank)
      if (!bank) continue // not a bank alert: don't wake the app
      senders.add(sender)
      bodies.add(text)
      timeList.add(timeBySender[sender] ?: System.currentTimeMillis())
    }
    if (bodies.isEmpty()) {
      nativeLog(context, "  ignored: nothing here looks like a bank alert")
      return
    }
    val times = timeList.toLongArray()

    val service = Intent(context, LiveSmsTaskService::class.java)
    service.putStringArrayListExtra("senders", senders)
    service.putStringArrayListExtra("bodies", bodies)
    service.putExtra("times", times)
    try {
      Log.d(TAG, "Bank SMS received, starting LiveSmsTask (" + bodies.size + ")")
      context.startService(service)
      HeadlessJsTaskService.acquireWakeLockNow(context)
      nativeLog(context, "  background service start requested OK")
    } catch (e: Throwable) {
      // Android refused to start the background service (happens on Android 12+ while the app
      // sleeps). Tell the user anyway; the next app-open scan records the transaction.
      Log.w(TAG, "Could not start LiveSmsTask service", e)
      nativeLog(context, "  background service start FAILED: " + e.javaClass.simpleName + ": " + e.message)
      postFallbackNotification(context, bodies.size)
    }
  }
}
`;

const serviceKt = pkg => `package ${pkg}.livesms

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS task "LiveSmsTask" with the received SMS (works with the app closed). */
class LiveSmsTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val extras = intent?.extras ?: return null
    val bodies = extras.getStringArrayList("bodies") ?: return null
    SmsReceiver.nativeLog(this, "  task service running, handing " + bodies.size + " message(s) to JS")
    val senders = extras.getStringArrayList("senders") ?: arrayListOf()
    val times = extras.getLongArray("times") ?: LongArray(0)

    val list = Arguments.createArray()
    for (i in bodies.indices) {
      val m = Arguments.createMap()
      m.putString("body", bodies[i])
      m.putString("sender", senders.getOrNull(i) ?: "")
      m.putDouble("timestamp", (times.getOrNull(i) ?: System.currentTimeMillis()).toDouble())
      list.pushMap(m)
    }
    val data = Arguments.createMap()
    data.putArray("messages", list)
    // 30 s timeout; allowed while the app is in the foreground too
    return HeadlessJsTaskConfig("LiveSmsTask", data, 30000, true)
  }
}
`;

function withLiveSmsSources(config) {
  return withDangerousMod(config, [
    'android',
    async cfg => {
      const pkg = cfg.android?.package;
      if (!pkg) throw new Error('withLiveSms: expo.android.package is required');
      const dir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...pkg.split('.'),
        'livesms'
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'SmsReceiver.kt'), receiverKt(pkg));
      fs.writeFileSync(path.join(dir, 'LiveSmsTaskService.kt'), serviceKt(pkg));
      return cfg;
    },
  ]);
}

function withLiveSmsManifest(config) {
  return withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);

    const perms = (manifest.manifest['uses-permission'] = manifest.manifest['uses-permission'] || []);
    for (const name of ['android.permission.RECEIVE_SMS', 'android.permission.WAKE_LOCK', 'android.permission.POST_NOTIFICATIONS']) {
      if (!perms.some(p => p.$['android:name'] === name)) perms.push({ $: { 'android:name': name } });
    }

    app.receiver = (app.receiver || []).filter(r => r.$['android:name'] !== RECEIVER);
    app.receiver.push({
      $: {
        'android:name': RECEIVER,
        'android:exported': 'true',
        // Only the system (holder of BROADCAST_SMS) may send this broadcast
        'android:permission': 'android.permission.BROADCAST_SMS',
      },
      'intent-filter': [
        {
          $: { 'android:priority': '999' },
          action: [{ $: { 'android:name': 'android.provider.Telephony.SMS_RECEIVED' } }],
        },
      ],
    });

    app.service = (app.service || []).filter(s => s.$['android:name'] !== SERVICE);
    app.service.push({ $: { 'android:name': SERVICE, 'android:exported': 'false' } });
    return cfg;
  });
}

module.exports = function withLiveSms(config) {
  return withLiveSmsManifest(withLiveSmsSources(config));
};
