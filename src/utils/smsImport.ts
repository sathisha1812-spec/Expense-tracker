import { Account, MerchantRule, Transaction } from '../types';
import { parseSMS, dropPaymentReceiptDuplicates, isAtmWithdrawal, mentionsOneCard } from './smsParser';
import { applyMerchantRule, merchantKey, txMerchantKey } from './merchantRules';
import type { DeviceSms } from './smsReader';
import { findAccountByNumber, findAccountByNameInText } from './accounts';
import { isPersonalNumber } from './senderFilter';

/** Rough "is this a bank / card alert" check, used only for the scan report */
/** Fallback only: when an SMS has no reference number, a re-sent alert arrives within this long of the original */
const RESEND_WINDOW_MS = 30 * 60 * 1000;

/**
 * The bank's own reference for a payment (UPI Ref / RRN / UTR / Txn id / IMPS or NEFT ref), or null.
 * Two SMS with the same reference are the same payment; different references are different payments.
 * A reference must be 6+ letters/digits and contain a digit (so "Transaction successful" is not one).
 */
const REF_PATTERNS: RegExp[] = [
  // "UPI Ref 4455667788", "Ref No: 123456", "RRN 4455667788", "UTR: ABCD1234567", "Txn ID is T2611…", "IMPS ref 12345678"
  /\b(?:ref(?:erence)?|rrn|utr|txn|transaction|trans|imps|neft|rtgs)\s*(?:no|num|number|id)?\b[\s.:#-]*(?:is\s+)?([A-Z0-9]{6,})/gi,
  // Union Bank: "by MB 632196697052"
  /\bby\s+(?:MB|UPI|IMPS|NEFT|RTGS)\s+([A-Z0-9]{6,})/gi,
  // "UPI/DR/4455667788/…"
  /\bupi\/(?:dr|cr)?\/?(\d{6,})/gi,
];
export function extractReference(text: string): string | null {
  for (const re of REF_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (/\d/.test(m[1])) return m[1].toUpperCase();
    }
  }
  return null;
}

const BANK_LIKE_SMS = /\b(?:debited|credited|a\/c|acct|upi|neft|imps|avl\.?\s*bal)\b/i;

export interface ImportContext {
  /** Transactions already saved */
  transactions: Transaction[];
  accounts: Account[];
  rules: Record<string, MerchantRule>;
  /** Record what happened to each SMS (Settings → Diagnostics). Off for normal scans. */
  trace?: boolean;
  /** Skip SMS sent from a personal mobile number (banks send from letter headers like JM-HDFCBK-S). */
  ignorePersonalSenders?: boolean;
}

/** What the importer decided for one SMS (no message text). */
export interface SmsVerdict {
  id: string;
  sender: string;
  timestamp: number;
  /** Looks like a bank / card alert (rough check) */
  bankLike: boolean;
  verdict: 'new' | 'dup-id' | 'dup-text' | 'dup-ref' | 'dup-sameday' | 'not-transaction' | 'receipt-duplicate' | 'personal-sender';
  /** For dup-*: when the matching ledger entry is dated (epoch ms) */
  matchTime?: number;
}

export interface ImportOutcome {
  scanned: number;
  /** SMS skipped because they came from a personal mobile number */
  personalSkipped: number;
  bankLike: number;
  notTransaction: number;
  duplicates: number;
  /** New transactions (after dropping lender receipts that repeat a bank debit) */
  imported: Transaction[];
  /** Full list to save: new + existing, newest first */
  merged: Transaction[];
  /** Only when ctx.trace is set */
  verdicts?: SmsVerdict[];
}

export const smsTransactionId = (msg: DeviceSms) => 'tx-sms-' + msg.id + '-' + msg.timestamp;

/**
 * Turn SMS into ledger transactions, skipping anything already in the ledger.
 * Shared by inbox scans and the live (background) SMS handler so both behave the same.
 */
export function importSmsMessages(messages: DeviceSms[], ctx: ImportContext): ImportOutcome {
  const current = ctx.transactions;
  const existingIds = new Set(current.map(tx => tx.id));
  const existingSmsBodies = new Map<string, number>(
    current.filter(tx => tx.smsBody).map(tx => [tx.smsBody!.toLowerCase().trim(), new Date(tx.date).getTime()] as [string, number])
  );
  // Same amount + merchant + type on the same day = probably the same transaction (a re-sent alert).
  // For an SMS-made entry the two must also be close in time: two separate payments of the same
  // amount to the same place hours apart are two transactions. A manual entry has no real time of
  // day, so for those the day is enough (you logged it by hand, then the SMS arrived).
  const sameDayKey = (amount: number, merchant: string, type: string, d: Date) =>
    [amount, merchant, type, d.getFullYear(), d.getMonth(), d.getDate()].join('|');
  const existingSameDay = new Map<string, { time: number; manual: boolean; ref: string | null }[]>();
  const rememberSameDay = (key: string, time: number, manual: boolean, ref: string | null) => {
    const list = existingSameDay.get(key);
    if (list) list.push({ time, manual, ref });
    else existingSameDay.set(key, [{ time, manual, ref }]);
  };
  // Reference number + amount + type → when that payment was recorded
  const refKey = (ref: string, amount: number, type: string) => [ref, amount, type].join('|');
  const existingRefs = new Map<string, number>();
  for (const tx of current) {
    const time = new Date(tx.date).getTime();
    const ref = !tx.isManual && tx.smsBody ? extractReference(tx.smsBody) : null;
    rememberSameDay(sameDayKey(tx.amount, txMerchantKey(tx), tx.type, new Date(tx.date)), time, !!tx.isManual, ref);
    if (ref) existingRefs.set(refKey(ref, tx.amount, tx.type), time);
  }
  /**
   * The ledger entry this SMS repeats, if any. Same amount + merchant + day, then:
   *  - hand-entered entry            → the same payment (you logged it, then the SMS arrived)
   *  - both have a reference number  → same reference = same payment, different = a separate payment
   *  - a reference is missing        → fall back to "arrived within 30 minutes of each other"
   */
  const findSameDay = (key: string, time: number, ref: string | null) =>
    existingSameDay.get(key)?.find(e => (e.manual ? true : ref && e.ref ? ref === e.ref : Math.abs(e.time - time) <= RESEND_WINDOW_MS));
  // One payment often triggers two alerts worded differently (e.g. IOB: "Rs.950 Credited to SB-xxx0604 AcBal…"
  // and "Your A/C XXX0604 is credited by Rs. 950…"), which parse to different merchants. Same account digits +
  // amount + type within a few minutes is the same payment whatever the merchant says.
  const SAME_PAYMENT_WINDOW_MS = 10 * 60 * 1000;
  const acctPayKey = (digits: string, amount: number, type: string) => [digits, amount, type].join('|');
  const digitsOf = (acct?: string) => (acct ?? '').replace(/\D/g, '');
  const existingAcctPayments = new Map<string, { time: number; ref: string | null }[]>();
  const rememberAcctPayment = (digits: string, amount: number, type: string, time: number, ref: string | null) => {
    if (!digits) return;
    const key = acctPayKey(digits, amount, type);
    const list = existingAcctPayments.get(key);
    if (list) list.push({ time, ref });
    else existingAcctPayments.set(key, [{ time, ref }]);
  };
  for (const tx of current) {
    if (!tx.isManual && tx.smsBody) rememberAcctPayment(digitsOf(tx.account), tx.amount, tx.type, new Date(tx.date).getTime(), extractReference(tx.smsBody));
  }
  const verdicts: SmsVerdict[] = [];
  const trace =(msg: DeviceSms, verdict: SmsVerdict['verdict'], matchTime?: number) => {
    if (ctx.trace) verdicts.push({ id: msg.id, sender: msg.sender, timestamp: msg.timestamp, bankLike: BANK_LIKE_SMS.test(msg.body), verdict, matchTime });
  };

  let bankLike = 0;
  let notTransaction = 0;
  let duplicates = 0;
  const imported: Transaction[] = [];

  let personalSkipped = 0;
  for (const msg of messages) {
    if (ctx.ignorePersonalSenders && isPersonalNumber(msg.sender)) {
      personalSkipped++;
      trace(msg, 'personal-sender');
      continue;
    }
    if (BANK_LIKE_SMS.test(msg.body)) bankLike++;

    const id = smsTransactionId(msg);
    if (existingIds.has(id)) {
      duplicates++;
      trace(msg, 'dup-id');
      continue;
    }

    const parsed = parseSMS(msg.body);
    if (!parsed) {
      notTransaction++; // OTPs, offers, reminders, personal messages…
      trace(msg, 'not-transaction');
      continue;
    }

    const msgDate = new Date(msg.timestamp);
    const body = (parsed.smsBody || msg.body).toLowerCase().trim();
    const sameDay = sameDayKey(parsed.amount!, merchantKey(parsed.merchant!), parsed.type!, msgDate);
    if (existingSmsBodies.has(body)) {
      duplicates++;
      trace(msg, 'dup-text', existingSmsBodies.get(body));
      continue;
    }
    const ref = extractReference(parsed.smsBody || msg.body);
    // The same reference number for the same amount is the same payment, whatever the wording or day
    const sameRef = ref ? existingRefs.get(refKey(ref, parsed.amount!, parsed.type!)) : undefined;
    if (sameRef !== undefined) {
      duplicates++;
      trace(msg, 'dup-ref', sameRef);
      continue;
    }
    const repeat = findSameDay(sameDay, msgDate.getTime(), ref);
    if (repeat) {
      duplicates++;
      trace(msg, 'dup-sameday', repeat.time);
      continue;
    }
    // Same account + amount + type moments apart, but worded differently: unless the two SMS carry
    // different reference numbers (then they really are two payments), it's the same payment
    const acctDigits = digitsOf(parsed.account);
    if (acctDigits) {
      const near = existingAcctPayments
        .get(acctPayKey(acctDigits, parsed.amount!, parsed.type!))
        ?.find(e => Math.abs(e.time - msgDate.getTime()) <= SAME_PAYMENT_WINDOW_MS && !(ref && e.ref && ref !== e.ref));
      if (near) {
        duplicates++;
        trace(msg, 'dup-sameday', near.time);
        continue;
      }
    }

    // Link to an account by its last digits
    let accountId: string | undefined;
    if (parsed.account) {
      const digits = parsed.account.replace(/\D/g, '');
      // Current or an earlier (expired) card number of the same account
      accountId = findAccountByNumber(ctx.accounts, digits)?.id;
    }
    // OneCard SMS mostly carry no card number: link to the credit card named OneCard
    if (!accountId && mentionsOneCard(msg.body)) {
      const oneCards = ctx.accounts.filter(a => a.type === 'credit_card' && /one\s*card/i.test(a.name));
      if (oneCards.length === 1) accountId = oneCards[0].id;
    }

    // No card number in the SMS (e.g. "Your Pluxee Card has been credited"): match by account name
    if (!accountId) accountId = findAccountByNameInText(ctx.accounts, msg.body)?.id;

    // Remembered name/category for this merchant
    const ruled = applyMerchantRule(
      { merchant: parsed.merchant!, category: parsed.category!, type: parsed.type! },
      ctx.rules
    );

    const tx: Transaction = {
      id,
      amount: parsed.amount!,
      currency: parsed.currency || 'INR',
      merchant: ruled.merchant,
      rawMerchant: ruled.rawMerchant,
      category: ruled.category,
      type: parsed.type!,
      account: parsed.account,
      accountId,
      smsBody: parsed.smsBody || msg.body,
      isManual: false,
      date: msgDate.toISOString(),
      ...(parsed.excluded ? { excluded: true } : {}),
    };
    // ATM withdrawal = money moved from the bank to the cash account: a transfer, not an expense
    if (tx.type === 'debit' && isAtmWithdrawal(tx.smsBody || '')) {
      const transferId = 'xfer-' + id;
      tx.transfer = true;
      tx.excluded = true;
      tx.transferId = transferId;
      tx.category = 'Cash Withdrawal';
      const cash = ctx.accounts.find(a => a.type === 'cash');
      if (cash) {
        imported.push({
          id: id + '-cash',
          amount: tx.amount,
          currency: tx.currency,
          merchant: 'ATM withdrawal',
          category: 'Cash Withdrawal',
          type: 'credit',
          accountId: cash.id,
          isManual: false,
          date: tx.date,
          transfer: true,
          excluded: true,
          transferId,
        });
      }
    }
    imported.push(tx);
    trace(msg, 'new');
    existingIds.add(id);
    existingSmsBodies.set(body, msgDate.getTime());
    rememberSameDay(sameDay, msgDate.getTime(), false, ref);
    rememberAcctPayment(acctDigits, parsed.amount!, parsed.type!, msgDate.getTime(), ref);
    if (ref) existingRefs.set(refKey(ref, parsed.amount!, parsed.type!), msgDate.getTime());
  }

  if (!imported.length) {
    return { scanned: messages.length, personalSkipped, bankLike, notTransaction, duplicates, imported, merged: current, verdicts: ctx.trace ? verdicts : undefined };
  }

  // A lender's "thank you for your payment" SMS repeats the bank's debit SMS: keep only the debit
  const sorted = [...imported, ...current].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  const { kept: merged, removed } = dropPaymentReceiptDuplicates(sorted);
  const removedIds = new Set(removed.map(tx => tx.id));
  const keptNew = imported.filter(tx => !removedIds.has(tx.id));
  for (const v of verdicts) {
    if (v.verdict === 'new' && removedIds.has(smsTransactionId({ id: v.id, sender: v.sender, body: '', timestamp: v.timestamp }))) v.verdict = 'receipt-duplicate';
  }

  return {
    scanned: messages.length,
    personalSkipped,
    bankLike,
    notTransaction,
    duplicates: duplicates + (imported.length - keptNew.length),
    imported: keptNew,
    merged,
    verdicts: ctx.trace ? verdicts : undefined,
  };
}
