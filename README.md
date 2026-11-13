# Smart SMS Expense Tracker (Mobile Application)

A modern, platform-agnostic React Native & Expo mobile application that automates your expense tracking by intercepting and parsing incoming financial SMS messages (such as bank alerts, credit card debit/credit alerts, and wallet transaction notices).

This repository contains a fully structured codebase designed for high-efficiency processing, secure local-first offline storage via `AsyncStorage`, custom SVG data visualization, and an interactive **SMS Sandbox / Simulator console** that enables real-time parser testing without physical device deployment.

---

## 📱 Core Features & Architectural Highlights

1. **Automated SMS Parsing Engine (`src/utils/smsParser.ts`)**
   * Multi-pattern regex tokenizers to extract amounts, currency codes, and account card references (e.g. `x4321`).
   * Semantic extraction of merchants (e.g. `Starbucks`, `Amazon`, `Uber`) through syntax parsing (detecting keywords such as `at`, `to`, `spent on`, `merchant:`, `from`).
   * Rule-based categorization mapping merchants to categories: **Food**, **Shopping**, **Travel**, **Utilities**, and **Others** (or **Income**).
   * Smart credit/debit detection (e.g. flagging "credited", "refunded", "received" as credit transactions).
   
2. **Persistent Memory Layer (`src/context/ExpenseContext.tsx`)**
   * Zero-cloud, local-first storage using `AsyncStorage`.
   * Real-time CRUD state management wrapped in a React Context Provider.
   * Auto-seeding of pristine, realistic mock transactions upon initial run to provide a polished onboarding workspace.

3. **Visual Dashboard (`src/screens/DashboardScreen.tsx` & `src/screens/AnalyticsScreen.tsx`)**
   * Dynamic budget monitoring progress bar that changes colors from Green (safe) to Orange (warning) to Red (limit exceeded) based on monthly spending.
   * A completely custom, lightweight, responsive SVG-rendered Donut Chart for category distributions.
   * A custom, scalable SVG Column Bar Chart comparing category spending against limits without requiring external, heavy graphic dependencies.

4. **SMS Sandbox & Simulator (`src/screens/SmsSimulatorScreen.tsx`)**
   * Standard pre-built text bank templates (mimicking SBI, HDFC, ICICI, Axis, Paytm) to test how debit, credit, refund, and payroll alerts are handled.
   * Custom message textbox supporting manual text inputs to verify parsing accuracy.
   * Visual parsing ledger detailing extracted metadata and classification feedback in real-time.

---

## 📂 Codebase File Structure

```
├── App.tsx                     # Main App Entry & Bottom Tab Navigator
├── app.json                    # Expo Configuration (permissions & metadata)
├── package.json                # Project dependencies & scripts
├── tsconfig.json               # TypeScript Compiler Configuration
├── src
│   ├── types
│   │   └── index.ts            # Core TypeScript Type Definitions
│   ├── utils
│   │   └── smsParser.ts        # Pure regex SMS Parsing Engine
│   ├── context
│   │   └── ExpenseContext.tsx  # React Context State & Local Storage Controller
│   ├── native
│   │   └── AndroidSmsSetup.md  # Native Android BroadcastReceiver Kotlin setup
│   └── screens
│       ├── DashboardScreen.tsx # Balance cards, budget status, and SVG Donut Chart
│       ├── TransactionsScreen.tsx # Ledger, advanced search, manual transaction modal
│       ├── SmsSimulatorScreen.tsx # Interactive sandbox console for testing SMS inputs
│       ├── AnalyticsScreen.tsx # Monthly SVG column charts & category progress gauges
│       └── SettingsScreen.tsx  # Limit adjusters & database reset maintenance
```

---

## 🚀 How to Run the App (Expo Sandbox)

### Prerequisites
Make sure you have Node.js (v18+) and npm/yarn installed on your machine.

### 1. Install Dependencies
Open your terminal in the workspace directory and execute:
```bash
npm install
```

### 2. Start the Expo Server
Launch the local development bundler:
```bash
npm run start
```

### 3. Open on Your Preferred Platform
* **Web Browser**: Press `w` in the terminal to compile and run the application directly in your browser.
* **Android Emulator / iOS Simulator**: Press `a` or `i` respectively (requires Android Studio / Xcode configured).
* **Physical Mobile Device**: Install the **Expo Go** app (available on Google Play & Apple App Store) and scan the QR code displayed in your terminal.

---

## 🏦 Understanding the SMS Parsing Engine

The core parser uses a multi-tier approach to process raw message strings:

### Tier 1: Sanity & Verification Checks
The parser filters out conversational strings and checks for transaction keywords and numeric digits before wasting processing power:
```typescript
const financialKeywords = ['debited', 'credited', 'spent', 'charged', 'paid', 'received', 'refund', 'txn', 'purchase'];
const hasNumbers = /\d+/.test(text);
```

### Tier 2: Currency & Decimal Fraction Extraction
It iterates through prioritized regular expressions to capture floating numbers accompanied by symbols or codes:
```typescript
const amountPatterns = [
  /(?:Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])\s*([0-9,]+\.[0-9]{2})/i, // Prefix decimal ($45.20)
  /([0-9,]+\.[0-9]{2})\s*(?:Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])/i, // Suffix decimal (45.20 EUR)
  /([0-9,]+\.[0-9]{2})/                                             // Generic decimal fallback
];
```

### Tier 3: Merchant Context Parsing
It parses around common conversational connector terms to isolate the business name:
```typescript
const merchantPatterns = [
  /\bat\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\bdate\b|\.|$)/i, // "...at Starbucks..."
  /\bpaid\s+to\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\.|$)/i,    // "...paid to Uber..."
];
```

---

## 🤖 Production Android Integration

To enable background SMS listening in a real-world Android build:
1. Review the step-by-step native compilation guide at [`src/native/AndroidSmsSetup.md`](src/native/AndroidSmsSetup.md).
2. The guide shows how to register an Android native `BroadcastReceiver` for `Telephony.SMS_RECEIVED` events.
3. It features `HeadlessJS` background workers that append transactions directly into local storage even if the user has swiped-closed the mobile application.

---

## 🧪 Testing with the SMS Sandbox

1. Open the application on Web, Emulator, or Physical Device.
2. Tap the **SMS Sandbox** tab at the bottom (or click **Simulate SMS** on the Dashboard).
3. Scroll down to **Quick Templates Sandbox** and tap one of the bank templates (e.g. *State Bank of India (Debit) - purchase at Starbucks*).
4. Review the auto-populated SMS text in the **Live SMS Feed Payload** terminal.
5. Tap **Process SMS**.
6. Watch the live **Transaction Parsed!** success card appear showing instant field extractions.
7. Return to the **Dashboard** or **Ledger** tabs and notice that your monthly balance, categories, charts, and budget bar have updated in real-time.
