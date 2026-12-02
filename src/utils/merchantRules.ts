import { MerchantRule, Transaction, TransactionType } from '../types';
import { isNoiseMerchant } from './smsParser';

export const UNKNOWN_MERCHANT = 'Unknown Merchant';

/** Normalize a merchant name for rule matching (case/whitespace-insensitive). */
export const merchantKey = (name: string): string =>
  name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Rule key for a transaction: the merchant as originally parsed from the SMS,
 * so a rule keeps matching after the user renames the transaction.
 */
export const txMerchantKey = (tx: Pick<Transaction, 'merchant' | 'rawMerchant'>): string =>
  merchantKey(tx.rawMerchant ?? tx.merchant);

/**
 * "Unknown Merchant" and filler words ("On", "Your", a bank name…) must never become a rule,
 * or every SMS that parses to them would inherit one merchant's name and category.
 */
export const isRuleableKey = (key: string): boolean =>
  key.length > 0 && key !== merchantKey(UNKNOWN_MERCHANT) && !isNoiseMerchant(key);

/**
 * Apply the user's saved merchant rule (if any) to a freshly parsed transaction.
 * - A saved display name replaces the parsed merchant name.
 * - A saved category replaces the keyword-guessed category, but only for the
 *   same transaction type it was set on (a "Food" rule for debits shouldn't
 *   turn a refund credit into "Food").
 */
export function applyMerchantRule(
  parsed: { merchant: string; category: string; type: TransactionType },
  rules: Record<string, MerchantRule>
): { merchant: string; category: string; rawMerchant: string } {
  const key = merchantKey(parsed.merchant);
  const rule = isRuleableKey(key) ? rules[key] : undefined;

  return {
    rawMerchant: parsed.merchant,
    merchant: rule?.merchant || parsed.merchant,
    category:
      rule?.category && (!rule.categoryType || rule.categoryType === parsed.type)
        ? rule.category
        : parsed.category,
  };
}
