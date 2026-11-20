import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Check, ChevronLeft, CreditCard, Link2 } from 'lucide-react-native';
import { LOAN_COLORS, LOAN_TYPE_LABEL, useLoans } from '../../context/LoanContext';
import { useExpenses } from '../../context/ExpenseContext';
import { Loan, LoanType } from '../../types';
import { calculateEmi, emiDueDate, loanStatus } from '../../utils/loanMath';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import { Card, Chip, GradientButton, IconButton, SectionLabel } from '../../theme/components';
import { LOAN_TYPE_ICON } from './loanIcons';

interface AddLoanScreenProps {
  loanId?: string | null;
  onBack: () => void;
  onSaved: (loanId: string) => void;
}

const LOAN_TYPES: LoanType[] = ['home', 'vehicle', 'personal', 'emi', 'education', 'gold', 'other'];

const DEFAULT_NAME: Record<LoanType, string> = {
  home: 'Home Loan',
  vehicle: 'Car Loan',
  personal: 'Personal Loan',
  emi: 'EMI Purchase',
  education: 'Education Loan',
  gold: 'Gold Loan',
  other: 'Loan',
};

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const pad2 = (n: number) => String(n).padStart(2, '0');
const toDmy = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
};
/** Auto-insert dashes while typing digits: 18062024 → 18-06-2024 */
const formatDmyInput = (v: string) => {
  const digits = v.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
};
/** Strict DD-MM-YYYY → local-midnight Date, or null if not a real date. */
const parseDmy = (v: string): Date | null => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 1980 || year > 2100 || month < 1 || month > 12) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
};
const parseNum = (v: string) => {
  const cleaned = v.replace(/,/g, '').trim();
  if (!cleaned) return NaN;
  return Number(cleaned);
};
/** EMIs whose due date is on or before today, given the first EMI date. */
const emisDueByToday = (first: Date | null, tenure: number) => {
  if (!first || !Number.isFinite(tenure) || tenure <= 0) return 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const iso = first.toISOString();
  let n = 0;
  while (n < Math.min(tenure, 480) && emiDueDate(iso, n + 1).getTime() <= today) n++;
  return n;
};

export default function AddLoanScreen({ loanId, onBack, onSaved }: AddLoanScreenProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { loans, getLoan, addLoan, updateLoan } = useLoans();
  const { accounts } = useExpenses();

  const existing = loanId ? getLoan(loanId) : undefined;
  const isEdit = !!loanId;

  const [type, setType] = useState<LoanType>(existing?.type ?? 'home');
  const [name, setName] = useState(existing?.name ?? DEFAULT_NAME.home);
  const [nameTouched, setNameTouched] = useState(isEdit);
  const [lender, setLender] = useState(existing?.lender ?? '');
  const [amount, setAmount] = useState(existing ? String(existing.principal) : '');
  const [rate, setRate] = useState(existing ? String(existing.annualRate) : '');
  const [tenure, setTenure] = useState(existing ? String(existing.tenureMonths) : '');
  const [dateText, setDateText] = useState(existing ? toDmy(existing.firstEmiDate) : '');
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? null);
  const [paidOverride, setPaidOverride] = useState<string | null>(null);
  const [lenderEmi, setLenderEmi] = useState(() => {
    if (!existing) return '';
    const calc = calculateEmi(existing.principal, existing.annualRate, existing.tenureMonths);
    return existing.emi && existing.emi !== calc ? String(existing.emi) : '';
  });
  const [autoTrack, setAutoTrack] = useState(existing?.autoTrackSms ?? true);
  const [loanRef, setLoanRef] = useState(existing?.loanRef ?? '');
  const [color, setColor] = useState(existing?.color ?? LOAN_COLORS[loans.length % LOAN_COLORS.length]);
  const [saving, setSaving] = useState(false);

  const principalNum = parseNum(amount);
  const rateNum = parseNum(rate);
  const tenureNum = parseNum(tenure);
  const lenderEmiNum = parseNum(lenderEmi);
  const firstDate = parseDmy(dateText);

  const computedPaid = useMemo(() => emisDueByToday(firstDate, tenureNum), [firstDate?.getTime(), tenureNum]);
  const paidText = paidOverride ?? String(computedPaid);

  const calc = useMemo(() => {
    const p = Number.isFinite(principalNum) && principalNum > 0 ? principalNum : 0;
    const r = Number.isFinite(rateNum) && rateNum >= 0 ? rateNum : 0;
    const n = Number.isFinite(tenureNum) && tenureNum > 0 ? Math.floor(tenureNum) : 0;
    const formulaEmi = calculateEmi(p, r, n);
    const emi = Number.isFinite(lenderEmiNum) && lenderEmiNum > 0 ? lenderEmiNum : formulaEmi;
    if (!p || !n || !emi) return null;
    const status = loanStatus({ principal: p, annualRate: r, tenureMonths: n, emi }, []);
    const coversInterest = emi > p * (r / 12 / 100);
    const ends = firstDate && status.monthsLeft > 0 ? emiDueDate(firstDate.toISOString(), status.monthsLeft) : null;
    return { formulaEmi, emi, totalInterest: status.interestRemaining, months: status.monthsLeft, coversInterest, ends };
  }, [principalNum, rateNum, tenureNum, lenderEmiNum, firstDate?.getTime()]);

  const pickType = (next: LoanType) => {
    setType(next);
    if (!nameTouched) setName(DEFAULT_NAME[next]);
  };

  const save = async () => {
    if (saving) return;
    const trimmedName = name.trim();
    if (!trimmedName) return Alert.alert('Loan name needed', 'Give the loan a name, e.g. "Car Loan".');
    if (!Number.isFinite(principalNum) || principalNum <= 0)
      return Alert.alert('Check the loan amount', 'Enter the amount borrowed (more than ₹0).');
    if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 60)
      return Alert.alert('Check the interest rate', 'Enter the yearly interest rate between 0 and 60%. Use 0 for no-cost EMI.');
    if (!Number.isFinite(tenureNum) || !Number.isInteger(tenureNum) || tenureNum < 1 || tenureNum > 480)
      return Alert.alert('Check the tenure', 'Enter the tenure in whole months, between 1 and 480.');
    if (!firstDate) return Alert.alert('Check the first EMI date', 'Enter a valid date as DD-MM-YYYY, e.g. 05-12-2024.');
    if (lenderEmi.trim() && (!Number.isFinite(lenderEmiNum) || lenderEmiNum <= 0))
      return Alert.alert('Check the lender EMI', 'Enter the EMI your lender charges, or leave it empty to use the calculated EMI.');
    if (!calc || !calc.coversInterest)
      return Alert.alert('EMI too low', 'The EMI does not cover the monthly interest, so the loan would never be repaid.');

    let emisAlreadyPaid = 0;
    if (!isEdit) {
      const paid = parseNum(paidText || '0');
      if (!Number.isFinite(paid) || !Number.isInteger(paid) || paid < 0 || paid > tenureNum)
        return Alert.alert('Check EMIs already paid', `Enter a whole number between 0 and ${tenureNum}.`);
      emisAlreadyPaid = paid;
    }

    const data: Omit<Loan, 'id' | 'createdAt'> = {
      name: trimmedName,
      type,
      lender: lender.trim(),
      principal: principalNum,
      annualRate: rateNum,
      tenureMonths: tenureNum,
      emi: calc.emi,
      firstEmiDate: firstDate.toISOString(),
      accountId: accountId ?? undefined,
      loanRef: loanRef.trim() || undefined,
      autoTrackSms: autoTrack,
      color,
    };

    setSaving(true);
    try {
      if (isEdit && loanId) {
        await updateLoan(loanId, data);
        onSaved(loanId);
      } else {
        const loan = await addLoan({ ...data, emisAlreadyPaid });
        onSaved(loan.id);
      }
    } catch (e) {
      setSaving(false);
      Alert.alert('Could not save', 'Something went wrong while saving the loan. Please try again.');
    }
  };

  const renderField = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    opts: { placeholder?: string; numeric?: boolean; prefix?: string; style?: any; maxLength?: number } = {}
  ) => (
    <View style={opts.style}>
      <SectionLabel style={styles.label}>{label}</SectionLabel>
      <View style={styles.field}>
        {opts.prefix ? <Text style={styles.prefix}>{opts.prefix}</Text> : null}
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={opts.placeholder}
          placeholderTextColor={t.colors.placeholder}
          keyboardType={opts.numeric ? 'decimal-pad' : 'default'}
          maxLength={opts.maxLength}
          style={styles.input}
        />
      </View>
    </View>
  );

  if (isEdit && !existing) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, styles.headerPad]}>
          <IconButton onPress={onBack}>
            <ChevronLeft size={20} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Edit loan</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Card style={styles.notFound}>
          <Text style={styles.notFoundText}>This loan no longer exists.</Text>
        </Card>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ChevronLeft size={20} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>{isEdit ? 'Edit loan' : 'Add loan'}</Text>
          <View style={styles.headerSpacer} />
        </View>

        {/* Loan type */}
        <SectionLabel style={styles.label}>Loan type</SectionLabel>
        <View style={styles.wrapRow}>
          {LOAN_TYPES.map(k => {
            const Icon = LOAN_TYPE_ICON[k];
            return (
              <Chip
                key={k}
                label={LOAN_TYPE_LABEL[k]}
                active={type === k}
                onPress={() => pickType(k)}
                icon={c => <Icon size={13} color={c} />}
                style={styles.wrapChip}
              />
            );
          })}
        </View>

        {renderField('Loan name', name, v => {
          setName(v);
          setNameTouched(v.trim().length > 0);
        }, { placeholder: 'e.g. Car Loan' })}

        <View style={styles.grid}>
          {renderField('Lender', lender, setLender, { placeholder: 'e.g. ICICI Bank', style: styles.col })}
          {renderField('Loan amount', amount, setAmount, { placeholder: '800000', numeric: true, prefix: '₹', style: styles.col })}
        </View>
        <View style={styles.grid}>
          {renderField('Interest % p.a.', rate, setRate, { placeholder: '9.2', numeric: true, style: styles.col })}
          {renderField('Tenure (months)', tenure, v => setTenure(v.replace(/\D/g, '')), {
            placeholder: '60',
            numeric: true,
            style: styles.col,
            maxLength: 3,
          })}
        </View>
        <View style={styles.grid}>
          <View style={styles.col}>
            <SectionLabel style={styles.label}>First EMI date</SectionLabel>
            <View style={[styles.field, !!dateText && dateText.length === 10 && !firstDate && styles.fieldError]}>
              <TextInput
                value={dateText}
                onChangeText={v => setDateText(formatDmyInput(v))}
                placeholder="DD-MM-YYYY"
                placeholderTextColor={t.colors.placeholder}
                keyboardType="number-pad"
                maxLength={10}
                style={styles.input}
              />
            </View>
            {dateText.length === 10 && !firstDate ? <Text style={styles.errorHint}>Not a valid date</Text> : null}
          </View>
          {!isEdit ? (
            <View style={styles.col}>
              <SectionLabel style={styles.label}>EMIs already paid</SectionLabel>
              <View style={styles.field}>
                <TextInput
                  value={paidText}
                  onChangeText={v => setPaidOverride(v.replace(/\D/g, ''))}
                  placeholder="0"
                  placeholderTextColor={t.colors.placeholder}
                  keyboardType="number-pad"
                  maxLength={3}
                  style={styles.input}
                />
              </View>
              <Text style={styles.hint}>Before you started tracking</Text>
            </View>
          ) : (
            <View style={styles.col} />
          )}
        </View>

        {/* Pay from */}
        <SectionLabel style={styles.label}>Pay from</SectionLabel>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.chipScroll}
          contentContainerStyle={styles.chipScrollContent}
        >
          <Chip label="None" active={accountId === null} onPress={() => setAccountId(null)} />
          {accounts.map(a => (
            <Chip
              key={a.id}
              label={`${a.name} •${a.number}`}
              active={accountId === a.id}
              onPress={() => setAccountId(a.id)}
              icon={c => <CreditCard size={13} color={accountId === a.id ? c : a.color} />}
            />
          ))}
        </ScrollView>

        {/* Live calculation */}
        <Card style={styles.calcCard}>
          <View style={styles.between}>
            <Text style={styles.calcLabel}>
              {Number.isFinite(lenderEmiNum) && lenderEmiNum > 0 ? 'Lender EMI' : 'Calculated EMI'}
            </Text>
            <Text style={styles.calcEmi}>{calc ? inr(calc.emi) : '—'}</Text>
          </View>
          {calc ? (
            calc.coversInterest ? (
              <View style={[styles.between, styles.calcSubRow]}>
                <Text style={styles.calcSub}>{`Total interest ${inr(calc.totalInterest)}`}</Text>
                <Text style={styles.calcSub}>
                  {calc.ends
                    ? `Ends ${calc.ends.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`
                    : `${calc.months} EMIs`}
                </Text>
              </View>
            ) : (
              <Text style={[styles.calcSub, styles.calcWarn]}>EMI doesn't cover the monthly interest</Text>
            )
          ) : (
            <Text style={[styles.calcSub, styles.calcSubRow]}>Enter amount, interest and tenure to see the EMI</Text>
          )}
          {calc && Number.isFinite(lenderEmiNum) && lenderEmiNum > 0 && calc.formulaEmi !== calc.emi ? (
            <Text style={[styles.calcSub, styles.calcSubRow]}>{`Formula EMI would be ${inr(calc.formulaEmi)}`}</Text>
          ) : null}
        </Card>

        {renderField('Lender EMI (if different)', lenderEmi, setLenderEmi, {
          placeholder: calc ? String(calc.formulaEmi) : 'Optional',
          numeric: true,
          prefix: '₹',
        })}

        {/* Auto-track */}
        <Card style={styles.trackCard}>
          <View style={styles.trackRow}>
            <Link2 size={18} color={t.colors.textMuted} />
            <View style={styles.trackText}>
              <Text style={styles.trackTitle}>Auto-track EMIs from SMS</Text>
              <Text style={styles.trackSub}>Match bank SMS by loan no. or EMI amount</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              accessibilityRole="switch"
              accessibilityState={{ checked: autoTrack }}
              onPress={() => setAutoTrack(v => !v)}
              style={[styles.switchTrack, autoTrack && styles.switchTrackOn]}
            >
              <View style={[styles.switchKnob, autoTrack && styles.switchKnobOn]} />
            </TouchableOpacity>
          </View>
          {autoTrack ? (
            <View style={[styles.field, styles.refField]}>
              <TextInput
                value={loanRef}
                onChangeText={setLoanRef}
                placeholder="Loan A/c no. / reference (optional)"
                placeholderTextColor={t.colors.placeholder}
                autoCapitalize="characters"
                style={styles.input}
              />
            </View>
          ) : null}
        </Card>

        {/* Color */}
        <SectionLabel style={styles.label}>Color</SectionLabel>
        <View style={styles.swatchRow}>
          {LOAN_COLORS.map(c => (
            <TouchableOpacity
              key={c}
              activeOpacity={0.8}
              onPress={() => setColor(c)}
              accessibilityLabel={`Color ${c}`}
              style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchActive]}
            >
              {color === c ? <Check size={16} color="#FFFFFF" /> : null}
            </TouchableOpacity>
          ))}
        </View>

        <GradientButton
          title={saving ? 'Saving…' : 'Save loan'}
          icon={<Check size={18} color="#FFFFFF" />}
          onPress={save}
          disabled={saving}
          style={styles.saveBtn}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 24 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
    headerPad: { paddingHorizontal: 18, paddingTop: 8 },
    headerTitle: { fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },

    label: { marginTop: 14, marginBottom: 7 },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
    wrapChip: { marginBottom: 8 },

    grid: { flexDirection: 'row', marginHorizontal: -5 },
    col: { flex: 1, marginHorizontal: 5 },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      height: 48,
      paddingHorizontal: 14,
    },
    fieldError: { borderColor: t.colors.debit },
    prefix: { fontSize: 15, fontWeight: '700', color: t.colors.textMuted, marginRight: 6 },
    input: { flex: 1, fontSize: 14.5, fontWeight: '600', color: t.colors.text, padding: 0 },
    hint: { fontSize: 11, color: t.colors.textMuted, marginTop: 5, marginHorizontal: 2 },
    errorHint: { fontSize: 11, color: t.colors.debit, marginTop: 5, marginHorizontal: 2 },

    chipScroll: { marginHorizontal: -18 },
    chipScrollContent: { paddingHorizontal: 18 },

    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    calcCard: {
      marginTop: 16,
      paddingVertical: 14,
      paddingHorizontal: 16,
      backgroundColor: t.colors.accentSoft,
      borderColor: 'transparent',
      shadowOpacity: 0,
      elevation: 0,
    },
    calcLabel: { fontSize: 12.5, fontWeight: '600', color: t.colors.textMuted },
    calcEmi: { fontSize: 22, fontWeight: '700', color: t.colors.text },
    calcSubRow: { marginTop: 4 },
    calcSub: { fontSize: 12, color: t.colors.textMuted },
    calcWarn: { color: t.colors.debit, marginTop: 4 },

    trackCard: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 14 },
    trackRow: { flexDirection: 'row', alignItems: 'center' },
    trackText: { flex: 1, marginHorizontal: 10 },
    trackTitle: { fontSize: 13.5, fontWeight: '700', color: t.colors.text },
    trackSub: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    refField: { marginTop: 10 },
    switchTrack: {
      width: 46,
      height: 28,
      borderRadius: 14,
      padding: 3,
      justifyContent: 'center',
      backgroundColor: t.colors.bg2,
      borderWidth: 1,
      borderColor: t.colors.border,
    },
    switchTrackOn: { backgroundColor: t.colors.credit, borderColor: t.colors.credit },
    switchKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
    switchKnobOn: { alignSelf: 'flex-end' },

    swatchRow: { flexDirection: 'row', flexWrap: 'wrap' },
    swatch: {
      width: 36,
      height: 36,
      borderRadius: 12,
      marginRight: 10,
      marginBottom: 10,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchActive: { borderColor: t.colors.text },

    saveBtn: { marginTop: 14 },

    notFound: { marginHorizontal: 18, marginTop: 16, alignItems: 'center', paddingVertical: 24 },
    notFoundText: { fontSize: 13, color: t.colors.textMuted },
  });
