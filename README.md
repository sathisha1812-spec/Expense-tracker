# Smart Expense Tracker

An Android expense tracker built with Expo / React Native. It reads bank and card SMS alerts from the phone's inbox, turns them into transactions, and keeps everything on the device. Nothing is sent to a server.

## Features

- **SMS import**: scans the inbox for bank, card, UPI and wallet alerts. The first scan reads everything; after that, only new messages are read, on app open and when the app comes back to the foreground. Offers, cashback promos, OTPs, bill reminders and failed payments are skipped.
- **Ledger**: transactions grouped by day. It opens on the current month and has a single filter sheet for period, type, category and account. You can search, add transactions by hand, recategorise and delete.
- **Merchant memory**: when you rename a merchant or change its category, the app remembers it for future SMS. It can optionally apply the change to past transactions too.
- **Dashboard**: monthly spend with a calendar month picker, a budget bar, accounts and cards, recent transactions and a category split.
- **Category and trend views**: a donut chart per category, and a monthly spending trend.
- **Loan Tracker** (optional, off by default): loans, months left, principal outstanding, interest split, a payment timeline, prepayments, EMI reminders and auto-matching of EMI debit SMS.
- **App lock**: unlock with fingerprint, face, PIN or pattern using the phone's own screen lock.
- **Light and dark themes**: follows the phone's setting by default.

## Project structure

```
App.tsx                  App shell, navigation, tab bar, providers
plugins/                 Expo config plugins (Android DayNight theme, camera-cutout layout)
src/
  context/               ExpenseContext (transactions, accounts, SMS scan), LoanContext,
                         LoanSmsBridge (EMI ↔ SMS matching), ProfileContext
  security/              AppLockContext (biometric / device-credential lock)
  screens/               Dashboard, Transactions (Ledger), TransactionDetails, AccountLedger,
                         CategoryView, TrendView, Settings, LockScreen
  screens/loans/         Loans list, loan details, payments, add/edit loan, record-payment sheet
  theme/                 Palettes, ThemeContext, shared components, gradient, month picker
  utils/                 smsReader (inbox access), smsParser, merchantRules, loanMath,
                         emiReminders, confirm
  types/                 Shared TypeScript types
```

## Requirements

- Node.js 18 or newer
- JDK 17 and the Android SDK (for local APK builds)
- An Android phone. Reading the SMS inbox needs a native build, so **it does not work in Expo Go**.

## Build an APK locally

```powershell
npm install
npx expo prebuild --platform android      # generates ./android (not committed)
cd android
.\gradlew assembleRelease
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`.

Rerun `npx expo prebuild --platform android` after changing `app.json`, the icons or the plugins, or after adding a native package.

## Type check

```bash
npx tsc --noEmit
```

## Permissions

| Permission | Why |
|---|---|
| `READ_SMS`, `RECEIVE_SMS` | Read bank alerts from the inbox |
| `USE_BIOMETRIC` | App lock |
| `POST_NOTIFICATIONS` | EMI reminders (only requested when you turn them on) |

All data is stored on the device with AsyncStorage. **Settings → Clear all data** removes transactions, accounts, categories and merchant rules.
