import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, DeviceEventEmitter } from 'react-native';
import { Transaction, Account, Budget } from '../types';
import { parseSMS } from '../utils/smsParser';
import { getDeviceInboxSms, requestSmsPermissions, DeviceSms } from '../utils/smsReader';

interface ExpenseContextType {
  transactions: Transaction[];
  accounts: Account[];
  categories: string[];
  budget: Budget;
  loading: boolean;
  addTransaction: (transaction: Omit<Transaction, 'id' | 'date' | 'isManual'> & { date?: string; isManual?: boolean }) => Promise<Transaction>;
  deleteTransaction: (id: string) => Promise<void>;
  changeTransactionCategory: (id: string, newCategory: string) => Promise<void>;
  updateTransaction: (id: string, updates: { merchant: string; notes?: string }) => Promise<void>;
  updateBudget: (budget: Partial<Budget>) => Promise<void>;
  processSmsReceived: (smsBody: string, sender?: string) => Promise<Transaction | null>;
  addAccount: (account: Omit<Account, 'id'>) => Promise<Account>;
  deleteAccount: (id: string) => Promise<void>;
  updateAccount: (id: string, updates: Partial<Account>) => Promise<void>;
  addCategory: (category: string) => Promise<void>;
  deleteCategory: (category: string) => Promise<void>;
  getAccountBalance: (account: Account) => number;
  clearAllData: () => Promise<void>;
  scanMessagesNow: () => Promise<{ scanned: number; imported: number; duplicates: number; items: Transaction[] }>;
  autoScanEnabled: boolean;
  setAutoScanEnabled: (enabled: boolean) => Promise<void>;
  lastScanTime: string | null;
  requestDeviceSmsPermissions: () => Promise<boolean>;
}

const STORAGE_KEYS = {
  TRANSACTIONS: '@smart_expense_tracker:transactions_v2',
  ACCOUNTS: '@smart_expense_tracker:accounts_v2',
  CATEGORIES: '@smart_expense_tracker:categories_v2',
  BUDGET: '@smart_expense_tracker:budget_v2',
  SCANNED_SMS_IDS: '@smart_expense_tracker:scanned_sms_ids_v2',
  LAST_SCAN_TIME: '@smart_expense_tracker:last_scan_time_v2',
  AUTO_SCAN_ENABLED: '@smart_expense_tracker:auto_scan_enabled_v2',
};

const DEFAULT_CATEGORIES = ['Food', 'Shopping', 'Travel', 'Utilities', 'Others', 'Income'];

const DEFAULT_BUDGET: Budget = {
  monthlyLimit: 0,
  categoryLimits: {},
};

const DEFAULT_ACCOUNTS: Account[] = [];

const ExpenseContext = createContext<ExpenseContextType | undefined>(undefined);

export const ExpenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [budget, setBudget] = useState<Budget>(DEFAULT_BUDGET);
  const [loading, setLoading] = useState<boolean>(true);

  // Message Scan States
  const [scannedSmsIds, setScannedSmsIds] = useState<string[]>([]);
  const [lastScanTime, setLastScanTime] = useState<string | null>(null);
  const [autoScanEnabled, setAutoScanEnabled] = useState<boolean>(true);

  // Load initial data from AsyncStorage (Starting fresh / zero data on fresh install)
  useEffect(() => {
    const loadSavedData = async () => {
      try {
        const savedTransactions = await AsyncStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
        const savedAccounts = await AsyncStorage.getItem(STORAGE_KEYS.ACCOUNTS);
        const savedCategories = await AsyncStorage.getItem(STORAGE_KEYS.CATEGORIES);
        const savedBudget = await AsyncStorage.getItem(STORAGE_KEYS.BUDGET);
        const savedScannedSmsIds = await AsyncStorage.getItem(STORAGE_KEYS.SCANNED_SMS_IDS);
        const savedLastScanTime = await AsyncStorage.getItem(STORAGE_KEYS.LAST_SCAN_TIME);
        const savedAutoScanEnabled = await AsyncStorage.getItem(STORAGE_KEYS.AUTO_SCAN_ENABLED);

        if (savedScannedSmsIds) {
          setScannedSmsIds(JSON.parse(savedScannedSmsIds));
        }
        if (savedLastScanTime) {
          setLastScanTime(savedLastScanTime);
        }
        if (savedAutoScanEnabled !== null) {
          setAutoScanEnabled(JSON.parse(savedAutoScanEnabled));
        }

        // Load Categories
        if (savedCategories) {
          setCategories(JSON.parse(savedCategories));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(DEFAULT_CATEGORIES));
          setCategories(DEFAULT_CATEGORIES);
        }

        // Load Accounts (defaults to empty array)
        if (savedAccounts) {
          setAccounts(JSON.parse(savedAccounts));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(DEFAULT_ACCOUNTS));
          setAccounts(DEFAULT_ACCOUNTS);
        }

        // Load Budget (defaults to 0 limit)
        if (savedBudget) {
          setBudget(JSON.parse(savedBudget));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.BUDGET, JSON.stringify(DEFAULT_BUDGET));
          setBudget(DEFAULT_BUDGET);
        }

        // Load Transactions (defaults to empty array - starting with zero)
        if (savedTransactions) {
          setTransactions(JSON.parse(savedTransactions));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify([]));
          setTransactions([]);
        }
      } catch (error) {
        console.error('Error loading data from AsyncStorage:', error);
      } finally {
        setLoading(false);
      }
    };

    loadSavedData();
  }, []);

  // Sync Transactions
  const saveTransactions = async (newTransactions: Transaction[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(newTransactions));
      setTransactions(newTransactions);
    } catch (error) {
      console.error('Failed to save transactions:', error);
    }
  };

  // Sync Accounts
  const saveAccounts = async (newAccounts: Account[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(newAccounts));
      setAccounts(newAccounts);
    } catch (error) {
      console.error('Failed to save accounts:', error);
    }
  };

  // Sync Categories
  const saveCategories = async (newCategories: string[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(newCategories));
      setCategories(newCategories);
    } catch (error) {
      console.error('Failed to save categories:', error);
    }
  };

  // Update a transaction (Merchant Name and Notes only)
  const updateTransaction = async (id: string, updates: { merchant: string; notes?: string }) => {
    const updated = transactions.map(tx => {
      if (tx.id === id) {
        return {
          ...tx,
          merchant: updates.merchant.trim(),
          notes: updates.notes ? updates.notes.trim() : undefined
        };
      }
      return tx;
    });
    await saveTransactions(updated);
  };

  // Toggle Auto-Scan Enabled State
  const updateAutoScanEnabled = async (enabled: boolean) => {
    await AsyncStorage.setItem(STORAGE_KEYS.AUTO_SCAN_ENABLED, JSON.stringify(enabled));
    setAutoScanEnabled(enabled);
  };

  // Scan Real Device SMS Messages
  const scanMessagesNow = async () => {
    let scannedCount = 0;
    let importedCount = 0;
    let duplicateCount = 0;
    const importedTxs: Transaction[] = [];

    const newScannedIds = [...scannedSmsIds];

    let deviceMessages: DeviceSms[] = [];

    if (Platform.OS === 'android') {
      try {
        deviceMessages = await getDeviceInboxSms(300);
      } catch (err: any) {
        console.error('Failed to read real device SMS:', err);
        throw err;
      }
    } else {
      console.log('Real SMS inbox scanning is available on physical Android devices.');
    }

    for (const msg of deviceMessages) {
      scannedCount++;

      // Check if message ID has already been scanned
      if (scannedSmsIds.includes(msg.id)) {
        duplicateCount++;
        continue;
      }

      // Parse the SMS text
      const parsed = parseSMS(msg.body, msg.sender);
      if (!parsed) {
        // Not a financial transaction
        if (!newScannedIds.includes(msg.id)) {
          newScannedIds.push(msg.id);
        }
        continue;
      }

      // Check for account match ending digits
      let resolvedAccountId = undefined;
      if (parsed.account) {
        const endingDigits = parsed.account.replace(/\D/g, '');
        const matched = accounts.find(acct => acct.number === endingDigits);
        if (matched) {
          resolvedAccountId = matched.id;
        }
      }

      // Double check transactions list to prevent duplicate transaction insertions
      const isDuplicatedTx = transactions.some(
        tx => tx.amount === parsed.amount &&
              tx.merchant === parsed.merchant &&
              tx.type === parsed.type &&
              (tx.smsBody === parsed.smsBody || (new Date(tx.date).getDate() === new Date(msg.timestamp).getDate()))
      );

      if (isDuplicatedTx) {
        if (!newScannedIds.includes(msg.id)) {
          newScannedIds.push(msg.id);
        }
        duplicateCount++;
        continue;
      }

      // Create new transaction
      const newTx: Transaction = {
        amount: parsed.amount!,
        currency: parsed.currency || 'INR',
        merchant: parsed.merchant!,
        category: parsed.category!,
        type: parsed.type!,
        account: parsed.account,
        accountId: resolvedAccountId,
        smsBody: parsed.smsBody || msg.body,
        isManual: false,
        id: `tx-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        date: new Date(msg.timestamp).toISOString(),
      };

      importedTxs.push(newTx);
      if (!newScannedIds.includes(msg.id)) {
        newScannedIds.push(msg.id);
      }
      importedCount++;
    }

    // Save and Sync
    const nowStr = new Date().toLocaleString('en-IN');
    
    // Prepend new SMS alerts to transaction log
    if (importedTxs.length > 0) {
      const updatedList = [...importedTxs, ...transactions];
      await saveTransactions(updatedList);
    }

    await AsyncStorage.setItem(STORAGE_KEYS.SCANNED_SMS_IDS, JSON.stringify(newScannedIds));
    await AsyncStorage.setItem(STORAGE_KEYS.LAST_SCAN_TIME, nowStr);
    
    setScannedSmsIds(newScannedIds);
    setLastScanTime(nowStr);

    return {
      scanned: scannedCount,
      imported: importedCount,
      duplicates: duplicateCount,
      items: importedTxs
    };
  };

  // Run silent background scan once when loading completes if automatic scan is toggled on Android
  useEffect(() => {
    if (loading) return;
    
    if (autoScanEnabled && Platform.OS === 'android') {
      const runAutoScanOnStartup = async () => {
        try {
          await scanMessagesNow();
        } catch (e) {
          console.log("Automated startup SMS scanning status:", e);
        }
      };
      runAutoScanOnStartup();
    }
  }, [loading, autoScanEnabled]);

  // Listen for real-time incoming SMS broadcasts on physical Android devices
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = DeviceEventEmitter.addListener(
      'onSMSReceived',
      async (event: { sender?: string; body?: string; timestamp?: number }) => {
        if (!event || !event.body) return;
        try {
          const parsed = parseSMS(event.body, event.sender || 'SMS');
          if (!parsed) return;

          let resolvedAccountId = undefined;
          if (parsed.account) {
            const endingDigits = parsed.account.replace(/\D/g, '');
            const matched = accounts.find(acct => acct.number === endingDigits);
            if (matched) {
              resolvedAccountId = matched.id;
            }
          }

          const newTx: Transaction = {
            id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            amount: parsed.amount!,
            currency: parsed.currency || 'INR',
            merchant: parsed.merchant!,
            category: parsed.category!,
            type: parsed.type!,
            account: parsed.account,
            accountId: resolvedAccountId,
            smsBody: parsed.smsBody || event.body,
            isManual: false,
            date: event.timestamp ? new Date(event.timestamp).toISOString() : new Date().toISOString(),
          };

          setTransactions(prev => {
            const updated = [newTx, ...prev];
            AsyncStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(updated));
            return updated;
          });
        } catch (err) {
          console.warn('Error handling incoming SMS event:', err);
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [accounts]);

  // Dynamic balance and credit card limit calculator
  const getAccountBalance = (account: Account): number => {
    // Filter transactions specifically for this account
    const acctTx = transactions.filter(tx => tx.accountId === account.id);
    const totalDebits = acctTx.filter(tx => tx.type === 'debit').reduce((sum, tx) => sum + tx.amount, 0);
    const totalCredits = acctTx.filter(tx => tx.type === 'credit').reduce((sum, tx) => sum + tx.amount, 0);

    if (account.type === 'bank') {
      // Bank Balance: Opening Balance + credits - debits
      return account.openingBalance + totalCredits - totalDebits;
    } else {
      // Credit Card Available Limit: Total Limit - debits + credits
      return account.totalLimit - totalDebits + totalCredits;
    }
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

    const updated = [newTx, ...transactions];
    await saveTransactions(updated);
    return newTx;
  };

  // Delete a transaction
  const deleteTransaction = async (id: string) => {
    const updated = transactions.filter(tx => tx.id !== id);
    await saveTransactions(updated);
  };

  // Re-categorize a transaction
  const changeTransactionCategory = async (id: string, newCategory: string) => {
    const updated = transactions.map(tx => {
      if (tx.id === id) {
        return { ...tx, category: newCategory };
      }
      return tx;
    });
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
      await AsyncStorage.setItem(STORAGE_KEYS.BUDGET, JSON.stringify(updatedBudget));
      setBudget(updatedBudget);
    } catch (error) {
      console.error('Failed to update budget:', error);
    }
  };

  // Process SMS Received Intercept
  const processSmsReceived = async (smsBody: string, sender: string = 'SMS-Alert'): Promise<Transaction | null> => {
    // Prevent duplicate transactions if the same SMS has already been parsed
    const isDuplicate = transactions.some(
      tx => tx.smsBody && tx.smsBody.toLowerCase().trim() === smsBody.toLowerCase().trim()
    );
    if (isDuplicate) {
      throw new Error("This transaction SMS has already been imported.");
    }

    const parsed = parseSMS(smsBody, sender);
    if (!parsed) return null;

    // Check if account ending matches any configured account
    let resolvedAccountId = undefined;
    if (parsed.account) {
      const endingDigits = parsed.account.replace(/\D/g, '');
      const matched = accounts.find(acct => acct.number === endingDigits);
      if (matched) {
        resolvedAccountId = matched.id;
      }
    }

    const newTx = await addTransaction({
      amount: parsed.amount!,
      currency: parsed.currency || 'INR',
      merchant: parsed.merchant!,
      category: parsed.category!,
      type: parsed.type!,
      account: parsed.account,
      accountId: resolvedAccountId,
      smsBody: parsed.smsBody || smsBody,
      isManual: false,
    });

    return newTx;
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

    const newAcct: Account = {
      ...accountData,
      id: `acct-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    };

    // Auto-link any existing unlinked transactions for this account number
    const updatedTransactions = transactions.map(tx => {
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
    const updatedTx = transactions.map(tx => {
      if (tx.accountId === id) {
        return { ...tx, accountId: undefined };
      }
      return tx;
    });
    await saveAccounts(updatedAccts);
    await saveTransactions(updatedTx);
  };

  // Update an Account (e.g. adjust limit or opening balance)
  const updateAccount = async (id: string, updates: Partial<Account>) => {
    const updated = accounts.map(acct => {
      if (acct.id === id) {
        return { ...acct, ...updates };
      }
      return acct;
    });
    await saveAccounts(updated);
  };

  // Add custom dynamic Category
  const addCategory = async (categoryName: string) => {
    const formatted = categoryName.trim();
    if (!formatted || categories.includes(formatted)) return;
    const updated = [...categories, formatted];
    await saveCategories(updated);
  };

  // Delete dynamic Category
  const deleteCategory = async (categoryName: string) => {
    const updatedCats = categories.filter(cat => cat !== categoryName);
    
    // Also remove from budget limits config if preset
    const updatedLimits = { ...budget.categoryLimits };
    delete updatedLimits[categoryName];

    await saveCategories(updatedCats);
    await updateBudget({ categoryLimits: updatedLimits });
  };

  // Wipe application cache & reset to pure zero state
  const clearAllData = async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEYS.TRANSACTIONS);
      await AsyncStorage.removeItem(STORAGE_KEYS.ACCOUNTS);
      await AsyncStorage.removeItem(STORAGE_KEYS.CATEGORIES);
      await AsyncStorage.removeItem(STORAGE_KEYS.BUDGET);
      await AsyncStorage.removeItem(STORAGE_KEYS.SCANNED_SMS_IDS);
      await AsyncStorage.removeItem(STORAGE_KEYS.LAST_SCAN_TIME);

      setTransactions([]);
      setAccounts([]);
      setCategories(DEFAULT_CATEGORIES);
      setBudget(DEFAULT_BUDGET);
      setScannedSmsIds([]);
      setLastScanTime(null);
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
        budget,
        loading,
        addTransaction,
        deleteTransaction,
        changeTransactionCategory,
        updateTransaction,
        updateBudget,
        processSmsReceived,
        addAccount,
        deleteAccount,
        updateAccount,
        addCategory,
        deleteCategory,
        getAccountBalance,
        clearAllData,
        scanMessagesNow,
        autoScanEnabled,
        setAutoScanEnabled: updateAutoScanEnabled,
        lastScanTime,
        requestDeviceSmsPermissions: requestSmsPermissions,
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
