import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import secureStorage from '../security/secureStorage';
import { Platform, AppState, AppStateStatus, DeviceEventEmitter } from 'react-native';
import { Transaction, Account, Budget, MerchantRule, TransactionType } from '../types';
import {
  isNonTransactionSms,
  dropPaymentReceiptDuplicates,
  reparseSmsTransaction,
  repairJunkMerchant,
} from '../utils/smsParser';
import {
  getAllDeviceInboxSms,
  hasSmsPermission,
  requestReceiveSmsPermission,
  DeviceSms,
  SmsPermissionError,
} from '../utils/smsReader';
import { isRuleableKey, merchantKey, txMerchantKey } from '../utils/merchantRules';
import { accountFigures, AccountFigures, allNumbersOf, txCardDigits } from '../utils/accounts';
import { importSmsMessages } from '../utils/smsImport';
import { STORAGE_KEYS, TRANSACTIONS_CHANGED_EVENT } from '../utils/storageKeys';
import { log, logError } from '../utils/debugLog';
import { requestTransactionAlertPermission } from '../utils/txNotifications';

type ScanOptions = {
  /** Read the whole inbox (Scan button, first launch). Otherwise only SMS since the last scan. */
  full?: boolean;
};

type ScanResult = {
  scanned: number;
  imported: number;
  duplicates: number;
  items: Transaction[];
  /** true = whole inbox was read; false = only SMS since `since` */
  full: boolean;
  /** Start of the window read when not full (epoch ms) */
  since: number;
  /** Messages in the phone's SMS inbox that look like bank / card alerts (any date) */
  bankLike: number;
  /** Newest message the phone returned (epoch ms), 0 if none */
  newestSms: number;
  /** Oldest message the phone returned (epoch ms), 0 if none — shows the whole inbox was read */
  oldestSms: number;
  /** SMS that aren't transactions (OTPs, offers, reminders, personal messages) */
  notTransaction: number;
  /** Date range of the imported transactions (epoch ms), 0 if none */
  importedFrom: number;
  importedTo: number;
};

/** What a category/name change should touch. */
export type ApplyScope = {
  /** Also update earlier transactions from the same merchant */
  applyToPast: boolean;
  /** Remember the change for future SMS from this merchant */
  remember: boolean;
};

interface ExpenseContextType {
  transactions: Transaction[];
  accounts: Account[];
  /** Expense (debit) categories */
  categories: string[];
  /** Income (credit) categories — kept separate from expense ones */
  incomeCategories: string[];
  /** Category list matching a transaction type */
  categoriesFor: (type: TransactionType) => string[];
  budget: Budget;
  addTransaction: (transaction: Omit<Transaction, 'id' | 'date' | 'isManual'> & { date?: string; isManual?: boolean }) => Promise<Transaction>;
  deleteTransaction: (id: string) => Promise<void>;
  /** Move money between two of your accounts (bank → bank, bank → cash). Both sides are marked as transfers and not counted. */
  addTransfer: (t: { fromId: string; toId: string; amount: number; date?: string; notes?: string }) => Promise<void>;
  changeTransactionCategory: (id: string, newCategory: string, scope?: ApplyScope) => Promise<void>;
  updateTransaction: (id: string, updates: { merchant: string; notes?: string }, scope?: ApplyScope) => Promise<void>;
  linkTransactionAccount: (id: string, accountId: string | undefined) => Promise<void>;
  /** Other transactions sharing this transaction's merchant (for "apply to N past?" prompts) */
  countSameMerchant: (id: string) => number;
  /** "Count as expense / income" switch: excluded transactions are left out of totals, charts and budgets */
  setTransactionExcluded: (id: string, excluded: boolean) => Promise<void>;
  merchantRules: MerchantRule[];
  deleteMerchantRule: (key: string) => Promise<void>;
  updateBudget: (budget: Partial<Budget>) => Promise<void>;
  addAccount: (account: Omit<Account, 'id'>) => Promise<Account>;
  deleteAccount: (id: string) => Promise<void>;
  addCategory: (category: string, type?: TransactionType) => Promise<void>;
  deleteCategory: (category: string, type?: TransactionType) => Promise<void>;
  /** Bank: current balance. Credit card: available limit (limit − outstanding). */
  getAccountBalance: (account: Account) => number;
  /** Balance, or for cards: outstanding + available (balance) + limit */
  getAccountFigures: (account: Account) => AccountFigures;
  /** Edit name / colour / limit / outstanding (card) / balance (bank) */
  updateAccount: (
    id: string,
    changes: { name?: string; color?: string; totalLimit?: number; outstanding?: number; balance?: number }
  ) => Promise<void>;
  /** Card replaced (e.g. 7441 expired → 9843): same account, new number, old SMS still link */
  replaceCardNumber: (id: string, newNumber: string) => Promise<void>;
  clearAllData: () => Promise<void>;
  /**
   * Scan the SMS inbox. { full: true } reads every SMS on the phone (Scan button);
   * otherwise only SMS since the last scan (app open / resume). The first scan is always full.
   */
  scanMessagesNow: (opts?: ScanOptions) => Promise<ScanResult>;
  /** Always true: the app scans new SMS every time it opens (no longer a setting) */
  autoScanEnabled: boolean;
  /** Live alerts: import + notify the moment a bank SMS arrives (even with the app closed) */
  liveAlertsEnabled: boolean;
  setLiveAlertsEnabled: (enabled: boolean) => Promise<boolean>;
  /** Skip SMS that come from a personal mobile number (default on). Banks send from letter headers like JM-HDFCBK-S. */
  ignorePersonalSenders: boolean;
  setIgnorePersonalSenders: (on: boolean) => Promise<void>;
  lastScanTime: string | null;
  /** Saved data has been loaded */
  ready: boolean;
}

/** App-open scans re-read this much before the last scan, to catch late-delivered SMS */
const SCAN_OVERLAP_MS = 24 * 60 * 60 * 1000;

// Minimum gap between automatic scans when the app returns to the foreground
const FOREGROUND_SCAN_THROTTLE_MS = 30 * 1000;

export const DEFAULT_CATEGORIES = ['Food', 'Shopping', 'Travel', 'Utilities', 'Others'];
/** "Income" is the catch-all income category (older credits already use it) */
export const DEFAULT_INCOME_CATEGORIES = ['Salary', 'Interest', 'Refunds', 'Cashback', 'Income'];
/** Built-in categories that can't be deleted */
export const PROTECTED_CATEGORIES = [...DEFAULT_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

/** Does this transaction count toward spend / income totals? */
export const isCounted = (tx: Transaction) => !tx.excluded;

const DEFAULT_BUDGET: Budget = {
  monthlyLimit: 0,
  categoryLimits: {},
};

const DEFAULT_ACCOUNTS: Account[] = [];

// Moment from which transactions affect an account's balance (kept here for existing imports)
export { balanceStartTime } from '../utils/accounts';

const ExpenseContext = createContext<ExpenseContextType | undefined>(undefined);

export const ExpenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [transactions, setTransactionsState] = useState<Transaction[]>([]);
  // Latest list, readable inside async functions without stale closures
  const transactionsRef = useRef<Transaction[]>([]);
  const setTransactions = (next: Transaction[] | ((prev: Transaction[]) => Transaction[])) => {
    setTransactionsState(prev => {
      const value = typeof next === 'function' ? (next as (p: Transaction[]) => Transaction[])(prev) : next;
      transactionsRef.current = value;
      return value;
    });
  };
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [incomeCategories, setIncomeCategories] = useState<string[]>(DEFAULT_INCOME_CATEGORIES);
  const [budget, setBudget] = useState<Budget>(DEFAULT_BUDGET);
  const [loading, setLoading] = useState<boolean>(true);

  // Message Scan States
  const [lastScanTime, setLastScanTime] = useState<string | null>(null);
  // Scanning when the app opens / resumes is always on. (Older versions had a switch; its saved value is ignored.)
  const autoScanEnabled = true;
  const [liveAlertsEnabled, setLiveAlertsEnabledState] = useState<boolean>(true);
  const [ignorePersonalSenders, setIgnorePersonalSendersState] = useState<boolean>(true);
  const ignorePersonalRef = useRef(true);
  ignorePersonalRef.current = ignorePersonalSenders;
  // When the last scan started (epoch ms); null = never scanned → next scan is a full scan
  const lastScanAt = useRef<number | null>(null);

  // Remembered merchant corrections, keyed by normalized parsed merchant name
  const [merchantRules, setMerchantRules] = useState<Record<string, MerchantRule>>({});
  // Always-current copy for long-lived listeners (live SMS event handler)
  const merchantRulesRef = useRef(merchantRules);
  merchantRulesRef.current = merchantRules;

  // Shared in-flight scan, so startup / foreground / manual scans never overlap
  const scanInFlight = useRef<Promise<ScanResult> | null>(null);
  const lastScanStartedAt = useRef<number>(0);

  // Load initial data from secureStorage (Starting fresh / zero data on fresh install)
  useEffect(() => {
    const loadSavedData = async () => {
      const loadStartedAt = Date.now();
      try {
        const savedTransactions = await secureStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
        const savedAccounts = await secureStorage.getItem(STORAGE_KEYS.ACCOUNTS);
        const savedCategories = await secureStorage.getItem(STORAGE_KEYS.CATEGORIES);
        const savedBudget = await secureStorage.getItem(STORAGE_KEYS.BUDGET);
        const savedLastScanTime = await secureStorage.getItem(STORAGE_KEYS.LAST_SCAN_TIME);
        // Left over from the old incremental scan (its high-water mark skipped restored SMS)
        secureStorage.multiRemove([STORAGE_KEYS.SCANNED_SMS_IDS, STORAGE_KEYS.LAST_SMS_TIMESTAMP]).catch(() => {});
        const savedLastScanAt = Number(await secureStorage.getItem(STORAGE_KEYS.LAST_SCAN_AT));
        lastScanAt.current = Number.isFinite(savedLastScanAt) && savedLastScanAt > 0 ? savedLastScanAt : null;
        const savedLiveAlerts = await secureStorage.getItem(STORAGE_KEYS.LIVE_ALERTS);
        if (savedLiveAlerts !== null) setLiveAlertsEnabledState(savedLiveAlerts !== 'false');
        const savedIgnorePersonal = await secureStorage.getItem(STORAGE_KEYS.IGNORE_PERSONAL_SENDERS);
        if (savedIgnorePersonal !== null) setIgnorePersonalSendersState(savedIgnorePersonal !== 'false');
        if (savedLastScanTime) {
          setLastScanTime(savedLastScanTime);
        }
        const savedMerchantRules = await secureStorage.getItem(STORAGE_KEYS.MERCHANT_RULES);
        if (savedMerchantRules) {
          const allRules: Record<string, MerchantRule> = JSON.parse(savedMerchantRules);
          // Drop rules saved under junk names like "on" (old parser bug); they'd hit unrelated merchants
          const goodRules = Object.fromEntries(Object.entries(allRules).filter(([key]) => isRuleableKey(key)));
          if (Object.keys(goodRules).length !== Object.keys(allRules).length) {
            await secureStorage.setItem(STORAGE_KEYS.MERCHANT_RULES, JSON.stringify(goodRules));
          }
          setMerchantRules(goodRules);
        }

        // Load Categories (expense and income lists are kept separately)
        const savedIncomeCategories = await secureStorage.getItem(STORAGE_KEYS.INCOME_CATEGORIES);
        if (savedCategories) {
          const parsedCats: string[] = JSON.parse(savedCategories);
          // Older versions kept "Income" in the single shared list; it now lives in the income list
          const expenseOnly = parsedCats.filter(c => c !== 'Income');
          if (expenseOnly.length !== parsedCats.length) {
            await secureStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(expenseOnly));
          }
          setCategories(expenseOnly);
        } else {
          await secureStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(DEFAULT_CATEGORIES));
          setCategories(DEFAULT_CATEGORIES);
        }
        if (savedIncomeCategories) {
          setIncomeCategories(JSON.parse(savedIncomeCategories));
        } else {
          await secureStorage.setItem(STORAGE_KEYS.INCOME_CATEGORIES, JSON.stringify(DEFAULT_INCOME_CATEGORIES));
          setIncomeCategories(DEFAULT_INCOME_CATEGORIES);
        }

        // Load Accounts (defaults to empty array)
        if (savedAccounts) {
          setAccounts(JSON.parse(savedAccounts));
        } else {
          await secureStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(DEFAULT_ACCOUNTS));
          setAccounts(DEFAULT_ACCOUNTS);
        }

        // Load Budget (defaults to 0 limit)
        if (savedBudget) {
          setBudget(JSON.parse(savedBudget));
        } else {
          await secureStorage.setItem(STORAGE_KEYS.BUDGET, JSON.stringify(DEFAULT_BUDGET));
          setBudget(DEFAULT_BUDGET);
        }

        // Load Transactions (defaults to empty array - starting with zero)
        if (savedTransactions) {
          const loaded: Transaction[] = JSON.parse(savedTransactions);
          // One-off cleanup: remove SMS imports that the improved parser now recognises as
          // offers / OTPs / reminders (e.g. "EazyDiner account credited with up to Rs.300 off").
          // Manual entries are never touched.
          const nonPromo = loaded.filter(tx => tx.isManual || !tx.smsBody || !isNonTransactionSms(tx.smsBody));
          // Re-check debit/credit with the current parser: older versions marked UPI debits like
          // "Acct XX931 debited for Rs 260; Chicken and mut credited" as income.
          const savedIncomeList: string[] = savedIncomeCategories ? JSON.parse(savedIncomeCategories) : DEFAULT_INCOME_CATEGORIES;
          const categoryFits = (type: TransactionType, category: string) =>
            type === 'credit' ? savedIncomeList.includes(category) : !savedIncomeList.includes(category);
          let retyped = 0;
          const reparsed = nonPromo.map(tx => {
            const next = repairJunkMerchant(reparseSmsTransaction(tx, categoryFits), categoryFits);
            if (next !== tx) retyped++;
            return next;
          });
          // Loan / biller payment receipts that repeat a bank debit SMS
          const { kept: cleaned, removed } = dropPaymentReceiptDuplicates(reparsed);
          if (cleaned.length !== loaded.length || retyped > 0 || removed.length > 0) {
            await secureStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(cleaned));
          }
          setTransactions(cleaned);
        } else {
          await secureStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify([]));
          setTransactions([]);
        }
      } catch (error) {
        console.error('Error loading data from secureStorage:', error);
        logError('startup', error);
      } finally {
        log('startup', `data loaded in ${Date.now() - loadStartedAt} ms`);
        setLoading(false);
      }
    };

    loadSavedData();
  }, []);

  // Sync Transactions
  const saveTransactions = async (newTransactions: Transaction[]) => {
    try {
      transactionsRef.current = newTransactions;
      setTransactions(newTransactions);
      await secureStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(newTransactions));
    } catch (error) {
      console.error('Failed to save transactions:', error);
    }
  };

  // Sync Accounts
  const saveAccounts = async (newAccounts: Account[]) => {
    try {
      await secureStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(newAccounts));
      setAccounts(newAccounts);
    } catch (error) {
      console.error('Failed to save accounts:', error);
    }
  };

  // Sync Categories
  const saveCategories = async (newCategories: string[], type: TransactionType = 'debit') => {
    try {
      if (type === 'credit') {
        await secureStorage.setItem(STORAGE_KEYS.INCOME_CATEGORIES, JSON.stringify(newCategories));
        setIncomeCategories(newCategories);
      } else {
        await secureStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(newCategories));
        setCategories(newCategories);
      }
    } catch (error) {
      console.error('Failed to save categories:', error);
    }
  };

  const categoriesFor = (type: TransactionType) => (type === 'credit' ? incomeCategories : categories);

  // ---------- Merchant rules (remembered user corrections) ----------

  const saveMerchantRules = async (rules: Record<string, MerchantRule>) => {
    try {
      await secureStorage.setItem(STORAGE_KEYS.MERCHANT_RULES, JSON.stringify(rules));
      // Update the ref immediately so back-to-back changes (before a re-render) don't overwrite each other
      merchantRulesRef.current = rules;
      setMerchantRules(rules);
    } catch (error) {
      console.error('Failed to save merchant rules:', error);
    }
  };

  /** Create/update the rule for a transaction's merchant, merging with what's already remembered. */
  const rememberForMerchant = async (
    tx: Transaction,
    patch: Partial<Pick<MerchantRule, 'merchant' | 'category' | 'categoryType'>>
  ) => {
    const key = txMerchantKey(tx);
    if (!isRuleableKey(key)) return;

    const existing = merchantRulesRef.current[key];
    const rule: MerchantRule = {
      key,
      sourceMerchant: existing?.sourceMerchant ?? tx.rawMerchant ?? tx.merchant,
      merchant: existing?.merchant,
      category: existing?.category,
      categoryType: existing?.categoryType,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    // A "rename" back to the original name isn't worth remembering
    if (rule.merchant && merchantKey(rule.merchant) === key) rule.merchant = undefined;

    const next = { ...merchantRulesRef.current };
    if (rule.merchant || rule.category) next[key] = rule;
    else delete next[key];
    await saveMerchantRules(next);
  };

  const deleteMerchantRule = async (key: string) => {
    const next = { ...merchantRulesRef.current };
    delete next[key];
    await saveMerchantRules(next);
  };

  const countSameMerchant = (id: string): number => {
    const tx = transactionsRef.current.find(t => t.id === id);
    if (!tx) return 0;
    const key = txMerchantKey(tx);
    if (!isRuleableKey(key)) return 0;
    return transactionsRef.current.filter(t => t.id !== id && txMerchantKey(t) === key).length;
  };

  // Link a transaction (e.g. an SMS with no card number) to an account, or unlink it with undefined
  const linkTransactionAccount = async (id: string, accountId: string | undefined) => {
    const updated = transactionsRef.current.map(tx =>
      tx.id === id ? { ...tx, accountId } : tx
    );
    await saveTransactions(updated);
  };

  // Update a transaction (Merchant Name and Notes only)
  const updateTransaction = async (
    id: string,
    updates: { merchant: string; notes?: string },
    scope: ApplyScope = { applyToPast: false, remember: false }
  ) => {
    const current = transactionsRef.current;
    const target = current.find(tx => tx.id === id);
    if (!target) return;

    const newName = updates.merchant.trim();
    const key = txMerchantKey(target);
    const renamed = newName !== target.merchant;

    const updated = current.map(tx => {
      if (tx.id === id) {
        return {
          ...tx,
          // Keep the original parsed name so rules keep matching after a rename
          rawMerchant: tx.rawMerchant ?? tx.merchant,
          merchant: newName,
          notes: updates.notes ? updates.notes.trim() : undefined
        };
      }
      // Rename the same merchant's other transactions (notes stay per-transaction)
      if (renamed && scope.applyToPast && isRuleableKey(key) && txMerchantKey(tx) === key) {
        return { ...tx, rawMerchant: tx.rawMerchant ?? tx.merchant, merchant: newName };
      }
      return tx;
    });
    await saveTransactions(updated);

    if (renamed && scope.remember) {
      await rememberForMerchant(target, { merchant: newName });
    }
  };

  /**
   * Scan the device SMS inbox and import new transaction alerts.
   *
   * - full (Scan button, and the very first scan after install): reads EVERY SMS on the phone.
   * - otherwise (app open / resume): only SMS since the last scan, minus a 1-day overlap for
   *   late-delivered messages.
   * Anything already in the ledger is skipped, so re-reading is safe.
   */
  const runScan = async (opts: ScanOptions = {}): Promise<ScanResult> => {
    const startedAt = Date.now();
    const full = !!opts.full || lastScanAt.current === null;
    const since = full ? 0 : Math.max(0, lastScanAt.current! - SCAN_OVERLAP_MS);
    log('scan', `start (${full ? 'full inbox' : 'since ' + new Date(since).toLocaleString('en-IN')}); ledger has ${transactionsRef.current.length}`);

    let deviceMessages: DeviceSms[] = [];
    if (Platform.OS === 'android') {
      try {
        deviceMessages = await getAllDeviceInboxSms(full ? undefined : since);
      } catch (err: any) {
        console.error('Failed to read real device SMS:', err);
        logError('scan', err);
        throw err;
      }
    } else {
      console.log('Real SMS inbox scanning is available on physical Android devices.');
    }

    // Compare against the latest saved list (not a possibly stale render snapshot)
    const outcome = importSmsMessages(deviceMessages, {
      transactions: transactionsRef.current,
      accounts,
      rules: merchantRulesRef.current,
      ignorePersonalSenders: ignorePersonalRef.current,
    });

    log('scan', `read ${outcome.scanned} SMS: ${outcome.imported.length} new, ${outcome.duplicates} already in ledger, ${outcome.notTransaction} not transactions`);

    // Save before returning, so the Ledger and Home show new transactions as soon as the scan ends
    if (outcome.imported.length > 0) {
      await saveTransactions(outcome.merged);
    }

    const nowStr = new Date().toLocaleString('en-IN');
    lastScanAt.current = startedAt;
    await secureStorage.multiSet([
      [STORAGE_KEYS.LAST_SCAN_TIME, nowStr],
      [STORAGE_KEYS.LAST_SCAN_AT, String(startedAt)],
    ]);
    setLastScanTime(nowStr);

    const newestInScan = deviceMessages.reduce((max, m) => Math.max(max, m.timestamp), 0);
    const oldestInScan = deviceMessages.reduce((min, m) => Math.min(min, m.timestamp), Infinity);
    const importedTimes = outcome.imported.map(tx => new Date(tx.date).getTime());
    return {
      scanned: outcome.scanned,
      imported: outcome.imported.length,
      duplicates: outcome.duplicates,
      notTransaction: outcome.notTransaction,
      items: outcome.imported,
      bankLike: outcome.bankLike,
      full,
      since,
      newestSms: newestInScan,
      oldestSms: Number.isFinite(oldestInScan) ? oldestInScan : 0,
      importedFrom: importedTimes.length ? Math.min(...importedTimes) : 0,
      importedTo: importedTimes.length ? Math.max(...importedTimes) : 0,
    };
  };

  // Public scan entry point. If a scan is already running, wait for it instead of
  // starting a second one (prevents double imports from overlapping triggers).
  // A full-scan request made during a quick scan runs right after it.
  const scanMessagesNow = (opts: ScanOptions = {}): Promise<ScanResult> => {
    if (scanInFlight.current) {
      return opts.full
        ? scanInFlight.current.catch(() => undefined).then(() => scanRef.current(opts))
        : scanInFlight.current;
    }
    lastScanStartedAt.current = Date.now();
    const p = runScan(opts)
      .catch(err => {
        // No SMS access yet: don't throttle, so coming back from Settings scans right away
        if (err instanceof SmsPermissionError) lastScanStartedAt.current = 0;
        throw err;
      })
      .finally(() => {
        scanInFlight.current = null;
      });
    scanInFlight.current = p;
    return p;
  };

  // Always points at the latest scanMessagesNow, so long-lived listeners
  // (AppState) don't call a stale copy holding old transactions/IDs.
  const scanRef = useRef(scanMessagesNow);
  scanRef.current = scanMessagesNow;

  // Run silent background scan once when loading completes if automatic scan is toggled on Android
  useEffect(() => {
    if (loading) return;

    if (autoScanEnabled && Platform.OS === 'android') {
      const runAutoScanOnStartup = async () => {
        try {
          await scanRef.current();
        } catch (e) {
          console.log("Automated startup SMS scanning status:", e);
          logError('scan-startup', e);
        }
      };
      runAutoScanOnStartup();
    }
  }, [loading, autoScanEnabled]);

  // Re-scan whenever the app returns to the foreground, so SMS that arrived while
  // the app was in the background show up as soon as the user comes back.
  useEffect(() => {
    if (loading || !autoScanEnabled || Platform.OS !== 'android') return;

    let prevState: AppStateStatus = AppState.currentState;
    const subscription = AppState.addEventListener('change', async nextState => {
      const cameToForeground = prevState !== 'active' && nextState === 'active';
      prevState = nextState;
      if (!cameToForeground) return;

      // Throttle: quick app switches shouldn't trigger repeated scans
      if (Date.now() - lastScanStartedAt.current < FOREGROUND_SCAN_THROTTLE_MS) {
        log('scan-resume', 'skipped: last scan was under 30 seconds ago');
        return;
      }

      try {
        // Never pop a permission dialog from an automatic resume scan
        if (!(await hasSmsPermission())) {
          log('scan-resume', 'skipped: Read SMS permission is not granted');
          return;
        }
        await scanRef.current();
      } catch (e) {
        console.log('Foreground SMS scan status:', e);
        logError('scan-resume', e);
      }
    });

    return () => subscription.remove();
  }, [loading, autoScanEnabled]);

  // The live SMS task saved a transaction while the app is open → reload the ledger from storage
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(TRANSACTIONS_CHANGED_EVENT, async () => {
      try {
        const saved = await secureStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
        if (saved) setTransactions(JSON.parse(saved));
        log('scan', `ledger reloaded after a live SMS (${saved ? JSON.parse(saved).length : 0} transactions)`);
      } catch (e) {
        logError('scan', e);
        console.warn('Reload after live SMS failed:', e);
      }
    });
    return () => sub.remove();
  }, []);

  // Live alerts on/off. Turning on asks for notification permission (Android 13+).
  const setIgnorePersonalSenders = async (on: boolean) => {
    await secureStorage.setItem(STORAGE_KEYS.IGNORE_PERSONAL_SENDERS, on ? 'true' : 'false');
    ignorePersonalRef.current = on;
    setIgnorePersonalSendersState(on);
  };

  const setLiveAlertsEnabled = async (enabled: boolean): Promise<boolean> => {
    let granted = true;
    if (enabled) {
      // Without RECEIVE_SMS Android never hands new SMS to the app
      if (await hasSmsPermission()) await requestReceiveSmsPermission();
      granted = await requestTransactionAlertPermission();
    }
    await secureStorage.setItem(STORAGE_KEYS.LIVE_ALERTS, enabled ? 'true' : 'false');
    setLiveAlertsEnabledState(enabled);
    return granted;
  };

  // Ask once for notification permission so live alerts can show (no-op if already granted/denied)
  useEffect(() => {
    if (loading || !liveAlertsEnabled || Platform.OS !== 'android') return;
    (async () => {
      // Installs that only granted READ_SMS: add RECEIVE_SMS (same group, so no dialog)
      if (await hasSmsPermission()) await requestReceiveSmsPermission();
      await requestTransactionAlertPermission();
    })().catch(() => {});
  }, [loading, liveAlertsEnabled]);

  // Bank: current balance. Credit card: available limit (limit − outstanding).
  // Only transactions after the figures were entered move them; older ones are already included.
  const getAccountBalance = (account: Account): number => accountFigures(account, transactions).balance;

  // Bank balance, or card outstanding + available + limit
  const getAccountFigures = (account: Account) => accountFigures(account, transactions);

  /**
   * Edit an account's figures. Cards: new limit and/or current outstanding; bank: current balance.
   * The entered figures become the new starting point — only later transactions change them.
   */
  const updateAccount = async (
    id: string,
    changes: { name?: string; color?: string; totalLimit?: number; outstanding?: number; balance?: number }
  ) => {
    const now = new Date().toISOString();
    const updated = accounts.map(a => {
      if (a.id !== id) return a;
      const next: Account = { ...a };
      if (changes.name !== undefined) next.name = changes.name.trim() || a.name;
      if (changes.color !== undefined) next.color = changes.color;
      if (changes.totalLimit !== undefined) next.totalLimit = changes.totalLimit;
      if (a.type === 'credit_card' && changes.outstanding !== undefined) {
        // Re-base: today's outstanding is the new starting figure
        next.openingOutstanding = changes.outstanding;
        next.balanceAsOf = now;
      } else if (a.type === 'credit_card' && changes.totalLimit !== undefined && a.openingOutstanding === undefined) {
        // Older card without a saved outstanding: keep what was owed so a limit change doesn't reset it
        next.openingOutstanding = accountFigures(a, transactionsRef.current).outstanding;
        next.balanceAsOf = now;
      }
      if (a.type === 'bank' && changes.balance !== undefined) {
        next.openingBalance = changes.balance;
        next.balanceAsOf = now;
      }
      return next;
    });
    await saveAccounts(updated);
  };

  /**
   * The card expired / was replaced: keep the same account (history, outstanding, limit) and switch
   * to the new number. SMS quoting the old number keep linking here, marked "expired".
   */
  const replaceCardNumber = async (id: string, newNumber: string) => {
    const digits = newNumber.replace(/\D/g, '');
    if (digits.length < 3) throw new Error('Enter the last 3 or 4 digits of the new card.');
    const target = accounts.find(a => a.id === id);
    if (!target) return;
    if (digits === target.number) throw new Error('That is already the current card number.');
    const clash = accounts.find(a => a.id !== id && allNumbersOf(a).includes(digits));
    if (clash) throw new Error(`•${digits} already belongs to "${clash.name}".`);

    const replacedAt = new Date().toISOString();
    const updatedAccts = accounts.map(a =>
      a.id === id
        ? {
            ...a,
            number: digits,
            previousNumbers: [
              { number: a.number, replacedAt },
              ...(a.previousNumbers ?? []).filter(p => p.number !== digits),
            ],
          }
        : a
    );

    // Link unlinked SMS for either number to this card
    const known = new Set([digits, target.number, ...(target.previousNumbers ?? []).map(p => p.number)]);
    const updatedTx = transactionsRef.current.map(tx =>
      !tx.accountId && known.has(txCardDigits(tx)) ? { ...tx, accountId: id } : tx
    );

    await saveAccounts(updatedAccts);
    await saveTransactions(updatedTx);
  };

  // Add a manual or parsed transaction
  const addTransaction = async (
    txData: Omit<Transaction, 'id' | 'date' | 'isManual'> & { date?: string; isManual?: boolean }
  ): Promise<Transaction> => {
    const newTx: Transaction = {
      ...txData,
      id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      date: txData.date || new Date().toISOString(),
      isManual: txData.isManual ?? true,
    };

    const updated = [newTx, ...transactionsRef.current];
    await saveTransactions(updated);
    return newTx;
  };

  // Delete a transaction
  const addTransfer = async ({ fromId, toId, amount, date, notes }: { fromId: string; toId: string; amount: number; date?: string; notes?: string }) => {
    const from = accounts.find(a => a.id === fromId);
    const to = accounts.find(a => a.id === toId);
    if (!from || !to) throw new Error('Pick both accounts.');
    if (fromId === toId) throw new Error('Choose two different accounts.');
    if (!(amount > 0)) throw new Error('Enter an amount greater than 0.');
    const when = date || new Date().toISOString();
    const stamp = Date.now();
    const transferId = `xfer-${stamp}-${Math.floor(Math.random() * 1000)}`;
    const base = { amount, currency: 'INR', category: 'Transfer', isManual: true, date: when, notes, transfer: true, excluded: true, transferId } as const;
    const out: Transaction = { ...base, id: `tx-${stamp}-out`, merchant: `Transfer to ${to.name}`, type: 'debit', accountId: fromId };
    const inn: Transaction = { ...base, id: `tx-${stamp}-in`, merchant: `Transfer from ${from.name}`, type: 'credit', accountId: toId };
    await saveTransactions([out, inn, ...transactionsRef.current]);
  };

  const deleteTransaction = async (id: string) => {
    const target = transactionsRef.current.find(tx => tx.id === id);
    // A transfer is two linked transactions: remove both sides
    const updated = transactionsRef.current.filter(tx => tx.id !== id && !(target?.transferId && tx.transferId === target.transferId));
    await saveTransactions(updated);
  };

  // Re-categorize a transaction; optionally its merchant's past transactions, and remember for future SMS
  const changeTransactionCategory = async (
    id: string,
    newCategory: string,
    scope: ApplyScope = { applyToPast: false, remember: false }
  ) => {
    const current = transactionsRef.current;
    const target = current.find(tx => tx.id === id);
    if (!target) return;
    const key = txMerchantKey(target);

    const updated = current.map(tx => {
      if (tx.id === id) {
        return { ...tx, category: newCategory };
      }
      // Same merchant AND same type: a debit "Food" choice shouldn't recategorize refunds
      if (
        scope.applyToPast &&
        isRuleableKey(key) &&
        tx.type === target.type &&
        txMerchantKey(tx) === key
      ) {
        return { ...tx, category: newCategory };
      }
      return tx;
    });
    await saveTransactions(updated);

    if (scope.remember) {
      await rememberForMerchant(target, { category: newCategory, categoryType: target.type });
    }
  };

  // "Count as expense / income" switch for one transaction
  const setTransactionExcluded = async (id: string, excluded: boolean) => {
    const updated = transactionsRef.current.map(tx =>
      tx.id === id ? { ...tx, excluded: excluded || undefined } : tx
    );
    await saveTransactions(updated);
  };

  // Update Budget
  const updateBudget = async (newBudget: Partial<Budget>) => {
    try {
      const updatedBudget: Budget = {
        ...budget,
        ...newBudget,
        categoryLimits: {
          ...budget.categoryLimits,
          ...(newBudget.categoryLimits || {}),
        },
      };
      await secureStorage.setItem(STORAGE_KEYS.BUDGET, JSON.stringify(updatedBudget));
      setBudget(updatedBudget);
    } catch (error) {
      console.error('Failed to update budget:', error);
    }
  };

  // Add a new Account
  const addAccount = async (accountData: Omit<Account, 'id'>): Promise<Account> => {
    const isDuplicate = accounts.some(
      a => a.name.toLowerCase().trim() === accountData.name.toLowerCase().trim() &&
           a.number === accountData.number
    );
    if (isDuplicate) {
      throw new Error("An account with this Bank Name and Account Number already exists.");
    }
    const oldCardOwner = accounts.find(a => (a.previousNumbers ?? []).some(p => p.number === accountData.number));
    if (oldCardOwner) {
      throw new Error(`•${accountData.number} is the old (expired) number of "${oldCardOwner.name}". Its SMS already link there.`);
    }

    const newAcct: Account = {
      ...accountData,
      id: `acct-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      balanceAsOf: accountData.balanceAsOf ?? new Date().toISOString(),
    };

    // Auto-link any existing unlinked transactions for this account number
    const updatedTransactions = transactionsRef.current.map(tx => {
      if (!tx.accountId && tx.account) {
        const endingDigits = tx.account.replace(/\D/g, '');
        if (endingDigits && endingDigits === newAcct.number) {
          return { ...tx, accountId: newAcct.id };
        }
      }
      return tx;
    });

    const updatedAccts = [...accounts, newAcct];
    await saveAccounts(updatedAccts);
    await saveTransactions(updatedTransactions);
    
    return newAcct;
  };

  // Delete an Account
  const deleteAccount = async (id: string) => {
    const updatedAccts = accounts.filter(acct => acct.id !== id);
    const updatedTx = transactionsRef.current.map(tx => {
      if (tx.accountId === id) {
        return { ...tx, accountId: undefined };
      }
      return tx;
    });
    await saveAccounts(updatedAccts);
    await saveTransactions(updatedTx);
  };

  // Add custom dynamic Category
  const addCategory = async (categoryName: string, type: TransactionType = 'debit') => {
    const formatted = categoryName.trim();
    const list = categoriesFor(type);
    if (!formatted || list.includes(formatted)) return;
    await saveCategories([...list, formatted], type);
  };

  // Delete dynamic Category
  const deleteCategory = async (categoryName: string, type: TransactionType = 'debit') => {
    const updatedCats = categoriesFor(type).filter(cat => cat !== categoryName);
    await saveCategories(updatedCats, type);

    // Transactions already filed under it move to the catch-all category (both are built in and can't be
    // deleted), so the deleted name disappears from the Ledger, transaction pages and filters.
    const fallback = type === 'credit' ? 'Income' : 'Others';
    const current = transactionsRef.current;
    if (current.some(tx => tx.type === type && tx.category === categoryName)) {
      await saveTransactions(
        current.map(tx => (tx.type === type && tx.category === categoryName ? { ...tx, category: fallback } : tx))
      );
    }

    // Remembered merchant rules must not bring the deleted category back on the next SMS
    const otherListHasIt = categoriesFor(type === 'credit' ? 'debit' : 'credit').includes(categoryName);
    const rules = merchantRulesRef.current;
    const nextRules = { ...rules };
    let rulesChanged = false;
    for (const [key, rule] of Object.entries(rules)) {
      const hit = rule.category === categoryName && (rule.categoryType ? rule.categoryType === type : !otherListHasIt);
      if (!hit) continue;
      rulesChanged = true;
      if (rule.merchant) nextRules[key] = { ...rule, category: undefined, categoryType: undefined, updatedAt: new Date().toISOString() };
      else delete nextRules[key];
    }
    if (rulesChanged) await saveMerchantRules(nextRules);

    if (type === 'credit') return; // budgets only cover expense categories

    // Also remove from budget limits config if preset. updateBudget merges limits, so write the full object.
    const updatedLimits = { ...budget.categoryLimits };
    delete updatedLimits[categoryName];
    const updatedBudget: Budget = { ...budget, categoryLimits: updatedLimits };
    await secureStorage.setItem(STORAGE_KEYS.BUDGET, JSON.stringify(updatedBudget));
    setBudget(updatedBudget);
  };

  // Wipe application cache & reset to pure zero state
  const clearAllData = async () => {
    try {
      await secureStorage.removeItem(STORAGE_KEYS.TRANSACTIONS);
      await secureStorage.removeItem(STORAGE_KEYS.ACCOUNTS);
      await secureStorage.removeItem(STORAGE_KEYS.CATEGORIES);
      await secureStorage.removeItem(STORAGE_KEYS.INCOME_CATEGORIES);
      await secureStorage.removeItem(STORAGE_KEYS.BUDGET);
      await secureStorage.removeItem(STORAGE_KEYS.SCANNED_SMS_IDS);
      await secureStorage.removeItem(STORAGE_KEYS.LAST_SCAN_TIME);
      await secureStorage.removeItem(STORAGE_KEYS.LAST_SMS_TIMESTAMP);
      // Next scan reads the whole inbox again
      await secureStorage.removeItem(STORAGE_KEYS.LAST_SCAN_AT);
      lastScanAt.current = null;
      await secureStorage.removeItem(STORAGE_KEYS.MERCHANT_RULES);

      setTransactions([]);
      setAccounts([]);
      setCategories(DEFAULT_CATEGORIES);
      setIncomeCategories(DEFAULT_INCOME_CATEGORIES);
      setBudget(DEFAULT_BUDGET);
      setLastScanTime(null);
      setMerchantRules({});
    } catch (error) {
      console.error('Failed to clear data:', error);
    }
  };

  return (
    <ExpenseContext.Provider
      value={{
        transactions,
        accounts,
        categories,
        incomeCategories,
        categoriesFor,
        budget,
        addTransaction,
        deleteTransaction,
        addTransfer,
        changeTransactionCategory,
        countSameMerchant,
        setTransactionExcluded,
        merchantRules: Object.values(merchantRules).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        deleteMerchantRule,
        updateTransaction,
        linkTransactionAccount,
        updateBudget,
        addAccount,
        deleteAccount,
        addCategory,
        deleteCategory,
        getAccountBalance,
        getAccountFigures,
        updateAccount,
        replaceCardNumber,
        clearAllData,
        scanMessagesNow,
        autoScanEnabled,
        liveAlertsEnabled,
        setLiveAlertsEnabled,
        ignorePersonalSenders,
        setIgnorePersonalSenders,
        lastScanTime,
        ready: !loading,
      }}
    >
      {children}
    </ExpenseContext.Provider>
  );
};

export const useExpenses = () => {
  const context = useContext(ExpenseContext);
  if (!context) {
    throw new Error('useExpenses must be used within an ExpenseProvider');
  }
  return context;
};
