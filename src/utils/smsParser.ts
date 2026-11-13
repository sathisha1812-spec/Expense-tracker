import { Transaction, TransactionType } from '../types';

/**
 * Normalizes merchant names to a readable, clean format
 */
const cleanMerchantName = (merchant: string): string => {
  let clean = merchant.trim();
  
  // Remove trailing punctuations
  clean = clean.replace(/[.,:;()]+$/, '');
  
  // Clean common noise prefixes/suffixes
  clean = clean.replace(/^(the|a|an)\s+/i, '');
  
  // Title case the merchant name
  return clean
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

/**
 * Map merchant name and sms text to a spending category
 */
export const categorizeMerchant = (
  merchant: string,
  smsText: string,
  type: TransactionType
): string => {
  if (type === 'credit') {
    // Check if it's salary or interest
    const lowerText = smsText.toLowerCase();
    if (lowerText.includes('salary') || lowerText.includes('payroll') || lowerText.includes('dividend') || lowerText.includes('interest')) {
      return 'Income';
    }
  }

  const searchStr = `${merchant} ${smsText}`.toLowerCase();

  // Food Category Keywords
  const foodKeywords = [
    'starbucks', 'mcdonald', 'kfc', 'burger king', 'subway', 'pizza', 'dominos', 'dunkin',
    'ubereats', 'doordash', 'swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'bakery',
    'grubhub', 'tacobell', 'dining', 'pub', 'bistro', 'eats'
  ];
  if (foodKeywords.some(keyword => searchStr.includes(keyword))) {
    return 'Food';
  }

  // Shopping Category Keywords
  const shoppingKeywords = [
    'amazon', 'walmart', 'target', 'ebay', 'costco', 'flipkart', 'bestbuy', 'macys',
    'supermarket', 'grocery', 'kroger', 'ikea', 'decathlon', 'zara', 'h&m', 'nike',
    'groceries', 'clothing', 'mall', 'store', 'retail'
  ];
  if (shoppingKeywords.some(keyword => searchStr.includes(keyword))) {
    return 'Shopping';
  }

  // Travel / Transport Keywords
  const travelKeywords = [
    'uber', 'lyft', 'grab', 'bolt', 'taxi', 'subway', 'metro', 'railway', 'amtrak',
    'airline', 'flight', 'delta', 'emirates', 'gas', 'petrol', 'shell', 'chevron', 'exxon',
    'fuel', 'train', 'bus', 'parking', 'transit', 'travel'
  ];
  if (travelKeywords.some(keyword => searchStr.includes(keyword))) {
    return 'Travel';
  }

  // Utilities / Subscriptions Keywords
  const utilitiesKeywords = [
    'netflix', 'spotify', 'youtube', 'hulu', 'disney', 'comcast', 'verizon', 'at&t',
    'vodafone', 'electric', 'power', 'water', 'gas bill', 'internet', 'insurance',
    't-mobile', 'broadband', 'subscription', 'recharge', 'wifi'
  ];
  if (utilitiesKeywords.some(keyword => searchStr.includes(keyword))) {
    return 'Utilities';
  }

  if (type === 'credit') {
    return 'Income';
  }

  return 'Others';
};

/**
 * Main parser engine that turns SMS into a Transaction candidate
 */
export const parseSMS = (body: string, sender: string = 'SMS'): Partial<Transaction> | null => {
  if (!body) return null;

  const text = body.trim();
  const lowerText = text.toLowerCase();

  // 1. Detect if it is a financial transaction
  const financialKeywords = [
    'debited', 'credited', 'spent', 'charged', 'paid', 'payment', 'withdrawn',
    'received', 'refund', 'txn', 'transfer', 'transacted', 'purchase', 'sent', 'send'
  ];
  
  const hasFinancialKeyword = financialKeywords.some(kw => lowerText.includes(kw));
  // Standard check to see if there is any numeric amount in the message
  const hasNumbers = /\d+/.test(text);

  if (!hasFinancialKeyword || !hasNumbers) {
    return null; // Not a transaction SMS
  }

  // 2. Determine Transaction Type (Debit vs Credit)
  let type: TransactionType = 'debit'; // Default is debit (expense)
  
  const creditKeywords = ['credited', 'received', 'refund', 'refunded', 'deposited', 'added'];
  const isCredit = creditKeywords.some(kw => lowerText.includes(kw));
  
  if (isCredit) {
    type = 'credit';
  }

  // 3. Extract Amount & Currency
  let amount = 0;
  let currency = 'INR'; // Default fallback

  // Regex patterns to capture various currency-amount formats:
  // e.g. "USD 120.50", "Rs. 450", "$32.99", "GBP 15.00", "Rs 500", "1,500.00 INR"
  const amountPatterns = [
    /(?:Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])\s*([0-9,]+\.[0-9]{2})/i, // Currency followed by decimal amount (e.g. $45.20)
    /(?:Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])\s*([0-9,]+)/i,          // Currency followed by integer amount (e.g. Rs. 500)
    /([0-9,]+\.[0-9]{2})\s*(?:Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])/i, // Decimal amount followed by currency (e.g. 50.00 EUR)
    /([0-9,]+)\s*(?:Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])/i,          // Integer amount followed by currency (e.g. 1000 INR)
    /([0-9,]+\.[0-9]{2})/                                             // Fallback just matching a float number
  ];

  for (const pattern of amountPatterns) {
    const match = text.match(pattern);
    if (match) {
      const amtStr = match[1].replace(/,/g, '');
      const parsedAmt = parseFloat(amtStr);
      if (!isNaN(parsedAmt) && parsedAmt > 0) {
        amount = parsedAmt;
        break;
      }
    }
  }

  // Detect explicit currency code/symbol
  const currencyMatch = text.match(/(Rs\.?|INR|USD|EUR|GBP|CAD|AUD|[$£€₹])/i);
  if (currencyMatch) {
    const matchStr = currencyMatch[1].toUpperCase();
    if (matchStr.includes('$') || matchStr === 'USD') currency = 'USD';
    else if (matchStr.includes('₹') || matchStr === 'INR' || matchStr.startsWith('RS')) currency = 'INR';
    else if (matchStr.includes('€') || matchStr === 'EUR') currency = 'EUR';
    else if (matchStr.includes('£') || matchStr === 'GBP') currency = 'GBP';
    else currency = matchStr;
  }

  if (amount === 0) {
    return null; // Cannot determine transaction amount
  }

  // 4. Extract Card/Account information (last 3-4 digits usually)
  let account = undefined;
  // Match terms like "A/C x1234", "Card ending 5678", "Acct xx902", "ending in 4321", "x4421", "A/C *8504"
  const accountMatch = text.match(/(?:A\/C|Acct|Account|Card|ending|xx|x|no\.?\s*)\s*(?:ending\s+)?(?:in\s+)?(?:no\.?\s*)?[\s*xX-]*([0-9]{3,4})\b/i);
  if (accountMatch) {
    account = `x${accountMatch[1]}`;
  } else {
    // Fallback: search for any standalone 4 digit number preceded by x or * or xx or asterisks
    const genericAcctMatch = text.match(/(?:[x*]{2,}|ending\s+in\s+)([0-9]{4})\b/i);
    if (genericAcctMatch) {
      account = `x${genericAcctMatch[1]}`;
    }
  }

  // 5. Extract Merchant
  let merchant = 'Unknown Merchant';
  
  // Custom parsing rules based on keywords
  const merchantPatterns = [
    /\bsent\s+to\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\bdate\b|\bbalance\b|\.|$)/i,
    /\breceived\s+from\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\bdate\b|\bbalance\b|\.|$)/i,
    /\bat\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\bdate\b|\bbalance\b|\bwith\b|\.|$)/i,
    /\bpaid\s+to\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\bdate\b|\bbalance\b|\.|$)/i,
    /\bto\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\bdate\b|\bbalance\b|\.|$)/i,
    /\bspent\s+on\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\.|$)/i,
    /\bmerchant:\s*([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\.|$)/i,
    /\bfrom\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\.|$)/i,
    /\binfo:\s*([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\.|$)/i,
    /transfer\s+to\s+([A-Z0-9\s&*'-]{2,25?})(?:\s+on|\s+using|\s+for|\.|$)/i
  ];

  for (const pattern of merchantPatterns) {
    const match = text.match(pattern);
    if (match) {
      const rawMerchant = match[1].trim();
      // Clean up common false merchant capture words
      const excludedWords = ['your', 'card', 'account', 'a/c', 'credit', 'debit', 'savings', 'checking', 'bank', 'cash'];
      const isNoise = excludedWords.some(word => rawMerchant.toLowerCase() === word);
      if (!isNoise && rawMerchant.length > 1) {
        merchant = cleanMerchantName(rawMerchant);
        break;
      }
    }
  }

  // Special override for known subscription/merchant names in SMS text if merchant is still Unknown
  if (merchant === 'Unknown Merchant') {
    const knownMerchants = [
      'Netflix', 'Spotify', 'Amazon', 'Walmart', 'Target', 'Uber', 'Lyft', 'Starbucks',
      'McDonald', 'Zomato', 'Swiggy', 'Kroger', 'Costco', 'Apple', 'Google', 'Steam'
    ];
    for (const km of knownMerchants) {
      if (lowerText.includes(km.toLowerCase())) {
        merchant = km;
        break;
      }
    }
  }

  // 6. Map Category
  const category = categorizeMerchant(merchant, text, type);

  return {
    amount,
    currency,
    merchant,
    category,
    type,
    account,
    smsBody: text,
    isManual: false
  };
};
