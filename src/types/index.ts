export type TransactionType = 'debit' | 'credit';

export interface Account {
  id: string;
  name: string;
  number: string; // Last 3-4 digits (e.g., "8504", "9052")
  type: 'bank' | 'credit_card';
  openingBalance: number; // Opening balance for bank accounts
  totalLimit: number; // Credit limit for credit cards
  color: string; // Hex color for the card UI
}

export interface Transaction {
  id: string;
  amount: number;
  currency: string;
  merchant: string;
  category: string; // Dynamic custom categories (e.g., 'Food', 'Shopping')
  type: TransactionType;
  date: string; // ISO 8601 string
  smsBody?: string;
  account?: string; // Parsed string reference (e.g. "x8504")
  accountId?: string; // Explicit foreign key link to an Account ID
  isManual: boolean;
  notes?: string; // Custom user notes
}

export interface Budget {
  monthlyLimit: number;
  categoryLimits: Record<string, number>; // Dynamic categories and their limits
}

export interface SMSMessage {
  id: string;
  sender: string;
  body: string;
  timestamp: number;
}
