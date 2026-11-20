export type TransactionType = 'debit' | 'credit';

export type AccountType = 'bank' | 'credit_card' | 'cash';

export interface Account {
  id: string;
  name: string;
  number: string; // Last 3-4 digits (e.g., "8504", "9052")
  type: AccountType;
  openingBalance: number; // Opening balance for bank accounts
  totalLimit: number; // Credit limit for credit cards
  color: string; // Hex color for the card UI
  /**
   * When the opening balance / limit was entered (ISO). The balance is that figure plus only the
   * transactions dated after this moment — older SMS are history and are already reflected in it.
   * Missing on accounts created before this field existed: they count every transaction.
   */
  balanceAsOf?: string;
  /**
   * Credit cards: amount owed when the card was added / last edited (`balanceAsOf`).
   * Outstanding = this + card spends − payments/refunds after that moment; available = limit − outstanding.
   * Missing on cards added before this field existed (treated as 0).
   */
  openingOutstanding?: number;
  /**
   * Earlier card numbers of this account (e.g. "7441" after it expired and was replaced by "9843").
   * SMS quoting an old number still link here; the newest number is `number`.
   */
  previousNumbers?: CardNumberHistory[];
}

export interface CardNumberHistory {
  number: string;
  /** When it was replaced by the next card (ISO) */
  replacedAt: string;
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
  rawMerchant?: string; // Merchant as originally parsed (kept after a rename, used to match merchant rules)
  /**
   * User switched off "Count as expense / income": the transaction stays in the ledger and still
   * moves account balances, but is left out of spend/income totals, charts and budgets
   * (e.g. self-transfers, credit-card bill payments).
   */
  excluded?: boolean;
  /**
   * Money moved between two of the user's own accounts (bank → bank, bank → cash / ATM withdrawal).
   * Shown as a transfer and never counted as spend or income (`excluded` is also set). Both sides share `transferId`.
   */
  transfer?: boolean;
  transferId?: string;
}

/**
 * A remembered user correction for a merchant. Applied automatically to future
 * SMS transactions whose parsed merchant matches `key`.
 */
export interface MerchantRule {
  key: string; // Normalized merchant name as parsed from SMS (lower-case, single-spaced)
  sourceMerchant: string; // Original parsed merchant name, for display
  merchant?: string; // User's preferred display name
  category?: string; // User's preferred category
  categoryType?: TransactionType; // Category applies only to this transaction type
  updatedAt: string; // ISO timestamp
}

export type LoanType = 'home' | 'vehicle' | 'personal' | 'emi' | 'education' | 'gold' | 'other';

/** A loan the user has taken. Schedule figures are derived (see utils/loanMath). */
export interface Loan {
  id: string;
  name: string;
  type: LoanType;
  lender: string;
  principal: number;
  annualRate: number; // % p.a. (0 = no-cost EMI)
  tenureMonths: number;
  /** EMI as charged by the lender (defaults to the formula value) */
  emi: number;
  firstEmiDate: string; // ISO date of EMI #1
  /** Bank account the EMI is paid from (optional) */
  accountId?: string;
  /** Loan account number / reference used to match bank SMS (optional) */
  loanRef?: string;
  autoTrackSms: boolean;
  color: string;
  createdAt: string;
  /** Set when the user closes the loan early / it is fully repaid */
  closedAt?: string;
}

export interface LoanPayment {
  id: string;
  loanId: string;
  date: string; // ISO
  amount: number;
  kind: 'emi' | 'prepayment';
  source: 'manual' | 'sms' | 'opening';
  /** Linked ledger transaction, if any */
  transactionId?: string;
  note?: string;
}

export interface Budget {
  monthlyLimit: number;
  categoryLimits: Record<string, number>; // Dynamic categories and their limits
}


// ───────────────────────────── Investments ─────────────────────────────

export type InvestmentType = 'mf' | 'stock' | 'fd' | 'epf' | 'gold';

export type FdCompounding = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly' | 'simple';

export type GoldPurity = '24K' | '22K' | '18K';

/** Monthly SIP on a mutual fund (or a recurring stock buy). */
export interface SipPlan {
  amount: number;
  /** Day of month the SIP is debited (1–28) */
  day: number;
  active: boolean;
  /** Match bank SMS debits of this amount and record the instalment automatically */
  autoTrackSms: boolean;
  /** Matched SIP debits stay in the Ledger but are not counted as spending */
  excludeFromSpends?: boolean;
  /** Bank account the SIP is debited from (optional, improves SMS matching) */
  accountId?: string;
}

/**
 * A holding the user owns. Units/cost come from its InvestmentTxns; FDs are valued
 * from principal/rate/dates (see utils/investMath).
 */
export interface Investment {
  id: string;
  type: InvestmentType;
  name: string;
  createdAt: string;
  /** Redeemed / sold out / FD closed */
  closedAt?: string;
  notes?: string;

  /** Latest price per unit: MF NAV, share price, gold rate per gram */
  price?: number;
  priceDate?: string; // ISO
  priceSource?: 'amfi' | 'nse' | 'bse' | 'yahoo' | 'gold-approx' | 'manual';
  /** Previous trading day's close (stocks), for the 1-day change */
  prevClose?: number;
  /** One price per day, oldest first (capped), used for the value chart */
  priceHistory?: { date: string; price: number }[];
  /** When the full NAV history was last downloaded (MF only) */
  historyFetchedAt?: string;

  // Mutual fund
  /** AMFI scheme code (links to the daily NAV file) */
  schemeCode?: string;
  fundHouse?: string;
  sip?: SipPlan;

  // Stock
  symbol?: string;
  exchange?: 'NSE' | 'BSE';
  /** ISIN, links the same company across NSE / BSE files */
  isin?: string;
  /** BSE scrip code (e.g. 500325) for BSE-only stocks */
  bseCode?: string;
  /** Pick up the closing price automatically after market close (default on) */
  autoPrice?: boolean;

  // Fixed deposit
  bank?: string;
  principal?: number;
  annualRate?: number; // % p.a. (FD and EPF)
  startDate?: string; // ISO
  maturityDate?: string; // ISO
  compounding?: FdCompounding;

  // EPF
  /** Employee + employer contribution per month */
  monthlyContribution?: number;
  /** Add the monthly contribution automatically each month (on the start date's day) */
  autoContribute?: boolean;
  /** Last month an automatic contribution was added (ISO); months up to here are never re-added */
  autoContributedTill?: string;
  /** Start (1 April, ISO) of the last financial year whose EPF interest has been credited */
  interestPostedFy?: string;

  // Gold
  purity?: GoldPurity;

  /** Account used to buy / pay (SIP debits, broker) */
  accountId?: string;
}

export type InvestmentTxnKind =
  | 'buy'
  | 'sip'
  | 'sell'
  | 'dividend'
  | 'contribution'
  | 'interest'
  | 'withdrawal';

export interface InvestmentTxn {
  id: string;
  investmentId: string;
  date: string; // ISO
  kind: InvestmentTxnKind;
  /** Money in or out (always positive, except an EPF 'interest' adjustment may be negative) */
  amount: number;
  /** Units / shares / grams bought or sold */
  units?: number;
  /** Price per unit at the time */
  price?: number;
  source: 'manual' | 'sms' | 'opening' | 'auto';
  /** Units were worked out from an approximate NAV (e.g. SMS-matched SIP) */
  estimated?: boolean;
  /** Linked ledger transaction, if any */
  transactionId?: string;
  note?: string;
}
