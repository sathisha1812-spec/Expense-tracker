import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Calendar, Check, Receipt, X } from 'lucide-react-native';
import { useInvestments } from '../../context/InvestmentContext';
import { useExpenses } from '../../context/ExpenseContext';
import { InvestmentTxnKind } from '../../types';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import { GradientButton } from '../../theme/components';
import { formatDmyInput, inr, isPos, parseDmy, parseNum, price as fmtPrice, qty, toDmy } from '../../utils/format';
import { navOn } from '../../utils/navService';
import { Toggle } from './investUi';

/** Which kinds each asset class offers in the sheet */
const KINDS: Record<string, InvestmentTxnKind[]> = {
  mf: ['sip', 'buy', 'sell'],
  stock: ['buy', 'sell', 'dividend'],
  gold: ['buy', 'sell'],
  epf: ['contribution', 'interest', 'withdrawal'],
  fd: [],
};

export const TXN_KIND_LABEL: Record<InvestmentTxnKind, string> = {
  buy: 'Buy',
  sip: 'SIP',
  sell: 'Sell',
  dividend: 'Dividend',
  contribution: 'Contribution',
  interest: 'Interest credit',
  withdrawal: 'Withdrawal',
};

const LEDGER_CATEGORY = 'Investments';
const LEDGER_INCOME_CATEGORY = 'Income';

interface Props {
  visible: boolean;
  investmentId: string;
  defaultKind?: InvestmentTxnKind;
  onClose: () => void;
}

export default function RecordInvestTxnSheet({ visible, investmentId, defaultKind, onClose }: Props) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { getInvestment, addTxn } = useInvestments();
  const { addTransaction, categories, addCategory, incomeCategories } = useExpenses();
  const inv = getInvestment(investmentId);
  const kinds = inv ? KINDS[inv.type] : [];

  const [kind, setKind] = useState<InvestmentTxnKind>(defaultKind ?? kinds[0] ?? 'buy');
  const [amount, setAmount] = useState('');
  const [units, setUnits] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [dateText, setDateText] = useState('');
  const [toLedger, setToLedger] = useState(false);
  const [saving, setSaving] = useState(false);

  const unitBased = inv && (inv.type === 'mf' || inv.type === 'stock' || inv.type === 'gold') && kind !== 'dividend';
  const unitWord = inv?.type === 'gold' ? 'Grams' : inv?.type === 'stock' ? 'Shares' : 'Units';

  useEffect(() => {
    if (!visible || !inv) return;
    const k = defaultKind && kinds.includes(defaultKind) ? defaultKind : kinds[0] ?? 'buy';
    setKind(k);
    setAmount(k === 'sip' && inv.sip ? String(inv.sip.amount) : k === 'contribution' && inv.monthlyContribution ? String(inv.monthlyContribution) : '');
    setUnits('');
    setUnitPrice(inv.price ? String(inv.price) : '');
    setDateText(toDmy(new Date()));
    setToLedger(false);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, defaultKind, investmentId]);

  // MF: price defaults to the NAV on the chosen date (from history)
  const date = parseDmy(dateText);
  useEffect(() => {
    if (!inv || inv.type !== 'mf' || !date) return;
    const nav = navOn(inv.priceHistory ?? [], date);
    if (nav) setUnitPrice(String(nav));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateText]);

  // Units ⇄ amount helper: when one of them is empty, derive it from price
  const amountNum = parseNum(amount);
  const unitsNum = parseNum(units);
  const priceNum = parseNum(unitPrice);
  const derived = useMemo(() => {
    if (!unitBased || !isPos(priceNum)) return null;
    if (isPos(amountNum) && !units.trim()) return { units: amountNum / priceNum };
    if (isPos(unitsNum) && !amount.trim()) return { amount: unitsNum * priceNum };
    return null;
  }, [unitBased, priceNum, amountNum, unitsNum, units, amount]);

  if (!inv) return null;

  const handleSave = async () => {
    if (saving) return;
    if (!date) return Alert.alert('Invalid date', 'Enter the date as DD-MM-YYYY.');
    if (date > new Date()) return Alert.alert('Invalid date', "The date can't be in the future.");
    let amt = amountNum;
    let u = unitsNum;
    if (unitBased) {
      if (!isPos(u) && derived?.units) u = derived.units;
      if (!isPos(amt) && derived?.amount) amt = derived.amount;
      if (!isPos(u)) return Alert.alert(`Enter ${unitWord.toLowerCase()}`, `Enter the ${unitWord.toLowerCase()} or the price, so ${unitWord.toLowerCase()} can be worked out.`);
      if (kind === 'sell' && u > inv.stats.units + 1e-6)
        return Alert.alert('Too many', `You hold ${qty(inv.stats.units)} ${unitWord.toLowerCase()}.`);
    }
    if (!Number.isFinite(amt) || (kind !== 'interest' && amt <= 0)) return Alert.alert('Invalid amount', 'Enter an amount greater than zero.');
    if (kind === 'withdrawal' && amt > inv.stats.current + 1) return Alert.alert('Too much', `The balance is ${inr(inv.stats.current)}.`);

    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    const iso = (sameDay ? now : date).toISOString();

    setSaving(true);
    try {
      let transactionId: string | undefined;
      if (toLedger) {
        const isOut = kind === 'buy' || kind === 'sip' || kind === 'contribution';
        const cat = isOut ? LEDGER_CATEGORY : LEDGER_INCOME_CATEGORY;
        if (isOut && !categories.includes(cat)) await addCategory(cat, 'debit');
        if (!isOut && !incomeCategories.includes(cat)) await addCategory(cat, 'credit');
        const tx = await addTransaction({
          amount: Math.abs(amt),
          currency: 'INR',
          merchant: `${inv.name} ${TXN_KIND_LABEL[kind].toLowerCase()}`,
          category: cat,
          type: isOut ? 'debit' : 'credit',
          accountId: inv.sip?.accountId ?? inv.accountId,
          isManual: true,
          date: iso,
        });
        transactionId = tx.id;
      }
      await addTxn({
        investmentId: inv.id,
        date: iso,
        kind,
        amount: Math.abs(amt),
        units: unitBased ? u : undefined,
        price: unitBased ? amt / u : undefined,
        source: 'manual',
        transactionId,
      });
      onClose();
    } catch {
      Alert.alert('Could not save', 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const ledgerAvailable = kind !== 'interest';

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.modalBg}>
          <TouchableOpacity style={styles.flex1} activeOpacity={1} onPress={onClose} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <View style={styles.flex1}>
                <Text style={styles.modalTitle}>Add transaction</Text>
                <Text style={styles.modalSub} numberOfLines={1}>{inv.name}</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {kinds.length > 1 ? (
                <View style={styles.segTrack}>
                  {kinds.map(k => {
                    const active = kind === k;
                    return (
                      <TouchableOpacity key={k} activeOpacity={0.8} style={[styles.segButton, active && styles.segButtonActive]} onPress={() => setKind(k)}>
                        <Text style={[styles.segText, active && styles.segTextActive]} numberOfLines={1}>{TXN_KIND_LABEL[k]}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}

              <Text style={styles.label}>Date</Text>
              <View style={styles.inputContainer}>
                <Calendar size={16} color={t.colors.textMuted} />
                <TextInput
                  value={dateText}
                  onChangeText={v => setDateText(formatDmyInput(v))}
                  placeholder="DD-MM-YYYY"
                  placeholderTextColor={t.colors.placeholder}
                  keyboardType="number-pad"
                  maxLength={10}
                  style={[styles.formInput, styles.dateInput]}
                />
              </View>

              <Text style={styles.label}>{kind === 'sell' || kind === 'withdrawal' ? 'Amount received' : kind === 'dividend' || kind === 'interest' ? 'Amount' : 'Amount invested'}</Text>
              <View style={styles.inputContainer}>
                <Text style={styles.inputPrefix}>₹</Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  placeholder={derived?.amount ? inr(derived.amount).replace('₹', '') : '0'}
                  placeholderTextColor={t.colors.placeholder}
                  keyboardType="decimal-pad"
                  style={styles.formInput}
                />
              </View>

              {unitBased ? (
                <View style={styles.row2}>
                  <View style={styles.col}>
                    <Text style={styles.label}>{unitWord}</Text>
                    <View style={styles.inputContainer}>
                      <TextInput
                        value={units}
                        onChangeText={setUnits}
                        placeholder={derived?.units ? qty(derived.units) : '0'}
                        placeholderTextColor={t.colors.placeholder}
                        keyboardType="decimal-pad"
                        style={styles.formInput}
                      />
                    </View>
                  </View>
                  <View style={styles.col}>
                    <Text style={styles.label}>{inv.type === 'mf' ? 'NAV' : inv.type === 'gold' ? 'Rate / g' : 'Price'}</Text>
                    <View style={styles.inputContainer}>
                      <Text style={styles.inputPrefix}>₹</Text>
                      <TextInput
                        value={unitPrice}
                        onChangeText={setUnitPrice}
                        placeholder="0"
                        placeholderTextColor={t.colors.placeholder}
                        keyboardType="decimal-pad"
                        style={styles.formInput}
                      />
                    </View>
                  </View>
                </View>
              ) : null}
              {unitBased ? (
                <Text style={styles.hint}>
                  {derived?.units
                    ? `≈ ${qty(derived.units)} ${unitWord.toLowerCase()} at ${fmtPrice(priceNum)}`
                    : derived?.amount
                      ? `≈ ${inr(derived.amount)} at ${fmtPrice(priceNum)}`
                      : `Fill amount and ${unitWord.toLowerCase()}, or one of them plus the price.`}
                </Text>
              ) : kind === 'interest' ? (
                <Text style={styles.hint}>Interest is added automatically each 31 March. Use this to match your passbook if it differs.</Text>
              ) : null}

              {ledgerAvailable ? (
                <View style={styles.toggleRow}>
                  <View style={styles.toggleTile}>
                    <Receipt size={17} color={t.colors.accent} />
                  </View>
                  <View style={[styles.flex1, styles.toggleText]}>
                    <Text style={styles.toggleTitle}>Also add to Ledger</Text>
                    <Text style={styles.toggleSub} numberOfLines={2}>
                      {kind === 'buy' || kind === 'sip' || kind === 'contribution'
                        ? 'As an expense in "Investments". Skip it if the bank SMS is already in the Ledger.'
                        : 'As income. Skip it if the bank SMS is already in the Ledger.'}
                    </Text>
                  </View>
                  <Toggle on={toLedger} onPress={() => setToLedger(v => !v)} label="Also add to Ledger" />
                </View>
              ) : null}

              <GradientButton
                title={saving ? 'Saving…' : 'Save'}
                onPress={handleSave}
                disabled={saving}
                icon={<Check size={18} color="#FFFFFF" />}
                style={styles.saveBtn}
              />
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    flex1: { flex: 1 },
    modalBg: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: t.colors.surface,
      borderTopLeftRadius: t.radius.xxl,
      borderTopRightRadius: t.radius.xxl,
      paddingHorizontal: 18,
      paddingBottom: 24,
      maxHeight: '90%',
    },
    sheetHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginTop: 10 },
    modalHeader: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingBottom: 12 },
    modalTitle: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    modalSub: { fontSize: 12.5, color: t.colors.textMuted, marginTop: 2 },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 12,
    },
    segTrack: { flexDirection: 'row', backgroundColor: t.colors.bg2, borderRadius: t.radius.md, padding: 4 },
    segButton: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 11 },
    segButtonActive: {
      backgroundColor: t.dark ? t.colors.surface2 : t.colors.surface,
      shadowColor: t.colors.shadow,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: t.dark ? 0.3 : 0.08,
      shadowRadius: 6,
      elevation: 2,
    },
    segText: { fontSize: 12.5, fontWeight: '600', color: t.colors.textMuted },
    segTextActive: { color: t.colors.text },
    label: {
      fontSize: 11.5,
      fontWeight: '700',
      color: t.colors.textMuted,
      marginTop: 14,
      marginBottom: 8,
      marginHorizontal: 2,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      height: 48,
      paddingHorizontal: 14,
      backgroundColor: t.colors.surface2,
    },
    inputPrefix: { fontSize: 15, fontWeight: '700', color: t.colors.textMuted, marginRight: 6 },
    formInput: { flex: 1, fontSize: 14.5, color: t.colors.text, padding: 0, fontWeight: '600' },
    dateInput: { marginLeft: 10 },
    row2: { flexDirection: 'row', marginHorizontal: -5 },
    col: { flex: 1, marginHorizontal: 5 },
    hint: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 6, marginHorizontal: 2, lineHeight: 16 },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 16,
      padding: 12,
      borderRadius: t.radius.lg,
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
    },
    toggleTile: { width: 36, height: 36, borderRadius: 12, backgroundColor: t.colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
    toggleText: { marginHorizontal: 10 },
    toggleTitle: { fontSize: 13.5, fontWeight: '700', color: t.colors.text },
    toggleSub: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    saveBtn: { marginTop: 18 },
  });
