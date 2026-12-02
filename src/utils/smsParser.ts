import { Transaction, TransactionType } from '../types';

const UNKNOWN_MERCHANT = 'Unknown Merchant';

/**
 * Words/phrases that end a merchant name. Indian bank SMS put the merchant
 * between a lead-in ("at", "to", "paid to"...) and one of these, or a newline.
 */
const MERCHANT_STOP =
  String.raw`(?=\s*(?:\r?\n|$)|\s+(?:on|using|via|by|for|with|ref|refno|upi|info|dated|date|avl|avlbl|avail|available|bal|balance|not\s+you|if\s+not|is|has|was|thru|through|from)\b|\s*[,;:(\[]|\s*\.(?:\s|$)|\s+\d{2}[-/])`;

/**
 * A merchant name: letters/digits plus the punctuation real payee names and UPI IDs use.
 * Lazy, so it stops at the FIRST stop-word/boundary rather than swallowing the rest of the SMS.
 */
const MERCHANT_BODY = String.raw`([A-Za-z0-9*@&'._\/+-](?:[A-Za-z0-9*@&'._\/+ -]{0,38}?[A-Za-z0-9*@&'_\/+-])??)`;

/** Lead-in phrases, most specific first. */
const MERCHANT_LEADS: { lead: string; credit?: boolean; debit?: boolean; stop?: string }[] = [
  { lead: String.raw`\bmerchant\s*(?:name)?\s*[:-]\s*` },
  // ICICI UPI: "Acct XX931 debited for Rs 260.00 on 15-Nov-26; Chicken and mut credited."
  { lead: String.raw`;\s*`, debit: true, stop: String.raw`(?=\s+credited\b)` },
  // Union Bank etc.: "Dr Rs5.00 on 17-11-26 19:39 by MB 632196697052 Fv.M sha, Bal …" (channel, reference, then the payee)
  // Same line only: in "by UPI 669302312809⏎On 23-11" the payee is NOT the next line's "On"
  { lead: String.raw`\bby\s+(?:MB|UPI|IMPS|NEFT|RTGS)[ \t]+[A-Z0-9]{6,}[ \t]+(?!(?:bal|avl|avail|on)\b)` },
  // IOB etc.: "debited for payee SATHISH SO G ANBALAG for Rs. 10000.00 on 2025-07-20" (the word "payee" names who was paid)
  { lead: String.raw`\b(?:payee|beneficiary)\s*(?:name)?\s*[:\-]?\s*`, debit: true },
  // HDFC etc.: "for NEFT Cr-DEUT0797BGL-IBM INDIA PRIVATE LIMITED-Sathish-DEUTH026334A1T6C" (IFSC, then the remitter name, then narration/UTR)
  { lead: String.raw`\b(?:NEFT|RTGS|IMPS)\s+Cr-[A-Za-z0-9]+-`, credit: true, stop: String.raw`(?=-)` },
  { lead: String.raw`\b(?:paid|sent|transferred|transfer)\s+to\s+` },
  { lead: String.raw`\b(?:received|credited)\s+from\s+`, credit: true },
  { lead: String.raw`\bspent\s+(?:on|at)\s+(?!(?:your|a\/c|ac|account|card|hdfc|sbi|icici|axis|kotak|bank)\b)` },
  { lead: String.raw`\bat\s+` },
  { lead: String.raw`\bto\s+(?:VPA\s+)?` },
  { lead: String.raw`\b(?:by|from)\s+(?:(?:NEFT|IMPS|RTGS|UPI)\s+(?:from\s+)?)?(?:VPA\s+)?`, credit: true },
  { lead: String.raw`\binfo\s*[:-]\s*` },
];

/**
 * Footer / warning wording that a bank puts at the end of an alert. If "to" or "at" in that footer is mistaken for
 * a payee lead-in, the "merchant" comes out as "Your Bank Immediately-iob" ("report to your bank immediately").
 */
const FOOTER_MERCHANT =
  /^(?:your|the|my)\s+(?:bank|branch|account|card|a\/?c)\b|\b(?:immediately|report|dispute|helpline|toll[\s-]*free|not\s+you|call|block|customer\s+care)\b/i;

/** Captures that are clearly not a merchant (account words, banks, filler). */
const NOISE_MERCHANT = /^(?:on|your|you|my|the|a|an|self|card|account|a\/?c|ac|acct|credit|debit|savings?|sb|current|checking|bank|cash|wallet|upi|imps|neft|rtgs|vpa|mobile|beneficiary|txn|transaction|rs\.?|inr|hdfc(?:\s+bank)?|sbi|icici(?:\s+bank)?|axis(?:\s+bank)?|kotak(?:\s+bank)?|iob|pluxee|paytm|sms|call)$/i;

/** True for filler words / bank names that can never be a real merchant ("On", "Your", "HDFC"…). */
export const isNoiseMerchant = (name: string): boolean => NOISE_MERCHANT.test(name.trim());

/** Bank-fee keywords → readable merchant name when no payee is present. */
const BANK_CHARGE_PATTERNS: { re: RegExp; name: string }[] = [
  { re: /\bCHRGS?[\s-]*SMS\b|\bSMS\s+(?:alert\s+)?charges?\b/i, name: 'SMS Alert Charges' },
  { re: /\b(?:ATM|ATMWDL)\b.*\bcharges?\b|\bATM\s+(?:fee|chrg)/i, name: 'ATM Charges' },
  { re: /\b(?:annual|AMC)\b.*\b(?:fee|charges?)\b/i, name: 'Annual Card Fee' },
  { re: /\bmin(?:imum)?\.?\s*bal(?:ance)?\b.*\bcharges?\b|\bnon[\s-]*maint/i, name: 'Min Balance Charges' },
  { re: /\bGST\b/i, name: 'Bank Charges (GST)' },
  { re: /\bCHRGS?\b|\bcharges?\s+(?:debited|levied|applied)|\bbank\s+charges?\b|\bservice\s+charges?\b/i, name: 'Bank Charges' },
];

/**
 * Tidy a raw captured merchant: drop trailing noise, title-case words, and keep
 * UPI handles (abc@ybl) and masked IDs (*7666@ybl) exactly as-is.
 */
const cleanMerchantName = (merchant: string): string => {
  let clean = merchant.trim();

  // Remove trailing punctuation / stray separators
  clean = clean.replace(/[\s.,:;()\[\]-]+$/, '').replace(/^[\s.,:;()\[\]-]+/, '');

  // Strip leading articles
  clean = clean.replace(/^(?:the|a|an)\s+/i, '');

  // Collapse internal whitespace
  clean = clean.replace(/\s+/g, ' ');

  // UPI IDs / emails: lower-case, untouched otherwise
  if (/@/.test(clean)) return clean.toLowerCase();

  // Title case each word
  return clean
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

/**
 * Pull the payee / merchant out of a transaction SMS.
 */
export const extractMerchant = (text: string, type: TransactionType): string => {
  const stopRe = MERCHANT_STOP;

  for (const { lead, credit, debit, stop } of MERCHANT_LEADS) {
    // "from X" / "by X" only name a payee on credits ("received from", "by NEFT from")
    // — on debits "from" introduces the user's own account ("debited from A/C x8504").
    if (credit && type !== 'credit') continue;
    if (debit && type !== 'debit') continue;

    const re = new RegExp(lead + MERCHANT_BODY + (stop ?? stopRe), 'gim');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const raw = m[1].trim();
      // Skip account references ("to A/c XX1234", "to your card"), bare numbers, noise words
      const firstWord = raw.split(/\s+/)[0];
      if (
        raw.length < 2 ||
        NOISE_MERCHANT.test(raw) ||
        FOOTER_MERCHANT.test(raw) ||
        NOISE_MERCHANT.test(firstWord) && /\b(?:x+\d|\*\d|\d{3,})/i.test(raw) ||
        /^[x*]*\d+$/i.test(raw) ||
        /^(?:rs\.?|inr|₹)\s*[\d,.]*$/i.test(raw) || // "by Rs.1,250" is an amount, not a payee
        /^(?:a\/?c|ac|acct|account|card)\b/i.test(raw)
      ) {
        continue;
      }
      return cleanMerchantName(raw);
    }
  }

  // No payee: bank fees / charges
  for (const { re, name } of BANK_CHARGE_PATTERNS) {
    if (re.test(text)) return name;
  }

  // Last resort: well-known brand names anywhere in the text
  const lowerText = text.toLowerCase();
  const knownMerchants = [
    'Netflix', 'Spotify', 'Amazon', 'Flipkart', 'Myntra', 'Uber', 'Ola', 'Rapido', 'Starbucks',
    'McDonald', 'Zomato', 'Swiggy', 'Zepto', 'Blinkit', 'BigBasket', 'Apple', 'Google', 'Jio', 'Airtel'
  ];
  for (const km of knownMerchants) {
    if (new RegExp(`\\b${km}\\b`, 'i').test(lowerText)) return km;
  }

  return UNKNOWN_MERCHANT;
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
    // Credits use the separate income categories
    const lowerText = `${merchant} ${smsText}`.toLowerCase();
    if (lowerText.includes('salary') || lowerText.includes('payroll')) return 'Salary';
    if (lowerText.includes('interest') || lowerText.includes('dividend')) return 'Interest';
    if (lowerText.includes('refund') || lowerText.includes('reversal') || lowerText.includes('reversed')) return 'Refunds';
    if (lowerText.includes('cashback') || lowerText.includes('cash back')) return 'Cashback';
    return 'Income';
  }

  const searchStr = `${merchant} ${smsText}`.toLowerCase();

  // Food Category Keywords
  const foodKeywords = [
    'starbucks', 'mcdonald', 'kfc', 'burger king', 'subway', 'pizza', 'dominos', 'dunkin',
    'ubereats', 'doordash', 'swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'bakery',
    'grubhub', 'tacobell', 'dining', 'pub', 'bistro', 'eats',
    'meal card', 'pluxee', 'sodexo', 'zeta meal', 'canteen'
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

  return 'Others';
};

/**
 * Real bank alerts quote the user's account/card/wallet/UPI ref ("A/C *8504", "Card xx9052",
 * "UPI Ref 4312…", "Avl Bal"). Promotions almost never do.
 */
const HAS_ACCOUNT_REFERENCE =
  /(?:\ba\/?c\b|\bacct\b|\baccount\b|\bcard\b|\bwallet\b)[^\n]{0,25}?(?:[x*]+\s*\d{2,}|\b(?:no\.?\s*)?\d{4}\b)|\b(?:upi\s*ref|ref\s*no|txn\s*id|utr|rrn)\b|\bavl\.?\s*bal|\bavailable\s+bal|\bacbal\b|\bvpa\b|\w@[a-z]{2,}\b/i;

/**
 * Marketing / offer language. Checked case-insensitively against the whole SMS.
 * "up to Rs.300 off", "cashback", "use code X", "T&C apply", "pre-approved loan", "win", "shop now"…
 */
const PROMO_PATTERNS: RegExp[] = [
  /\bup\s*to\s+(?:rs\.?|inr|₹)\s*[\d,]+\s*(?:off|cashback|discount)/i,
  /(?:rs\.?|inr|₹)\s*[\d,]+\s*(?:\/-\s*)?(?:off|discount)\b/i,
  /\b\d{1,2}\s*%\s*off\b/i,
  /\b(?:use|apply)\s+(?:the\s+)?(?:promo\s*)?code\b|\bpromo\s*code\b|\bcoupon\b|\bvoucher\b/i,
  /\bcashback\b|\bcash\s*back\b/i,
  /\bt\s*&\s*c\b|\bterms\s+(?:and|&)\s+conditions\b|\bt&cs?\s+apply\b/i,
  /\b(?:pre[\s-]*approved|instant)\s+(?:personal\s+)?loan\b|\bloan\s+(?:offer|of\s+up\s*to)\b|\beligible\s+for\b/i,
  /\bcongratulations\b|\byou(?:'ve|\s+have)\s+won\b|\bwinner\b|\blucky\b|\breward\s+points?\s+(?:worth|expir)/i,
  /\b(?:shop|order|book|recharge|apply|download|install|claim|redeem|grab|hurry|avail)\s+(?:it\s+)?now\b/i,
  /\b(?:offer|deal|sale)\s+(?:ends|valid|live)\b|\blimited\s+(?:time|period)\b|\bexclusive\s+offer\b/i,
  /\bbonus\b[^.\n]{0,40}\b(?:will\s+be|on\s+recharge)\b|\bon\s+recharge\s+of\b/i,
  /\b(?:tap|click)\s+(?:here|the\s+link|to)\b/i,
];

/**
 * Banks end real alerts with a standing warning: "Never share OTP/PIN/CVV", "Do not share your OTP with
 * anyone", "Not you? Call …". Those mention OTP but say nothing about this message BEING an OTP, so the
 * warning is removed before the OTP check. A real OTP message ("Your OTP is 482913") has no such
 * sentence and is still rejected.
 */
const SECURITY_NOTICE =
  /\b(?:never|don'?t|do\s+not|pls\s+don'?t|please\s+do\s+not)\s+share\b[^.\n]*?\b(?:otp|pin|cvv|password|passcode)\b[^.\n]*/gi;
const stripSecurityNotice = (text: string): string => text.replace(SECURITY_NOTICE, ' ');

/** SMS that mention money but are never a completed transaction. */
const NON_TRANSACTION_PATTERNS: RegExp[] = [
  /\b(?:otp|one[\s-]*time\s+password|verification\s+code)\b/i,
  /\bis\s+due\b|\bdue\s+(?:on|by|date)\b|\bpay\s+(?:now|before|by)\b|\bminimum\s+(?:amount\s+)?due\b/i,
  /\bwill\s+be\s+(?:debited|credited|charged|delivered|deducted)\b|\bwill\s+be\s+auto[\s-]*debited\b/i,
  /\b(?:request(?:ed)?|requesting)\s+(?:money|rs\.?|inr|₹|payment)\b|\bhas\s+requested\b|\bcollect\s+request\b/i,
  /\b(?:declined|failed|unsuccessful|could\s+not\s+be\s+processed|reversed\s+due\s+to\s+failure)\b/i,
];

/**
 * Operator / DTH / biller confirmation ("recharge of Rs 300 for your Airtel DigitalTV id… is successful.
 * Updated a/c balance…"). The money already left through the bank / UPI debit SMS, so this is only a receipt.
 */
const isRechargeReceipt = (text: string): boolean =>
  (/\brecharge\b[^.!\n]{0,80}?\b(?:is|was|has\s+been)\s+(?:successful|successfully|completed|done)\b/i.test(text) ||
    /\b(?:is|was|has\s+been)\s+recharged\b/i.test(text)) &&
  !/\b(?:debited|spent|withdrawn|deducted)\b/i.test(text);

/**
 * Card issuer notice that a PAST transaction was converted to EMI ("Txn of Rs.83364.00 at
 * POLICYBAZAAR … converted to 12 months EMI"). The money already left on the original purchase's
 * own debit SMS; this message moves no new money, so it is never a transaction by itself.
 */
const isEmiConversionNotice = (text: string): boolean =>
  /\bconverted\s+to\b[^.!\n]{0,20}\bemi\b|\bemi\s+conversion\b|\bconverted\s+(?:in)?to\s+\d+\s*(?:months?|mo)\s+emi\b/i.test(text);

const hasUrl = (text: string) => /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:in|com|me|ly|gy|io|co|app|link)\/\S+/i.test(text);

/**
 * True if the SMS is marketing / reminder / OTP rather than a completed transaction.
 * A promo-looking message is still accepted when it clearly references the user's
 * account or card AND uses completed-transaction wording ("debited", "spent", "sent"...),
 * e.g. "Rs 250 cashback credited to your A/c XX1234" is a real credit.
 */
export const isNonTransactionSms = (text: string): boolean => {
  if (isRechargeReceipt(text)) return true;
  if (isEmiConversionNotice(text)) return true;
  if (NON_TRANSACTION_PATTERNS.some(re => re.test(stripSecurityNotice(text)))) return true;

  const promoHits = PROMO_PATTERNS.filter(re => re.test(text)).length;
  const looksPromo = promoHits > 0 || (hasUrl(text) && !HAS_ACCOUNT_REFERENCE.test(text));
  if (!looksPromo) return false;

  const completedWording = /\b(?:debited|credited|spent|charged|paid|sent|withdrawn|transferred|received|refunded|deposited)\b/i;
  const strongBankAlert = HAS_ACCOUNT_REFERENCE.test(text) && completedWording.test(text);
  // Several promo signals override even a bank-looking message ("loan credited to your a/c!… apply now T&C")
  return !strongBankAlert || promoHits >= 3;
};

/**
 * "Dr" / "Cr" as a bank abbreviation for debit / credit, only where it sits right next to an amount:
 *   "A/c*2535 Dr Rs5.00 on 17-11-26"  ·  "Rs.500.00 Cr"
 * (so "Dr. Sharma" the doctor is not mistaken for it).
 */
const DRCR_BEFORE_AMOUNT = /\b(dr|cr)\b\.?\s*(?:rs\.?|inr|₹)\s*\d/i;
const DRCR_AFTER_AMOUNT = /(?:rs\.?|inr|₹)\s*[\d,]+(?:\.\d+)?\s*(dr|cr)\b/i;
const drCrMarker = (text: string): { type: TransactionType; at: number } | null => {
  const m = DRCR_BEFORE_AMOUNT.exec(text) ?? DRCR_AFTER_AMOUNT.exec(text);
  if (!m) return null;
  return { type: m[1].toLowerCase() === 'cr' ? 'credit' : 'debit', at: m.index };
};

/** Words saying money LEFT the user's account. */
const DEBIT_WORDS =
  /\b(?:debited|spent|withdrawn|withdrawal|charged|deducted|purchase|transferred|sent|paid|used\s+(?:for|at))\b/i;
/** Words saying money CAME IN. */
const CREDIT_WORDS = /\b(?:credited|received|refund|refunded|deposited|added)\b/i;

/**
 * Debit or credit, decided by whichever word comes FIRST. Bank SMS describe the user's own
 * account first and the other party after it:
 *   "Acct XX931 debited for Rs 260; Chicken and mut credited"  → debit (the payee was credited)
 *   "A/c XX931 credited with Rs 500 … debited from NAME's a/c" → credit
 * No debit/credit word at all → debit.
 */
export const detectTransactionType = (text: string): TransactionType => {
  let debitAt = text.search(DEBIT_WORDS);
  let creditAt = text.search(CREDIT_WORDS);
  // "Dr" / "Cr" next to the amount count like the full words
  const marker = drCrMarker(text);
  if (marker) {
    if (marker.type === 'debit' && (debitAt < 0 || marker.at < debitAt)) debitAt = marker.at;
    if (marker.type === 'credit' && (creditAt < 0 || marker.at < creditAt)) creditAt = marker.at;
  }
  if (creditAt >= 0 && (debitAt < 0 || creditAt < debitAt)) return 'credit';
  return 'debit';
};

/**
 * Receipt from a lender / biller / card issuer confirming a payment the user made
 * ("Thank you for payment of Rs.11846/- towards the loan account …", "Payment of Rs 5000
 * received towards your credit card"). The bank's own debit SMS already records that money,
 * so the receipt is a duplicate when a matching debit exists.
 */
export const isPaymentAcknowledgement = (text: string): boolean =>
  /\bthank(?:s|\s+you)\s+for\s+(?:your\s+|the\s+|making\s+(?:the\s+|a\s+)?)?(?:payment|remittance)\b/i.test(text) ||
  /\b(?:payment|remittance)\s+of\s+(?:rs\.?|inr|₹)\s*[\d,]+(?:\.\d+)?\s*(?:\/-)?\s*(?:has\s+been\s+|is\s+|was\s+)?(?:received|credited|realised|realized)\b/i.test(text) ||
  /\bwe\s+(?:have\s+)?(?:received|acknowledge)\s+(?:your\s+|the\s+)?(?:payment|remittance)\b/i.test(text) ||
  /\breceived\s+(?:your\s+)?payment\s+of\b/i.test(text) ||
  isMerchantPaymentConfirmation(text);

/**
 * Credit-card issuer confirming YOUR bill payment reached the card ("PAYMENT OF Rs. 26331.00 RECEIVED TOWARDS
 * YOUR CREDIT CARD ENDING WITH 9052", OneCard: "We have received payment against your OneCard for Rs. 439").
 * This is the card side of a bill payment: it lowers the card's outstanding but is neither income nor spend,
 * and it is NOT a duplicate of the bank debit (that one is the bank account side).
 */
export const isCardPaymentReceived = (text: string): boolean =>
  /\bpayment\b[^\n]{0,50}?\breceived\s+(?:towards|against|on|for)\b[^\n]{0,30}?\bcard(?!\s*(?:alert|offer))/i.test(text) ||
  /\breceived\s+(?:your\s+)?payment\s+(?:against|towards|on)\s+(?:your\s+)?[^\n]{0,30}?card\b/i.test(text);

/** The text names OneCard (its SMS usually carry no card number). */
export const mentionsOneCard = (text: string): boolean => /\bone\s*card\b/i.test(text);

/** A bank's own alert: money left the user's account / card ("Spent Rs.500 On HDFC Bank Card 9843"). */
const BANK_DEBIT_ALERT = /\b(?:debited|spent|withdrawn|deducted)\b/i;

/**
 * Merchant / insurer / biller confirmation ("your Renewal payment is confirmed! Order ID …",
 * "Payment successful for order …", "premium payment has been received", "AutoPay (E-mandate)
 * Success! For Bajaj Allianz Life.. Mandate ID …"). Bank debit alerts are excluded so the
 * bank's own record is never mistaken for the receipt.
 */
const isMerchantPaymentConfirmation = (text: string): boolean =>
  !(BANK_DEBIT_ALERT.test(text) && HAS_ACCOUNT_REFERENCE.test(text)) &&
  (/\b(?:payment|premium|renewal)\b[^.!\n]{0,30}?\b(?:is|has\s+been|was|got)\s+(?:successfully\s+)?(?:confirmed|successful|received|completed|processed)\b/i.test(text) ||
    /\bpayment\s+(?:confirmed|successful|received|completed)\b/i.test(text) ||
    /\b(?:auto\s*-?pay|e[-\s]?mandate|nach)\b[^.!\n]{0,40}?\bsuccess(?:ful)?\b/i.test(text));

/** Cash taken out at an ATM ("ATM WDL", "withdrawn at ATM", "cash withdrawal"), not an ATM fee. */
export const isAtmWithdrawal = (text: string): boolean =>
  !/\bcharges?\b|\bchrgs?\b|\bfee\b/i.test(text) &&
  /\bATM\s*(?:wdl|withdrawal|cash)\b|\bATMWDL\b|\bcash\s+(?:withdrawal|wdl)\b|\b(?:withdrawn|withdrawal|wdl)\b[^.\n]{0,40}\bATM\b|\bATM\b[^.\n]{0,40}\b(?:withdrawn|withdrawal|wdl)\b|\bNFS\b[^.\n]{0,30}\bcash\b/i.test(text);

/** A message must contain one of these (or a Dr/Cr marker) to be considered a transaction at all. */
const FINANCIAL_KEYWORDS = [
  'debited', 'credited', 'deposited', 'spent', 'charged', 'paid', 'payment', 'withdrawn', 'withdrawal',
  'received', 'refund', 'txn', 'transfer', 'transacted', 'purchase', 'sent', 'send',
  'used for', 'used at',
];

/**
 * Why parseSMS would reject this message, in plain words, or null when it would accept it.
 * Used by the SMS tester page; it follows the same checks, in the same order, as parseSMS.
 */
export const explainRejection = (body: string): string | null => {
  const text = (body ?? '').trim();
  if (!text) return 'The message is empty.';
  const lower = text.toLowerCase();
  const hasKeyword = FINANCIAL_KEYWORDS.some(kw => lower.includes(kw)) || drCrMarker(text) !== null;
  if (!hasKeyword) {
    return 'No money word found (debited, credited, spent, paid, sent, received, withdrawn, purchase, txn, Dr/Cr next to an amount…).';
  }
  if (!/\d+/.test(text)) return 'No number found in the message.';
  const stripped = stripSecurityNotice(text);
  const hit = NON_TRANSACTION_PATTERNS.findIndex(re => re.test(stripped));
  if (hit >= 0) {
    return [
      'Looks like an OTP / verification code.',
      'Looks like a bill reminder ("is due", "pay by").',
      'Looks like a FUTURE debit ("will be debited").',
      'Looks like a payment request, not a payment.',
      'Looks like a failed / declined transaction.',
    ][hit] ?? 'Matches a non-transaction pattern.';
  }
  if (isRechargeReceipt(text)) {
    return 'Looks like a recharge confirmation receipt, not the original debit.';
  }
  if (isEmiConversionNotice(text)) {
    return 'Looks like an EMI conversion notice for a past purchase, not a new transaction.';
  }
  if (isNonTransactionSms(text)) {
    const promo = PROMO_PATTERNS.filter(re => re.test(text)).length;
    return promo > 0
      ? 'Looks like a promotion / offer (cashback, coupon, "T&C apply", "apply now"…) and not clearly a bank alert.'
      : 'Contains a link but no account / card / UPI reference, so it looks like marketing.';
  }
  // Passed every filter above, so the only thing left that makes parseSMS give up is the amount
  if (parseSMS(text) === null) {
    return 'No amount found. The number must have Rs, Rs., INR or ₹ next to it (e.g. "Rs 500"), or follow "debited / credited / paid … by/for/of".';
  }
  return null;
};

/**
 * Main parser engine that turns SMS into a Transaction candidate
 */
export const parseSMS = (body: string): Partial<Transaction> | null => {
  if (!body) return null;

  const text = body.trim();
  const lowerText = text.toLowerCase();

  // 1. Detect if it is a financial transaction
  const hasFinancialKeyword = FINANCIAL_KEYWORDS.some(kw => lowerText.includes(kw)) || drCrMarker(text) !== null;
  // Standard check to see if there is any numeric amount in the message
  const hasNumbers = /\d+/.test(text);

  if (!hasFinancialKeyword || !hasNumbers) {
    return null; // Not a transaction SMS
  }

  // Offers, cashback promos, loan ads, OTPs, bill reminders, failed txns → not a transaction
  if (isNonTransactionSms(text)) {
    return null;
  }

  // 2. Determine Transaction Type (Debit vs Credit)
  const type = detectTransactionType(text);

  // 3. Extract Amount & Currency
  let amount = 0;
  let currency = 'INR'; // Default fallback

  // Regex patterns to capture various currency-amount formats:
  // e.g. "USD 120.50", "Rs. 450", "$32.99", "GBP 15.00", "Rs 500", "1,500.00 INR"
  const amountPatterns = [
    // "debited by 500.0", "credited by Rs2000", "debit of 1,250", "debited for INR 99" (SBI & others omit "Rs")
    /\b(?:debited|credited|debit|credit|withdrawn|paid|spent|sent|received)\s+(?:by|with|for|of)\s+(?:(?:Rs\.?|INR|₹)\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i,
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
  const accountMatch = text.match(/(?:A\/C|Acct|Account|Card|ending|xx|x|no\.?\s*)\s*(?:ending\s+)?(?:in\s+|with\s+)?(?:no\.?\s*)?[\s*xX-]*([0-9]{3,4})\b/i);
  if (accountMatch) {
    account = `x${accountMatch[1]}`;
  } else {
    // Fallback: search for any standalone 4 digit number preceded by x or * or xx or asterisks
    const genericAcctMatch = text.match(/(?:[x*]{2,}|ending\s+in\s+)([0-9]{4})\b/i);
    if (genericAcctMatch) {
      account = `x${genericAcctMatch[1]}`;
    }
  }

  // Card bill payment received: reduces the card's outstanding, never counted as income or expense
  if (type === 'credit' && isCardPaymentReceived(text)) {
    return {
      amount,
      currency,
      merchant: mentionsOneCard(text) ? 'OneCard Payment' : 'Credit Card Payment',
      category: 'Card Payment',
      type,
      account,
      smsBody: text,
      isManual: false,
      excluded: true,
    };
  }

  // 5. Extract Merchant
  const merchant = extractMerchant(text, type);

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

const RECEIPT_MATCH_WINDOW_MS = 4 * 24 * 60 * 60 * 1000;

/**
 * Drop lender / biller payment receipts ("Thank you for payment of Rs.11846 towards the loan
 * account…") that duplicate a bank debit SMS for the same amount within a few days.
 * A receipt with no matching debit is kept: it may be the only record of that payment.
 */
export function dropPaymentReceiptDuplicates<T extends Transaction>(list: T[]): { kept: T[]; removed: T[] } {
  // A card-side "payment received" credit is the only record that lowers the card's outstanding: never a duplicate
  const isReceipt = (tx: T) =>
    !tx.isManual && !!tx.smsBody && !isCardPaymentReceived(tx.smsBody) && isPaymentAcknowledgement(tx.smsBody);
  const debits = list.filter(tx => tx.type === 'debit' && !isReceipt(tx));
  const usedDebits = new Set<string>();
  const removed: T[] = [];

  for (const tx of list) {
    if (!isReceipt(tx)) continue;
    const t = new Date(tx.date).getTime();
    const match = debits.find(
      d =>
        !usedDebits.has(d.id) &&
        Math.abs(d.amount - tx.amount) < 1 &&
        Math.abs(new Date(d.date).getTime() - t) <= RECEIPT_MATCH_WINDOW_MS
    );
    if (match) {
      usedDebits.add(match.id);
      removed.push(tx);
    }
  }
  if (!removed.length) return { kept: list, removed };
  const removedIds = new Set(removed.map(tx => tx.id));
  return { kept: list.filter(tx => !removedIds.has(tx.id)), removed };
}

/**
 * Older parser versions saved "On" (from "by UPI <ref>⏎On 23-11") as the merchant. Re-read the real
 * merchant from the SMS. A name the user typed is kept; only the hidden original name is corrected,
 * so merchant rules start matching the right merchant. Returns the same object when nothing changes.
 */
export function repairJunkMerchant<T extends Transaction>(tx: T, categoryFits: (type: TransactionType, category: string) => boolean): T {
  if (tx.isManual || !tx.smsBody) return tx;
  const original = tx.rawMerchant ?? tx.merchant;
  if (!isNoiseMerchant(original)) return tx;

  const merchant = extractMerchant(tx.smsBody, tx.type);
  if (merchant === UNKNOWN_MERCHANT || isNoiseMerchant(merchant)) return tx;

  const unrenamed = tx.rawMerchant === undefined;
  const category =
    tx.category === 'Others' || !categoryFits(tx.type, tx.category)
      ? categorizeMerchant(merchant, tx.smsBody, tx.type)
      : tx.category;
  return {
    ...tx,
    merchant: unrenamed ? merchant : tx.merchant,
    rawMerchant: unrenamed ? undefined : merchant,
    category,
  };
}

/**
 * Re-check an SMS transaction saved by an older parser version. Fixes the debit/credit
 * direction (and the category / payee that depended on it). User choices are kept:
 * a renamed merchant, notes and the count switch. Returns the same object when nothing changes.
 */
export function reparseSmsTransaction<T extends Transaction>(tx: T, categoryFits: (type: TransactionType, category: string) => boolean): T {
  if (tx.isManual || !tx.smsBody) return tx;
  const type = detectTransactionType(tx.smsBody);
  if (type === tx.type) return tx;

  const parsedMerchant = extractMerchant(tx.smsBody, type);
  const renamed = !!tx.rawMerchant && tx.rawMerchant !== tx.merchant;
  return {
    ...tx,
    type,
    merchant: renamed ? tx.merchant : parsedMerchant,
    rawMerchant: renamed ? tx.rawMerchant : undefined,
    category: categoryFits(type, tx.category) ? tx.category : categorizeMerchant(parsedMerchant, tx.smsBody, type),
  };
}
