/** Emitted by the live SMS task after it saves a transaction, so the open app reloads the ledger. */
export const TRANSACTIONS_CHANGED_EVENT = 'expense:transactionsChanged';

/** AsyncStorage keys shared by the app and the background (live SMS) task. */
export const STORAGE_KEYS = {
  TRANSACTIONS: '@smart_expense_tracker:transactions_v2',
  ACCOUNTS: '@smart_expense_tracker:accounts_v2',
  CATEGORIES: '@smart_expense_tracker:categories_v2',
  INCOME_CATEGORIES: '@smart_expense_tracker:income_categories_v2',
  BUDGET: '@smart_expense_tracker:budget_v2',
  LAST_SCAN_TIME: '@smart_expense_tracker:last_scan_time_v2',
  AUTO_SCAN_ENABLED: '@smart_expense_tracker:auto_scan_enabled_v2',
  // When the last scan started (epoch ms). App-open scans read SMS from here on; missing = never scanned → full scan
  LAST_SCAN_AT: '@smart_expense_tracker:last_scan_at_v3',
  // Notify + import as soon as a bank SMS arrives ("true"/"false", default on)
  LIVE_ALERTS: '@smart_expense_tracker:live_alerts_v1',
  // Ignore SMS sent from a personal mobile number ("true"/"false", default on)
  IGNORE_PERSONAL_SENDERS: '@smart_expense_tracker:ignore_personal_senders_v1',
  // User corrections per merchant (name/category), applied to future SMS
  MERCHANT_RULES: '@smart_expense_tracker:merchant_rules_v2',
  // Old incremental-scan bookkeeping (removed on load)
  SCANNED_SMS_IDS: '@smart_expense_tracker:scanned_sms_ids_v2',
  LAST_SMS_TIMESTAMP: '@smart_expense_tracker:last_sms_timestamp_v2',
};
