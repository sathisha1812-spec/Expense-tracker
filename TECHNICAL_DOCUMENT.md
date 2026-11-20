# Expense Tracker — Technical Document

This document describes the whole project. Part 1 is an architecture overview. Part 2 is a reference with one entry per source file (88 files), grouped by folder.

---

# Part 1 — Architecture overview

## What the app is
An Android-first React Native (Expo) app that reads bank SMS messages from the phone, turns them into transactions, and shows spending, accounts, loans and investments. Data lives on the device; there is no server.

## Tech stack
- React Native + Expo, written in TypeScript. Config plugins in `plugins/` add native Android code.
- No navigation library: `App.tsx` keeps one "active tab" state and draws the matching screen, with a floating bottom tab bar.
- State is held in React context providers (`src/context`, `src/security`, `src/theme`).
- Storage: AsyncStorage through `src/security/secureStorage.ts` (plain text now; it only decrypts values saved by older encrypted versions). Backups are separate and password-encrypted.

## Layers
1. **Entry and shell** — `index.ts` registers the app and the background SMS task. `App.tsx` stacks the providers, shows the lock screen, handles navigation, the Android Back button and notification taps.
2. **Context (data)** — `ExpenseContext` (transactions, accounts, categories, budget, merchant rules, SMS scans), `LoanContext`, `InvestmentContext`, `ProfileContext`, `SpendSummaryBridge`, and two SMS bridges that feed loan and investment payments from incoming transactions.
3. **Screens** — Dashboard (Home), Transactions (Ledger), Wealth (investments and loans), Settings, plus detail pages: account ledger, transaction details, trend view, category view, loan and investment pages.
4. **Utils (logic)** — SMS parsing and import, account balance maths, loan and investment maths, reports and exports, notifications, backup, price services.
5. **Theme** — palette, shared components, category colours and icons.
6. **Native / background** — `plugins/withLiveSms.js` generates a Kotlin SMS receiver and headless service so a new bank SMS is handled even when the app is closed. The JS side is `src/background/liveSmsTask.ts`.

## Main data flows
**SMS to transaction.** A message arrives (live receiver) or is read from the inbox (scan on app open or resume). `smsImport.importSmsMessages` runs it through `smsParser.parseSMS`, drops duplicates (same id, text, bank reference, or same amount/merchant/day), links the account by last digits, applies the user's merchant rules, and returns the new transactions. The same function serves the live task and the inbox scan, so both behave alike.

**Not a transaction.** OTPs, offers, bill reminders, failed payments, and operator recharge receipts (for example "recharge of Rs 300 … is successful") are rejected by the parser. A one-time cleanup at startup also removes such messages saved by older versions.

**Account balances.** A bank or cash account balance is its opening balance plus credits minus debits dated after `balanceAsOf`. A credit card tracks outstanding and available limit instead. Calculated in `utils/accounts.ts`.

**Counted versus not counted.** A transaction flagged `excluded` stays in the ledger and still moves account balances, but is left out of spend and income totals, charts and budgets.

## Accounts, cash and transfers
- Account types: `bank`, `credit_card`, `cash`. A cash account has no bank or card number; its balance moves only with transactions linked to it. Cash is included in Home "liquid cash" and in Wealth.
- **Transfer** (`transfer: true`, `excluded: true`, shared `transferId`): money moved between your own accounts. `addTransfer` creates two linked transactions (a debit on the source, a credit on the destination, category "Transfer"). Deleting one side deletes both.
- **ATM withdrawal:** an SMS recognised by `isAtmWithdrawal` becomes a transfer (category "Cash Withdrawal"). If a cash account exists, a matching credit is added to the first cash account. ATM fee SMS stay normal expenses.

## Background and notifications
Live alerts, new-transaction notifications, nightly spend summaries, EMI and SIP reminders. Tapping a notification opens the transaction details or the trend page.

## Security
Optional app lock (PIN or biometrics) gates the whole app: nothing is mounted until the first unlock. Backups are encrypted with a password. App data in storage is not encrypted.

## Known gaps and notes
- `explainRejection` in `smsParser.ts` is unused now that the SMS tester page was removed.
- ATM credits go only to the first cash account.
- Transactions imported before the cash and transfer feature are not converted automatically.

---

# Part 2 — File reference

Each entry below is the description of one source file.

## Contents

- **Project root**
  - [.gitignore](#-gitignore)
  - [app.json](#app-json)
  - [App.tsx](#app-tsx)
  - [eas.json](#eas-json)
  - [index.ts](#index-ts)
  - [package.json](#package-json)
  - [README.md](#readme-md)
  - [tsconfig.json](#tsconfig-json)

- **plugins/**
  - [plugins/withDayNightTheme.js](#plugins-withdaynighttheme-js)
  - [plugins/withDisplayCutout.js](#plugins-withdisplaycutout-js)
  - [plugins/withLiveSms.js](#plugins-withlivesms-js)

- **src/background/**
  - [src/background/liveSmsTask.ts](#src-background-livesmstask-ts)

- **src/context/**
  - [src/context/ExpenseContext.tsx](#src-context-expensecontext-tsx)
  - [src/context/InvestmentContext.tsx](#src-context-investmentcontext-tsx)
  - [src/context/InvestmentSmsBridge.tsx](#src-context-investmentsmsbridge-tsx)
  - [src/context/LoanContext.tsx](#src-context-loancontext-tsx)
  - [src/context/LoanSmsBridge.tsx](#src-context-loansmsbridge-tsx)
  - [src/context/ProfileContext.tsx](#src-context-profilecontext-tsx)
  - [src/context/SpendSummaryBridge.tsx](#src-context-spendsummarybridge-tsx)

- **src/screens/**
  - [src/screens/AccountLedgerScreen.tsx](#src-screens-accountledgerscreen-tsx)
  - [src/screens/BackupSection.tsx](#src-screens-backupsection-tsx)
  - [src/screens/CategoryViewScreen.tsx](#src-screens-categoryviewscreen-tsx)
  - [src/screens/DashboardScreen.tsx](#src-screens-dashboardscreen-tsx)
  - [src/screens/DiagnosticsSection.tsx](#src-screens-diagnosticssection-tsx)
  - [src/screens/ExportButton.tsx](#src-screens-exportbutton-tsx)
  - [src/screens/LockScreen.tsx](#src-screens-lockscreen-tsx)
  - [src/screens/SettingsScreen.tsx](#src-screens-settingsscreen-tsx)
  - [src/screens/TransactionDetailsScreen.tsx](#src-screens-transactiondetailsscreen-tsx)
  - [src/screens/TransactionsScreen.tsx](#src-screens-transactionsscreen-tsx)
  - [src/screens/TrendViewScreen.tsx](#src-screens-trendviewscreen-tsx)
  - [src/screens/WealthScreen.tsx](#src-screens-wealthscreen-tsx)

- **src/screens/investments/**
  - [src/screens/investments/AddInvestmentScreen.tsx](#src-screens-investments-addinvestmentscreen-tsx)
  - [src/screens/investments/InvestmentDetailsScreen.tsx](#src-screens-investments-investmentdetailsscreen-tsx)
  - [src/screens/investments/InvestmentsPanel.tsx](#src-screens-investments-investmentspanel-tsx)
  - [src/screens/investments/InvestmentTxnsScreen.tsx](#src-screens-investments-investmenttxnsscreen-tsx)
  - [src/screens/investments/investUi.tsx](#src-screens-investments-investui-tsx)
  - [src/screens/investments/PortfolioHomeCard.tsx](#src-screens-investments-portfoliohomecard-tsx)
  - [src/screens/investments/RecordInvestTxnSheet.tsx](#src-screens-investments-recordinvesttxnsheet-tsx)

- **src/screens/loans/**
  - [src/screens/loans/AddLoanScreen.tsx](#src-screens-loans-addloanscreen-tsx)
  - [src/screens/loans/LoanDetailsScreen.tsx](#src-screens-loans-loandetailsscreen-tsx)
  - [src/screens/loans/loanIcons.ts](#src-screens-loans-loanicons-ts)
  - [src/screens/loans/LoanPaymentsScreen.tsx](#src-screens-loans-loanpaymentsscreen-tsx)
  - [src/screens/loans/LoansScreen.tsx](#src-screens-loans-loansscreen-tsx)
  - [src/screens/loans/RecordPaymentSheet.tsx](#src-screens-loans-recordpaymentsheet-tsx)
  - [src/screens/loans/UpcomingEmisCard.tsx](#src-screens-loans-upcomingemiscard-tsx)

- **src/security/**
  - [src/security/AppLockContext.tsx](#src-security-applockcontext-tsx)
  - [src/security/secureStorage.ts](#src-security-securestorage-ts)

- **src/theme/**
  - [src/theme/BankPicker.tsx](#src-theme-bankpicker-tsx)
  - [src/theme/categories.ts](#src-theme-categories-ts)
  - [src/theme/CategoryDonut.tsx](#src-theme-categorydonut-tsx)
  - [src/theme/components.tsx](#src-theme-components-tsx)
  - [src/theme/fontScaling.ts](#src-theme-fontscaling-ts)
  - [src/theme/GradientView.tsx](#src-theme-gradientview-tsx)
  - [src/theme/MonthPickerModal.tsx](#src-theme-monthpickermodal-tsx)
  - [src/theme/NameModal.tsx](#src-theme-namemodal-tsx)
  - [src/theme/palette.ts](#src-theme-palette-ts)
  - [src/theme/SectionCard.tsx](#src-theme-sectioncard-tsx)
  - [src/theme/ThemeContext.tsx](#src-theme-themecontext-tsx)

- **src/types/**
  - [src/types/index.ts](#src-types-index-ts)

- **src/utils/**
  - [src/utils/accounts.ts](#src-utils-accounts-ts)
  - [src/utils/backup.ts](#src-utils-backup-ts)
  - [src/utils/bytes.ts](#src-utils-bytes-ts)
  - [src/utils/confirm.ts](#src-utils-confirm-ts)
  - [src/utils/debugLog.ts](#src-utils-debuglog-ts)
  - [src/utils/diagnostics.ts](#src-utils-diagnostics-ts)
  - [src/utils/emiReminders.ts](#src-utils-emireminders-ts)
  - [src/utils/format.ts](#src-utils-format-ts)
  - [src/utils/goldService.ts](#src-utils-goldservice-ts)
  - [src/utils/investMath.ts](#src-utils-investmath-ts)
  - [src/utils/loanMath.ts](#src-utils-loanmath-ts)
  - [src/utils/merchantRules.ts](#src-utils-merchantrules-ts)
  - [src/utils/navService.ts](#src-utils-navservice-ts)
  - [src/utils/notificationText.ts](#src-utils-notificationtext-ts)
  - [src/utils/reports.ts](#src-utils-reports-ts)
  - [src/utils/senderFilter.ts](#src-utils-senderfilter-ts)
  - [src/utils/sipReminders.ts](#src-utils-sipreminders-ts)
  - [src/utils/smsImport.ts](#src-utils-smsimport-ts)
  - [src/utils/smsParser.ts](#src-utils-smsparser-ts)
  - [src/utils/smsPermissionHelp.ts](#src-utils-smspermissionhelp-ts)
  - [src/utils/smsReader.ts](#src-utils-smsreader-ts)
  - [src/utils/spendSummary.ts](#src-utils-spendsummary-ts)
  - [src/utils/spendSummaryCore.ts](#src-utils-spendsummarycore-ts)
  - [src/utils/stockService.ts](#src-utils-stockservice-ts)
  - [src/utils/storageKeys.ts](#src-utils-storagekeys-ts)
  - [src/utils/trendPeriods.ts](#src-utils-trendperiods-ts)
  - [src/utils/txNotifications.ts](#src-utils-txnotifications-ts)
  - [src/utils/useOpenSections.ts](#src-utils-useopensections-ts)
  - [src/utils/xlsx.ts](#src-utils-xlsx-ts)


---

## Project root

<a id="-gitignore"></a>
### .gitignore

**PURPOSE**
Tells git which files and folders not to track in the repository.

**KEY PARTS**
- node_modules/, .expo/, dist/, web-build/, npm-debug.*: installed packages, Expo caches and build output.
- *.jks, *.p8, *.p12, *.key, *.mobileprovision: signing keys and certificates (secrets).
- *.orig.*: leftover merge/backup files.
- /android and /ios: native projects generated by "npx expo prebuild"; they are rebuilt from app.json and the plugins, so they are not committed.
- *.apk, *.aab, *.log: local build artifacts and logs.

**HOW IT CONNECTS**
The comment in the file points to "npx expo prebuild --platform android", which recreates /android (including the code the plugins in plugins/ inject).

**NOTES**
Because /android is ignored, native changes must live in config plugins (plugins/*.js), not in the generated folder.

<a id="app-json"></a>
### app.json

**PURPOSE**
Expo app configuration: name, identity, icons, permissions and which config plugins run at prebuild.

**KEY PARTS**
- name "Smart Expense Tracker", slug "expense-tracker-sms", version 1.0.0, portrait only, userInterfaceStyle "automatic" (follows system light/dark).
- splash: ./assets/splash.png on #4F46E5. icon and adaptive icon (background #5B3FE6).
- android: package "com.expensetraker.sms" (spelling as in the file); permissions RECEIVE_SMS, READ_SMS, POST_NOTIFICATIONS, WAKE_LOCK; allowBackup false (blocks Android cloud backup of app data).
- androidStatusBar: translucent, light-content.
- ios: supportsTablet true. web: favicon.
- extra.eas.projectId: links the project to EAS.
- plugins: expo-local-authentication (Face ID text), local plugins ./plugins/withDayNightTheme, ./plugins/withDisplayCutout, ./plugins/withLiveSms, expo-notifications (icon ./assets/notification-icon.png, color #4F46E5) and expo-secure-store.

**HOW IT CONNECTS**
Read by Expo during "expo prebuild" and the build. The three local plugins generate Android theme/manifest/native SMS receiver code. withLiveSms reads android.package from here and throws if it is missing.

**NOTES**
Changing this file requires re-running prebuild to regenerate /android.

<a id="app-tsx"></a>
### App.tsx

**PURPOSE**
Root component of the app. It stacks all the context providers, shows the lock screen when needed, and runs a hand-made navigation system (no navigation library): one "activeTab" state decides which screen is drawn, with a floating bottom tab bar.

**KEY PARTS**
- Tab type and ALL_TABS: the screens (Dashboard, Transactions, Wealth, Settings plus sub-pages AccountLedger, TrendView, TransactionDetails, CategoryView, LoanDetails, LoanPayments, AddLoan, InvestmentDetails, InvestmentTxns, AddInvestment). Visible tabs are Home, Ledger, Wealth (only if loans or investments are enabled) and Settings.
- NO_TAB_BAR: detail/form pages that hide the tab bar. PARENT_TAB: which tab stays highlighted while a sub-page is open.
- App(): wraps everything in SafeAreaProvider > ThemeProvider > AppLockProvider > ProfileProvider > ExpenseProvider > SpendSummaryProvider > LoanProvider > InvestmentProvider, with LoanSmsBridge, InvestmentSmsBridge and LockGate inside. Listens for RESTORE_DONE_EVENT (from utils/backup) and bumps a key on ProfileProvider so data providers remount and reload after a backup restore.
- LockGate: keeps the app mounted underneath but overlays LockScreen while locked. Nothing is mounted until the first unlock, so no data shows before unlocking. Hides the app from accessibility while locked and sets the status bar style.
- AppShell: holds navigation state (selected account, transaction, loan, investment, ledger filters, category view state, back-targets). handleNavigate(tab, params) switches screens and stores params. backActions defines what Back does on each sub-page. Also handles the Android hardware Back button (sub-page -> parent, other tab -> Home, Home -> exit; does nothing special while locked).
- Notification taps: uses Notifications.useLastNotificationResponse. A "spend-summary" tagged notification opens the Trend page; a "new-tx" notification opens that transaction's details (or the ledger if it no longer exists).
- Feature switches: if loans/investments are turned off while their page is open, it returns to Dashboard.
- renderScreen(): picks the screen component for the active tab. makeStyles: tab bar styling from the theme.

**HOW IT CONNECTS**
Uses ExpenseContext, LoanContext, InvestmentContext, ProfileContext, SpendSummaryBridge, the two SMS bridges, AppLockContext, theme (ThemeContext, GradientView) and all screens in src/screens. Registered as the root in index.ts.

**NOTES**
Ledger filters survive visiting a transaction, but tapping the Ledger tab resets them to the current month. Wealth tab hosts both Investments and Loans segments.

<a id="eas-json"></a>
### eas.json

**PURPOSE**
Configuration for Expo Application Services (EAS) cloud builds and submission.

**KEY PARTS**
- cli: requires EAS CLI version >= 27.9.0; appVersionSource "remote" (version numbers are tracked on EAS servers).
- build.development: development client build, internal distribution.
- build.preview: internal distribution (installable test build).
- build.production: autoIncrement true (bumps the build number each production build).
- submit.production: empty settings.

**HOW IT CONNECTS**
Used by "eas build" / "eas submit". The project id lives in app.json (extra.eas.projectId).

**NOTES**
The README describes local Gradle builds; this file is only for EAS cloud builds.

<a id="index-ts"></a>
### index.ts

**PURPOSE**
Entry point of the JavaScript bundle (package.json "main"). It sets up global behaviour, registers the background SMS task and registers the root component.

**KEY PARTS**
- Imports ./src/theme/fontScaling first, which must run before any screen renders; it caps how much the phone's font-size setting enlarges text.
- On Android only, AppRegistry.registerHeadlessTask(LIVE_SMS_TASK, () => liveSmsTask). The native SmsReceiver/LiveSmsTaskService start this task for each incoming bank SMS, even when the app is closed.
- registerRootComponent(App) from expo mounts App.tsx.

**HOW IT CONNECTS**
Uses App.tsx, src/theme/fontScaling and src/background/liveSmsTask.ts. The headless task name matches the one in plugins/withLiveSms.js.

**NOTES**
The Platform check exists because react-native-web has no registerHeadlessTask and calling it would stop the web build from loading.

<a id="package-json"></a>
### package.json

**PURPOSE**
npm manifest: names the project "expense-tracker-sms" (v1.0.0, private), points "main" to index.ts, and lists scripts and dependencies.

**KEY PARTS**
Scripts:
- start (expo start), android (expo run:android, native build), ios (expo run:ios), web (expo start --web), ts:check (tsc type check).

Dependencies by group:
- Framework: expo ~51, react 18.2, react-native 0.74.5, react-dom, react-native-web, @expo/metro-runtime, expo-status-bar, expo-system-ui.
- Storage: @react-native-async-storage/async-storage (all app data), expo-secure-store (holds the old data-encryption key for migration).
- Security and device: expo-local-authentication (app lock), expo-screen-capture (block screenshots), expo-crypto.
- Crypto helpers: @noble/ciphers, @noble/hashes (AES-GCM decryption of legacy data and password-encrypted backups).
- SMS: react-native-get-sms-android (reads the inbox).
- Notifications: expo-notifications (new-transaction alerts, EMI/SIP reminders, spend summaries).
- Files and backup/export: expo-document-picker, expo-file-system, expo-sharing, expo-print (PDF), fflate (compression).
- UI: react-native-safe-area-context, react-native-svg (charts), lucide-react-native (icons).

Dev dependencies: @babel/core, @types/react, typescript ~5.3.

**HOW IT CONNECTS**
Entry is index.ts. Expo-related plugins are enabled in app.json.

**NOTES**
Versions are pinned to Expo SDK 51 compatible ranges. No test or lint scripts are defined.

<a id="readme-md"></a>
### README.md

**PURPOSE**
Project introduction for "Smart Expense Tracker", an Android expense tracker built with Expo / React Native. It reads bank/card SMS from the phone inbox, turns them into transactions and keeps everything on the device only (nothing sent to a server).

**KEY PARTS**
- Features: SMS import (full first scan, then incremental on open/foreground; skips offers, OTPs, reminders, failed payments); ledger grouped by day with filters, search, manual entry, recategorise, delete; merchant memory (rename/category remembered, optionally applied to past transactions); dashboard with monthly spend, budget bar, accounts/cards, category split; category and trend views; optional Loan Tracker (off by default); app lock using the phone's screen lock; light/dark themes.
- Project structure: overview of App.tsx, plugins/, src/context, src/security, src/screens, src/theme, src/utils, src/types.
- Requirements: Node 18+, JDK 17, Android SDK, a real Android phone (SMS reading needs a native build, so it does not work in Expo Go).
- Build steps: npm install, npx expo prebuild --platform android, then gradlew assembleRelease in android/. APK ends up in android/app/build/outputs/apk/release/. Re-run prebuild after changing app.json, icons, plugins or native packages.
- Type check: npx tsc --noEmit.
- Permissions table: READ_SMS/RECEIVE_SMS, USE_BIOMETRIC, POST_NOTIFICATIONS.

**HOW IT CONNECTS**
Describes the whole project; refers to app.json, plugins/ and the src folders.

**NOTES**
The README predates some features: the code also has Investments (Wealth tab), cash accounts and transfers, spend-summary notifications, live SMS alerts, backup/restore, and a screenshot-protection setting, which the README does not list. It says data is kept in AsyncStorage; the code wraps this through src/security/secureStorage.ts (plain text now). "Settings -> Clear all data" is described there.

<a id="tsconfig-json"></a>
### tsconfig.json

**PURPOSE**
TypeScript configuration for the project.

**KEY PARTS**
- extends "expo/tsconfig.base" (Expo's standard React Native settings).
- compilerOptions.strict = true: full strict type checking.

**HOW IT CONNECTS**
Used by the "ts:check" script (tsc) and by editors. Metro/Babel compile the code regardless; tsc is only for type checking.


---

## plugins/

<a id="plugins-withdaynighttheme-js"></a>
### plugins/withDayNightTheme.js

**PURPOSE**
Expo config plugin that makes the Android app theme follow the phone's dark mode, so native dialogs (Alert, fingerprint prompt) match the app's look.

**KEY PARTS**
- DAY_NIGHT constant: "Theme.AppCompat.DayNight.NoActionBar".
- fixStyles(styles): finds every style named AppTheme in the generated styles.xml, merges the items of duplicates into the first one (later values win), sets its parent to DayNight and removes the duplicates.
- Exported plugin: uses withAndroidStyles, but first awaits modRequest.nextMod so all other style mods run first, then applies fixStyles to the result.

**HOW IT CONNECTS**
Listed in app.json plugins. Runs during "expo prebuild" and edits android/app/src/main/res/values/styles.xml. Sits alongside withDisplayCutout, which also edits AppTheme.

**NOTES**
Order matters: other built-in plugins look AppTheme up by its original parent (Theme.AppCompat.Light.NoActionBar), so the parent can only be changed after they have run.

<a id="plugins-withdisplaycutout-js"></a>
### plugins/withDisplayCutout.js

**PURPOSE**
Expo config plugin that lets the Android app draw into the camera cutout / status-bar area on punch-hole phones, so there are no black bars. The JS layout then pads content using real safe-area insets (see App.tsx).

**KEY PARTS**
- Exported plugin withDisplayCutout: via withAndroidStyles, waits for the rest of the style mods (nextMod), finds the AppTheme style, removes any existing android:windowLayoutInDisplayCutoutMode item and adds it with value "shortEdges" (tools:targetApi 28).

**HOW IT CONNECTS**
Listed in app.json plugins; runs at "expo prebuild" and edits the generated styles.xml. Works together with react-native-safe-area-context usage in App.tsx.

**NOTES**
"shortEdges" applies the cutout area in portrait (top) and landscape (sides). If AppTheme is not found, nothing is changed.

<a id="plugins-withlivesms-js"></a>
### plugins/withLiveSms.js

**PURPOSE**
Expo config plugin that adds native Android code so a bank SMS can be handled the moment it arrives, even if the app is closed. It generates a BroadcastReceiver and a HeadlessJsTaskService, and registers them in the manifest. The code is regenerated on every "expo prebuild", so it survives deleting /android.

**KEY PARTS**
- receiverKt(pkg): generates Kotlin class SmsReceiver (in package <android.package>.livesms). On SMS_RECEIVED it joins multi-part messages per sender, then keeps only messages that look like bank alerts (must contain a digit and a word such as debited, credited, spent, UPI, NEFT, a/c, card, avl bal). Non-matching messages are dropped so the app is not woken. For matches it starts LiveSmsTaskService with senders, bodies and timestamps and takes a wake lock. If Android refuses to start the service (e.g. Android 12+ while asleep) it posts a fallback high-priority notification ("New bank message - tap to open") on channel "new-transactions-fallback".
- nativeLog / maskSender: writes a small plain-text trail (livesms-receiver.log in the app files dir, trimmed at about 20 KB) containing only counts and flags, with phone-number senders masked to last 4 digits. The in-app Diagnostics screen reads it.
- serviceKt(pkg): generates LiveSmsTaskService extending HeadlessJsTaskService; it builds the payload {messages:[{body, sender, timestamp}]} and returns a task config for the JS task "LiveSmsTask" with a 30 second timeout, allowed in the foreground too.
- withLiveSmsSources: a dangerous mod that writes SmsReceiver.kt and LiveSmsTaskService.kt into android/app/src/main/java/<package>/livesms; throws if expo.android.package is missing.
- withLiveSmsManifest: adds permissions RECEIVE_SMS, WAKE_LOCK, POST_NOTIFICATIONS if absent; registers the receiver (exported, protected by BROADCAST_SMS permission, intent priority 999) and the service (not exported).

**HOW IT CONNECTS**
Listed in app.json. The JS side is src/background/liveSmsTask.ts, registered in index.ts under the name "LiveSmsTask". The receiver log is read by the diagnostics feature in the app.

**NOTES**
The keyword filter is intentionally broad: a false match only costs a short wake-up, a miss is recovered by the next app-open inbox scan.


---

## src/background/

<a id="src-background-livesmstask-ts"></a>
### src/background/liveSmsTask.ts

**PURPOSE**
The JavaScript headless task that runs when the native receiver hands over a new bank SMS, including when the app is closed. It parses the SMS, saves any new transaction to the ledger and posts a notification.

**KEY PARTS**
- LIVE_SMS_TASK = 'LiveSmsTask': the task name (must match the Kotlin service in plugins/withLiveSms.js and the registration in index.ts).
- LiveSmsPayload: { messages: [{ id?, sender?, body?, timestamp? }] }.
- readJson(key, fallback): reads and parses a JSON value via secureStorage, returning the fallback on any error.
- liveSmsTask(payload): steps: (1) exit if the LIVE_ALERTS setting is 'false'; (2) build message objects, skipping empty bodies, using id "live<i>" and timestamp now when missing; (3) load transactions, accounts and merchant rules from storage; (4) read the IGNORE_PERSONAL_SENDERS setting (default on); (5) call importSmsMessages (same rules as inbox scans); (6) if nothing new, log and stop; (7) write the merged transaction list back to storage; (8) emit TRANSACTIONS_CHANGED_EVENT so an open app reloads its ledger; (9) if spend summaries are enabled, re-run syncSpendSummaries so tonight's total includes the new item; (10) read budget category limits and call notifyNewTransactions to post the alert.

**HOW IT CONNECTS**
Uses secureStorage, STORAGE_KEYS and TRANSACTIONS_CHANGED_EVENT (utils/storageKeys), utils/smsImport, utils/txNotifications, utils/spendSummary and utils/debugLog. ExpenseContext listens for the changed event and reloads. Registered in index.ts.

**NOTES**
The inbox id is unknown for live SMS, so later inbox scans recognise the same message by its text and do not duplicate it. Everything is wrapped in try/catch; failures are logged but never thrown. Spend-summary errors are swallowed so they cannot block the alert.


---

## src/context/

<a id="src-context-expensecontext-tsx"></a>
### src/context/ExpenseContext.tsx

**PURPOSE**
The core data store of the app. It holds transactions, accounts, categories, the budget and remembered merchant rules, persists them, and runs SMS inbox scans that turn bank messages into transactions. Almost every screen reads from it through useExpenses().

**KEY PARTS**
Exports:
- ExpenseProvider and useExpenses (throws if used outside the provider).
- DEFAULT_CATEGORIES (Food, Shopping, Travel, Utilities, Others), DEFAULT_INCOME_CATEGORIES (Salary, Interest, Refunds, Cashback, Income), PROTECTED_CATEGORIES (the built-ins, cannot be deleted).
- isCounted(tx): true when a transaction is not excluded; used for totals, charts and budgets.
- ApplyScope { applyToPast, remember }, and re-export of balanceStartTime from utils/accounts.

State exposed: transactions, accounts, categories (expense) and incomeCategories (separate lists), categoriesFor(type), budget (monthlyLimit plus per-category limits), merchantRules (sorted newest first), lastScanTime, liveAlertsEnabled, ignorePersonalSenders, autoScanEnabled (always true), ready (data loaded).

Actions:
- addTransaction (manual by default, id tx-<time>-<rand>), deleteTransaction (a transfer deletes both linked sides), updateTransaction (rename merchant / notes; keeps rawMerchant; can apply to past same-merchant transactions and remember a rule), changeTransactionCategory (same merchant AND same type for the past-apply; optional remember), setTransactionExcluded (the "Count as expense/income" switch), countSameMerchant, deleteMerchantRule.
- addTransfer: moves money between two accounts. Creates two manual transactions, a debit on the source and a credit on the destination, category "Transfer", both flagged transfer and excluded with a shared transferId. Validates two different accounts and amount > 0.
- addAccount (rejects duplicate name+number, or a number that is an old number of another card; auto-links unlinked transactions with matching last digits), deleteAccount (unlinks its transactions), updateAccount (re-bases a bank balance or card outstanding from "now" via balanceAsOf), replaceCardNumber (new card number, old numbers kept in previousNumbers so old SMS still link), getAccountBalance and getAccountFigures (computed by utils/accounts accountFigures).
- addCategory / deleteCategory: deleting moves that category's transactions to "Others" (debit) or "Income" (credit), strips it from merchant rules, and removes its budget limit for expense categories.
- updateBudget (merges category limits), clearAllData (removes transactions, accounts, categories, budget, scan markers, merchant rules; next scan is full).
- scanMessagesNow({full}): reads the inbox, imports new transactions, records last scan time. First scan or full: whole inbox. Otherwise: only SMS since the last scan minus a 24 hour overlap.
- setLiveAlertsEnabled (requests RECEIVE_SMS and notification permission), setIgnorePersonalSenders.

**HOW IT CONNECTS**
- Storage: secureStorage with STORAGE_KEYS (transactions, accounts, categories, income categories, budget, merchant rules, last scan time/at, live alerts, ignore-personal-senders).
- Uses utils/smsParser (isNonTransactionSms, reparseSmsTransaction, dropPaymentReceiptDuplicates), utils/smsReader (inbox, permissions), utils/smsImport (importSmsMessages), utils/merchantRules, utils/accounts, utils/txNotifications, utils/debugLog.
- Listens for TRANSACTIONS_CHANGED_EVENT (emitted by src/background/liveSmsTask.ts) and reloads transactions from storage.
- Used by App.tsx, LoanSmsBridge, InvestmentSmsBridge, SpendSummaryBridge and the screens.

**NOTES / BEHAVIOUR**
- On load it cleans the ledger once: removes SMS imports now recognised as offers/OTPs/reminders (manual entries are never touched), re-checks debit/credit with the current parser, and drops payment-receipt duplicates of bank debits.
- An older "Income" entry in the expense category list is moved to the income list.
- Scans run on app startup (Android) and when the app returns to foreground, throttled to once per 30 seconds; resume scans skip silently if SMS permission is missing. Only one scan runs at a time; a full-scan request during a quick scan waits then runs.
- Excluded and transfer transactions stay in the ledger and still affect account balances, but are left out of spend/income totals, charts and budgets. Cash is an account type (see types) and works with transfers such as ATM withdrawals.
- Not-Android platforms do not read the inbox.
- Merchant rules are only made for keys that pass isRuleableKey; renaming back to the original name is not remembered.

<a id="src-context-investmentcontext-tsx"></a>
### src/context/InvestmentContext.tsx

**PURPOSE**
State and logic for the optional Investments feature (mutual funds, stocks, fixed deposits, EPF, gold). It stores holdings and their transactions, computes values and a portfolio summary, fetches prices automatically, auto-adds EPF contributions and interest, schedules SIP reminders and matches bank SMS debits to SIP instalments.

**KEY PARTS**
- InvestmentProvider and useInvestments (throws outside the provider).
- Types: InvestmentView (holding plus stats from holdingStats and nextSip), PortfolioSummary (invested, current, gain, gainPct, dayChange, byType, monthlySip), NewInvestment, NavRefreshResult, StockRefreshResult.
- Settings (stored as strings): enabled (default off), showOnHome (default on), remindersOn (asks notification permission), autoNav (auto price refresh, default on).
- Data: investments and txns, loaded once from secureStorage; ready flag. Derived: activeInvestments (sorted by current value), closedInvestments (closedAt set, or non-FD/EPF holdings with no units left after buying), summary.
- CRUD: addInvestment (optional opening transactions, seeds price history), updateInvestment (a manual price goes into history and clears prevClose), deleteInvestment (also removes its transactions), addTxn, deleteTxn, getInvestment, txnsFor.
- Price refresh: refreshNavs (AMFI NAV for funds with a schemeCode), loadHistory (NAV or stock history for charts; funds refreshed daily, stocks weekly), refreshStocks (NSE, then BSE, then Yahoo; never replaces a newer price with an older one; reports blocked exchanges), refreshGold (approximate 22K rate via goldService).
- Automatic refresh on app open / return to foreground: NAVs only when a fund is behind the latest published NAV, at least 3 hours between tries; stocks when a close is older than 7 days, at most once a day; gold when over 6 hours old, at least 1 hour between tries. Price history is one point per day, capped at 900.
- EPF automation (runs when data loads or EPF settings change): adds a monthly contribution transaction (source 'auto') on the start date's day (capped at day 28) when autoContribute is on; credits yearly interest transactions for each finished financial year (1 April to 31 March) at the EPF rate (default from investMath), if interest is more than 0.5.
- SIP reminders: schedules or cancels via utils/sipReminders based on enabled, remindersOn and active SIPs.
- matchSmsTransactions(txs): a debit SMS becomes a SIP instalment when the holding is a mutual fund with active SIP and autoTrackSms, amount is within 1 rupee, date is within 5 days of the SIP day, the SMS contains SIP / mutual fund / clearing-house words, the account does not conflict with the SIP account, the SMS is not already linked, and that month has no SIP yet. Units = amount / NAV on that day (estimated flag if NAV is approximate). Returns [{txId, exclude}] where exclude comes from the SIP's excludeFromSpends.

**HOW IT CONNECTS**
Uses secureStorage, types, utils/investMath, navService, stockService, goldService and sipReminders. InvestmentSmsBridge feeds it SMS debits and marks matched ledger transactions as excluded through ExpenseContext. Used by App.tsx (Wealth tab, feature on/off) and the investment screens. Remounted after a backup restore.

**NOTES**
Network sources are unofficial/free, hence the strict refresh spacing to avoid being blocked. Storage keys all start with @smart_expense_tracker:invest* (investments_v1, investment_txns_v1).

<a id="src-context-investmentsmsbridge-tsx"></a>
### src/context/InvestmentSmsBridge.tsx

**PURPOSE**
An invisible component (renders null) that connects the ledger to the Investments feature. Whenever new SMS-imported debits appear, it offers them to the SIP matcher and, where a SIP is set to be left out of spending, marks the ledger transaction as excluded.

**KEY PARTS**
- Default export InvestmentSmsBridge.
- Reads transactions and setTransactionExcluded from ExpenseContext, and enabled, ready, investments and matchSmsTransactions from InvestmentContext.
- hasAutoTrack: true if any open investment has an active SIP with autoTrackSms.
- An effect filters transactions to SMS debits (not manual, type debit, has smsBody). A ref remembers already-seen ids; the first pass after turning the feature on checks everything, later passes only new ones. Matches returned by matchSmsTransactions with exclude=true get setTransactionExcluded(id, true).

**HOW IT CONNECTS**
Mounted in App.tsx inside both providers, next to LoanSmsBridge. Keeps ExpenseContext and InvestmentContext independent of each other.

**NOTES**
Errors are swallowed. State is reset when the feature is disabled or no SIP has auto-track on.

<a id="src-context-loancontext-tsx"></a>
### src/context/LoanContext.tsx

**PURPOSE**
State and logic for the optional Loan Tracker. It stores loans and their payments, derives status (months left, outstanding, next due date) and keeps EMI reminder notifications in sync. It can also mark EMIs paid by matching bank debit SMS.

**KEY PARTS**
- LoanProvider and useLoans (throws outside the provider).
- Storage keys (via secureStorage): loans_enabled, loans_show_on_home, loans_reminders, loans_v1, loan_payments_v1.
- LOAN_COLORS palette; LOAN_TYPE_LABEL map (Home, Vehicle, Personal, EMI / BNPL, Education, Gold, Other).
- LoanView: loan plus status (from loanStatus in utils/loanMath), nextDue, dueInDays, endDate. A loan counts as closed if its status is closed or closedAt is set.
- Settings: enabled (default off), showOnHome (default on), remindersOn (requests notification permission first).
- Lists: loans (views), activeLoans (sorted by next due date), closedLoans, payments, getLoan.
- Actions: addLoan (can back-fill emisAlreadyPaid as 'opening' EMI payments at the scheduled due dates, capped at the tenure), updateLoan, deleteLoan (also deletes its payments), addPayment, deletePayment.
- Reminders effect: cancels EMI reminders when disabled, otherwise scheduleEmiReminders(activeLoans).
- matchSmsTransactions(txs): returns the number of payments added. A debit SMS becomes an EMI payment when the loan has autoTrackSms and is not closed, the amount equals the EMI within 1 rupee, the date is no earlier than 10 days before the first EMI, and either the SMS contains the loan reference (or its last 4 characters, ref length at least 4), or it came from the loan's pay-from account with EMI/loan wording (emi, loan, nach, ecs, repayment, auto-debit...), or the loan has neither a ref nor an account and the wording matches. Only one EMI per loan per calendar month; the transaction is linked by transactionId.
- overdueCount(loan): EMIs due by now minus EMIs paid (0 if closed or not started).

**HOW IT CONNECTS**
Uses utils/loanMath and utils/emiReminders, types Loan, LoanPayment. LoanSmsBridge feeds it SMS debits. App.tsx uses it for the Wealth tab and loan screens. Remounted after a backup restore.

**NOTES**
Matching does not exclude the ledger transaction from spending; only the investment bridge does that.

<a id="src-context-loansmsbridge-tsx"></a>
### src/context/LoanSmsBridge.tsx

**PURPOSE**
An invisible component (renders null) that automatically tracks EMIs. When new SMS-imported debit transactions appear (inbox scan or live SMS), it passes them to the loan matcher.

**KEY PARTS**
- Default export LoanSmsBridge.
- Reads transactions from ExpenseContext and enabled, loans, matchSmsTransactions from LoanContext.
- hasAutoTrack: true if any open loan has autoTrackSms.
- Effect: filters to SMS debits (not manual, debit, has smsBody). The first pass after enabling checks all of them (the matcher ignores months already paid and dates before the first EMI); afterwards only ids not seen before (tracked in a ref). Calls matchSmsTransactions(fresh), ignoring errors.

**HOW IT CONNECTS**
Mounted in App.tsx inside ExpenseProvider and LoanProvider. Keeps the two contexts independent of each other.

**NOTES**
The seen-set resets when the feature or auto-track is switched off so everything is re-checked when turned back on.

<a id="src-context-profilecontext-tsx"></a>
### src/context/ProfileContext.tsx

**PURPOSE**
Stores the user's display name on the device, used for the greeting and avatar initial.

**KEY PARTS**
- MAX_NAME_LENGTH = 24.
- ProfileProvider: loads the name from secureStorage key "@smart_expense_tracker:profile_name"; exposes name, loaded (false until the read finishes, so the "add name" prompt does not flash) and setName.
- setName: collapses whitespace, trims, cuts to 24 characters, updates state and saves; an empty name removes the stored key. Storage errors are ignored.
- useProfile hook (defaults to an empty name if used without the provider).
- Helpers firstName(name) (first word) and initialOf(name) (uppercase first letter).

**HOW IT CONNECTS**
Used by App.tsx (outermost data provider; keyed so it remounts after a backup restore) and by Dashboard/Settings screens. Uses src/security/secureStorage.

**NOTES**
Kept separate from transaction data.

<a id="src-context-spendsummarybridge-tsx"></a>
### src/context/SpendSummaryBridge.tsx

**PURPOSE**
Holds the on/off choices for scheduled spend-summary notifications (daily, weekly, monthly, quarterly) and keeps the scheduled notifications in step with the ledger.

**KEY PARTS**
- SpendSummaryProvider and useSpendSummary (throws outside the provider). Must be inside ExpenseProvider.
- Value: enabled (master switch), kinds {daily, weekly, monthly, quarterly}, setEnabled(on) (asks notification permission when turning on; returns false if refused), setKind(kind, on).
- Loads prefs with loadSummaryPrefs; saves with saveSummaryPrefs on each change.
- Sync effect: once prefs are loaded and the ledger is ready, it waits 1.5 seconds after the last change to transactions or prefs, then calls syncSpendSummaries(transactions, prefs). The debounce means a scan that adds many transactions causes one rebuild.

**HOW IT CONNECTS**
Uses ExpenseContext and utils/spendSummary (DEFAULT_SUMMARY_PREFS, SummaryPeriod, load/save prefs, requestSummaryPermission, syncSpendSummaries). liveSmsTask.ts also calls syncSpendSummaries so the totals include a new live SMS. A tap on a "spend-summary" notification opens the Trend page (handled in App.tsx).

**NOTES**
Sync errors are ignored. Kinds only matter while the master switch is on.


---

## src/screens/

<a id="src-screens-accountledgerscreen-tsx"></a>
### src/screens/AccountLedgerScreen.tsx

**PURPOSE**
The detail page for one account (bank account, credit card or cash). It shows a card-style hero with the current balance (or available limit for a credit card), lets the user edit the figures, transfer money to or from another account, or replace an expired credit card number, and lists that account's transactions for a chosen month with category and merchant breakdowns.

PROPS
accountId (which account to show), onBack (return to the previous screen), onNavigate (optional; opens other screens).

**KEY PARTS**
- Account lookup: finds the account in context; if missing, shows "Account not found" with a "Back to Dashboard" button.
- Header: back button, title "Account", and (if onNavigate exists) a trend icon that opens TrendView with selectedAccountId.
- Hero card: gradient in the account's own color (darkened helper). Shows name, a type icon (cash banknote, bank landmark, card), "Available balance" or "Available limit", the amount, and for credit cards a usage bar with "Outstanding X of Y" and "% available". Bottom line shows "Cash in hand" for cash or masked digits "•••• •••• <number>", plus the type label.
- Credit card only: three tiles (Outstanding, Available, Total limit) and a "Replace card" button. If the card has earlier numbers, an "Earlier cards" line lists them with their expiry month.
- Action row: "Limit / Outstanding" (card), "Edit Cash" (cash) or "Edit Balance" (bank); "Transfer"; "Replace card" (card only).
- Month navigator: previous/next month arrows. The initial month is the month of the account's latest transaction (or today). Changing month collapses all expanded groups.
- Money in / Money out tiles for the month.
- Three tabs:
  1. Transactions: month's transactions for this account, newest first. Each row shows category icon, merchant, "Transfer" or category with date, an "(expired)" card tag when the SMS came from an old card number (via cardNumberInfo), a one-line SMS preview, signed amount and time. Tapping opens TransactionDetails with { id, backTab: 'AccountLedger' }.
  2. Categories: SVG donut chart of debit spend by category with legend (center shows total spent), then collapsible category cards with count, share percentage and nested transactions.
  3. Merchants: collapsible merchant cards (blank merchants grouped as "Unknown Merchant") with totals and nested transactions.
- Edit sheet: for a card, edits total limit and current outstanding (validates limit > 0, outstanding >= 0 and not above the limit; shows a live "Available limit" preview; only re-bases outstanding if it changed by 0.01 or more). For bank/cash, edits current balance (only saved if changed). Saves with updateAccount ({ totalLimit, outstanding } or { balance }).
- Transfer sheet: choose direction ("From this account" or "Into this account"), pick the other account from a horizontal list, enter an amount; calls addTransfer({ fromId, toId, amount }). Shows a hint to add another account first if none exist. Errors shown in an alert.
- Replace card sheet: enter the new last 3-4 digits; calls replaceCardNumber(account.id, number). Limit, outstanding and old transactions stay on the card; SMS for the old number are shown as the expired card.

**HOW IT CONNECTS**
- useExpenses: transactions, accounts, getAccountFigures (same balance/outstanding calculation as the Dashboard), updateAccount, replaceCardNumber, addTransfer.
- utils/accounts cardNumberInfo; theme helpers (getCategoryColor, CategoryIcon, Card, GradientButton, IconButton, GradientView).
- Navigated to from the Dashboard (account cards) and other screens; navigates to TransactionDetails and TrendView.

**NOTES**
- Month filter matches by account id and the calendar month/year of the transaction date.
- Money in / Money out: any transaction with excluded=true is skipped unless it is a transfer (transfers are counted in the in/out tiles even when flagged excluded). Debits add to out; everything else adds to in.
- The Categories and Merchants breakdowns and the donut chart use only debit transactions that are not excluded. Transfer debits that are not flagged excluded would still appear there unless the data model marks them excluded.
- Transfers are recorded on both sides and, per the sheet hint, are not counted as spend or income elsewhere in the app. Transfer rows are labelled "Transfer" instead of a category.
- Account types: 'cash' (shows cash wording, no card figures), 'bank' (balance), 'credit_card' (limit and outstanding; "balance" means available limit).
- Amounts use Indian grouping (en-IN) with the rupee sign.

<a id="src-screens-backupsection-tsx"></a>
### src/screens/BackupSection.tsx

**PURPOSE**
The "Backup & restore" block inside Settings. It saves all app data to an encrypted file (shared to Drive or other apps, or saved to a chosen folder) and restores data from such a file, for example on a new phone.

**KEY PARTS**
- Two rows: "Back up my data" (opens the backup modal) and "Restore from a backup file". Warnings below: a forgotten password means the backup cannot be opened; restore clears this phone's app data first.
- State: mode ('backup' | 'password' | null), busy, pw, pw2, picked (the chosen backup file), error. close() resets everything but does nothing while busy.
- makeBackup(how): requires a password of at least 8 characters and a matching repeat entry (backups are always encrypted). 'share' calls shareBackup (share sheet, e.g. Google Drive); 'folder' calls saveBackupToFolder (system folder picker) and shows "Backup saved" if a folder was chosen. BackupError messages are shown inline.
- startRestore: pickBackupFile; if the file's envelope is encrypted, stores it and opens the password modal; otherwise goes straight to finishRestore.
- finishRestore(file, password): openBackup decrypts/validates; then a destructive confirmation "Replace all data?" shows the backup date and summary counts (transactions, accounts, loans, investments) and notes that SMS already in the backup will not be added twice when the inbox is scanned. On confirmation restoreData(data) clears the phone's data and loads the backup, then an alert says to allow SMS/notification access and scan the inbox. WrongPasswordError shows "Wrong password. Try again." inline.
- Modal (bottom sheet) has two layouts: backup (explanatory text, password, repeat password appears once a password is typed, "Save to Google Drive / Share" button, "Save to a folder on this phone" button, hint about choosing Drive in the share list) and password (single field plus "Unlock backup").

**HOW IT CONNECTS**
- utils/backup: shareBackup, saveBackupToFolder, pickBackupFile, openBackup, restoreData, BackupError, WrongPasswordError, PickedBackup.
- utils/confirm (confirmAsync), theme components (GradientButton, IconButton, Warn).
- Rendered by SettingsScreen. Does not use ExpenseContext directly; restoreData in utils/backup handles the data swap.

**NOTES**
- The backup covers transactions, accounts, categories, budgets, merchant rules, loans and investments (per the modal text).
- Restore is a full replace, not a merge, despite the row subtitle mentioning duplicates are skipped.

<a id="src-screens-categoryviewscreen-tsx"></a>
### src/screens/CategoryViewScreen.tsx

**PURPOSE**
A per-month breakdown of spending (or income) by category. It shows a donut chart with a legend and an expandable list of categories, each revealing the individual transactions. Opened from the Ledger's pie-chart button.

**KEY PARTS**
- Props: initialState (month, accountId, type) to restore the view when returning from transaction details; onStateChange to report changes to the parent; onBack; onNavigate.
- State: selectedMonth (defaults to the current month), accountId (null = all accounts), txType ('debit' default, or 'credit'), expanded (which category rows are open). Changing month, account or type collapses all rows and reports the new state via onStateChange.
- Header with back button and title "Spending" or "Income".
- Month navigator: previous/next arrows and a month label (no upper limit in this screen).
- Spends / Income toggle (segmented control).
- Account filter: horizontal chips "All accounts" plus one per account, shown only if accounts exist.
- Donut chart (react-native-svg arcs): each category gets a sweep proportional to its total, coloured via getCategoryColor; the centre shows the word Spent/Received, the rounded total and the transaction count. A legend lists category name and percentage; an empty message appears when the total is 0.
- Category list: each category is an accordion card with icon, name, count and percentage share bar, and total (minus for debit, plus for credit). Expanding shows each transaction with merchant, date, time and account.
- Tapping a transaction calls onNavigate('TransactionDetails', { id, backTab: 'CategoryView' }).

**HOW IT CONNECTS**
- Hooks: useExpenses (transactions, accounts), useTheme/useStyles. Imports isCounted from the expense context.
- Theme helpers: getCategoryColor, CategoryIcon, Card, Chip, IconButton.
- Navigated from the Ledger (TransactionsScreen) 'CategoryView' button; navigates to TransactionDetails; the parent keeps the state so the view is restored on return.

**NOTES**
- Transactions are filtered by the chosen type, month, optional account, and isCounted (i.e. transactions marked excluded, including own-account transfers, are left out of totals, chart and lists).
- Transactions inside a category are sorted newest first; categories are sorted by total, largest first.

<a id="src-screens-dashboardscreen-tsx"></a>
### src/screens/DashboardScreen.tsx

**PURPOSE**
The Home tab. It greets the user, shows how much was spent in a chosen month against the monthly budget, lists all accounts and cards as swipeable tiles, shows the six most recent transactions, upcoming loan EMIs, the investment portfolio card and a category spending donut. It also hosts the "Add account" form and the button that scans the SMS inbox.

PROPS
onNavigate(screen, params): used to open other screens.

**KEY PARTS**
- Greeting header: avatar (first-name initial, or a wallet icon), "Good morning/afternoon/evening" by hour, first name or "Your Money", and "Tap to add your name" when no name is set. Tapping opens NameModal (name comes from ProfileContext and is saved with setProfileName). A refresh button on the right runs the inbox scan.
- Inbox scan (handleScanInbox): calls scanMessagesNow({ full: true }), a full scan of every SMS on the phone. An alert reports how many transactions were added (with date range, scanned count, duplicates) or that nothing new was found. On a permission error it calls showSmsPermissionHelp; otherwise shows "Scan failed". A spinner replaces the icon while scanning.
- Hero card (tap anywhere to open the Transactions ledger for the viewed month): "Spent in <Month>" with a month pill that opens MonthPickerModal; large spent amount (rupees plus paise); a pill showing "Net cash (liquid)" balance or "<account> available"; a Monthly budget row ("X of Y" or "Not set") with a progress bar that turns warning color at 85 percent and debit color at 100 percent; a status message (set a budget, exceeded, or percent remaining); and two glass boxes: Income (tap opens the income breakdown) and either "Left to spend" / "Over budget by" (when a budget exists) or the transaction count for the month.
- Accounts & Cards: horizontal list with an "Add" link. First tile "All Bank Accounts" (combined liquid balance, clears any account filter). Then one gradient tile per account showing name, type icon (cash, bank, credit card), "Balance" or "Available limit", for credit cards an availability bar and "Due X / Limit Y", otherwise "Bank savings"; masked digits "•••• number". Tapping a tile opens AccountLedger with the account id. Last tile "Add account".
- Recent: the first six transactions (from the context order, filtered by account if a filter is set). Each row shows category icon, merchant, "category · account label" (Cash for cash accounts or missing accounts, else first word of name plus last digits), signed amount and short date. Tap opens TransactionDetails with { id, backTab: 'Dashboard' }. "See all" opens Transactions.
- UpcomingEmisCard and PortfolioHomeCard (self-hiding cards for loans and investments), both given onNavigate.
- Category Spending Split: CategoryDonut of this month's counted debits by category; tapping opens CategoryView for debits.
- Add account modal (bottom sheet): type selector (Bank Account, Credit Card, Cash); for bank and card, a BankPicker for the bank/issuer name and last 3-4 digits; bank and cash take a current balance; credit card takes total limit and current outstanding with a live available-limit hint; six card color swatches; "Activate Account/Card" button.

**HOW IT CONNECTS**
- useExpenses: transactions, accounts, budget, addAccount, getAccountBalance, scanMessagesNow; isCounted helper.
- useProfile (ProfileContext) for name, firstName, initialOf.
- Components: MonthPickerModal, NameModal, BankPicker, CategoryDonut, UpcomingEmisCard (./loans), PortfolioHomeCard (./investments), theme components (HeroCard, CategoryIcon, GradientButton, IconButton, GradientView).
- Navigates to: Transactions (with month), CategoryView (month, accountId, type 'debit' or 'credit', backTab), AccountLedger (account id), TransactionDetails.

**NOTES**
- Month filtering uses the viewed month (default current month). Totals, budget bar, income, and the donut use only "counted" transactions: isCounted means the transaction is not marked excluded. Excluded transactions (including those the user switched off) stay out of income, expense, budget progress and charts.
- Net cash balance: with no account selected, it sums getAccountBalance over every account whose type is not credit_card, so bank AND cash accounts count; credit cards are excluded from it. The "All Bank Accounts" tile uses the same sum.
- The code has a selectedAccountId filter, but the only thing that sets it is the "All" tile (to null); account tiles navigate to the ledger instead, so in practice the filter stays at "all".
- Validation when creating an account: name required (cash defaults to "Cash"); non-cash needs at least 3 digits; opening balance for bank/cash cannot be negative; credit card needs limit above 0 and outstanding between 0 and the limit. Cash accounts are saved with an empty number. Credit card opening balance is stored as 0 with openingOutstanding set; others store openingBalance.
- Note that the Recent list is not restricted to the viewed month and does not filter out excluded or transfer transactions.

<a id="src-screens-diagnosticssection-tsx"></a>
### src/screens/DiagnosticsSection.tsx

**PURPOSE**
The "Diagnostics" block inside Settings. It helps troubleshoot SMS reading and live alerts without a USB cable: run a check of the SMS setup, view the app's event log, send a test notification, and open battery settings. Results can be shared as text.

**KEY PARTS**
- Four rows:
  1. Run SMS check: calls runDiagnostics with the current transactions, accounts and settings flags (liveAlertsEnabled, autoScanEnabled, ignorePersonalSenders, lastScanTime). It checks permissions and settings and looks for bank SMS not in the ledger; it saves nothing. Output opens in the viewer sheet titled "SMS check". Errors show an alert "Check failed".
  2. View app log: loads the JS log newest first (getLogText(true)) plus the last 60 lines of the Android native new-SMS receiver log (getNativeReceiverLog). If native lines exist, the text has two sections (native receiver, then app log). Shown as "App log".
  3. Send test notification: sendTestNotification with transactions, accounts and budget.categoryLimits; the returned message is shown in an alert. Tells you if the phone hides the app's alerts.
  4. Allow background activity: opens the system battery settings (openBatterySettings) so the app can be set to "Unrestricted".
- A warning note says the log holds counts and statuses only, never SMS text, merchants or amounts; phone numbers show only the last 4 digits.
- busy state ('check' | 'log' | null) disables the first two rows and shows a spinner.
- Viewer modal (bottom sheet): monospace selectable text in a scroll box, a Share button (React Native Share with the title and text prefixed by "Smart Expense Tracker"), and, only for the App log, a trash button that confirms ("Clear the log?") then clears the log and reloads it. Clearing deletes only the diagnostic log, not transactions.

**HOW IT CONNECTS**
- useExpenses (ExpenseContext) for transactions, accounts, budget and the SMS-related settings.
- utils/diagnostics (runDiagnostics, getNativeReceiverLog, openBatterySettings), utils/debugLog (getLogText, clearLog), utils/txNotifications (sendTestNotification), utils/confirm (confirmAsync).
- Theme components: GradientButton, IconButton, Warn (SectionCard).
- Rendered by SettingsScreen.

**NOTES**
- Read-only with respect to financial data; the only thing it deletes is the diagnostic log.

<a id="src-screens-exportbutton-tsx"></a>
### src/screens/ExportButton.tsx

**PURPOSE**
A small icon button that opens a bottom-sheet for exporting a report as PDF or Excel. The user chooses which sections to include and a date range, then downloads or shares the generated file. It is reused on the Ledger and Wealth screens.

**KEY PARTS**
- Prop: defaultSections (default ['summary','transactions']) - the sections pre-ticked each time the sheet opens.
- State: open, sections, preset (date range preset), from/to (custom dates as text), busy (format being generated), pending (format awaiting Download/Share choice), error.
- Section options (built with useMemo): Summary (always enabled), All transactions (always enabled), Investments (enabled only if the investments feature is on and there is at least one holding; otherwise greyed with a hint to turn it on in Settings), Loans (same rule for loans).
- openSheet: resets sections to defaultSections filtered to the available ones, clears error and pending, shows the modal.
- Date range: chips for thisMonth, lastMonth, last3, thisFy, lastFy, all, custom. Custom shows two text inputs (YYYY-MM-DD). A note says investments use today's values so the range does not apply when only Investments is selected.
- choose(format): validates that at least one section is picked and the range resolves (resolveRange returns an error string on failure). On web it runs straight away with 'share'; on native it sets pending so the user picks Download or Share.
- run(format, delivery): calls exportReport with the chosen sections, range, transactions, accounts, budget category limits, loans, loan payments, investments and profile name. If the folder picker is cancelled it keeps the sheet open; otherwise closes it, and on Android with Download shows a "Report saved" alert. ReportError messages are shown inline; other errors show an alert.
- UI: PDF button (gradient) and Excel button, a busy spinner while creating, a Download/Share/Back box when pending, and a footer note explaining how download/share works per platform.

**HOW IT CONNECTS**
- Hooks: useExpenses (transactions, accounts, budget), useLoans, useInvestments, useProfile (name), useTheme/useStyles.
- Utils: utils/reports (RANGE_PRESET_LABEL, resolveRange, exportReport, ReportError and types) does the actual file building.
- Used by: TransactionsScreen (sections summary + transactions) and WealthScreen (investments or loans).

**NOTES**
- Nothing is uploaded by the app; files are saved to a folder the user picks or handed to the system share sheet.
- The sheet cannot be closed with the back button or X while a report is being generated.

<a id="src-screens-lockscreen-tsx"></a>
### src/screens/LockScreen.tsx

**PURPOSE**
Full-screen "App locked" screen shown on launch (and after the re-lock timeout) when app lock is turned on. It asks the phone's own screen lock (face, fingerprint, or PIN/pattern/password) to unlock the app.

**KEY PARTS**
- Auto prompt: a 350 ms timer after mount calls tryUnlock so the phone's prompt appears straight away.
- tryUnlock: ignores taps while busy, sets a busy flag, awaits unlock() from the app-lock context, then clears busy.
- Icon and hint text depend on the lock method: 'face' shows a face-scan icon and "Use face unlock, or your PIN / pattern"; 'fingerprint' shows a fingerprint icon and a matching hint; anything else shows a lock icon and "Use your phone PIN, pattern or password".
- Layout: gradient hero background with two decorative circles; top block with wallet logo, app name "Smart Expense Tracker" and tagline; bottom block with a large round unlock button (spinner while busy), "App locked" title, hint, optional error box (lastError), a white "Unlock" button, and a footer "Secured by your phone's screen lock".
- Safe-area insets pad the top and bottom.

**HOW IT CONNECTS**
- useAppLock (src/security/AppLockContext) supplies unlock, method and lastError. The app root presumably renders this screen instead of the main navigation while locked.
- useTheme/useStyles and GradientView from src/theme for colors, gradients and styles.
- Reads and writes no transaction data.

**NOTES**
- No PIN is stored or entered in the app; all authentication is delegated to the phone via unlock().

<a id="src-screens-settingsscreen-tsx"></a>
### src/screens/SettingsScreen.tsx

**PURPOSE**
The Settings tab. One long scrolling page made of collapsible "section cards" that holds every configuration option in the app: SMS scanning and live alerts, profile name, theme, accounts and cards, income/expense categories, optional features (loans, investments), spend-summary notifications, budgets, app lock, remembered merchants, backup and restore, diagnostics, system info, and a "clear all data" danger zone. It also contains its own "Add account" modal.

KEY PARTS (in on-screen order)
- SMS scan card (always open, purple): shows "Last scan: <time>" or "Never scanned". Contains a "Full scan" button (scanMessagesNow({ full: true }), reads every SMS on the phone; the result alert lists SMS read, date range covered, bank/card alerts, new transactions added, duplicates already in the ledger, and non-transactions such as OTPs; adds a tip when fewer than 20 messages were found, e.g. SMS stored inside Truecaller; permission errors go to showSmsPermissionHelp). Two switches: "Live alerts for new bank SMS" (records a transaction the moment an SMS arrives, even when the app is closed, and notifies; if notification permission is denied it explains that transactions are still recorded) and "Ignore messages from mobile numbers" (skips SMS from personal phone numbers; bank sender IDs like JM-HDFCBK-S are unaffected).
- Profile: shows name or "Add your name"; tapping opens NameModal; name is saved through ProfileContext and shown in the Home greeting.
- Appearance: System / Light / Dark selector (useThemeMode).
- Accounts & cards: lists every account with a type icon (cash, bank, card) and subtitle ("Cash in hand", "Bank account · •digits", or "Limit ... · •digits"). Trash button confirms and calls deleteAccount; the warning says its transactions stay in the ledger as unlinked cash spends. "Add account, card or cash" opens the add-account modal.
- Categories: Expense / Income switch (catType). Add box creates a category (case-insensitive duplicate check, via addCategory(name, type)). Chips show every category in the chosen list with its color; non-protected ones have a delete button (PROTECTED_CATEGORIES cannot be deleted). Deleting expense categories moves their transactions to "Others" and removes the budget limit; deleting income categories moves them to "Income".
- Features: Loan Tracker switch (LoanContext) with sub-options "Show upcoming EMIs on Home" and "EMI reminder" (notification 2 days before due; warns if notifications are off). Investments switch (InvestmentContext) with sub-options "Show portfolio on Home", "Auto-update prices" (MF NAV daily via AMFI, stocks weekly) and "SIP reminder" (day before). Notes that turning a feature off hides it but keeps the data, and that gold rates are approximate.
- Spend summaries (SpendSummaryBridge): master switch plus Daily, Weekly, Monthly, Quarterly switches; notification sent at 9 PM; warns if notifications are off.- Budget: monthly limit field plus one limit field per expense category (default 1000 when none is saved). "Save Budget Allocations" validates (monthly limit must be a number above 0; category limits must be numbers of 0 or more), calls updateBudget({ monthlyLimit, categoryLimits }) and shows a green success banner for 2.5 seconds.
- Security (AppLockContext): App lock switch (face / fingerprint / PIN icon per method; if the phone has no screen lock it alerts the user to set one first); "Lock again after" options (RELOCK_OPTIONS) shown only when lock is on; "Block screenshots" switch (screenProtection) with a warning when off.
- Remembered merchants: lists merchant rules (display name, original SMS name, remembered category and whether it applies to credits); trash button confirms then calls deleteMerchantRule. Rules apply to future SMS only; existing transactions are unchanged.
- Backup & restore: renders BackupSection.
- Diagnostics: renders DiagnosticsSection.
- System details: static rows (app version "1.0.0 (SMS Engine v2 · full scan)", AsyncStorage persistence, platform).
- Danger zone: "Clear all data" confirms, then clearAllData(), tells the user to rescan SMS, and resets the monthly limit field to 0.
- Add account modal: Bank Savings / Credit Card / Cash selector; bank and card pick a bank/issuer with BankPicker and enter last 3-4 digits; bank and cash take a current balance; card takes credit limit and current outstanding; eight color swatches; "Add Account / Card" button calls addAccount.

STATE
Local: monthlyLimit text, categoryLimits text map (re-synced from budget.categoryLimits and the category list by an effect), newCatName, catType, saveSuccess, scanning, name-modal flag, and all add-account form fields. Which section cards are open is kept by useOpenSections('settings') (a hook that remembers open/closed state per section key).

**HOW IT CONNECTS**
- useExpenses: budget, categories, incomeCategories, categoriesFor, accounts, deleteAccount, updateBudget, addCategory, deleteCategory, clearAllData, addAccount, scanMessagesNow, liveAlertsEnabled / setLiveAlertsEnabled, ignorePersonalSenders / setIgnorePersonalSenders, lastScanTime, merchantRules, deleteMerchantRule, and PROTECTED_CATEGORIES.
- Other contexts: ThemeContext (useTheme, useThemeMode), AppLockContext (useAppLock, methodLabel, RELOCK_OPTIONS), ProfileContext, LoanContext, InvestmentContext, SpendSummaryBridge.
- Child pieces: SectionCard and Warn (theme), NameModal, BankPicker, BackupSection, DiagnosticsSection; utilities confirmAsync, showSmsPermissionHelp.
- It does not navigate to other screens.

**NOTES**
- Adding accounts: cash accounts have no number and default the name to "Cash"; credit cards store opening balance 0 and openingOutstanding; bank/cash store openingBalance. Validation matches the Dashboard form (balance cannot be negative; limit above 0; outstanding between 0 and the limit). The opening balance is only a starting figure; only new transactions change it afterward.
- Budgets apply to expense (debit) categories only; income categories have a separate list.
- Deleting an account unlinks rather than deletes its transactions.
- Clearing data removes transactions, categories, accounts, rules and budgets and cannot be undone (separate from the encrypted backup feature).

<a id="src-screens-transactiondetailsscreen-tsx"></a>
### src/screens/TransactionDetailsScreen.tsx

**PURPOSE**
The detail page for a single transaction. It lets the user rename the merchant, change the category, edit notes, toggle whether the transaction counts as an expense/income, or delete it. It also shows read-only metadata such as date, linked account and the original SMS.

**KEY PARTS**
- Props: transactionId and onBack.
- The transaction is looked up from the expense context; if it is not found a "Transaction not found" error view with a Go Back button is shown.
- Editable state: merchant, notes, category (initialised from the transaction), categoryPickerVisible, showSavedBanner.
- Header: back button, title, and a trash button (handleDelete).
- Summary block: category icon, merchant, signed amount (minus for debit, plus for credit; greyed and struck through style when excluded), a category badge, and a Manual or "Auto - SMS" badge.
- "Count as expense / Count as income" card with a switch. It is saved immediately by calling setTransactionExcluded(id, counted). Descriptive text changes: counted means included in totals, charts and (for debits) budget; if not counted and the transaction is a transfer it says it is a transfer between own accounts, not counted as spend or income, but balances still update; otherwise it mentions e.g. a self-transfer and that the account balance still updates.
- Edit card: merchant text field, category field (opens a bottom-sheet picker of categories, using the expense list for debits and the income list for credits via categoriesFor(type)), and multi-line notes.
- Info card: date and time, linked account (coloured badge with name and last digits, or "Unlinked / Cash Spend" if none), an "expired card" line if the credit card number on this transaction has since been replaced, and import status (manual vs parsed via SMS).
- Original SMS bubble if the transaction has an smsBody.
- Save changes button (handleSave).

HANDLERS
- handleSave: requires a non-empty merchant. If the merchant name changed and other earlier transactions share the old merchant, asks (confirmAsync) whether to rename them too ("Rename all" / "Only this one"); the rename is always remembered for future SMS. Calls updateTransaction with merchant and notes. If the category changed, it likewise asks whether to apply to past transactions of that merchant, then calls changeTransactionCategory with remember: true. Then shows a "Changes saved" banner and calls onBack after 800 ms.
- handleDelete: confirms, calls onBack first (to avoid a flash of "not found"), then deleteTransaction.

**HOW IT CONNECTS**
- Hooks: useExpenses (transactions, accounts, categoriesFor, updateTransaction, changeTransactionCategory, countSameMerchant, setTransactionExcluded, deleteTransaction), useTheme/useStyles.
- Utils: confirmAsync (utils/confirm), cardNumberInfo (utils/accounts) for credit card accounts, getCategoryColor/withAlpha.
- Reached from TransactionsScreen and CategoryViewScreen via onNavigate('TransactionDetails', { id, backTab }); returns through onBack.

**NOTES**
- An excluded transaction (switch off) is not counted in spend/income totals but still affects account balances. Transactions flagged transfer show explanatory text for that case.
- Cash-account or unlinked transactions show no card number.

<a id="src-screens-transactionsscreen-tsx"></a>
### src/screens/TransactionsScreen.tsx

**PURPOSE**
The Ledger tab: a searchable, filterable list of all transactions grouped by day, with Received/Spent totals for the current filter. From here the user can add a manual transaction, reclassify a category, toggle whether a transaction counts, delete it, open its details, export a report, or jump to the Category View and Trend View screens.

EXPORTED TYPES AND HELPERS
- LedgerPeriod ('month' | 'last3m' | 'last6m' | 'all' | 'custom') and LedgerFilters (period, month ISO, startDate, endDate, accountIds, category, type 'All'|'debit'|'credit').
- defaultLedgerFilters(month?): current month, no account/category/type filters. The parent (App) keeps the filters while a transaction is open (initialFilters / onFiltersChange) and resets them when the Ledger tab is tapped.

**KEY PARTS**
- Title row: "Ledger" heading with ExportButton (summary + transactions), a search toggle, a filter button (badge shows how many filters are active), and gradient buttons for Category View and Trend View (only when onNavigate is given).
- Search box: matches merchant name or SMS body (case-insensitive).
- Period bar: in month mode shows previous/next arrows (cannot go past the current month) and a tap-to-pick month label (MonthPickerModal). In other modes shows the range label and a "This month" reset button.
- Active filter chips: type, category and accounts filters shown as removable chips.
- Filtering: combines search, category, type, accounts (multi-select; transactions without an account are hidden when an account filter is set) and date (month, last 3 / 6 months, all, or custom start/end YYYY-MM-DD). A category that no longer exists (deleted in Settings) is treated as All.
- List: SectionList grouped by day (Today, Yesterday, or date), each header showing the day's net amount (credits minus debits of counted transactions only). A header summary shows Received and Spent totals for the filtered list, again only counting transactions that pass isCounted (not excluded).
- Row: category icon, merchant, Manual/SMS badge, category badge (shows "Transfer" for transfer transactions; tap to reclassify), account label (account name and last digits; just the name for cash accounts; "(expired)" note for replaced credit card numbers; "(Unlinked)" for a bare account text), SMS preview, signed amount (greyed and struck style when excluded), an Expense/Income count toggle that calls setTransactionExcluded, time, and a delete icon.
- Tapping a row calls onNavigate('TransactionDetails', { id, backTab: 'Transactions' }).
- Floating "+" button opens the Add Transaction sheet.

MODALS
- Filter sheet: edits a draft; Reset restores defaults, "Apply filters" commits via setFilters (and notifies the parent). Sections: Period chips (with month change row or custom date inputs), Type, Category (options follow the chosen type: expense, income or both; switching type clears an incompatible category), Accounts (multi-select chips). Includes its own MonthPickerModal.
- Add Transaction sheet: choose Expense (debit) or Income (credit), amount, merchant, optional account link (including "Cash spend / Unlinked" and cash accounts, shown by name only), and a category chosen from categoriesFor(type). Validates positive amount and non-empty merchant. Saves via addTransaction as a manual transaction (currency INR; falls back to 'Income' or 'Others' if the chosen category is invalid for the type), then resets the form.
- Reclassify sheet: shows the category grid for the transaction's type. If other earlier transactions share the merchant, confirmAsync asks whether to apply to all or only this one; the choice is always remembered for future SMS (changeTransactionCategory with remember: true).

**HOW IT CONNECTS**
- Hooks: useExpenses (transactions, accounts, categories, incomeCategories, categoriesFor, addTransaction, deleteTransaction, changeTransactionCategory, countSameMerchant, setTransactionExcluded) and isCounted; useTheme/useStyles.
- Utils/components: cardNumberInfo, confirmAsync, theme helpers (CategoryIcon, Card, Chip, GradientButton, GradientView, getCategoryColor, withAlpha), MonthPickerModal, ExportButton.
- Navigates to: TransactionDetails, CategoryView, TrendView. Receives prefilled filters when TrendView's "View in Ledger" is used.

**NOTES**
- Excluded transactions (including own-account transfers) stay visible in the list but are not counted in Received/Spent totals or day net amounts; their balances still affect accounts elsewhere.
- Delete asks for confirmation first.
- Cash accounts are labelled by name only, without the masked number.

<a id="src-screens-trendviewscreen-tsx"></a>
### src/screens/TrendViewScreen.tsx

**PURPOSE**
The "Spending trend" screen. It charts spending (bars) and income (line) across periods such as days, weeks, months, quarters or a custom month range, with an average, a per-period detail card and an income-vs-spent ring. Opened from the Ledger's trend button.

**KEY PARTS**
- Props: initialParams (optional selectedAccountId to pre-filter), onBack, onNavigate.
- State: selectedAccountIds (empty = all accounts), period (a TrendPeriod or 'custom'), pickedIndex (tapped bar; null means the latest period), customFrom/customTo (default: last 12 months, capped to 36 months), pickerTarget, activeOverlay ('accounts' or 'period'), chartWidth (measured via onLayout).
- Buckets (useMemo): built with buildBuckets(period) or buildMonthRange(from, to) from utils/trendPeriods. Every transaction that is not excluded, and matches the selected accounts (transactions with no account are skipped when an account filter is active), is placed into a bucket with bucketIndex; debits add to spent, credits to income.
- Totals: total spent, total income, average spent per bucket, max value (axis uses niceCeil to round up to a tidy number).
- Header: back button, title, and a period button opening the period menu.
- Chart card: average per period (label depends on period), total spent and income, legend, and an SVG chart: fixed left amount axis, a horizontally scrollable plot (scrolls to the newest end when there are many periods; minimum column width 46) with grid lines, gradient bars for spent (selected bar highlighted), income polyline with dots, compact value labels, period labels, and transparent tap targets to select a period. Empty state "No data matching filters".
- Detail card: selected period title and an accounts filter button.
- Pie card: ring of income vs spent for the selected period with percentages, and "Saved" or "Over" in the centre (income minus spent).
- "View <period> in Ledger" button: calls onNavigate('Transactions', { filters }) with a custom date range for the selected period start/end, the chosen account ids, category All, type All.
- Period modal: lists TREND_PERIODS with hints, plus a Custom range section with From/To month buttons (MonthPickerModal). pickCustomMonth keeps start <= end, limits span to CUSTOM_MAX_MONTHS and never goes beyond the current month.
- Accounts modal: "All Accounts Combined" and a multi-select list of accounts, with Apply Filter.

**HOW IT CONNECTS**
- Hooks: useExpenses (transactions, accounts), useTheme/useStyles.
- Helpers: utils/trendPeriods (period labels, bucket builders, ymd, monthSpan, formatMonthRange), theme/MonthPickerModal, theme components (Card, GradientButton, IconButton), react-native-svg.
- Navigated from TransactionsScreen ('TrendView'); navigates to the Transactions (Ledger) screen with prefilled filters.

**NOTES**
- Excluded transactions (including transfers between own accounts) are not counted in spent or income.
- Accounts shown in the filter include every account in the context (cash accounts included); no special treatment by type.

<a id="src-screens-wealthscreen-tsx"></a>
### src/screens/WealthScreen.tsx

**PURPOSE**
The "Wealth" tab. It shows a net-worth hero card at the top and, below it, either the Investments panel or the Loans screen. Only the parts whose feature is switched on in Settings (investments, loans) are shown.

**KEY PARTS**
- Props: segment ('investments' | 'loans'), onSegmentChange, onNavigate. The selected segment is owned by the parent (App).
- Active segment: if loans are disabled it is forced to 'investments'; if investments are disabled it is forced to 'loans'; otherwise the prop value is used. The segment switch is only drawn when both features are enabled.
- Title row: heading reads "Wealth" when both are on, otherwise "Investments" or "Loans". Holds an ExportButton (default section 'investments' or 'loans' depending on the active segment) and a gradient "+" button that navigates to 'AddInvestment' or 'AddLoan'.
- Net worth hero card (computed in a useMemo):
  - cash = sum of balances of every account that is not a credit card (cash accounts and bank accounts both count here, via getAccountFigures(a).balance).
  - cardDues = sum of max(0, outstanding) for credit card accounts.
  - investments = invest.summary.current when investments are enabled, else 0.
  - loanDues = sum of status.outstanding of active loans when loans are enabled, else 0.
  - assets = cash + investments; liabilities = loanDues + cardDues; net = assets - liabilities.
  - Shows the net figure big, plus two glass boxes: Assets (with Invest/Bank breakdown) and Liabilities (with Loans/Cards breakdown, shown with a minus sign).
- Segment switch: two tabs labelled "Investments - <amount>" and "Loans - <amount>" in compact form.
- Content: <InvestmentsPanel> or <LoansScreen embedded>.

**HOW IT CONNECTS**
- Hooks: useExpenses (accounts, getAccountFigures), useInvestments (enabled, summary), useLoans (enabled, activeLoans), useTheme/useStyles.
- Utils/components: compact and inr from utils/format, HeroCard, GradientView, ExportButton, investments/InvestmentsPanel, loans/LoansScreen.
- Navigation: calls onNavigate('AddInvestment') / onNavigate('AddLoan') and passes onNavigate down to the panel and loans screen for their own navigation.

**NOTES**
- Credit card balances are treated as liabilities (outstanding dues), never as assets. Cash-type accounts are included in the "Bank" asset figure like other non-card accounts.
- It does not look at individual transactions, only the per-account figures computed by the expense context.


---

## src/screens/investments/

<a id="src-screens-investments-addinvestmentscreen-tsx"></a>
### src/screens/investments/AddInvestmentScreen.tsx

**PURPOSE**
Form screen for adding a new investment or editing an existing one. It supports five asset classes (mutual fund, stock, gold, fixed deposit, EPF) and shows a different set of fields for each. On save it creates or updates the holding through the investment context, including an "opening" transaction for the units/balance you already hold.

**KEY PARTS**
- Props: investmentId (edit mode when set), initialType (preselected asset class), onBack, onSaved(id).
- Type chips (add mode only): pick mf / stock / gold / fd / epf. Choosing EPF pre-fills rate (default EPF rate) and name "EPF"; choosing gold pre-fills name "Physical Gold". In edit mode the type cannot change.
- Mutual fund section: debounced (350 ms, min 3 letters) search of AMFI schemes via searchSchemes; picking a result shows a fund card (name, fund house, NAV, date) with a clear button. Display name field, opening units/amount/date, and a Monthly SIP card (amount, day 1-28, debited-from bank account, auto-track from SMS toggle, "don't count SIPs as spending" toggle).
- Stock section: debounced (min 2 letters) company search via searchStocks (NSE/BSE list). Picking a company fills name, symbol, exchange, ISIN, BSE code and fetches the latest close via latestStockQuotes to prefill the price. If the list cannot load, manual name/symbol/exchange fields appear. Also current share price field and an "update price automatically" toggle.
- Gold section: name, purity chips (24K/22K/18K), grams, total invested, optional rate per gram.
- FD section: bank, name, amount, interest rate, start and maturity dates, compounding chips, linked bank account picker.
- EPF section: name, passbook balance and "balance as on" date (add mode only), interest rate, monthly contribution, and a toggle to add the contribution automatically every month.
- Live preview card: for FD shows maturity value and value today; for units-based holdings shows average cost, value today and gain/loss percent.
- field() helper renders labelled inputs; date fields auto-format to DD-MM-YYYY and show "Not a valid date" when invalid. accountPicker() lists only bank-type accounts.
- save(): validates per type, builds a NewInvestment object plus an optional opening transaction, then calls updateInvestment or addInvestment and onSaved.
- Shows a "This investment no longer exists" card if editing an id that is missing.

**HOW IT CONNECTS**
- Contexts: useInvestments (getInvestment, addInvestment, updateInvestment), useExpenses (accounts), theme hooks.
- Utils: investMath (labels, types, fdValueAfter, DEFAULT_EPF_RATE), navService (searchSchemes), stockService (searchStocks, latestStockQuotes, releaseStockList - called on unmount to free the company list), format helpers (parseNum, parseDmy, toDmy, inr, etc.).
- UI from ./investUi (INVESTMENT_TYPE_ICON, Toggle).
- Reached from InvestmentsPanel (Add), InvestmentDetailsScreen (pencil icon, params {id}); returns the saved id via onSaved.

**NOTES**
- Opening position (units + total invested, optional buy date) is required only when adding mf/stock/gold; the purchase date cannot be in the future. In edit mode units and cost come from transactions only.
- MF requires a picked scheme. SIP day must be 1-28; SIP amount > 0. Turning SIP off on an existing SIP keeps it but sets active false.
- Stock price and gold price: gold rate is optional; if empty it falls back to the existing price or the average purchase rate (invested/units), and no price date is set for a placeholder rate so 22K fetches the live rate. Stock price is required. autoPrice is only true if a symbol or BSE code exists.
- FD: rate 0-20%, maturity must be after start. EPF: rate 0-15%, balance required on add; the opening contribution is dated at the "as on" date and auto contributions start after it. Enabling auto-add later on an existing EPF only adds months from now.
- Price source is recorded as amfi, manual, or the exchange name when the price came from the exchange quote.

<a id="src-screens-investments-investmentdetailsscreen-tsx"></a>
### src/screens/investments/InvestmentDetailsScreen.tsx

**PURPOSE**
Detail page for a single investment holding. It shows the current value and gain, a value-over-time chart, stats, SIP / FD maturity info, recent transactions and actions such as refresh price, add transaction, close/reopen and delete. It also exports helpers reused by the full transactions list.

**KEY PARTS**
- Props: investmentId, onBack, onNavigate.
- Exports: txnTitle(tx) (label such as "Opening holding", "Opening balance", or the kind label), txnIsOut(tx) (true for sell, withdrawal, dividend), TxnRow (one transaction line with dot, title, meta, amount, source tag auto/SMS/opening/manual and optional delete icon).
- Header: back, holding name, pencil that navigates to AddInvestment with {id}.
- Hero card: gradient in the asset-class color; pills (fund house / bank / type, plus exchange:symbol, purity or rate), "Current value" with gain amount and percent, or "Closed" with booked profit when closed; a price line (NAV/Rate/Price, date, source).
- Price actions (only for mf/stock/gold when not closed): Refresh NAV for funds; for auto gold a Refresh 22K rate button plus Edit; for auto stocks Refresh price plus Edit; otherwise Update price / Update gold rate. A "Price is old" flag shows when stats.priceStale. A gold disclaimer note appears for auto gold.
- Chart card (ValueChart) with ranges 1M, 6M, 1Y, ALL built from holdingSeries/sampleDates over the transactions; shown only if the span is at least 2 days.
- FD card: days to maturity, maturity date/value and a progress bar of the term. SIP card: amount, day of month, next date, "auto-tracked from SMS" note and a Record button that opens the transaction sheet.
- Summary tiles: Invested, Gain/Loss, units, avg cost, EPF accrued interest and monthly contribution, FD maturity value and compounding, XIRR, Since, booked profit, dividends; plus notes.
- Transactions section (not for FD): latest 4 with a "See all (n)" link to InvestmentTxns.
- Actions: Add transaction (not FD, not closed), Mark as redeemed / Close FD / Reopen, Delete investment.
- PriceSheet (local modal): enter a manual price and save.

**HOW IT CONNECTS**
- useInvestments: getInvestment, txnsFor, txns, updateInvestment, deleteInvestment, refreshNavs, refreshStocks, refreshGold, loadHistory and their refreshing/last-refresh flags.
- Uses RecordInvestTxnSheet, investUi (ValueChart, typeColor, icons), investMath, goldService (isAutoGold, GOLD_DISCLAIMER), confirmAsync, format helpers.
- Navigates to AddInvestment and InvestmentTxns; reached from InvestmentsPanel and the Home portfolio flows.

**NOTES**
- For funds and auto-priced stocks it loads price history once on open to draw the chart.
- Closing a holding sets closedAt and deactivates the SIP; reopening clears closedAt. Closed holdings show realised profit instead of current value.
- Manual price save writes price, priceDate now and priceSource 'manual'.
- Deleting removes the investment and its transactions but keeps Ledger entries.

<a id="src-screens-investments-investmentspanel-tsx"></a>
### src/screens/investments/InvestmentsPanel.tsx

**PURPOSE**
The Investments half of the Wealth tab. It shows the portfolio summary, asset allocation, upcoming SIPs and the holdings grouped by asset class, with a shortcut to add investments and a single button to refresh prices.

**KEY PARTS**
- Props: onNavigate.
- Empty state: if there are no active or closed investments, shows an intro card and a "Add your first investment" button (navigates to AddInvestment).
- Portfolio card: current value, gain amount and percent, invested amount (compact), optional 1-day change, the AllocationBar, and a hint when some holdings have old prices. A pill button refreshes prices; it appears only if there are funds with a scheme code or stocks with auto price, and shows "Updating prices..." or "Prices <time ago>".
- doRefresh(): refreshes fund NAVs (refreshNavs) and stock closes (refreshStocks) in parallel and shows one alert listing any errors or missing funds/stocks.
- Upcoming SIPs section: collapsible; shows up to 3 holdings with the nearest nextSip, total monthly SIP in the header, a warning tint when due within 2 days, and "today"/"tomorrow" labels. Rows open InvestmentDetails.
- Holdings section with "+ Add": one collapsible card per asset class (mf, stock, epf, fd, gold) showing count, share of portfolio, current value and gain percent. Each holding row shows name, a type-specific subtitle (units and SIP, shares and price, grams and purity, FD rate and days to maturity, EPF rate and monthly), "price old" flag, value and gain.
- Closed/redeemed toggle chip that reveals closed holdings in a card.

**HOW IT CONNECTS**
- useInvestments: activeInvestments, closedInvestments, summary, refreshNavs/refreshStocks and their flags.
- useOpenSections('wealth') remembers which sections are open when navigating away and back (sections start closed).
- Uses investUi (AllocationBar, gainColor, typeColor, icons), investMath labels, format helpers.
- Navigates to AddInvestment and InvestmentDetails {id}. Embedded in the Wealth screen (investments segment).

**NOTES**
- Only active holdings count toward the groups, summary and SIP list; closed ones appear only under the toggle.
- Every holding row shows the gain as amount plus percent.

<a id="src-screens-investments-investmenttxnsscreen-tsx"></a>
### src/screens/investments/InvestmentTxnsScreen.tsx

**PURPOSE**
Full transaction history for one investment, grouped by month, with filters and the ability to delete or add transactions.

**KEY PARTS**
- Props: investmentId, onBack.
- Header: back, holding name, and a + button (hidden for FDs and closed holdings) that opens RecordInvestTxnSheet.
- Two summary tiles: total put in (labelled "Contributed" for EPF) and total taken out, from the investment stats (totalIn / totalOut).
- Filter chips: All (count), Buys (Credits for EPF), Sells & payouts (Withdrawals for EPF), Automatic (source sms or auto).
- List grouped by month (en-IN month and year label), each group in a card of TxnRow items with a delete icon.
- remove(tx): confirms, then calls deleteTxn. The dialog notes that units and returns are recalculated and that a linked Ledger entry is kept.
- If the investment no longer exists, only a header is shown.

**HOW IT CONNECTS**
- useInvestments: getInvestment, txnsFor, deleteTxn.
- Imports TxnRow, txnIsOut, txnTitle from InvestmentDetailsScreen and RecordInvestTxnSheet.
- Reached from the "See all" link on InvestmentDetailsScreen (route InvestmentTxns with {id}).

**NOTES**
- "In" vs "out" is decided by txnIsOut: sell, withdrawal and dividend count as out.
- Unit word shown is g for gold, shares for stocks, units otherwise.

<a id="src-screens-investments-investui-tsx"></a>
### src/screens/investments/investUi.tsx

**PURPOSE**
Shared UI building blocks for all investment screens: asset-class icons and colors, gain color helper, an allocation bar, a value-over-time chart and a toggle switch.

**KEY PARTS**
- INVESTMENT_TYPE_ICON: lucide icon per type (mf PiggyBank, stock CandlestickChart, epf Landmark, fd Coins, gold Gem).
- typeColor(theme, type): fixed categorical colors, with separate light and dark sets.
- gainColor(theme, n): credit color above +0.5, debit color below -0.5, muted in between.
- AllocationBar({slices, gapColor, onGlass}): a horizontal 100% bar of asset classes with small gaps, followed by a legend giving each class name and rounded percentage so meaning is not color-only. Returns nothing if total is zero.
- ValueChart({points, height, color, showInvested}): SVG chart of current value (solid line with soft gradient area) vs invested (dashed line). Shows a readout of Value and Invested for the latest point, or for the touched point while dragging (crosshair and dots). X-axis labels use month format for spans over 120 days, otherwise day format.
- Toggle({on, onPress, label}): small accessible switch (role switch) using the credit color when on.

**HOW IT CONNECTS**
- Uses theme hooks, react-native-svg, ValuePoint and INVESTMENT_TYPE_SHORT from utils/investMath, and format helpers (compact, fmtDay, fmtMonth).
- Imported by AddInvestmentScreen, InvestmentDetailsScreen, InvestmentsPanel, PortfolioHomeCard and RecordInvestTxnSheet.

<a id="src-screens-investments-portfoliohomecard-tsx"></a>
### src/screens/investments/PortfolioHomeCard.tsx

**PURPOSE**
Small "Portfolio" card for the Home screen that summarises the investment portfolio and links to the Wealth tab.

**KEY PARTS**
- Props: onNavigate.
- Renders nothing unless Investments is enabled, "show on Home" is on, and at least one active holding exists.
- Header row: "Portfolio" title and an "All investments" link.
- Card: current value, gain amount and percent (colored by gain), invested amount in compact form, a chevron, the AllocationBar of asset classes, and a line for the next SIP (amount, holding name, date) chosen as the earliest nextSip among active holdings.

**HOW IT CONNECTS**
- useInvestments: enabled, showOnHome, activeInvestments, summary.
- Uses AllocationBar and gainColor from investUi, format helpers, theme.
- Both the link and the card navigate to Wealth with params {segment: 'investments'}.

<a id="src-screens-investments-recordinvesttxnsheet-tsx"></a>
### src/screens/investments/RecordInvestTxnSheet.tsx

**PURPOSE**
Bottom-sheet modal to record a manual transaction (buy, SIP, sell, dividend, contribution, interest, withdrawal) against one investment, optionally also creating a Ledger entry. It also exports the transaction kind labels.

**KEY PARTS**
- Props: visible, investmentId, defaultKind, onClose.
- Exports TXN_KIND_LABEL (buy=Buy, sip=SIP, sell=Sell, dividend=Dividend, contribution=Contribution, interest=Interest credit, withdrawal=Withdrawal).
- Kinds offered per asset class: mf -> sip, buy, sell; stock -> buy, sell, dividend; gold -> buy, sell; epf -> contribution, interest, withdrawal; fd -> none. A segmented control shows when more than one kind exists.
- Fields: date (DD-MM-YYYY, auto-formatted), amount (label changes: Amount received / Amount / Amount invested), and for unit-based kinds (mf/stock/gold except dividend) units and price (NAV, Rate/g or Price).
- Units/amount helper: if price and one of amount/units are filled, the other is derived and shown as placeholder and a hint line.
- "Also add to Ledger" toggle (not for interest): creates a manual Ledger transaction.
- handleSave(): validates, optionally creates the Ledger transaction, then calls addTxn with source 'manual' and onClose.
- On open the form resets: kind from defaultKind, amount prefilled from SIP amount or EPF monthly contribution, price from the current price, date today.

**HOW IT CONNECTS**
- useInvestments (getInvestment, addTxn); useExpenses (addTransaction, categories, addCategory, incomeCategories).
- navOn (navService) looks up the fund NAV for the chosen date from priceHistory and fills the price for mutual funds.
- Uses Toggle from investUi. Opened from InvestmentDetailsScreen (Add transaction, SIP Record) and InvestmentTxnsScreen (+).

**NOTES**
- Date cannot be in the future; if the date is today the current time is used.
- Selling cannot exceed units held; an EPF withdrawal cannot exceed the current balance; amount must be > 0 (interest may be zero-or-more as long as finite).
- Ledger entry: buy/sip/contribution become a debit in category "Investments"; other kinds become a credit in category "Income". The categories are created if missing. The Ledger entry uses the SIP account or the investment's account and is linked via transactionId.
- Interest credit hint: interest is also added automatically each 31 March; this lets you match the passbook.


---

## src/screens/loans/

<a id="src-screens-loans-addloanscreen-tsx"></a>
### src/screens/loans/AddLoanScreen.tsx

**PURPOSE**
Form screen for adding a new loan or editing an existing one. It collects loan terms, shows a live EMI calculation, and saves through the loan context.

**KEY PARTS**
- Props: loanId (edit mode when set), onBack, onSaved(loanId).
- Local helpers: inr, toDmy, formatDmyInput (auto dashes while typing), parseDmy (strict DD-MM-YYYY, year 1980-2100), parseNum, emisDueByToday (counts EMIs whose due date is on or before today, capped at 480).
- Loan type chips: home, vehicle, personal, emi, education, gold, other, each with an icon. Choosing a type sets a default name (e.g. "Car Loan") until the user types their own name.
- Fields: loan name, lender, loan amount, interest % p.a., tenure in months, first EMI date, and (add mode only) "EMIs already paid" which defaults to the number of EMIs already due by today and can be overridden.
- "Pay from" chips: None or any account from useExpenses.
- Live calculation card: shows Lender EMI or Calculated EMI, total interest and end month (or number of EMIs), a warning if the EMI does not cover monthly interest, and the formula EMI when a lender EMI differs.
- Optional "Lender EMI (if different)" field overriding the formula EMI.
- Auto-track EMIs from SMS switch; when on, an optional loan account/reference input appears.
- Color swatches from LOAN_COLORS (default rotates by number of existing loans).
- Save button: validates then calls updateLoan (edit) or addLoan (with emisAlreadyPaid), then onSaved.
- If editing a missing loan, shows "This loan no longer exists".

**HOW IT CONNECTS**
- useLoans (loans, getLoan, addLoan, updateLoan, LOAN_COLORS, LOAN_TYPE_LABEL); useExpenses (accounts).
- loanMath: calculateEmi, emiDueDate, loanStatus. LOAN_TYPE_ICON from ./loanIcons.
- Reached from LoansScreen (Add loan) and LoanDetailsScreen (pencil, params {id}).

**NOTES**
- Validation: name required; amount > 0; rate 0-60 (0 allowed for no-cost EMI); tenure whole months 1-480; valid first EMI date; lender EMI > 0 if given; EMI must exceed monthly interest; EMIs already paid must be a whole number from 0 to tenure.
- The stored EMI is the lender EMI if given, otherwise the formula EMI. In edit mode the lender EMI field is prefilled only if the stored EMI differs from the formula.
- The first EMI date is stored as ISO; the account is optional.

<a id="src-screens-loans-loandetailsscreen-tsx"></a>
### src/screens/loans/LoanDetailsScreen.tsx

**PURPOSE**
Detail page for one loan: progress, outstanding principal, next EMI, principal/interest breakdown, recent payments, and actions to record prepayments, close/reopen or delete the loan.

**KEY PARTS**
- Props: loanId, onBack, onNavigate.
- ProgressRing: SVG ring showing EMIs paid out of total (full when closed).
- Header: back, loan name, pencil to AddLoan with {id}.
- Hero card: gradient from the loan color; pills for lender (with last 4 digits of the pay-from account) and rate ("No-cost" for 0%); a ring showing months left (or "Closed"); principal outstanding and end month with EMIs paid / total, or for closed loans total paid, close date and EMIs paid.
- Next EMI card (active loans with a next due date): EMI amount, due date and text (overdue by N days, due today, tomorrow, in N days), a note when more than one EMI is unrecorded, and a "Mark paid" pill that opens RecordPaymentSheet for an EMI. Border turns red if due within 5 days or overdue.
- Breakdown card: stacked bar of principal paid and interest paid relative to principal plus total interest, a legend, and tiles for loan amount, principal paid, interest paid, interest left, start month and tenure.
- Recent payments: last 3 payments with EMI number or "Prepayment", date, principal and interest split, amount and a source tag (auto SMS, opening balance, manual); "See all" opens LoanPayments.
- Actions: Record prepayment (opens sheet in prepayment mode), Close loan (confirms; warns if principal is still outstanding), Reopen loan (only if it was manually closed and not fully repaid), Delete loan.

**HOW IT CONNECTS**
- useLoans (getLoan, payments, updateLoan, deleteLoan, overdueCount, LOAN_COLORS); useExpenses (accounts).
- pairPaymentsWithSplits from LoanPaymentsScreen; RecordPaymentSheet; confirmAsync.
- Navigates to AddLoan, LoanPayments. Reached from LoansScreen and UpcomingEmisCard on Home.

**NOTES**
- Closing sets closedAt and stops reminders; reopening clears closedAt. Deleting removes the loan and its payments but keeps Ledger expenses.
- Payment rows come from the loan status splits, so values reflect the amortisation calculation.

<a id="src-screens-loans-loanicons-ts"></a>
### src/screens/loans/loanIcons.ts

**PURPOSE**
Single place that maps each loan type to its lucide icon, so every loan screen shows consistent icons.

**KEY PARTS**
- LOAN_TYPE_ICON: record mapping home -> Home, vehicle -> Car, personal -> User, emi -> Smartphone, education -> GraduationCap, gold -> Gem, other -> Landmark.
- loanTypeIcon(type): returns the icon for a type, falling back to Landmark if the type is unknown.

**HOW IT CONNECTS**
- Imports LoanType from src/types.
- Used by AddLoanScreen (type chips), LoansScreen and UpcomingEmisCard (loan tiles).

<a id="src-screens-loans-loanpaymentsscreen-tsx"></a>
### src/screens/loans/LoanPaymentsScreen.tsx

**PURPOSE**
Full payment history for a loan, shown as a timeline with an upcoming-EMI entry, filters, and the ability to delete or add payments. It also exports helpers used by the loan details screen.

**KEY PARTS**
- Props: loanId, onBack.
- Exports: PaymentRow type (payment plus its principal/interest split); pairPaymentsWithSplits(allPayments, loanId, splits) which sorts the loan's payments by date and pairs each with the matching split from loan status (oldest first); daysLate(firstEmiDate, row) giving days an EMI was paid after its due date (0 for prepayments, on time or early).
- Late grace is 3 days: only payments more than 3 days late are labelled late.
- Header: back, "<loan name> - Payments", and a + button (hidden when closed) to open RecordPaymentSheet.
- Two tiles: Paid so far (total paid) and Remaining (approx.) = EMI x months left (0 if closed).
- Segmented filters: All, EMIs, Prepaid, Late. The upcoming-EMI row shows only for active loans on All or EMIs.
- Timeline: upcoming entry "EMI n - upcoming" with date and a badge (Overdue by N days, Due today/tomorrow/in N days; red if overdue or within 5 days). Each payment row shows title, amount, date, principal and interest parts, and a badge: Prepayment, Opening balance, Paid N days late, or Paid. Prepayments add a note on how many months tenure was reduced (via monthsToClear). SMS-matched payments show the matched SMS body from the linked Ledger transaction.
- Delete: trash icon or long press, with confirmation; payment is removed and months left/outstanding recalculate.
- Empty state messages differ for no payments, closed loan, or no filter match.

**HOW IT CONNECTS**
- useLoans (getLoan, payments, deletePayment); useExpenses (transactions, to look up SMS text).
- loanMath (daysUntil, emiDueDate, monthsToClear, PaymentSplit); confirmAsync; RecordPaymentSheet.
- Reached from LoanDetailsScreen ("See all", route LoanPayments with {id}).

**NOTES**
- Deleting a manual payment keeps its linked Ledger expense and tells the user to delete it from the Ledger if needed.
- The pairing relies on loanStatus sorting payments the same way (stable sort by date).

<a id="src-screens-loans-loansscreen-tsx"></a>
### src/screens/loans/LoansScreen.tsx

**PURPOSE**
List of all loans with a summary hero. It runs either standalone (own title row, add button and scroll view) or embedded as the Loans segment of the Wealth tab.

**KEY PARTS**
- Props: onNavigate, embedded (when true, returns only the content without title or scroll view).
- Helpers: inr, lakh (short "L" format for amounts of 1 lakh and above), shortDate, ProgressRing (SVG).
- Summary (memoised over active loans): total principal, principal paid, outstanding, monthly EMI total, the loan with the earliest next due date, and repaid fraction.
- Hero card (shown when there are active loans): ring with percent repaid, total outstanding, "of X borrowed - N active loans", and two glass boxes: Monthly EMIs and Next due (date and EMI).
- Chips: Active (count) and Closed (count) switch the list.
- Loan cards: colored gradient icon tile by loan type, name, outstanding (or principal for closed), lender and rate ("No-cost" for 0%), progress bar, then months left of total with a due badge (Overdue, soon within 5 days, or normal) showing EMI and next date; closed loans show total interest instead. Tapping opens LoanDetails.
- Empty state: "Track your loans and EMIs" with an "Add your first loan" button; also messages for empty active/closed lists.
- Standalone mode shows a "Loans" title and a gradient + button to AddLoan.

**HOW IT CONNECTS**
- useLoans (activeLoans, closedLoans, overdueCount); loanTypeIcon from ./loanIcons; theme components (Card, Chip, GradientButton, HeroCard).
- Navigates to LoanDetails {id} and AddLoan.

**NOTES**
- A loan counts as overdue if its due date has passed or overdueCount is above zero; "soon" is due within 5 days.
- Progress bar is full for closed loans.

<a id="src-screens-loans-recordpaymentsheet-tsx"></a>
### src/screens/loans/RecordPaymentSheet.tsx

**PURPOSE**
Bottom-sheet modal for recording a loan payment, either a regular EMI or a prepayment, optionally adding a matching expense to the Ledger.

**KEY PARTS**
- Props: visible, loanId, defaultKind ('emi' by default or 'prepayment'), onClose.
- Local helpers: toDmy, inr, fmtDate, parseDmy (DD-MM-YYYY, also accepts / or . separators; noon time).
- Segmented control EMI / Prepayment. Switching kind resets the amount (EMI prefilled with the loan EMI, prepayment empty) and the date (next due date if it is due today or earlier, else today).
- Hint line: for EMI shows "EMI n of tenure - due <date>" (or "This loan is closed"); for prepayment explains that principal reduces now, EMI stays the same and the loan ends sooner.
- Fields: amount and date paid.
- "Also add to Ledger as an expense" switch, on by default if the loan has a pay-from account; subtitle shows the account or says none is set.
- handleSave: validates, optionally creates a Ledger debit, then calls addPayment with source 'manual' and the transaction id, then closes.
- The form resets each time the sheet opens.

**HOW IT CONNECTS**
- useLoans (getLoan, addPayment); useExpenses (accounts, addTransaction, categories, addCategory); loanMath (daysUntil, emiDueDate).
- Opened from LoanDetailsScreen (Mark paid, Record prepayment) and LoanPaymentsScreen (+).

**NOTES**
- Amount must be > 0; a prepayment cannot exceed outstanding principal (plus 1 rupee tolerance); date must be real and not in the future. A payment dated today keeps the current time, past dates use midday.
- Ledger entry: debit, category "EMI" (created if missing), merchant "<loan name> EMI" or "<loan name> prepayment", linked to the loan's account, flagged manual.

<a id="src-screens-loans-upcomingemiscard-tsx"></a>
### src/screens/loans/UpcomingEmisCard.tsx

**PURPOSE**
"Upcoming EMIs" section for the Home screen listing the first few active loans with their EMI amount and due date.

**KEY PARTS**
- Props: onNavigate.
- Renders nothing unless the Loan Tracker is enabled, "show on Home" is on, and there is at least one active loan.
- Header row with title "Upcoming EMIs" and an "All loans" link.
- Card with up to 3 active loans (first three in the activeLoans order). Each row has a gradient icon tile by loan type, the loan name, "lender - N months left", the EMI amount, and the due date. When the loan is overdue the label adds "Overdue"; when due within 5 days it adds "Today" or "N day(s)", and the text is highlighted.
- Local helpers inr and lakh for amounts.

**HOW IT CONNECTS**
- useLoans: enabled, showOnHome, activeLoans, overdueCount; loanTypeIcon from ./loanIcons.
- "All loans" navigates to Wealth with {segment: 'loans'}; each row navigates to LoanDetails with {id, backTab: 'Dashboard'} so back returns to Home.


---

## src/security/

<a id="src-security-applockcontext-tsx"></a>
### src/security/AppLockContext.tsx

**PURPOSE**
Implements the app lock and screen protection. It uses the phone's own authentication (fingerprint, face, iris, or PIN/pattern/password) and re-locks the app after it has been in the background for a chosen time.

**KEY PARTS**
- AppLockProvider and useAppLock (throws outside the provider). Renders nothing until preferences and phone capabilities are loaded, so the app never flashes before the lock screen.
- RELOCK_OPTIONS: Immediately, 30 sec, 1 min, 5 min (default 30 sec).
- LockMethod: fingerprint, face, iris, device, none; methodLabel(m) gives display text.
- Context value: enabled (default on), locked (true only when enabled, the phone is secure and the locked flag is set), deviceSecure, method, relockAfterMs, unlock(), setEnabled(on), setRelockAfterMs(ms), screenProtection (default on), setScreenProtection(on), lastError.
- refreshCapabilities: uses expo-local-authentication to read the enrolled security level and supported types; on web it reports none.
- authenticate: shows the system prompt (device fallback allowed); guarded against double prompts; maps errors to friendly messages (cancel gives no message).
- unlock: if the phone has no screen lock any more, it lets the user in; otherwise prompts "Unlock Smart Expense Tracker".
- setEnabled: turning on requires a phone screen lock; changing the setting requires successful authentication when the phone is secure.
- setScreenProtection: applies ScreenCapture.preventScreenCaptureAsync / allowScreenCaptureAsync (blocks screenshots, recording and recents preview); turning it off requires authentication.
- AppState listener: records the time when going to background; on return to active, locks again if the background time was at least the grace period; also refreshes capabilities.

**HOW IT CONNECTS**
Used by App.tsx (LockGate) and LockScreen / Settings screens. Stores prefs directly in AsyncStorage (not secureStorage) under keys app_lock_enabled, app_lock_relock_ms and app_lock_screen_protection.

**NOTES**
Key names contain "app_lock" on purpose so backups skip them and restores do not overwrite them (they are phone specific). The initial state is locked, and the lock starts as soon as it is enabled and the phone is secure. The auth prompt itself backgrounds the app, so the background timestamp is cleared after authenticating.

<a id="src-security-securestorage-ts"></a>
### src/security/secureStorage.ts

**PURPOSE**
The storage layer used for app data. It exposes the same method names as AsyncStorage. Data is now stored as plain text (at-rest encryption was removed because it was slow and interfered with background SMS import). The file only keeps code to migrate data that older versions had encrypted.

**KEY PARTS**
- secureStorage (also default export): getItem, setItem, removeItem, multiGet, multiSet, multiRemove, getAllKeys. Each waits for the one-time migration, then goes to AsyncStorage. Reads pass through toPlain, so any leftover "enc1:" value is still decrypted on read.
- Legacy format: "enc1:" + base64(12-byte iv + AES-GCM ciphertext), key held in expo-secure-store under "expense_tracker_data_key_v1" (loaded once, never created here).
- init (one time): unless the flag "@enc_removed_v1" is set, it finds all keys starting with "@smart_expense_tracker:" except app_lock and theme_mode ones, decrypts each "enc1:" value and writes it back as plain text. Values that cannot be decrypted are left untouched; the flag is set only if nothing was left behind, so a later launch can retry.
- ready(): runs init but swallows errors so the app is never blocked.

**HOW IT CONNECTS**
Used by ExpenseContext, LoanContext, InvestmentContext, ProfileContext and src/background/liveSmsTask.ts. Uses @noble/ciphers (AES-GCM), expo-secure-store, AsyncStorage and utils/bytes (fromBase64, utf8Decode). Device-only settings (app lock, theme) use AsyncStorage directly.

**NOTES**
Backups are separate and stay password-encrypted (utils/backup.ts). Despite the name, new writes are not encrypted.


---

## src/theme/

<a id="src-theme-bankpicker-tsx"></a>
### src/theme/BankPicker.tsx

**PURPOSE**
A dropdown field for choosing a bank (or card issuer) when adding an account. It shows a tappable field that opens a bottom-sheet modal with a searchable list of major Indian banks. If the user's bank is not listed, they can switch to a free-text box and type any name.

**KEY PARTS**
- MAJOR_BANKS (exported): array of 37 bank names, most widely used first (SBI, HDFC, ICICI, ... Paytm Payments Bank).
- CARD_ISSUERS (internal): SBI Card, American Express, OneCard, added only for credit cards.
- bankOptions(type) (exported): returns the list for 'bank' (just MAJOR_BANKS) or 'credit_card' (first bank, then the card issuers, then the remaining banks).
- BankPicker (default export component). Props: value (current name), onChange(name), accountType ('bank' or 'credit_card'), optional fieldStyle and inputStyle so it matches the parent form's inputs.
  - Field row: building icon, the selected name (or "Select your bank" placeholder, or "Other bank"), and a chevron.
  - If the value is not in the list (or "Other" was chosen), a second text input appears for typing a custom name.
  - Modal sheet: title, search box, FlatList of filtered banks with a check mark on the selected one, an empty-state message, and a footer row "Other bank - type the name" (or Use "<query>" when the search has no matches). Choosing Other carries the search text over into the text box.
- makeStyles: theme-aware styles for the sheet, rows and search box.

**HOW IT CONNECTS**
Uses useTheme/useStyles from ThemeContext, the Theme type from palette, lucide-react-native icons, and React Native Modal/FlatList. It is meant to be used inside account-creation forms elsewhere in the app, which pass in their own field styles.

**NOTES**
Matching of the current value against the list is case-insensitive and trimmed. Closing the modal clears the search query.

<a id="src-theme-categories-ts"></a>
### src/theme/categories.ts

**PURPOSE**
Single source of truth for how a transaction category looks: each category name maps to one color and one icon, so every screen shows the same look. It works for built-in categories and for any custom name the user types.

**KEY PARTS**
- CategoryStyle (internal type): { color, icon } where icon is a lucide icon component.
- KNOWN: exact lower-case names mapped to a style. Built-in expense categories (food, shopping, travel, utilities, others), built-in income categories (income, salary, interest, refunds, cashback) and some common names (emi, rent, bills, fuel, gifts, flights, charges, delivery).
- KEYWORDS: an ordered list of [keywords, style] groups for custom names, covering food and drink, transport, home and bills, entertainment, health and personal, education and work, money, income sources, and shopping. The first group with a matching keyword wins, so specific groups come first and broad ones last.
- Matching rules (matchesKeyword): a keyword containing a space must appear as a substring; a keyword of 3 characters or fewer must equal a whole word; longer keywords match as a prefix of any word (for example "grocer" matches "Groceries").
- lookupStyle: normalizes the name (trim, lower-case), checks KNOWN, then KEYWORDS, and caches results in a Map (including misses).
- getCategoryColor(category) (exported): the matched color, or a fallback color from an 8-color list chosen by a stable string hash, so an unknown category keeps the same color.
- getCategoryIcon(category) (exported): the matched icon, or the generic Tag icon.
- withAlpha(hex, alpha) (exported): appends an alpha channel to a #RRGGBB color; returns the input unchanged if it is not that format; alpha is clamped to 0 to 1.

**HOW IT CONNECTS**
Imports many icons from lucide-react-native. Used by components.tsx (CategoryIcon), CategoryDonut.tsx, and by screens that list or chart categories.

**NOTES**
Category colors are fixed data and do not change with light or dark theme.

<a id="src-theme-categorydonut-tsx"></a>
### src/theme/CategoryDonut.tsx

**PURPOSE**
A donut chart of spending (or any amount) split by category, with a two-column legend underneath. It gives Home and the Categories page one shared look.

**KEY PARTS**
- DonutSlice (exported type): { category, total }.
- CategoryDonut (default export). Props: slices (sorted largest first), label (text above the total, default "Spent"), caption (optional line under the total), emptyText (shown when total is 0, default "Nothing to show"), size (default 170).
  - Draws an SVG ring: a faint track circle (theme bg2) then one arc per slice, colored by getCategoryColor. Slices get a 2 degree gap when there is more than one; a slice covering essentially the whole ring is drawn as a full circle; tiny slices are skipped.
  - Centre text shows the label, the rounded total in rupees (en-IN formatting, shrinks to fit) and the optional caption.
  - Legend: colored dot, category name, and percentage of total for each slice.
- Helpers polar, arc (SVG arc path math, starting at 12 o'clock) and formatRounded (rupee sign plus rounded Indian-grouped number).

**HOW IT CONNECTS**
Uses ThemeContext (useTheme, useStyles), the Theme type from palette, getCategoryColor from categories, and react-native-svg. Used by the Home and Categories screens.

**NOTES**
The stroke width is 13 percent of size. Legend percentages are rounded to whole numbers, so they may not sum to exactly 100.

<a id="src-theme-components-tsx"></a>
### src/theme/components.tsx

**PURPOSE**
A small library of shared, theme-aware UI building blocks used across the app: category icon tile, cards, hero card, gradient button, filter chip, icon button and a section label.

**KEY PARTS**
- CategoryIcon({ category, size = 44 }): a rounded square tile tinted at 15 percent alpha of the category color, with the category's icon in that color.
- Card({ style, children }): standard surface card with theme background, xl radius, hairline border, padding 16 and a card shadow.
- HeroCard({ style, children }): large gradient card (theme hero gradient, xxl radius, padding 20, glow shadow) with two translucent white decorative circles in the corners; the circles ignore touches.
- GradientButton({ title, onPress, icon, style, height = 52, disabled }): primary button with a left-to-right hero gradient, optional leading icon, bold white label, glow shadow; at half opacity and not pressable when disabled.
- Chip({ label, active, onPress, icon, style }): pill-shaped filter chip. Active uses the accent color with onAccent text; inactive uses the surface with a border. icon is a function that receives the current foreground color.
- IconButton({ onPress, children, size = 42, style }): square bordered button with a light shadow, for header actions such as back, refresh or more.
- SectionLabel({ children, style }): small uppercase, letter-spaced muted label for settings groups and form labels.
- heroStyles: styles for the decorative circles.

**HOW IT CONNECTS**
Uses useTheme from ThemeContext, getCategoryColor/getCategoryIcon/withAlpha from categories, cardShadow/glowShadow from palette, and GradientView. NameModal imports GradientButton from here; screens throughout the app use these components.

<a id="src-theme-fontscaling-ts"></a>
### src/theme/fontScaling.ts

**PURPOSE**
Limits how much the phone's system font size setting can enlarge text in the app. Very large system scales otherwise make labels overflow their tiles and buttons.

**KEY PARTS**
- MAX_FONT_SCALE (exported): 1.2. Text still follows the phone setting, but only up to 1.2 times the design size.
- A module-level loop that runs when the file is imported. For both React Native Text and TextInput it sets defaultProps.maxFontSizeMultiplier to MAX_FONT_SCALE, keeping any existing default props.

**HOW IT CONNECTS**
Uses only react-native. It has no component of its own; it takes effect as a side effect, so it needs to be imported once early (for example in the app entry file) before components render.

**NOTES**
It works by mutating defaultProps on the built-in components.

<a id="src-theme-gradientview-tsx"></a>
### src/theme/GradientView.tsx

**PURPOSE**
A View with a linear-gradient background, drawn with react-native-svg so no extra native gradient module is needed. It is the building block for all the purple hero cards, gradient buttons and selected states in the app.

**KEY PARTS**
- GradientView (default export). Props: colors (array of colors), style, start and end (0 to 1 fractions of the box; default top-left to bottom-right), children.
  - Gives each instance a unique gradient id from a module-level counter.
  - If only one color is given, it is duplicated so the gradient still works.
  - Measures itself with onLayout and then renders an SVG with a Rect of exact pixel size filled by the gradient (comment explains percentage sizes left unpainted strips on some Android devices). Layout changes under half a pixel are ignored.
  - The View's backgroundColor is the first color, so it looks right before the first layout.
  - Children are rendered on top. The container has overflow hidden, so a borderRadius in style clips the gradient.
- styles: base (overflow hidden, zIndex 0 to form a stacking context) and fill (absolute, zIndex -1 so the gradient stays behind children, including web svg icons).

**HOW IT CONNECTS**
Uses only react-native and react-native-svg. Used by components.tsx (HeroCard, GradientButton), SectionCard.tsx, MonthPickerModal.tsx and likely other screens, usually with theme.gradients.hero.

**NOTES**
Stops are spaced evenly across the colors.

<a id="src-theme-monthpickermodal-tsx"></a>
### src/theme/MonthPickerModal.tsx

**PURPOSE**
A calendar-style month picker shown in a centered modal: year arrows at the top and a 4 by 3 grid of month buttons. Used wherever the app lets the user choose which month to view.

**KEY PARTS**
- Date helpers (exported): startOfMonth(d), isSameMonth(a, b), formatMonthYear(d) (for example "November 2026", en-US).
- MonthPickerModal (default export). Props: visible, value (currently selected month Date), onSelect(month), onClose, maxDate (months after it are disabled; defaults to the current month), title (default "Select month").
  - Keeps a local year state; when the modal opens it resets to the selected month's year.
  - Previous-year arrow always works; next-year arrow is disabled once the year reaches the max year.
  - Each month button: the selected month is drawn with a GradientView and white text; the current calendar month gets an accent border and accent text; months after the max are dimmed and disabled. Tapping calls onSelect with the first of that month, then onClose.
  - Footer link "Jump to this month" selects the current month and closes.
  - Tapping the backdrop closes the modal; the sheet absorbs taps.
- makeStyles: theme-aware styles.

**HOW IT CONNECTS**
Uses ThemeContext, palette's Theme type, GradientView, lucide icons. Used by screens with month filtering (for example Home, history, reports); the exported date helpers are likely reused there.

**NOTES**
There is no lower year limit.

<a id="src-theme-namemodal-tsx"></a>
### src/theme/NameModal.tsx

**PURPOSE**
A small dialog that asks "What should we call you?" so the user can set the name shown in the Home screen greeting. The text says the name stays on the phone.

**KEY PARTS**
- NameModal (default export). Props: visible, initialName, onSave(name), onClose.
  - Keeps local text state, reset to initialName each time the modal becomes visible.
  - Text input with autofocus, word capitalization, no autocorrect, maxLength set to MAX_NAME_LENGTH, and "done" on the keyboard submits.
  - Save (via the GradientButton, or pressing done) calls onSave(value) and then onClose(). A close (X) button just calls onClose.
  - Wrapped in a KeyboardAvoidingView (padding behavior on iOS only) over a dimmed backdrop.
- makeStyles: theme-aware styles.

**HOW IT CONNECTS**
Uses ThemeContext, the Theme type, GradientButton from components.tsx, and MAX_NAME_LENGTH from src/context/ProfileContext. Intended to be opened from the Home greeting; the parent decides how to persist the name (likely through ProfileContext).

**NOTES**
The value is passed to onSave as typed; trimming or validation, if any, is left to the caller.

<a id="src-theme-palette-ts"></a>
### src/theme/palette.ts

**PURPOSE**
Defines the "Aurora" design system values: the dark and light color palettes, shared gradients, corner radii and spacing, plus two shadow helper functions. Screens are meant to read colors from useTheme() rather than hard-coding hex values (except per-category and per-account colors, which are data).

**KEY PARTS**
- ThemeMode (type): 'system' | 'light' | 'dark'.
- ThemeColors (interface), documented per field: backgrounds (bg, bg2, surface, surface2, border), text colors (text, textMuted, textFaint, placeholder), brand colors (accent, accent2, accentSoft, onAccent, link), money status colors (debit, debitSoft, credit, creditSoft, warning, warningSoft), hero-card colors (heroText, heroMuted, heroGlass), and overlay, tabBar, shadow.
- Theme (interface): dark flag, colors, gradients (hero and accent color arrays), radius (sm 10, md 14, lg 18, xl 22, xxl 28, pill 999) and spacing (xs 4 to xl 20).
- Shared constants: gradients (hero is purple, indigo, sky blue; accent is purple to sky blue), radius, spacing. Both themes use the same ones.
- darkTheme and lightTheme (exported): complete Theme objects. Dark uses navy backgrounds with a violet accent; light uses pale backgrounds with a deeper purple accent.
- cardShadow(t, elevation = 3): returns shadow style props (color, offset, opacity, radius, Android elevation). Opacity is stronger in dark mode; Android elevation is 0 in dark mode.
- glowShadow(t): purple glow shadow for hero cards and primary buttons, stronger in dark mode, elevation 8.

**HOW IT CONNECTS**
Imported by ThemeContext (to pick the theme) and by every file in src/theme that builds styles (Theme type, cardShadow, glowShadow). It has no imports of its own.

<a id="src-theme-sectioncard-tsx"></a>
### src/theme/SectionCard.tsx

**PURPOSE**
Provides the expandable card used for each section of the Settings screen, plus a small warning box. A purple gradient header is the tap target; when open, the section's options appear inside the same card.

**KEY PARTS**
- SectionCard (named export). Props: title, meta (short summary under the title), icon (drawn in a glassy tile at the left), open, onToggle, collapsible (default true; when false the header is not tappable and shows no chevron, used for the SMS scan card), tone ('light' default or 'purple'), children.
  - Header shows icon tile, title, optional meta, and an up/down chevron when collapsible. The header button has accessibility label and expanded state.
  - tone 'light': purple gradient header, with children in a separate surface-colored panel below (bordered, rounded bottom corners) so inputs and buttons stay readable.
  - tone 'purple': the whole card, including children, sits on the purple gradient.
  - Wrapped in a glow shadow and rounded clip container; margin top 14.
- Warn (named export). Props: children, tone ('light' or 'purple'), style. Shows a warning emoji and text in a soft box (warningSoft background for light, heroGlass for purple).
- makeStyles: theme-aware styles.

**HOW IT CONNECTS**
Uses GradientView, ThemeContext, and palette (Theme type and glowShadow), plus lucide chevrons. Used by the Settings screen. The component is controlled: the parent owns the open state.

<a id="src-theme-themecontext-tsx"></a>
### src/theme/ThemeContext.tsx

**PURPOSE**
Holds the app's current theme (light or dark) in React context and persists the user's choice. Every themed component reads its colors from here.

**KEY PARTS**
- ThemeProvider: wraps the app. Loads the saved mode ('system', 'light' or 'dark') from AsyncStorage under the key '@smart_expense_tracker:theme_mode'. The mode 'system' follows the phone's color scheme via useColorScheme. It picks darkTheme or lightTheme accordingly and provides { theme, mode, setMode }. It renders nothing until the saved preference has loaded, to avoid a light-to-dark flash. setMode updates state and saves to storage, ignoring storage errors.
- useTheme(): returns the current Theme object (colors, gradients, radius, spacing).
- useThemeMode(): returns { mode, setMode }, for the Settings appearance picker.
- useStyles(factory): memoizes factory(theme), so components define a module-level makeStyles(t) and call useStyles(makeStyles). Styles rebuild only when the theme changes.

**HOW IT CONNECTS**
Uses palette (darkTheme, lightTheme, Theme, ThemeMode) and AsyncStorage. Nearly every component in src/theme and the screens use useTheme/useStyles; the root of the app mounts ThemeProvider; Settings uses useThemeMode.

**NOTES**
The default context value is the light theme with a no-op setMode, so components outside the provider still render.


---

## src/types/

<a id="src-types-index-ts"></a>
### src/types/index.ts

**PURPOSE**
Shared TypeScript types for the whole app: ledger, accounts, merchant rules, loans, budgets and investments. Types only, no runtime code.

**KEY PARTS**
Ledger and accounts:
- TransactionType: 'debit' | 'credit'. AccountType: 'bank' | 'credit_card' | 'cash'.
- Account: id, name, number (last 3-4 digits), type, openingBalance (bank), totalLimit (card), color; balanceAsOf (only transactions after this moment move the balance), openingOutstanding (cards), previousNumbers (CardNumberHistory list of replaced card numbers with replacedAt, so old SMS still link).
- Transaction: id, amount, currency, merchant, category, type, date (ISO), smsBody, account (parsed string like "x8504"), accountId (link to Account), isManual, notes, rawMerchant (original parsed name used for merchant rules), excluded (left out of spend/income totals, charts and budgets but still moves balances, e.g. self-transfers and card bill payments), transfer and transferId (money moved between own accounts; both sides share the id; never counted as spend or income, excluded is also set).
- MerchantRule: key (normalised parsed name), sourceMerchant, merchant, category, categoryType, updatedAt.
- Budget: monthlyLimit and categoryLimits per category.

Loans:
- LoanType (home, vehicle, personal, emi, education, gold, other); Loan (principal, annualRate, tenureMonths, emi, firstEmiDate, optional accountId and loanRef, autoTrackSms, color, createdAt, closedAt); LoanPayment (loanId, date, amount, kind emi|prepayment, source manual|sms|opening, optional transactionId, note).

Investments:
- InvestmentType (mf, stock, fd, epf, gold); FdCompounding; GoldPurity; SipPlan (amount, day 1-28, active, autoTrackSms, excludeFromSpends, accountId).
- Investment: shared fields (name, price/priceDate/priceSource, prevClose, priceHistory, closedAt) plus type-specific ones: mutual fund (schemeCode, fundHouse, sip), stock (symbol, exchange NSE/BSE, isin, bseCode, autoPrice), fixed deposit (bank, principal, annualRate, start/maturity dates, compounding), EPF (monthlyContribution, autoContribute, autoContributedTill, interestPostedFy), gold (purity), and accountId.
- InvestmentTxnKind (buy, sip, sell, dividend, contribution, interest, withdrawal); InvestmentTxn (investmentId, date, kind, amount, units, price, source manual|sms|opening|auto, estimated, transactionId, note).

**HOW IT CONNECTS**
Imported by the contexts (Expense, Loan, Investment), utils (smsParser, smsImport, accounts, loanMath, investMath) and screens. Persisted as JSON in storage.

**NOTES**
Cash is an AccountType and, with the transfer flag, supports ATM withdrawals as transfers from bank to cash. Fields marked optional were added later; older stored data may lack them (e.g. balanceAsOf missing means count every transaction; openingOutstanding missing means 0).


---

## src/utils/

<a id="src-utils-accounts-ts"></a>
### src/utils/accounts.ts

**PURPOSE**
Helpers for working with bank/card accounts: matching card numbers (including replaced cards) and computing an account's balance or credit-card outstanding from an opening figure plus later transactions.

**KEY PARTS**
- allNumbersOf(account): list of the account's current number followed by all earlier (expired) numbers from previousNumbers.
- findAccountByNumber(accounts, digits): finds the account whose current number equals the digits, otherwise one whose previousNumbers contains them. Empty digits gives undefined.
- txCardDigits(tx): strips non-digits from tx.account (e.g. "x7441" -> "7441").
- cardNumberInfo(account, tx): says which card number a transaction used and whether it has since been replaced. Returns number, expired flag, replacedAt and the current number; used to show "expired -> now" on old transactions.
- balanceStartTime(account): the moment from which transactions count. Uses balanceAsOf if valid; otherwise parses the creation timestamp out of ids shaped like "acct-<12+ digit ms>-..."; otherwise -Infinity (everything counts).
- AccountFigures / accountFigures(account, transactions): sums debits and credits for that account's transactions dated strictly after the start time. Bank-type accounts: balance = openingBalance + credits - debits. Credit cards: outstanding = openingOutstanding + debits - credits; balance (available limit) = totalLimit - outstanding; limit = totalLimit.

**HOW IT CONNECTS**
Uses the Account and Transaction types from ../types. Used by screens/contexts that show balances and card info. No storage or native modules.

**NOTES**
- Transactions on or before the balance start time are ignored, so editing the "balance as of" moment re-bases the account.
- For cards, credits (payments, refunds) reduce outstanding; debits (spends) increase it.
- Non-credit-card types (bank, and presumably cash) all use the bank formula.

<a id="src-utils-backup-ts"></a>
### src/utils/backup.ts

**PURPOSE**
Backup and restore of all app data. A backup is one JSON file holding a snapshot of every app key in secureStorage, encrypted with a user password (PBKDF2-SHA256 key derivation, AES-256-GCM). Restore replaces the data on the phone with the backup's contents.

**KEY PARTS**
- RESTORE_DONE_EVENT ('expense:restoreDone'): DeviceEventEmitter event fired after a restore so the app reloads its data.
- BackupError, WrongPasswordError: error classes ("Wrong password.").
- BackupSummary and summarize(data): counts of transactions, accounts, loans and investments in a data snapshot (reads the TRANSACTIONS and ACCOUNTS keys and keys ending ":loans_v1" / ":investments_v1").
- buildBackup(password): builds the file text. Despite the comment about optional encryption, it throws BackupError unless the password is at least 8 characters, so every backup is encrypted. Envelope contains app id, version 1, createdAt, summary (readable before the password is asked), KDF info (310,000 iterations, random 16-byte salt), random 12-byte IV and base64 ciphertext.
- shareBackup(password): writes the file to the cache directory (name expense-tracker-backup-YYYY-MM-DD.json) and opens the share sheet. Android/iOS only, not web.
- saveBackupToFolder(password): Android only; asks for a folder through the Storage Access Framework and writes the file there. Returns false if the user cancels.
- pickBackupFile(): opens the document picker, parses the file and validates it (right app id, numeric version, version not newer than supported, required fields present). Returns the envelope and file name, or null if cancelled.
- openBackup(envelope, password): decrypts (or reads plain data) and returns the key/value map. Wrong password or tampered ciphertext gives WrongPasswordError. Iteration counts outside 1..5,000,000 are rejected as damaged. Only keys starting with the app prefix and not device-only are kept.
- restoreData(data): refuses if the data has neither transactions nor accounts; removes all existing app keys except device-only ones, writes the backup, emits RESTORE_DONE_EVENT, returns the summary.

**HOW IT CONNECTS**
Uses secureStorage, STORAGE_KEYS, bytes.ts (base64/utf8), expo-file-system, expo-sharing, expo-document-picker, expo-crypto (random bytes), @noble ciphers/hashes. Used by the backup/restore settings screen; contexts listen to RESTORE_DONE_EVENT.

**NOTES**
- Key prefix is "@smart_expense_tracker:".
- Never backed up or touched by restore: keys matching app_lock or theme_mode (device only).
- Not backed up: SMS scan bookmarks (last_scan_at, scanned_sms_ids, last_sms_timestamp, last_scan_time). A restored phone therefore does a full inbox scan, which skips SMS already in the ledger.
- Older backups with fewer PBKDF2 iterations still open because the count is stored in the file.

<a id="src-utils-bytes-ts"></a>
### src/utils/bytes.ts

**PURPOSE**
Small byte and text helpers (base64, UTF-8) that do not depend on Buffer or TextEncoder, so they work in React Native / Hermes.

**KEY PARTS**
- toBase64(bytes): encodes a Uint8Array to padded base64, using lookup tables and chunked string building to stay fast on large data.
- fromBase64(string): decodes base64 to a Uint8Array; padding, newlines and any other non-alphabet characters are skipped.
- utf8Encode(string): string to UTF-8 bytes (via encodeURIComponent/unescape).
- utf8Decode(bytes): UTF-8 bytes to string, processed in 8192-byte chunks (via escape/decodeURIComponent).

**HOW IT CONNECTS**
Used by backup.ts for encryption (salt, IV, ciphertext and password bytes). May also be used by other code needing binary data. No storage or native modules.

**NOTES**
- Chunking of 8192 avoids call-stack limits from String.fromCharCode.apply on big arrays.

<a id="src-utils-confirm-ts"></a>
### src/utils/confirm.ts

**PURPOSE**
Cross-platform yes/no confirmation dialog returning a Promise, replacing the browser-only confirm() which does not exist in React Native.

**KEY PARTS**
- confirmAsync(title, message, confirmText='OK', cancelText='Cancel', destructive=false): resolves true if the confirm button is pressed, false on cancel or when the dialog is dismissed (back button, tap outside). On web it uses window.confirm with "title\n\nmessage". On native it uses Alert.alert, with the confirm button styled destructive when requested; a settled flag ensures it resolves only once.

**HOW IT CONNECTS**
Uses react-native Alert and Platform. Called from screens before delete/reset/restore actions.

**NOTES**
- Alert is cancelable, and onDismiss counts as cancel.

<a id="src-utils-debuglog-ts"></a>
### src/utils/debugLog.ts

**PURPOSE**
A small persistent on-device event log for troubleshooting (shown in Settings -> Diagnostics). It survives restarts and also captures what the background SMS task does while the app is closed.

**KEY PARTS**
- log(tag, msg): appends an entry (ISO time, tag, message cut to 300 chars). In dev builds also console.logs. Writes are chained through a promise queue so entries never overwrite each other; failures are swallowed.
- logError(tag, err): logs "ERROR name: message".
- getLogText(newestFirst=false): waits for pending writes, then returns the log as lines "DD-MM HH:MM:SS  [tag] message" (oldest first by default); returns "The log is empty." or "Could not read the log." as appropriate.
- clearLog(): removes the stored log.

**HOW IT CONNECTS**
Uses AsyncStorage directly (not secureStorage) under key '@debug_log_v1'. Used by diagnostics.ts, the SMS background task and import code, and the Diagnostics screen.

**NOTES**
- Keeps only the last 300 entries.
- Privacy: callers are expected to log counts and statuses only, never SMS text, merchants or amounts.
- The key is outside the app data prefix, so backups exclude it and restore or "Clear all data" do not erase it.
- Saved to storage (not memory) because the background task runs in a separate JS context.

<a id="src-utils-diagnostics-ts"></a>
### src/utils/diagnostics.ts

**PURPOSE**
Implements "Run SMS check": reports everything needed for bank SMS to reach the ledger (settings, permissions, native receiver activity) and performs a dry-run scan of the last 3 days that saves nothing. Output is counts and statuses only, never message text.

**KEY PARTS**
- DiagnosticsInput: transactions, accounts, liveAlertsEnabled, autoScanEnabled, ignorePersonalSenders, lastScanTime.
- getNativeReceiverLog(maxLines=40): reads livesms-receiver.log from the app document directory, written by the Android native receiver (config plugin plugins/withLiveSms.js). Returns the last lines, or explanatory text if missing/unreadable; empty string off Android.
- openBatterySettings(): opens Android's battery-optimisation settings intent, falling back to the app settings, so the app can be set to Unrestricted.
- runDiagnostics(input): builds a text report: platform, ledger counts, last scan; SETTINGS (live alerts, auto scan, ignore personal numbers); PERMISSIONS (Read SMS, Receive SMS, Notifications, expo notification permission, presence of the native Sms module with a list function); the last 15 lines of the native receiver log; then the dry run. The dry run reads the inbox since 3 days ago via getAllDeviceInboxSms, runs importSmsMessages with empty rules and trace on, and prints inbox count, newest SMS time, bank-like count, already in ledger, not a transaction, personal-number skips, and "WOULD BE NEW". It lists the 15 newest SMS (time, sender, bank-like or other, reason). Problems are flagged "NO  <-- problem". The report is also written to the debug log.

**HOW IT CONNECTS**
Uses smsImport.importSmsMessages, smsReader.getAllDeviceInboxSms, debugLog, expo-file-system, expo-notifications, PermissionsAndroid, NativeModules.Sms, Linking.

**NOTES**
- Verdict reasons decoded: new, dup-id, dup-text, dup-ref, dup-sameday, not-transaction, receipt-duplicate (repeats a bank debit, lender receipt), personal-sender.
- If the native log has no line for a new SMS, Android never delivered it (battery restriction, RCS chat).
- Non-Android platforms only print "SMS features only work on Android."

<a id="src-utils-emireminders-ts"></a>
### src/utils/emiReminders.ts

**PURPOSE**
Schedules local notifications reminding the user of upcoming loan EMIs.

**KEY PARTS**
- requestReminderPermission(): sets up the notification handler and Android channel, returns true if notification permission is already granted or the user grants it; false on web or error.
- cancelEmiReminders(): cancels every scheduled notification whose data.tag is 'emi-reminder'.
- scheduleEmiReminders(loans): does nothing on web or without permission. Cancels existing EMI reminders, then for each loan (LoanView) that has a nextDue date and is not closed, schedules one notification 2 days before the due date at 9:00. Skips reminders whose time has already passed. Title "<loan name> EMI due in 2 days"; body "<rupee EMI amount> to <lender> on <day month>"; data carries tag and loanId.

**HOW IT CONNECTS**
Uses expo-notifications and the LoanView type from context/LoanContext. Called when loans change or from loan settings. Android channel id 'emi-reminders' (named "EMI reminders", default importance). Foreground notifications are shown via a handler (alert, no sound, no badge).

**NOTES**
- One reminder per loan, only for the next EMI; rescheduled whenever called.
- Only reminders tagged emi-reminder are removed, so other scheduled notifications are untouched.

<a id="src-utils-format-ts"></a>
### src/utils/format.ts

**PURPOSE**
Shared number, date and form-input helpers using Indian formatting, mainly for the Investments and loan screens.

**KEY PARTS**
- inr(n): rupee amount rounded, Indian digit grouping, true minus sign for negatives (e.g. ₹1,23,456).
- price(n): rupee with 2 decimals (up to 4 when under 100), for prices, NAVs, per-gram rates.
- compact(n): ₹1.25Cr for 1 crore and above, ₹8.42L for 1 lakh and above, otherwise inr.
- signedInr(n): +₹1,240 / −₹560.
- pct(f, digits=1): fraction to signed percent (+18.6%). pctPlain(f): percent with no plus sign.
- qty(n, maxDigits=3): quantity without trailing zeros.
- fmtDay, fmtFull, fmtMonth, fmtSmart: en-IN date strings ("5 Dec", "5 Dec 2024", "Dec 2024"; smart omits the year if current year).
- timeAgo(ms, now): "just now", "N min ago", "N h ago", "N day(s) ago".
- daysBetween(a, b): whole calendar days from a to b.
- toDmy(date): DD-MM-YYYY, empty string for invalid dates.
- formatDmyInput(text): auto-inserts dashes while typing digits (max 8 digits).
- parseDmy(text): strict DD-MM-YYYY to a local midday Date; null if not real or year outside 1970-2100.
- parseNum(text): removes commas and parses; empty gives NaN.
- isPos(n): finite and greater than zero.

**HOW IT CONNECTS**
Pure functions, no storage or native modules; used by many screens and utils.

**NOTES**
- Parsed dates are set to 12:00 local to avoid timezone day shifts.

<a id="src-utils-goldservice-ts"></a>
### src/utils/goldService.ts

**PURPOSE**
Computes an approximate 22K gold rate per gram in INR from free public sources (no API key), for auto-pricing gold investments.

**KEY PARTS**
- GOLD_MARKUP (0.173): Indian markup over international price (duty, GST, local premium), calibrated on 18 Nov 2026; to be retuned if the app drifts from the market.
- GOLD_DISCLAIMER: text shown to users that the rate is approximate and may differ from the jeweller's.
- GoldRate: perGram22, optional prevPerGram22, date (ISO), usdPerOz, usdInr.
- TRACKED_PURITY ('22K').
- isAutoGold(inv): true when the investment is type gold, purity 22K, autoPrice not false, and not closed.
- fetchGoldRate(): fetches gold USD/oz and USD/INR in parallel. Gold: gold-api.com (previous close from Yahoo GC=F when available), falling back to Yahoo GC=F. USD/INR: Yahoo INR=X, falling back to open.er-api.com. Formula: USD/oz x USD/INR / 31.1035 x (1 + markup), then x 22/24, rounded to 2 decimals. Throws "Could not get the gold price. Check your internet connection." if either source set fails.

**HOW IT CONNECTS**
Uses fetch with a 20 second abort timeout. Used by the investments context/screens to refresh auto-priced gold holdings.

**NOTES**
- Not the IBJA or jeweller rate; always show as approximate.
- Only 22K is auto-tracked; other purities keep a hand-entered rate.

<a id="src-utils-investmath-ts"></a>
### src/utils/investMath.ts

**PURPOSE**
Pure investment maths: holding figures (units, cost, value, gain, returns), FD maturity, EPF accrued interest, XIRR, value-over-time series for charts, and SIP date helpers. No React, no storage.

**KEY PARTS**
- INVESTMENT_TYPES ['mf','stock','epf','fd','gold'], INVESTMENT_TYPE_LABEL and INVESTMENT_TYPE_SHORT: display order and names.
- HoldingStats: units, invested, current, gain, gainPct, avgCost, realised, dividends, totalIn, totalOut, xirr, since, plus FD maturityValue/daysToMaturity, EPF accruedInterest, and priceStale.
- holdingStats(inv, txns, now): the main function. Works on the transactions of that investment, by type:
  * FD: uses fdFigures; invested = principal (0 once closed), current = accrued value; closed FD books its gain as realised; XIRR used when 30+ days elapsed, otherwise the stated rate.
  * EPF: balance = contributions/buy + interest credits - withdrawals; accrued interest for the current FY is added to current; invested = contributions - withdrawals.
  * MF/stock/gold: replays buys/SIPs/contributions and sells with the average-cost method (replayUnits), current = units x price, realised profit tracked. priceStale when units are held and price is missing or older than 4 days (MF), 10 days (stock) or 30 days (gold).
- fdValueAfter(principal, rate, days, compounding): compound (monthly, quarterly default, half-yearly, yearly) or simple interest on a 365-day year. COMPOUNDING_LABEL gives labels.
- fdFigures(inv, now): principal, current value, maturity value, term, elapsed, days to maturity, progress (elapsed capped at term and at the close date).
- fyStart(d): 1 April of the Indian financial year containing d.
- epfInterestForYear(txns, rate, fy, asOf): monthly running-balance interest as EPFO does; opening balance earns each elapsed month, new contributions earn from the month after (opening-balance entries dated the 1st earn from their own month); interest entries are excluded. Result never negative.
- xirr(flows): annualised return for dated cash flows; needs at least one negative and one positive flow and a span of 1+ day; Newton iteration with bisection fallback between -99.9% and +1000%; null if not computable.
- holdingCashFlows(inv, txns, current, now): investor-view flows (buys negative, sells/withdrawals/dividends positive, FD principal at start) plus current value as final inflow (dated closedAt if closed). EPF interest entries skipped.
- sampleDates(from, to, count) and holdingSeries / portfolioSeries: invested and value at each date for charts, using price history (binary search for latest price on or before the date); without history intermediate points are flat at cost and the last point uses today's price; FD and EPF handled specially.
- nextSipDate(day, now): next monthly SIP date (day clamped 1-28, 9:00) on or after today.
- monthlyDatesBetween(day, after, now): monthly dates (noon) after a given month up to now, used to catch up missed SIPs.
- DEFAULT_EPF_RATE 8.25.

**HOW IT CONNECTS**
Uses types from ../types and daysBetween from ./format. Used by the investments context/screens, charts, and SIP reminder logic.

**NOTES**
- Buy, sip, contribution are inflows; sell and withdrawal are outflows; dividends count in totalOut.
- Selling more than held is capped at units held; when units fall below 1e-9 cost resets to zero.

<a id="src-utils-loanmath-ts"></a>
### src/utils/loanMath.ts

**PURPOSE**
Pure loan maths for a standard reducing-balance loan: EMI, splitting payments into principal and interest, months left, remaining interest, and due-date helpers.

**KEY PARTS**
- LoanTerms (principal, annualRate, tenureMonths, optional lender emi) and LoanPaymentLike (date, amount, kind 'emi' or 'prepayment').
- calculateEmi(principal, rate, months): standard formula rounded to the rupee; zero rate gives principal/months; 0 for invalid input.
- monthsToClear(balance, rate, emi): number of EMIs to clear a balance at a fixed EMI via logarithm; Infinity if EMI does not cover monthly interest; a leftover below 5 percent of one EMI is absorbed into the last EMI.
- remainingInterest(balance, rate, emi): simulates the remaining schedule and sums interest (max 1200 months).
- loanStatus(terms, payments): sorts payments by date and replays them. For an EMI payment, interest = balance x monthly rate, principal = rest (capped at balance); the last EMI absorbs rounding leftovers. A prepayment is all principal and keeps the EMI unchanged, so the loan ends sooner. Payments after the loan is cleared get zero split. Returns emi, outstanding, principalPaid, interestPaid, emisPaid, monthsLeft, interestRemaining, totalPaid, totalInterest, progress (0..1), closed (outstanding <= 0.5) and per-payment splits with running balance and EMI number.
- addMonths(date, n): adds months, clamping the day (31 Jan + 1 month = end of Feb).
- emiDueDate(firstEmiDate, n), nextDueDate(firstEmiDate, status), expectedEndDate(firstEmiDate, status): due date of EMI n, next unpaid EMI (null if closed), and projected closing date.
- daysUntil(d, now): calendar days from today (negative = overdue). monthsBetween(from, to): whole elapsed months.

**HOW IT CONNECTS**
No dependencies. Used by context/LoanContext (LoanView), loan screens and emiReminders.ts.

**NOTES**
- If the lender's EMI is supplied it overrides the formula.
- Amounts rounded to 2 decimals during replay.

<a id="src-utils-merchantrules-ts"></a>
### src/utils/merchantRules.ts

**PURPOSE**
Helpers for user-defined merchant rules: remembered display names and categories applied to newly parsed transactions.

**KEY PARTS**
- UNKNOWN_MERCHANT: the string 'Unknown Merchant'.
- merchantKey(name): lower-cased, trimmed, whitespace-collapsed key used for rule lookup.
- txMerchantKey(tx): key of the merchant as originally parsed (rawMerchant, else merchant), so a rule keeps matching after the user renames the transaction.
- isRuleableKey(key): false for empty keys and the Unknown Merchant key.
- applyMerchantRule(parsed, rules): returns rawMerchant (the parsed name), merchant (the rule's display name if present), and category. The rule's category is applied only when the rule has no categoryType or it equals the parsed transaction type.

**HOW IT CONNECTS**
Uses types MerchantRule, Transaction, TransactionType. Used by smsImport.ts and the transaction editing/context code that stores rules (rules map keyed by merchantKey).

**NOTES**
- Unknown Merchant can never become a rule, otherwise all unknown SMS would match.
- A Food rule set on debits does not recategorise a refund credit.

<a id="src-utils-navservice-ts"></a>
### src/utils/navService.ts

**PURPOSE**
Mutual fund NAV service (NAV = net asset value per unit). Downloads AMFI's daily NAV file for latest NAVs and scheme search, and fetches NAV history from mfapi.in for charts. Also decides when a newer NAV should be available.

**KEY PARTS**
- SchemeNav: code, name, fundHouse, nav, ISO date.
- parseNavDate(s): "13-Nov-2026" or "13-11-2026" to an ISO string at local midday; null if invalid.
- parseAmfiFile(text): parses NAVAll.txt (semicolon lines). Handles the 8-field format (code; ISIN; ISIN; name; plan; option; NAV; date, name joined with plan and option) and the older 6-field format. Non-semicolon lines are section headings; the ones that are not scheme-type headings become the current fund house. Rows with non-numeric ("N.A.") or non-positive NAVs, or bad dates, are dropped.
- loadAllNavs(force): downloads and parses the AMFI file (45 s timeout), cached in memory for 6 hours; concurrent calls share one request; throws if fewer than 100 schemes parsed ("NAV file looks incomplete").
- latestNavs(codes, force): map of scheme code to latest SchemeNav.
- searchSchemes(query, limit=25): word-based name/fund-house search. A 5-6 digit query is treated as an exact scheme code. Ranking: Growth +3, Direct +2, IDCW/dividend/bonus -2, NAV older than 30 days before the newest date -5 (matured or stale), name starting with first word +1; ties by shorter name.
- fetchNavHistory(code): full history from https://api.mfapi.in/mf/{code}, oldest first, invalid rows removed.
- expectedNavDay(now): newest NAV date AMFI could have published, treating NAV as available from 9 PM IST on weekdays; otherwise previous weekday. Market holidays are not known.
- navsBehind(priceDates, now): true if any fund's price date is missing or older than expectedNavDay.
- navOn(history, date): NAV on or just before a date (12 hour tolerance); null if before the first NAV.
- thinHistory(rows): keeps daily rows for the last 400 days and one row per week before that, to save storage.

**HOW IT CONNECTS**
Uses fetch only. Used by the investment context and mutual fund add/refresh screens. The cache lives in memory only (no storage keys).

NOTE
Despite the name, this file is about mutual fund NAVs, not navigation.

<a id="src-utils-notificationtext-ts"></a>
### src/utils/notificationText.ts

**PURPOSE**
Builds the wording of "new transaction" notifications. Pure logic with no phone APIs; the actual sending is in txNotifications.ts.

**KEY PARTS**
- NotificationContext: all (full ledger including the new transactions), accounts, optional categoryLimits (per-category monthly limits), optional now.
- BuiltNotification: title, body, optional transactionId (tapping opens it).
- categoryEmoji(category): emoji for known categories (Food, Shopping, Travel, Utilities, Others, Income, Salary, Interest, Refunds, Cashback); a tag emoji otherwise.
- buildTransactionNotifications(txs, ctx): returns nothing for an empty list; one grouped notification when more than 3 transactions; otherwise one notification per transaction.
  * Single: title "₹X spent at <merchant>" for debits or "₹X credited from <merchant>" for credits. Body first line is the account label ("<account name> (<number>)", or "A/c (digits)" if the SMS was not matched to an account) then the category with emoji, separated by wide spaces; then a blank line and stat lines: "Spent today" / "Received today" (or "on <date>" if the transaction is not from today), "This month", and for debits only a category budget line, "N left of limit" or "over by N (limit)", when a positive limit is saved for that category.
  * Group: title "N new transactions", body with Spent and Received totals, then up to 6 lines, then "and N more".

**HOW IT CONNECTS**
Uses Account and Transaction types. Called by txNotifications.ts.

**NOTES**
- Totals count only transactions of the same type (debit vs credit) as the one shown, and skip those flagged excluded; today and month are measured relative to the transaction's own date.
- Any type other than credit is treated as a debit in wording.

<a id="src-utils-reports-ts"></a>
### src/utils/reports.ts

**PURPOSE**
Builds shareable reports for a chosen set of sections and a date range, as a PDF (HTML turned into a PDF by expo-print) or an Excel .xlsx file, and delivers them (share sheet, save to folder, or browser download/print). Everything is generated on the phone from the app's own data; nothing is uploaded.

**KEY PARTS**
- Types: ReportSection ('summary' | 'transactions' | 'investments' | 'loans'), ReportFormat ('pdf' | 'xlsx'), ReportRange (from, to, label; null side = unlimited), ReportInput (sections, range, transactions, accounts, budgetLimits, loans, loanPayments, investments, optional profileName), RangePreset and RANGE_PRESET_LABEL (This month, Last month, Last 3 months, This financial year, Last financial year, All time, Custom dates), ReportDelivery ('download' | 'share'), ReportError.
- parseDateInput(s): accepts YYYY-MM-DD or DD-MM-YYYY (also with slashes); null if not a real date.
- resolveRange(preset, customFrom, customTo, now): returns a ReportRange or an error message string (custom needs both dates, start not after end). Financial year starts 1 April.
- buildReportHtml(input): the PDF HTML. A banner with title, range and generation date; Summary (income, spent, net savings, savings rate, donut chart and category table with budget bars, daily bar chart for single-month ranges, top 8 merchants); Transactions table (marks "not counted" ones); Investments (invested, current value, gain, per-holding table, note that values are as of today, plus gold disclaimer when gold uses the approximate rate); Loans (outstanding, monthly EMIs of active loans, per-loan table with amount paid in the period). Text is HTML-escaped. Sections after the first start on a new page.
- buildReportSheets(input): the Excel sheets: Summary (KPI rows, category table with formulas for % of budget and a total), Transactions (signed amounts, Counted yes/no column, net of counted via SUMIF, frozen header and filter), Investments (units, invested, current, gain formulas, gain %, XIRR, since, totals), Loans (per-loan table with totals) and Loan payments (every payment in the range, source SMS / Opening / Manual).
- exportReport(input, format, delivery='share'): requires at least one section. Web: PDF is printed from a hidden iframe (browser print dialog has Save as PDF); xlsx is downloaded. Native: builds the file in the cache directory (PDF via Print.printToFileAsync then moved; xlsx via buildXlsx and base64), then either saves to a user-chosen folder (Android, via the Storage Access Framework; returns false if the user cancels the picker) or opens the share sheet. The cache copy is deleted after a folder save. File name is "expense-report-" plus the slugified range label.

**HOW IT CONNECTS**
Uses xlsx.ts (buildXlsx), bytes.ts (toBase64), investMath (INVESTMENT_TYPE_LABEL), goldService (GOLD_DISCLAIMER), LoanView and InvestmentView types from the contexts, expo-print, expo-sharing, expo-file-system. Used by the reports screen.

**NOTES**
- Totals (income, spent, categories, merchants, daily chart) skip transactions flagged excluded (self-transfers, card bill payments, ATM withdrawal transfers); they are still listed in the transactions section marked "not counted".
- Budgets are monthly, so budget comparison and the daily chart appear only when the range is exactly one calendar month starting on the 1st.
- Investment values are as of today, not as of the chosen dates.

<a id="src-utils-senderfilter-ts"></a>
### src/utils/senderFilter.ts

**PURPOSE**
Decides whether an SMS sender is a person's phone number rather than a bank or service header, so the app can optionally ignore messages from personal numbers.

**KEY PARTS**
- isPersonalNumber(sender): returns true only for mobile-number style senders.
  * Empty or missing: false.
  * Anything containing a letter (e.g. JM-HDFCBK-S, VM-ABCABH-S): false, since headers are registered with letters.
  * Short codes (56161, 1909), toll-free (1800...) and landlines (022...): false.
  * Masked or odd text (e.g. "******0425") that is not purely digits with optional leading plus: false.
  * Numbers written with a plus sign: true when 8 to 15 digits (international).
  * Indian mobile: 10 digits starting 6-9, optionally prefixed with 0, 91 or 0091: true.
  Spaces, dashes, dots and parentheses are ignored.

**HOW IT CONNECTS**
Pure function, no dependencies. Used by smsImport.ts (verdict 'personal-sender' when the ignorePersonalSenders setting is on) and by the live-SMS path.

**NOTES**
- Purpose is to skip UPI "money sent by a friend" style texts or chats from individuals when the user chooses to.

<a id="src-utils-sipreminders-ts"></a>
### src/utils/sipReminders.ts

**PURPOSE**
Schedules local notifications reminding the user the day before each active SIP (systematic investment plan) is due.

**KEY PARTS**
- requestSipReminderPermission(): sets the notification handler and Android channel, returns true if permission is granted or newly granted; false on web or error.
- cancelSipReminders(): cancels all scheduled notifications whose data.tag is 'sip-reminder'.
- scheduleSipReminders(investments): returns without permission or on web. Cancels old SIP reminders, then for each investment with an active SIP that is not closed: finds the next SIP date (nextSipDate from investMath), subtracts 1 day and sets 9:00; if that time has already passed, uses next month's date instead. Schedules title "SIP tomorrow · ₹amount" and body "<name> on <day month>. Keep the balance ready." with data tag and investmentId.

**HOW IT CONNECTS**
Uses expo-notifications, InvestmentView from context/InvestmentContext and nextSipDate from investMath.ts. Android channel 'sip-reminders' ("SIP reminders"). Foreground notifications display as alerts without sound.

**NOTES**
- One reminder per SIP (only the next occurrence); rescheduled on each call.
- Same pattern as emiReminders.ts.

<a id="src-utils-smsimport-ts"></a>
### src/utils/smsImport.ts

**PURPOSE**
Turns device SMS messages into ledger transactions while skipping anything already recorded. It is shared by the inbox scan and the live background SMS handler so both behave the same. The function is pure: it returns what to save, it does not save.

**KEY PARTS**
- extractReference(text): finds the bank's own payment reference (UPI Ref, Ref No, RRN, UTR, Txn ID, IMPS/NEFT/RTGS ref, Union Bank "by MB <ref>", or "UPI/DR/<digits>"). A reference must have 6+ letters/digits and contain a digit. Returns upper-case or null.
- ImportContext: transactions (already saved), accounts, rules (merchant rules), optional trace, optional ignorePersonalSenders.
- SmsVerdict: per-SMS decision (id, sender, timestamp, rough bankLike flag, verdict, matchTime of the matching ledger entry). Verdicts: new, dup-id, dup-text, dup-ref, dup-sameday, not-transaction, receipt-duplicate, personal-sender. Recorded only when trace is on; contains no message text.
- ImportOutcome: scanned, personalSkipped, bankLike, notTransaction, duplicates, imported (new transactions), merged (new plus existing, newest first), verdicts.
- smsTransactionId(msg): 'tx-sms-<smsId>-<timestamp>'.
- importSmsMessages(messages, ctx): per message, in order:
  1. If ignorePersonalSenders and the sender is a personal mobile number, skip (personal-sender).
  2. Count it as bank-like if it matches a rough regex (debited, credited, a/c, acct, upi, neft, imps, avl bal).
  3. Skip if the id already exists (dup-id).
  4. parseSMS; if null it is not a transaction (OTP, offer, reminder, recharge receipt etc.) and is counted as notTransaction.
  5. Skip if the same SMS text (case-insensitive) is already stored (dup-text).
  6. Skip if the same reference + amount + type is already stored (dup-ref).
  7. Skip if same amount + merchant + type on the same day matches an existing entry (dup-sameday), where a hand-entered entry always matches; if both have references, equal references match and different ones do not; otherwise they must be within 30 minutes.
  8. Link account by last digits via findAccountByNumber (current or old card number).
  9. Apply the user's merchant rule (renamed merchant / category), keeping rawMerchant.
  10. Build the Transaction (isManual false, currency default INR, date from SMS timestamp).
  11. ATM withdrawal: a debit that isAtmWithdrawal becomes a transfer: category "Cash Withdrawal", transfer and excluded flags set, transferId 'xfer-<id>'. If a cash account exists, a matching credit "ATM withdrawal" entry (id '<id>-cash') is added to the cash account with the same transferId, also transfer and excluded. So the cash is not counted as spending but the cash account balance rises.
  12. Remember the new entry so later messages in the same batch dedupe against it.
  After the loop, new and existing are sorted newest first and dropPaymentReceiptDuplicates removes lender "thank you for your payment" receipts that repeat a bank debit; those are counted as duplicates and their verdict changes to receipt-duplicate.

**HOW IT CONNECTS**
Uses smsParser (parseSMS, dropPaymentReceiptDuplicates, isAtmWithdrawal), merchantRules, accounts (findAccountByNumber), senderFilter, and the DeviceSms type from smsReader. Used by the transactions context for scans, the live/background SMS task, and diagnostics.ts (dry run with trace).

**NOTES**
- Duplicate tests protect against re-scanning the inbox, restored backups, re-sent alerts and the bank plus lender double SMS.
- Two same-amount payments to the same merchant hours apart are kept as two transactions when they have different references or are more than 30 minutes apart.

<a id="src-utils-smsparser-ts"></a>
### src/utils/smsParser.ts

**PURPOSE**
The SMS parsing engine. Decides whether a text message is a completed bank/card transaction, and if so extracts amount, currency, debit/credit direction, account digits, merchant and category. It also holds helper checks used elsewhere: ATM withdrawal detection, payment-receipt detection and de-duplication, and re-parsing of old saved transactions.

**KEY PARTS**
- parseSMS(body): main entry; returns a partial Transaction (amount, currency, merchant, category, type, account, smsBody, isManual false) or null. Steps:
  1. Must contain a financial keyword (debited, credited, spent, charged, paid, payment, withdrawn, withdrawal, received, refund, txn, transfer, transacted, purchase, sent, send, used for/at) or a Dr/Cr marker next to an amount, and at least one digit.
  2. isNonTransactionSms(text) rejects it (see below).
  3. Type via detectTransactionType.
  4. Amount from a series of patterns (e.g. "debited by 500", currency symbol then decimal/integer, number then currency, or a bare decimal fallback); currency detected from Rs/INR/USD/EUR/GBP/symbols, default INR. No amount means null.
  5. Account: last 3-4 digits after "A/C", "Acct", "Card", "ending", "xx", or masked asterisks, returned like "x1234".
  6. Merchant via extractMerchant, category via categorizeMerchant.
- isNonTransactionSms(text): true for things that are not completed transactions:
  * Recharge receipts: "recharge of ... is successful/completed" with no debited/spent/withdrawn/deducted word. The money already left via the bank debit SMS, so this receipt is ignored.
  * OTP / verification code messages (a standing "never share OTP/PIN/CVV" warning is stripped first so real alerts are not rejected).
  * Bill reminders ("is due", "pay by", minimum due), future debits ("will be debited"), payment requests/collect requests, failed/declined/unsuccessful transactions.
  * Promotions: cashback, coupon, promo code, "% off", T&C, pre-approved loan, congratulations/winner, "shop now", limited time offers, "tap/click here", and links without an account reference. A promo-looking message is still accepted when it references the user's account/card AND uses completed wording (debited, credited, spent...), unless 3 or more promo signals appear.
- detectTransactionType(text): debit or credit decided by whichever indicator word comes first (debit words: debited, spent, withdrawn, charged, deducted, purchase, transferred, sent, paid, used for/at; credit words: credited, received, refund, deposited, added). Dr/Cr next to an amount counts. Default is debit. Example: "Acct XX931 debited ... Chicken and mut credited" is a debit.
- extractMerchant(text, type): tries lead-in phrases in priority order (merchant name:, ICICI "; payee credited", Union Bank "by MB <ref> payee", payee/beneficiary, paid/sent/transferred to, received/credited from, spent on/at, at, to [VPA], by/from (credits only), info:), ends at stop words or punctuation. Rejects noise (account words, bank names, amounts, bare numbers, footer wording like "report to your bank immediately"). Falls back to bank fee names (SMS Alert Charges, ATM Charges, Annual Card Fee, Min Balance Charges, Bank Charges (GST), Bank Charges), then a list of known brands (Netflix, Amazon, Uber, Zomato, Swiggy...), else "Unknown Merchant". Names are title-cased; UPI IDs (with @) are lower-cased as is.
- categorizeMerchant(merchant, smsText, type): credits become Salary, Interest (interest/dividend), Refunds, Cashback, or Income. Debits are matched by keyword lists in order: Food, Shopping, Travel, Utilities, else Others.
- isPaymentAcknowledgement(text): true for lender/biller/insurer receipts such as "Thank you for payment of Rs... towards the loan account", "payment of Rs X received/credited", "we have received your payment", or merchant "payment confirmed/successful" messages (bank debit alerts with account references are excluded from the merchant-confirmation case).
- dropPaymentReceiptDuplicates(list): removes (non-manual) receipt transactions that match a bank debit with the same amount (within 1 rupee) within 4 days; each debit can match only one receipt. A receipt with no matching debit is kept as the only record.
- isAtmWithdrawal(text): true for ATM WDL/withdrawal/cash, ATMWDL, cash withdrawal, withdrawn near ATM, NFS cash; false if the text mentions charges, chrgs or fee (an ATM fee is not a withdrawal).
- explainRejection(body): plain-English reason parseSMS would reject a message, or null if it would accept it; used by the SMS tester page, follows the same order of checks.
- reparseSmsTransaction(tx, categoryFits): re-checks the debit/credit direction of an old SMS-made transaction; if it changed, updates type, merchant (unless user renamed it), and category (kept if categoryFits says it still fits).

**HOW IT CONNECTS**
Used by smsImport.ts (parseSMS, dropPaymentReceiptDuplicates, isAtmWithdrawal), the SMS tester screen (explainRejection), and transaction migration/repair code (reparseSmsTransaction). Uses only types from ../types. No storage or native modules.

**NOTES**
- ATM withdrawals are flagged here; smsImport turns them into bank-to-cash transfers.
- Merchant lead-ins "from" and "by" apply to credits only, because on debits "from" introduces the user's own account.
- Account digits are returned as "x" plus digits and are later matched to accounts by smsImport.

<a id="src-utils-smspermissionhelp-ts"></a>
### src/utils/smsPermissionHelp.ts

**PURPOSE**
Shows a helpful alert when SMS access is missing, explaining the fix. Particularly covers Android 13+ "restricted settings" that block SMS permission for apps installed from an APK file.

**KEY PARTS**
- showSmsPermissionHelp(err): returns false if err is not a SmsPermissionError (so the caller handles it otherwise). Returns true after showing an alert:
  * status 'denied': simple alert asking the user to tap Scan again and choose Allow.
  * otherwise (blocked): on Android 13+ (API 33), a step-by-step guide: open settings -> Permissions -> SMS -> Allow, then in App info use the top-right menu "Allow restricted settings", then allow SMS again, return to the app, with a reinstall hint if the menu option is missing. On older versions, a short instruction. The alert has Cancel and "Open settings" buttons.

**HOW IT CONNECTS**
Uses SmsPermissionError and openAppSettings from smsReader.ts, plus Alert and Platform. Called by screens that run SMS scans after a failure.

**NOTES**
- Text mentions the scan starts automatically when the user returns.

<a id="src-utils-smsreader-ts"></a>
### src/utils/smsReader.ts

**PURPOSE**
Reads the real SMS inbox from the Android device and manages the SMS runtime permissions. Android only.

**KEY PARTS**
- DeviceSms: id, sender, body, timestamp (epoch ms).
- SmsPermissionStatus: 'granted' | 'denied' | 'blocked' | 'unavailable'.
- requestSmsPermission(): non-Android returns 'unavailable'. If READ_SMS is already granted it also requests RECEIVE_SMS and returns 'granted'. Otherwise shows the permission dialog (explaining messages never leave the phone); GRANTED gives 'granted' (and requests RECEIVE_SMS), NEVER_ASK_AGAIN gives 'blocked', other results 'denied'. Errors give 'blocked'.
- requestReceiveSmsPermission(): requests RECEIVE_SMS, which lets Android hand each new SMS to the app live, even when the app is closed.
- hasReceiveSmsPermission(), hasSmsPermission(): check the permissions without prompting.
- openAppSettings(): opens the app's system settings page.
- SmsPermissionError: error carrying the status; message differs for blocked.
- getAllDeviceInboxSms(minDate?): checks/requests permission (throws SmsPermissionError if not granted), then reads the inbox newest first in pages of 500 until a short page. Optional minDate (epoch ms) limits to messages at or after that time; omitted means every SMS.
- listInboxPage (internal): calls NativeModules.Sms.list (react-native-get-sms-android) with a JSON filter (box inbox, maxCount, indexFrom, optional minDate), and maps rows to DeviceSms (id from _id, sender from address or 'Unknown', body, timestamp from date). If the native module is missing it warns and returns an empty list.

**HOW IT CONNECTS**
Used by the transactions context scan, diagnostics.ts, smsPermissionHelp.ts and smsImport (type only). Native module: Sms (react-native-get-sms-android). Permissions: READ_SMS, RECEIVE_SMS.

**NOTES**
- Paging avoids one huge payload across the native bridge.
- Non-Android platforms return an empty list.

<a id="src-utils-spendsummary-ts"></a>
### src/utils/spendSummary.ts

**PURPOSE**
The phone-facing side of spend summary notifications (daily, weekly, monthly, quarterly). It saves the user's on/off choices and schedules the notifications with Android, using the plan and wording from spendSummaryCore.ts.

**KEY PARTS**
- Re-exports SUMMARY_PERIODS, DEFAULT_SUMMARY_PREFS and the SummaryPeriod / SummaryPrefs types from spendSummaryCore.
- loadSummaryPrefs(): reads prefs from secureStorage key '@spend_summary_prefs_v1'; returns kinds merged over defaults plus an enabled flag. If nothing is stored, the master switch is off (turning it on needs a deliberate tap to request permission).
- saveSummaryPrefs(prefs): stores { enabled, kinds }.
- requestSummaryPermission(): sets up handler and Android channel ('spend-summary', "Spend summaries"), returns true if granted, false if the system can no longer ask or on web or error.
- cancelSpendSummaries(): cancels every scheduled notification whose data.tag is 'spend-summary'.
- syncSpendSummaries(txs, prefs): rebuilds the schedule from the current ledger: cancels existing summaries, and if enabled and permission is granted, schedules each planned item with a stable id, title, body, data (tag, period) and a date trigger. Overlapping calls are merged: the latest request wins and a rerun flag loops until done, so bursts of ledger changes cannot leave duplicates. Results and errors go to the debug log (tag 'summary').

**HOW IT CONNECTS**
Uses expo-notifications, secureStorage, debugLog and spendSummaryCore. Called whenever the ledger or the summary settings change (app open, new SMS, edits). Foreground notifications show as alerts without sound.

**NOTES**
- The prefs key '@spend_summary_prefs_v1' does not use the app data prefix, so it is phone-specific and not included in backups.
- Does nothing on web.

<a id="src-utils-spendsummarycore-ts"></a>
### src/utils/spendSummaryCore.ts

**PURPOSE**
Pure logic for spend summary notifications: which ones to schedule, when they fire, and what they say. No phone APIs, so it is testable alone. Scheduling lives in spendSummary.ts.

**KEY PARTS**
- SummaryPeriod ('daily' | 'weekly' | 'monthly' | 'quarterly'), SUMMARY_PERIODS, SummaryPrefs (boolean per period), DEFAULT_SUMMARY_PREFS (all true).
- SUMMARY_HOUR = 21: summaries are delivered at 9 PM local time on the last day of the period (daily every day; weekly Sunday, weeks run Monday to Sunday; monthly on the month's last day; quarterly on Mar 31, Jun 30, Sep 30, Dec 31).
- rangeFor(period, anchor): start, end and label of the day/week/month/quarter containing the anchor (labels like "10-16 Nov", "November 2026", "Oct-Dec 2026"; empty for a day).
- previousAnchor(period, anchor): a date in the preceding period.
- fireTimes(period, now): upcoming fire moments, soonest first, none in the past. Number kept scheduled: 7 daily, 4 weekly, 3 monthly, 2 quarterly, so notifications continue even if the app is not opened.
- spendBetween(txs, start, end): total, count and top category of debits in the range, ignoring credits and transactions flagged excluded.
- placeholderContent(period, label): neutral text for a period that has not started yet ("Tap to see how much you spent this week").
- summaryContent(period, figures, previous, label): title ("You spent ₹X today", "Weekly summary: ₹X spent", or "no spending recorded") and body joining range label, transaction count, top category, and comparison with the previous period (more/less/same).
- planSummaries(txs, prefs, now): for every enabled period and upcoming fire time returns a PlannedSummary with stable id "spend-<period>-<yyyy-mm-dd>" (rescheduling replaces rather than duplicates). Periods that have already begun get real figures; future periods get the placeholder.

**HOW IT CONNECTS**
Uses only the Transaction type. Used by spendSummary.ts, which reschedules after each ledger change.

**NOTES**
- A scheduled notification cannot compute its own text when it fires, so amounts are worked out at scheduling time and refreshed whenever the ledger changes.
- Excluded transactions (transfers such as ATM withdrawals to cash, card bill payments) do not count as spending.

<a id="src-utils-stockservice-ts"></a>
### src/utils/stockService.ts

**PURPOSE**
Fetches end-of-day Indian stock prices with fallbacks, provides a searchable company list, and decides when a newer close should be available. Auto-prices work on Android only (the exchanges block browser/web requests).

SOURCES, IN ORDER
1. NSE daily bhavcopy CSV (official, all NSE securities; 404 on holidays).
2. BSE daily bhavcopy CSV (official, includes ISIN) used for holdings NSE does not cover or when NSE blocks. On holidays BSE returns its HTML home page, so the content is checked (needs more than 100 rows).
3. Yahoo Finance chart API (unofficial), one request per stock, last resort; it is also the only source of about 1 year of daily closes for charts.
A browser User-Agent is sent to NSE/BSE. Requests time out after 45 s.

**KEY PARTS**
- Types: PriceSource ('nse'|'bse'|'yahoo'), StockQuote (close, prevClose, ISO date at local midday, source), StockInfo (symbol, name, isin, exchange, bseCode), StockRef (holding id plus symbol, exchange, isin, bseCode), QuoteResult (quotes by holding id and blocked sources), BlockedError.
- parseNseBhav(text, date): symbol to quote map for series EQ, BE, BZ, SM, ST (EQ wins); empty if the header is not the expected CSV.
- parseBseBhav(text, date): rows for instruments of type STK from the UDiFF format; empty for HTML.
- fetchYahooChart(ref, range): quote plus daily history using ".NS" or ".BO" symbols, with exchange-local dates.
- latestStockQuotes(refs): tries NSE first (non-BSE holdings by symbol), then BSE (matched by ISIN, then BSE code, then ticker) for those still missing, then Yahoo one by one. Reports which sources refused (blocked) so the UI can hint. Looks back over recent weekdays (up to 5 candidates in a 7 day window), trying today only after 6 PM IST.
- fetchStockHistory(ref): about 1 year of daily closes (Yahoo only).
- parseNseEquityList(text) and searchStocks(query, limit=20): company list from NSE EQUITY_L.csv (cached 24 h), supplemented with BSE-only companies from the BSE bhavcopy. Search matches all words in symbol/name; exact symbol scores highest, then symbol prefix, name prefix, NSE over BSE.
- releaseStockList(): drops the in-memory company list.
- expectedCloseDay(now) and closesBehind(priceDates, now): newest close date that could exist (available from 7 PM IST on weekdays, else previous weekday), and whether any holding's price is older than that.

**HOW IT CONNECTS**
Uses fetch only; caches are in memory. Used by the investment context and stock add/refresh screens.

**NOTES**
- Holiday handling relies on 404s or empty content, not a holiday calendar.
- Failures on a source are skipped silently except BlockedError, which is surfaced through the blocked list.

<a id="src-utils-storagekeys-ts"></a>
### src/utils/storageKeys.ts

**PURPOSE**
Central list of storage keys shared by the app and the background (live SMS) task, plus the event name used to tell the open app that the background task saved something.

**KEY PARTS**
- TRANSACTIONS_CHANGED_EVENT ('expense:transactionsChanged'): emitted by the live SMS task after it saves a transaction so the open app reloads the ledger.
- STORAGE_KEYS (all prefixed "@smart_expense_tracker:"):
  TRANSACTIONS (transactions_v2), ACCOUNTS (accounts_v2), CATEGORIES (categories_v2), INCOME_CATEGORIES (income_categories_v2), BUDGET (budget_v2), LAST_SCAN_TIME (last_scan_time_v2), AUTO_SCAN_ENABLED (auto_scan_enabled_v2), LAST_SCAN_AT (last_scan_at_v3: epoch ms when the last scan started; app-open scans read SMS from then on, and missing means never scanned so a full scan), LIVE_ALERTS (live_alerts_v1: notify and import as soon as a bank SMS arrives, default on), IGNORE_PERSONAL_SENDERS (ignore_personal_senders_v1: skip SMS from personal mobile numbers, default on), MERCHANT_RULES (merchant_rules_v2: user corrections per merchant), SCANNED_SMS_IDS and LAST_SMS_TIMESTAMP (old incremental-scan bookkeeping, removed on load).

**HOW IT CONNECTS**
Imported by contexts, the background SMS task, backup.ts (TRANSACTIONS and ACCOUNTS for summaries and the restore check) and other utilities. Keys are used with secureStorage.

**NOTES**
- backup.ts treats keys matching last_scan_at, scanned_sms_ids, last_sms_timestamp and last_scan_time as not backed up, so a restored phone does a full inbox scan.
- Loans and investments keys (":loans_v1", ":investments_v1") are defined elsewhere, not here.

<a id="src-utils-trendperiods-ts"></a>
### src/utils/trendPeriods.ts

**PURPOSE**
Defines the time buckets for the Trend page: the last N days, weeks, months or quarters (oldest first, ending with the current one), plus month-by-month buckets for a custom range.

**KEY PARTS**
- TrendPeriod ('day'|'week'|'month'|'quarter'), TREND_PERIODS, and label maps: TREND_PERIOD_LABEL, TREND_PERIOD_RANGE_HINT (Last 14 days, 8 weeks, 6 months, 4 quarters) and TREND_PERIOD_AVG_LABEL (Average / day etc.).
- TrendBucket: key, short label under the bar, full title, start, end (inclusive last moment), spent and income (start at 0 and are filled by the caller).
- ymd(date): local YYYY-MM-DD, the format the Ledger's custom date range expects.
- buildBuckets(period, now): 14 daily, 8 weekly (Monday to Sunday), 6 monthly, or 4 calendar-quarter buckets (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec).
- CUSTOM_MAX_MONTHS = 36; monthSpan(from, to): number of calendar months covered, both ends included.
- buildMonthRange(from, to): one bucket per month, capped at 36; the first bar and every January show the year in the label.
- formatMonthRange(from, to): e.g. "Sep 24 – Nov 26".
- bucketIndex(buckets, time): index of the bucket containing the moment, or -1.

**HOW IT CONNECTS**
Pure date logic with no imports. Used by the Trend screen, which fills spent/income per bucket from transactions and links to the Ledger with bucket dates.

**NOTES**
- Weeks start on Monday.

<a id="src-utils-txnotifications-ts"></a>
### src/utils/txNotifications.ts

**PURPOSE**
Sends the "new transaction" notifications on Android, using the wording built by notificationText.ts, and provides a test notification for Settings -> Diagnostics.

**KEY PARTS**
- requestTransactionAlertPermission(): Android only. Sets the handler and channel, returns true if notifications are allowed or newly granted; false if the system will not ask again or on error/non-Android.
- notifyNewTransactions(txs, ctx): Android only; returns { ok, detail }. Fails with a detail message if there are no transactions or notification permission is missing. Otherwise ensures the channel, notes the channel's importance (a muted or blocked channel accepts the notification but shows nothing), and schedules one notification per item from buildTransactionNotifications (single ones or one grouped) to fire 1 second later, with data tag 'new-tx' and the transactionId when it is a single transaction (so a tap can open it). Reports "handed N to Android" plus channel info.
- sendTestNotification(ctx?): Android only; requests permission if needed, then sends a sample transaction (Rs 260 at "Chicken And Mut", Food, debit) through the real wording and reports how Android sees the channel (missing, blocked, quiet, or will pop up and make sound). Returns a plain text result, including advice if notifications are off for the app.

**HOW IT CONNECTS**
Uses expo-notifications and notificationText.ts. Android channel 'new-transactions' ("New transactions", high importance). The foreground handler shows alerts with sound. Called by the live SMS handler and scan flow after import, and from the Diagnostics screen.

**NOTES**
- Notification data tags: 'new-tx' and 'test'.
- Does nothing on iOS or web.

<a id="src-utils-useopensections-ts"></a>
### src/utils/useOpenSections.ts

**PURPOSE**
A small React hook that remembers which collapsible sections of a screen are open.

**KEY PARTS**
- useOpenSections(screen): returns { isOpen(key), toggle(key) }. All sections start closed and open only when tapped. The state is also saved in a module-level in-memory map keyed by screen name, so it survives visiting another page and coming back (screens unmount when a sub-page opens). A fresh app start shows everything closed again.

**HOW IT CONNECTS**
Uses React useState and useCallback only. Used by screens with collapsible sections such as Settings (example: useOpenSections('settings')). No storage; memory only.

**NOTES**
- Not persisted across app restarts by design.

<a id="src-utils-xlsx-ts"></a>
### src/utils/xlsx.ts

**PURPOSE**
A minimal .xlsx writer with no native code, so it works in React Native. An .xlsx file is a zip of XML parts; this writes just what the reports need: several sheets, styled cells, column widths, a frozen header row, filters, merged cells and formulas.

**KEY PARTS**
- XlsxStyle names: header, title, bold, muted, rupee, rupeeBold, rupeeSigned, credit, date, percent, number, kpiLabel, kpiValue. Each maps to a style in a built-in stylesheet (for example rupee format "₹#,##0", red negatives for rupeeSigned, dd-mmm-yyyy dates, 0.0% percents, indigo header fill with white bold text, KPI tiles with a light fill).
- XlsxCell: v (text, number, Date stored as an Excel date serial, or empty), s (style), f (formula without leading "="; v is kept as the cached result). XlsxRow: array of cells or plain values.
- XlsxSheet: name, widths, rows, freezeRows, filterRow (1-based, adds filter buttons across used columns), merges (like "A1:D1").
- buildXlsx(sheets): returns the file bytes (Uint8Array) via the fflate zip library, with content types, relationships, workbook, styles and one XML per sheet. Text is stored as inline strings and XML-escaped (control characters removed). Sheet names are cleaned (max 31 characters, forbidden characters replaced, made unique). Non-finite numbers become empty cells. Empty input produces a sheet "Report" with "Nothing to show". Sheets without a frozen header hide gridlines.

**HOW IT CONNECTS**
Uses fflate (strToU8, zipSync). Used by reports.ts, which converts the bytes to base64 (bytes.ts) to write the file or downloads them in the browser.

**NOTES**
- Date cells use the local calendar day, converted to the Excel 1899-12-30 epoch.
