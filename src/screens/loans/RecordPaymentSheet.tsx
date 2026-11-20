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
import { useLoans } from '../../context/LoanContext';
import { useExpenses } from '../../context/ExpenseContext';
import { daysUntil, emiDueDate } from '../../utils/loanMath';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import { GradientButton } from '../../theme/components';

type Kind = 'emi' | 'prepayment';

interface RecordPaymentSheetProps {
  visible: boolean;
  loanId: string;
  defaultKind?: Kind;
  onClose: () => void;
}

const LEDGER_CATEGORY = 'EMI';

const pad2 = (n: number) => String(n).padStart(2, '0');
const toDmy = (d: Date) => `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Parse DD-MM-YYYY (also accepts / or .). Returns null when the date is not real. */
function parseDmy(text: string): Date | null {
  const m = text.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(year, month - 1, day, 12, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
}

export default function RecordPaymentSheet({ visible, loanId, defaultKind = 'emi', onClose }: RecordPaymentSheetProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { getLoan, addPayment } = useLoans();
  const { accounts, addTransaction, categories, addCategory } = useExpenses();
  const loan = getLoan(loanId);

  const [kind, setKind] = useState<Kind>(defaultKind);
  const [amount, setAmount] = useState('');
  const [dateText, setDateText] = useState('');
  const [addToLedger, setAddToLedger] = useState(false);
  const [saving, setSaving] = useState(false);

  const account = useMemo(
    () => (loan?.accountId ? accounts.find(a => a.id === loan.accountId) : undefined),
    [accounts, loan?.accountId]
  );

  const defaultDateFor = (k: Kind): Date => {
    const today = new Date();
    if (k === 'emi' && loan?.nextDue && daysUntil(loan.nextDue, today) <= 0) return loan.nextDue;
    return today;
  };

  const applyKind = (k: Kind) => {
    setKind(k);
    setAmount(k === 'emi' && loan ? String(loan.status.emi) : '');
    setDateText(toDmy(defaultDateFor(k)));
  };

  // Reset the form every time the sheet opens
  useEffect(() => {
    if (!visible) return;
    applyKind(defaultKind);
    setAddToLedger(!!loan?.accountId);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, defaultKind]);

  const nextEmiNumber = loan ? loan.status.emisPaid + 1 : 0;

  const handleSave = async () => {
    if (!loan || saving) return;
    const value = parseFloat(amount.replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert('Invalid amount', 'Enter an amount greater than zero.');
      return;
    }
    if (kind === 'prepayment' && value > loan.status.outstanding + 1) {
      Alert.alert('Amount too high', `The outstanding principal is ${inr(Math.round(loan.status.outstanding))}.`);
      return;
    }
    const parsed = parseDmy(dateText);
    if (!parsed) {
      Alert.alert('Invalid date', 'Enter the date as DD-MM-YYYY, e.g. 05-11-2026.');
      return;
    }
    const now = new Date();
    if (daysUntil(parsed, now) > 0) {
      Alert.alert('Invalid date', "The payment date can't be in the future.");
      return;
    }
    // Today's payments keep the current time; past dates use midday
    const date = daysUntil(parsed, now) === 0 ? now : parsed;
    const iso = date.toISOString();

    setSaving(true);
    try {
      let transactionId: string | undefined;
      if (addToLedger) {
        if (!categories.includes(LEDGER_CATEGORY)) await addCategory(LEDGER_CATEGORY);
        const tx = await addTransaction({
          amount: value,
          currency: 'INR',
          merchant: kind === 'emi' ? `${loan.name} EMI` : `${loan.name} prepayment`,
          category: LEDGER_CATEGORY,
          type: 'debit',
          accountId: loan.accountId,
          account: undefined,
          isManual: true,
          date: iso,
        });
        transactionId = tx.id;
      }
      await addPayment({ loanId: loan.id, date: iso, amount: value, kind, source: 'manual', transactionId });
      onClose();
    } catch (err) {
      console.error('Failed to record loan payment:', err);
      Alert.alert('Could not save', 'Something went wrong while saving the payment. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const hint = (() => {
    if (!loan) return '';
    if (kind === 'prepayment') return 'Reduces the principal now. Your EMI stays the same, so the loan ends sooner.';
    if (loan.status.closed) return 'This loan is closed.';
    const due = emiDueDate(loan.firstEmiDate, nextEmiNumber);
    return `EMI ${nextEmiNumber} of ${loan.tenureMonths} · due ${fmtDate(due)}`;
  })();

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.modalBg}>
          <TouchableOpacity style={styles.flex1} activeOpacity={1} onPress={onClose} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <View style={styles.flex1}>
                <Text style={styles.modalTitle}>Record payment</Text>
                {loan ? <Text style={styles.modalSub} numberOfLines={1}>{loan.name}</Text> : null}
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>

            {!loan ? (
              <Text style={styles.hint}>This loan no longer exists.</Text>
            ) : (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {/* Kind */}
                <View style={styles.segTrack}>
                  {(['emi', 'prepayment'] as Kind[]).map(k => {
                    const active = kind === k;
                    return (
                      <TouchableOpacity
                        key={k}
                        activeOpacity={0.8}
                        style={[styles.segButton, active && styles.segButtonActive]}
                        onPress={() => applyKind(k)}
                      >
                        <Text style={[styles.segText, active && styles.segTextActive]}>
                          {k === 'emi' ? 'EMI' : 'Prepayment'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={styles.hint}>{hint}</Text>

                {/* Amount */}
                <Text style={styles.label}>Amount (INR)</Text>
                <View style={styles.inputContainer}>
                  <Text style={styles.inputPrefix}>₹</Text>
                  <TextInput
                    value={amount}
                    onChangeText={setAmount}
                    placeholder={kind === 'emi' ? String(loan.status.emi) : 'e.g. 50000'}
                    placeholderTextColor={t.colors.placeholder}
                    keyboardType="numeric"
                    style={styles.formInput}
                  />
                </View>

                {/* Date */}
                <Text style={styles.label}>Date paid</Text>
                <View style={styles.inputContainer}>
                  <Calendar size={16} color={t.colors.textMuted} />
                  <TextInput
                    value={dateText}
                    onChangeText={setDateText}
                    placeholder="DD-MM-YYYY"
                    placeholderTextColor={t.colors.placeholder}
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                    style={[styles.formInput, styles.dateInput]}
                  />
                </View>

                {/* Ledger toggle */}
                <View style={styles.toggleRow}>
                  <View style={styles.toggleTile}>
                    <Receipt size={17} color={t.colors.accent} />
                  </View>
                  <View style={styles.flex1}>
                    <Text style={styles.toggleTitle}>Also add to Ledger as an expense</Text>
                    <Text style={styles.toggleSub} numberOfLines={1}>
                      {account ? `Debit from ${account.name} •${account.number} · category EMI` : 'No pay-from account set · category EMI'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    accessibilityRole="switch"
                    accessibilityLabel="Also add to Ledger as an expense"
                    accessibilityState={{ checked: addToLedger }}
                    style={[styles.switchTrack, addToLedger && styles.switchTrackOn]}
                    onPress={() => setAddToLedger(v => !v)}
                  >
                    <View style={[styles.switchKnob, addToLedger && styles.switchKnobOn]} />
                  </TouchableOpacity>
                </View>

                <GradientButton
                  title={saving ? 'Saving…' : 'Save payment'}
                  onPress={handleSave}
                  disabled={saving}
                  icon={<Check size={18} color="#FFFFFF" />}
                  style={styles.saveBtn}
                />
              </ScrollView>
            )}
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
      maxHeight: '88%',
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: t.colors.border,
      marginTop: 10,
    },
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
    segText: { fontSize: 13, fontWeight: '600', color: t.colors.textMuted },
    segTextActive: { color: t.colors.text },
    hint: { fontSize: 12, color: t.colors.textMuted, marginTop: 8, marginHorizontal: 2, lineHeight: 17 },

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
    toggleTile: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: t.colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },
    toggleTitle: { fontSize: 13.5, fontWeight: '700', color: t.colors.text },
    toggleSub: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    switchTrack: {
      width: 46,
      height: 28,
      borderRadius: 14,
      padding: 3,
      justifyContent: 'center',
      backgroundColor: t.colors.bg2,
      borderWidth: 1,
      borderColor: t.colors.border,
      marginLeft: 10,
    },
    switchTrackOn: { backgroundColor: t.colors.credit, borderColor: t.colors.credit },
    switchKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
    switchKnobOn: { alignSelf: 'flex-end' },

    saveBtn: { marginTop: 18 },
  });
