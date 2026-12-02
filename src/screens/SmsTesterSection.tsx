import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { useExpenses } from '../context/ExpenseContext';
import { explainRejection, isPaymentAcknowledgement, parseSMS } from '../utils/smsParser';
import { applyMerchantRule, isRuleableKey, merchantKey } from '../utils/merchantRules';
import { MerchantRule } from '../types';

const SAMPLES = [
  `Txn Rs.120.00
On HDFC Bank Card 9052
At *f12o@pty
by UPI 669302312809
On 23-11
Not You?
Call 18002586161/SMS BLOCK CC 9052 to 7308080808`,
  `Amount Spent: Rs.835.7 with HDFC Bank Credit Card 9843 at BAJAJ LIFE INSURANCE on 2026-11-22:13:48:43 This transaction was completed without any additional authentication factor mandated by RBI. Not You? To Block and Reissue, please call 18002586161 or SMS BLOCK CC 9843 to 7308080808`,
  `AutoPay (E-mandate) Success!
For Bajaj Allianz Life I..
Txn Amt:INR835.70
Dt:22/11/2026
Via:HDFC Bank CC 9843
Mandate ID: YQBKj3cPpi`,
  `Acct XX931 debited for Rs 260.00 on 15-Nov-26; Chicken and mut credited. UPI:123456789012`,
  `A/c*2535 Dr Rs5.00 on 17-11-26 19:39 by MB 632196697052 Fv.M sha, Bal Rs 1,000.00`,
  `Rs 5000.00 credited to A/c XX1234 on 20-11-26 by NEFT from ACME PVT LTD. Avl Bal Rs 20,000.00`,
  `Your OTP is 482913. Never share it with anyone.`,
];

type Result =
  | { kind: 'rejected'; body: string; reason: string }
  | {
      kind: 'ok';
      body: string;
      amount: number;
      currency: string;
      type: string;
      account?: string;
      parsedMerchant: string;
      parsedCategory: string;
      merchant: string;
      category: string;
      ruleHit: boolean;
      ruleable: boolean;
      receipt: boolean;
    };

/** Messages are separated by a blank line or a line with only "---". */
const splitMessages = (input: string): string[] =>
  input
    .split(/\r?\n\s*(?:---+)?\s*\r?\n(?=\s*\S)|\r?\n---+\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

/**
 * Settings → SMS tester. Paste one or more SMS and see exactly what the parser extracts and
 * whether a remembered merchant rule would change the merchant / category. Saves nothing.
 */
export default function SmsTesterSection() {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { merchantRules } = useExpenses();
  const [input, setInput] = useState('');

  const rules = useMemo(() => {
    const map: Record<string, MerchantRule> = {};
    merchantRules.forEach(r => (map[r.key] = r));
    return map;
  }, [merchantRules]);

  const results: Result[] = useMemo(
    () =>
      splitMessages(input).map((body): Result => {
        const parsed = parseSMS(body);
        if (!parsed) return { kind: 'rejected', body, reason: explainRejection(body) ?? 'Rejected by the parser.' };
        const ruled = applyMerchantRule(
          { merchant: parsed.merchant!, category: parsed.category!, type: parsed.type! },
          rules
        );
        const key = merchantKey(parsed.merchant!);
        return {
          kind: 'ok',
          body,
          amount: parsed.amount!,
          currency: parsed.currency!,
          type: parsed.type!,
          account: parsed.account,
          parsedMerchant: parsed.merchant!,
          parsedCategory: parsed.category!,
          merchant: ruled.merchant,
          category: ruled.category,
          ruleHit: !!rules[key] && isRuleableKey(key),
          ruleable: isRuleableKey(key),
          receipt: isPaymentAcknowledgement(body),
        };
      }),
    [input, rules]
  );

  return (
    <View>
      <Text style={styles.help}>
        Paste one or more SMS. Separate messages with a blank line or a line of ---. Nothing is saved.
      </Text>
      <TextInput
        style={styles.input}
        multiline
        value={input}
        onChangeText={setInput}
        placeholder="Paste SMS here…"
        placeholderTextColor={t.colors.textFaint}
        textAlignVertical="top"
        autoCorrect={false}
        autoCapitalize="none"
      />
      <View style={styles.btnRow}>
        <TouchableOpacity activeOpacity={0.8} style={styles.btn} onPress={() => setInput(SAMPLES.join('\n\n---\n\n'))}>
          <Text style={styles.btnText}>Load sample SMS</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.8} style={styles.btn} onPress={() => setInput('')}>
          <Text style={styles.btnText}>Clear</Text>
        </TouchableOpacity>
      </View>

      {results.map((r, i) => (
        <View key={i} style={styles.card}>
          <Text style={styles.cardHead}>
            #{i + 1} · {r.kind === 'ok' ? 'Parsed as a transaction' : 'Not a transaction'}
          </Text>
          <Text numberOfLines={2} style={styles.body}>{r.body}</Text>
          {r.kind === 'rejected' ? (
            <Text style={styles.bad}>{r.reason}</Text>
          ) : (
            <>
              <Row styles={styles} k="Type" v={r.type} />
              <Row styles={styles} k="Amount" v={`${r.currency} ${r.amount}`} />
              <Row styles={styles} k="Account" v={r.account ?? '—'} />
              <Row styles={styles} k="Parsed merchant" v={r.parsedMerchant} />
              <Row styles={styles} k="Parsed category" v={r.parsedCategory} />
              <Row
                styles={styles}
                k="Remembered rule"
                v={r.ruleHit ? 'Matched' : r.ruleable ? 'None for this merchant' : 'Not ruleable (unknown merchant)'}
              />
              <Row styles={styles} k="Final merchant" v={r.merchant} strong />
              <Row styles={styles} k="Final category" v={r.category} strong />
              {r.receipt ? <Text style={styles.note}>Looks like a payment receipt: dropped if a matching bank debit exists.</Text> : null}
            </>
          )}
        </View>
      ))}
    </View>
  );
}

function Row({ styles, k, v, strong }: { styles: ReturnType<typeof makeStyles>; k: string; v: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.k}>{k}</Text>
      <Text selectable style={[styles.v, strong && styles.vStrong]}>{v}</Text>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    help: { fontSize: 12, color: t.colors.textMuted, lineHeight: 17, marginBottom: 8 },
    input: {
      minHeight: 130,
      maxHeight: 260,
      backgroundColor: t.colors.surface2,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 12,
      fontSize: 12.5,
      color: t.colors.text,
      fontFamily: 'monospace',
    },
    btnRow: { flexDirection: 'row', columnGap: 10, marginTop: 10, marginBottom: 6 },
    btn: {
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.accentSoft,
    },
    btnText: { fontSize: 13, fontWeight: '600', color: t.colors.accent },
    card: {
      marginTop: 10,
      padding: 12,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
    },
    cardHead: { fontSize: 13, fontWeight: '700', color: t.colors.text, marginBottom: 4 },
    body: { fontSize: 11.5, color: t.colors.textMuted, marginBottom: 8, fontFamily: 'monospace' },
    bad: { fontSize: 12.5, color: t.colors.debit, lineHeight: 18 },
    note: { fontSize: 12, color: t.colors.textMuted, marginTop: 6 },
    row: { flexDirection: 'row', paddingVertical: 2, columnGap: 8 },
    k: { width: 118, fontSize: 12, color: t.colors.textMuted },
    v: { flex: 1, fontSize: 12.5, color: t.colors.text },
    vStrong: { fontWeight: '700' },
  });
