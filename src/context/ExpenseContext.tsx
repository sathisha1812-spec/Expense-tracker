import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Transaction, Budget, Account } from '../types';
import { parseSMS } from '../utils/smsParser';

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
}

const STORAGE_KEYS = {
  TRANSACTIONS: '@smart_expense_tracker:transactions_v2',
  ACCOUNTS: '@smart_expense_tracker:accounts_v2',
  CATEGORIES: '@smart_expense_tracker:categories_v2',
  BUDGET: '@smart_expense_tracker:budget_v2',
};

const DEFAULT_CATEGORIES = ['Food', 'Shopping', 'Travel', 'Utilities', 'Others', 'Income'];

const DEFAULT_BUDGET: Budget = {
  monthlyLimit: 50000,
  categoryLimits: {
    Food: 10000,
    Shopping: 15000,
    Travel: 8000,
    Utilities: 5000,
    Others: 12000,
  },
};

const DEFAULT_ACCOUNTS: Account[] = [
  {
    id: 'acct-sbi',
    name: 'SBI Savings Account',
    number: '0912',
    type: 'bank',
    openingBalance: 25000, // Starting amount
    totalLimit: 0,
    color: '#0F52BA', // Dark Blue
  },
  {
    id: 'acct-hdfc-cc',
    name: 'HDFC Credit Card',
    number: '4321',
    type: 'credit_card',
    openingBalance: 0,
    totalLimit: 150000, // Credit Limit
    color: '#1E3F66', // Deep Slate
  },
  {
    id: 'acct-hdfc-savings',
    name: 'HDFC Savings Account',
    number: '8504',
    type: 'bank',
    openingBalance: 10000, // Starting amount
    totalLimit: 0,
    color: '#3B7A57', // Forest Green
  }
];

const MOCK_TRANSACTIONS: Transaction[] = [
  {
    id: 'mock-1',
    amount: 350.00,
    currency: 'INR',
    merchant: 'Starbucks Coffee',
    category: 'Food',
    type: 'debit',
    date: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours ago
    smsBody: 'Your Card ending in x4321 was debited INR 350.00 at STARBUCKS COFFEE on 2026-11-13.',
    account: 'x4321',
    accountId: 'acct-hdfc-cc',
    isManual: false,
  },
  {
    id: 'mock-2',
    amount: 4500.00,
    currency: 'INR',
    merchant: 'Flipkart India',
    category: 'Shopping',
    type: 'debit',
    date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(), // 1 day ago
    smsBody: 'Txn of INR 4500.00 charged on Card xx0912 at Flipkart India. Details: Retail Purchase.',
    account: 'x0912',
    accountId: 'acct-sbi',
    isManual: false,
  },
  {
    id: 'mock-3',
    amount: 650.00,
    currency: 'INR',
    merchant: 'Uber Rides',
    category: 'Travel',
    type: 'debit',
    date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), // 2 days ago
    smsBody: 'Paid INR 650.00 to Uber Rides on card x4321.',
    account: 'x4321',
    accountId: 'acct-hdfc-cc',
    isManual: false,
  },
  {
    id: 'mock-4',
    amount: 649.00,
    currency: 'INR',
    merchant: 'Netflix India',
    category: 'Utilities',
    type: 'debit',
    date: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(), // 4 days ago
    smsBody: 'INR 649.00 debited from Account x0912 for Netflix India subscription payment.',
    account: 'x0912',
    accountId: 'acct-sbi',
    isManual: false,
  },
  {
    id: 'mock-5',
    amount: 75000.00,
    currency: 'INR',
    merchant: 'ACME Corp Payroll',
    category: 'Income',
    type: 'credit',
    date: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 days ago
    smsBody: 'Your Account x0912 has been credited with INR 75000.00 from ACME Corp Payroll.',
    account: 'x0912',
    accountId: 'acct-sbi',
    isManual: false,
  },
];

const MOCK_PHONE_INBOX_SMS = [
  {
    id: 'msg-phone-1',
    sender: 'SBI-Alert',
    body: 'Your A/C ending *0912 is debited by INR 550.00 on 2026-11-13 at Swiggy. Ref 650982.',
    timestamp: 1794576000000 // Nov 13, 2026
  },
  {
    id: 'msg-phone-2',
    sender: 'HDFC-Bank',
    body: 'Txn of INR 1200.00 charged on HDFC CC x4321 at Zara Store on 2026-11-13. Available limit is INR 144300.00.',
    timestamp: 1794577000000
  },
  {
    id: 'msg-phone-3',
    sender: 'PAYTM',
    body: 'Sent INR 150.00 from Paytm Wallet to Chai Tapri on 2026-11-13. Ref 8203.',
    timestamp: 1794578000000
  },
  {
    id: 'msg-phone-4',
    sender: 'SBI-Alert',
    body: 'Your A/C ending *0912 is credited with INR 2000.00 from Uncle Sam on 2026-11-13.',
    timestamp: 1794579000000
  },
  {
    id: 'msg-phone-5',
    sender: 'HDFC-Bank',
    body: 'Dear Customer, your OTP for HDFC login is 901234. Do not share this with anyone.',
    timestamp: 1794580000000
  },
  {
    id: 'msg-phone-6',
    sender: 'Airtel',
    body: 'Your prepaid data balance is running low. Recharge today to stay connected.',
    timestamp: 1794581000000
  }
];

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

  // Load initial data from AsyncStorage
  useEffect(() => {
    const loadSavedData = async () => {
      try {
        const savedTransactions = await AsyncStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
        const savedAccounts = await AsyncStorage.getItem(STORAGE_KEYS.ACCOUNTS);
        const savedCategories = await AsyncStorage.getItem(STORAGE_KEYS.CATEGORIES);
        const savedBudget = await AsyncStorage.getItem(STORAGE_KEYS.BUDGET);
        const savedScannedSmsIds = await AsyncStorage.getItem('@smart_expense_tracker:scanned_sms_ids');
        const savedLastScanTime = await AsyncStorage.getItem('@smart_expense_tracker:last_scan_time');
        const savedAutoScanEnabled = await AsyncStorage.getItem('@smart_expense_tracker:auto_scan_enabled');

        if (savedScannedSmsIds) {
          setScannedSmsIds(JSON.parse(savedScannedSmsIds));
        }
        if (savedLastScanTime) {
          setLastScanTime(savedLastScanTime);
        }
        if (savedAutoScanEnabled) {
          setAutoScanEnabled(JSON.parse(savedAutoScanEnabled));
        }

        // Load Categories
        if (savedCategories) {
          setCategories(JSON.parse(savedCategories));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(DEFAULT_CATEGORIES));
          setCategories(DEFAULT_CATEGORIES);
        }

        // Load Accounts
        if (savedAccounts) {
          setAccounts(JSON.parse(savedAccounts));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(DEFAULT_ACCOUNTS));
          setAccounts(DEFAULT_ACCOUNTS);
        }

        // Load Budget
        if (savedBudget) {
          setBudget(JSON.parse(savedBudget));
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.BUDGET, JSON.stringify(DEFAULT_BUDGET));
          setBudget(DEFAULT_BUDGET);
        }

        // Load Transactions
        if (savedTransactions) {
          setTransactions(JSON.parse(savedTransactions));
        } else {
          // Seed initial mock transactions
          await AsyncStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(MOCK_TRANSACTIONS));
          setTransactions(MOCK_TRANSACTIONS);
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
    await AsyncStorage.setItem('@smart_expense_tracker:auto_scan_enabled', JSON.stringify(enabled));
    setAutoScanEnabled(enabled);
  };

  // Scan Messages Simulation Engine
  const scanMessagesNow = async () => {
    let scannedCount = 0;
    let importedCount = 0;
    let duplicateCount = 0;
    const importedTxs: Transaction[] = [];

    const newScannedIds = [...scannedSmsIds];

    for (const msg of MOCK_PHONE_INBOX_SMS) {
      scannedCount++;

      // Check if message has already been scanned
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
        currency: parsed.currency!,
        merchant: parsed.merchant!,
        category: parsed.category!,
        type: parsed.type!,
        account: parsed.account,
        accountId: resolvedAccountId,
        smsBody: parsed.smsBody,
        isManual: false,
        id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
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

    await AsyncStorage.setItem('@smart_expense_tracker:scanned_sms_ids', JSON.stringify(newScannedIds));
    await AsyncStorage.setItem('@smart_expense_tracker:last_scan_time', nowStr);
    
    setScannedSmsIds(newScannedIds);
    setLastScanTime(nowStr);

    return {
      scanned: scannedCount,
      imported: importedCount,
      duplicates: duplicateCount,
      items: importedTxs
    };
  };

  // Run silent background scan once when loading completes if automatic scan is toggled
  useEffect(() => {
    if (loading) return;
    
    if (autoScanEnabled) {
      const runAutoScanOnStartup = async () => {
        try {
          await scanMessagesNow();
        } catch (e) {
          console.error("Automated background scanning simulation error:", e);
        }
      };
      runAutoScanOnStartup();
    }
  }, [loading, autoScanEnabled]);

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
    let resolvedAccountId = txData.accountId;

    // Auto-map using account string matches if accountId was not explicitly passed
    if (!resolvedAccountId && txData.account) {
      const parsedNumDigits = txData.account.replace(/\D/g, ''); // Extract digits (e.g. "8504")
      if (parsedNumDigits) {
        const matchedAccount = accounts.find(acct => acct.number === parsedNumDigits);
        if (matchedAccount) {
          resolvedAccountId = matchedAccount.id;
        }
      }
    }

    const newTx: Transaction = {
      ...txData,
      accountId: resolvedAccountId,
      id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      date: txData.date || new Date().toISOString(),
      isManual: txData.isManual !== undefined ? txData.isManual : true,
    };

    const updated = [newTx, ...transactions];
    await saveTransactions(updated);
    return newTx;
  };

  // Delete transaction
  const deleteTransaction = async (id: string) => {
    const updated = transactions.filter(tx => tx.id !== id);
    await saveTransactions(updated);
  };

  // Change category of an existing transaction (re-classification)
  const changeTransactionCategory = async (txId: string, newCategory: string) => {
    const updated = transactions.map(tx => {
      if (tx.id === txId) {
        return { ...tx, category: newCategory };
      }
      return tx;
    });
    await saveTransactions(updated);
  };

  // Update Budget Configurations
  const updateBudget = async (newBudget: Partial<Budget>) => {
    try {
      const updatedBudget = {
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
      currency: parsed.currency!,
      merchant: parsed.merchant!,
      category: parsed.category!,
      type: parsed.type!,
      account: parsed.account,
      accountId: resolvedAccountId,
      smsBody: parsed.smsBody,
      isManual: false,
    });

    return newTx;
  };

  // Add a new Account
  const addAccount = async (accountData: Omit<Account, 'id'>): Promise<Account> => {
    // Prevent duplicate account creation:
    // "An account should be considered a duplicate when both the Bank Name and Account Number are the same."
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
    // Nullify or keep transaction links? Let's clean transaction links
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

  // Wipe application cache
  const clearAllData = async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEYS.TRANSACTIONS);
      await AsyncStorage.removeItem(STORAGE_KEYS.ACCOUNTS);
      await AsyncStorage.removeItem(STORAGE_KEYS.CATEGORIES);
      await AsyncStorage.removeItem(STORAGE_KEYS.BUDGET);

      setTransactions([]);
      setAccounts(DEFAULT_ACCOUNTS);
      setCategories(DEFAULT_CATEGORIES);
      setBudget(DEFAULT_BUDGET);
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
      }}
    >
      {children}
    </ExpenseContext.Provider>
  );
};

export const useExpenses = () => {
  const context = useContext(ExpenseContext);
  if (context === undefined) {
    throw new Error('useExpenses must be used within an ExpenseProvider');
  }
  return context;
};
