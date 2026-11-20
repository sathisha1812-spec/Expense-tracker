import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CircleCheckBig,
  Landmark,
  Lock,
  LockOpen,
  Pencil,
  PiggyBank,
  Trash2,
} from 'lucide-react-native';
import { LOAN_COLORS, overdueCount, useLoans } from '../../context/LoanContext';
import { useExpenses } from '../../context/ExpenseContext';
import { confirmAsync } from '../../utils/confirm';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import GradientView from '../../theme/GradientView';
import { Card, IconButton } from '../../theme/components';
import RecordPaymentSheet from './RecordPaymentSheet';
import { pairPaymentsWithSplits } from './LoanPaymentsScreen';

interface LoanDetailsScreenProps {
  loanId: string;
  onBack: () => void;
  onNavigate: (screen: string, params?: any) => void;
}

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const fmtDay = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtFull = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtMonth = (d: Date) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Mix a #RRGGBB color towards black (amount 0..1). */
function darken(hex: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (shift: number) =>
    Math.round(((n >> shift) & 255) * (1 - amount))
      .toString(16)
      .padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

function ProgressRing({ pct, size, stroke, children }: { pct: number; size: number; stroke: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const h = size / 2;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={h} cy={h} r={r} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={stroke} />
        {p > 0 ? (
          <Circle
            cx={h}
            cy={h}
            r={r}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * p} ${c}`}
            transform={`rotate(-90 ${h} ${h})`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

export default function LoanDetailsScreen({ loanId, onBack, onNavigate }: LoanDetailsScreenProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { getLoan, payments, updateLoan, deleteLoan } = useLoans();
  const { accounts } = useExpenses();
  const loan = getLoan(loanId);

  const [sheetKind, setSheetKind] = useState<'emi' | 'prepayment' | null>(null);
  const [busy, setBusy] = useState(false);

  const recent = useMemo(
    () => (loan ? pairPaymentsWithSplits(payments, loan.id, loan.status.splits).reverse().slice(0, 3) : []),
    [payments, loan]
  );

  if (!loan) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, styles.missingPad]}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Loan</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Card style={[styles.emptyCard, styles.missingPad]}>
          <Text style={styles.emptyText}>This loan no longer exists.</Text>
        </Card>
      </View>
    );
  }

  const { status } = loan;
  const closed = status.closed;
  const fullyRepaid = status.outstanding <= 0.5;
  const baseColor = /^#[0-9a-f]{6}$/i.test(loan.color) ? loan.color : LOAN_COLORS[0];
  const account = loan.accountId ? accounts.find(a => a.id === loan.accountId) : undefined;
  const last4 = account?.number ? account.number.slice(-4) : '';
  const lenderPill = [loan.lender || 'Lender', last4 ? `•${last4}` : ''].filter(Boolean).join(' · ');
  const ratePill = loan.annualRate > 0 ? `${loan.annualRate}% p.a.` : 'No-cost';
  const totalEmis = status.emisPaid + status.monthsLeft;
  const ringPct = closed ? 1 : totalEmis > 0 ? status.emisPaid / totalEmis : 0;
  const firstEmi = new Date(loan.firstEmiDate);

  // Breakdown bar: share of principal + total interest
  const whole = loan.principal + status.totalInterest;
  const prinShare = whole > 0 ? (status.principalPaid / whole) * 100 : 0;
  const intShare = whole > 0 ? (status.interestPaid / whole) * 100 : 0;

  // Next EMI
  const dueIn = loan.dueInDays;
  const overdue = dueIn !== null && dueIn < 0;
  const missed = overdueCount(loan);
  const dueText = (() => {
    if (dueIn === null) return '';
    if (dueIn < 0) return `Overdue by ${plural(-dueIn, 'day', 'days')}`;
    if (dueIn === 0) return 'due today';
    if (dueIn === 1) return 'tomorrow';
    return `in ${dueIn} days`;
  })();
  const dueSoon = dueIn !== null && dueIn <= 5;

  const handleToggleClosed = async () => {
    if (busy) return;
    if (!closed) {
      const ok = await confirmAsync(
        'Close loan?',
        fullyRepaid
          ? 'Mark this loan as closed.'
          : `${inr(status.outstanding)} principal is still outstanding. Close it anyway (e.g. foreclosed)? It moves to Closed loans and stops reminders. You can reopen it later.`,
        'Close loan'
      );
      if (!ok) return;
      setBusy(true);
      await updateLoan(loan.id, { closedAt: new Date().toISOString() });
      setBusy(false);
    } else {
      setBusy(true);
      await updateLoan(loan.id, { closedAt: undefined });
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirmAsync(
      'Delete loan?',
      `Delete "${loan.name}" and all its recorded payments? Ledger expenses you added for its EMIs are kept. This can't be undone.`,
      'Delete',
      'Cancel',
      true
    );
    if (!ok) return;
    await deleteLoan(loan.id);
    onBack();
  };

  const sourceTag = (source: string) => (source === 'sms' ? 'auto · SMS' : source === 'opening' ? 'opening balance' : 'manual');

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle} numberOfLines={1}>{loan.name}</Text>
          <IconButton onPress={() => onNavigate('AddLoan', { id: loan.id })}>
            <Pencil size={17} color={t.colors.text} />
          </IconButton>
        </View>

        {/* Hero */}
        <View style={[styles.heroWrap, { shadowColor: baseColor }]}>
          <GradientView colors={[baseColor, darken(baseColor, 0.42)]} style={styles.hero}>
            <View pointerEvents="none" style={styles.circle1} />
            <View pointerEvents="none" style={styles.circle2} />

            <View style={styles.pillRow}>
              <View style={[styles.glassPill, styles.pillShrink]}>
                <Landmark size={13} color="#FFFFFF" />
                <Text style={styles.glassPillText} numberOfLines={1}>{lenderPill}</Text>
              </View>
              <View style={styles.glassPill}>
                <Text style={styles.glassPillTextBare}>{ratePill}</Text>
              </View>
            </View>

            <View style={styles.heroBody}>
              <ProgressRing pct={ringPct} size={112} stroke={12}>
                {closed ? (
                  <View style={styles.ringMid}>
                    <CircleCheckBig size={26} color="#FFFFFF" />
                    <Text style={styles.ringSub}>Closed</Text>
                  </View>
                ) : (
                  <View style={styles.ringMid}>
                    <Text style={styles.ringBig}>{status.monthsLeft}</Text>
                    <Text style={styles.ringSub}>{status.monthsLeft === 1 ? 'month left' : 'months left'}</Text>
                  </View>
                )}
              </ProgressRing>
              <View style={styles.heroText}>
                {closed ? (
                  <>
                    <Text style={styles.heroLabel}>Total paid</Text>
                    <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{inr(status.totalPaid)}</Text>
                    <Text style={styles.heroSub}>
                      {loan.closedAt ? `Closed ${fmtFull(new Date(loan.closedAt))}` : 'Fully repaid'}
                      {` · ${status.emisPaid}/${loan.tenureMonths} EMIs paid`}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.heroLabel}>Principal outstanding</Text>
                    <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{inr(status.outstanding)}</Text>
                    <Text style={styles.heroSub}>
                      {loan.endDate ? 'Ends ' : ''}
                      {loan.endDate ? <Text style={styles.heroStrong}>{fmtMonth(loan.endDate)}</Text> : null}
                      {`${loan.endDate ? ' · ' : ''}${status.emisPaid}/${totalEmis} EMIs paid`}
                    </Text>
                  </>
                )}
              </View>
            </View>
          </GradientView>
        </View>

        {/* Next EMI */}
        {!closed && loan.nextDue ? (
          <Card style={[styles.nextCard, dueSoon && { borderColor: t.colors.debit }]}>
            <View style={styles.rowCenter}>
              <View style={[styles.nextTile, { backgroundColor: dueSoon ? t.colors.debitSoft : t.colors.accentSoft }]}>
                <CalendarClock size={19} color={dueSoon ? t.colors.debit : t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.nextTitle}>Next EMI {inr(status.emi)}</Text>
                <Text style={styles.nextSub} numberOfLines={1}>
                  {fmtFull(loan.nextDue)}
                  {' · '}
                  <Text style={overdue ? styles.debitText : undefined}>{dueText}</Text>
                </Text>
                {missed > 1 ? (
                  <Text style={[styles.nextSub, styles.debitText]}>{missed} EMIs not recorded</Text>
                ) : null}
              </View>
              <TouchableOpacity activeOpacity={0.8} style={styles.markPill} onPress={() => setSheetKind('emi')}>
                <Check size={13} color={t.colors.accent} />
                <Text style={styles.markPillText}>Mark paid</Text>
              </TouchableOpacity>
            </View>
          </Card>
        ) : null}

        {/* Breakdown */}
        <Text style={styles.sectionHeading}>Breakdown</Text>
        <Card>
          <View style={styles.stack}>
            <View style={{ width: `${prinShare}%`, backgroundColor: t.colors.credit }} />
            <View style={{ width: `${intShare}%`, backgroundColor: t.colors.warning }} />
          </View>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: t.colors.credit }]} />
              <Text style={styles.legendText}>Principal paid</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: t.colors.warning }]} />
              <Text style={styles.legendText}>Interest paid</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendSwatch, styles.legendSwatchEmpty]} />
              <Text style={styles.legendText}>Remaining</Text>
            </View>
          </View>
          <View style={styles.grid}>
            {[
              { k: 'Loan amount', v: inr(loan.principal) },
              { k: 'Principal paid', v: inr(status.principalPaid), credit: true },
              { k: 'Interest paid', v: inr(status.interestPaid) },
              { k: 'Interest left', v: inr(status.interestRemaining) },
              { k: 'Started', v: fmtMonth(firstEmi) },
              { k: 'Tenure', v: plural(loan.tenureMonths, 'month', 'months') },
            ].map(item => (
              <View key={item.k} style={styles.kvCell}>
                <View style={styles.kv}>
                  <Text style={styles.kvKey} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{item.k}</Text>
                  <Text style={[styles.kvValue, item.credit ? styles.creditText : null]} numberOfLines={1} adjustsFontSizeToFit>
                    {item.v}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </Card>

        {/* Recent payments */}
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionHeading, styles.sectionHeadingInline]}>Recent payments</Text>
          {recent.length > 0 ? (
            <TouchableOpacity onPress={() => onNavigate('LoanPayments', { id: loan.id })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.link}>See all</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {recent.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              {closed ? 'No payments were recorded for this loan.' : 'No payments yet. Use "Mark paid" when an EMI goes out.'}
            </Text>
          </Card>
        ) : (
          <Card style={styles.listCard}>
            {recent.map(({ payment, split }, i) => (
              <View key={payment.id} style={[styles.payRow, i > 0 && styles.payRowBorder]}>
                <View style={[styles.payTile, payment.kind === 'prepayment' && { backgroundColor: t.colors.accentSoft }]}>
                  {payment.kind === 'prepayment' ? (
                    <PiggyBank size={18} color={t.colors.accent} />
                  ) : (
                    <Check size={18} color={t.colors.credit} />
                  )}
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.payName} numberOfLines={1}>
                    {payment.kind === 'prepayment' ? 'Prepayment' : `EMI ${split.emiNumber ?? ''} of ${loan.tenureMonths}`}
                  </Text>
                  <Text style={styles.payMeta} numberOfLines={1}>
                    {`${fmtDay(new Date(payment.date))} · P ${inr(split.principal)} · I ${inr(split.interest)}`}
                  </Text>
                </View>
                <View style={styles.payRight}>
                  <Text style={styles.payAmount}>−{inr(payment.amount)}</Text>
                  <Text style={styles.payTag}>{sourceTag(payment.source)}</Text>
                </View>
              </View>
            ))}
          </Card>
        )}

        {/* Actions */}
        <View style={styles.actions}>
          {!closed ? (
            <TouchableOpacity activeOpacity={0.8} style={styles.actionBtn} onPress={() => setSheetKind('prepayment')}>
              <PiggyBank size={17} color={t.colors.accent} />
              <Text style={styles.actionText}>Record prepayment</Text>
            </TouchableOpacity>
          ) : null}
          {!closed ? (
            <TouchableOpacity activeOpacity={0.8} style={styles.actionBtn} onPress={handleToggleClosed} disabled={busy}>
              <Lock size={17} color={t.colors.text} />
              <Text style={styles.actionText}>Close loan</Text>
            </TouchableOpacity>
          ) : !!loan.closedAt && !fullyRepaid ? (
            <TouchableOpacity activeOpacity={0.8} style={styles.actionBtn} onPress={handleToggleClosed} disabled={busy}>
              <LockOpen size={17} color={t.colors.text} />
              <Text style={styles.actionText}>Reopen loan</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity activeOpacity={0.8} style={[styles.actionBtn, styles.deleteBtn]} onPress={handleDelete}>
            <Trash2 size={17} color={t.colors.debit} />
            <Text style={[styles.actionText, styles.debitText]}>Delete loan</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <RecordPaymentSheet
        visible={sheetKind !== null}
        loanId={loan.id}
        defaultKind={sheetKind ?? 'emi'}
        onClose={() => setSheetKind(null)}
      />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    missingPad: { marginHorizontal: 18, marginTop: 8 },
    flex1: { flex: 1 },
    rowCenter: { flexDirection: 'row', alignItems: 'center' },

    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    headerTitle: { flex: 1, textAlign: 'center', marginHorizontal: 10, fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },

    heroWrap: {
      borderRadius: t.radius.xxl,
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: t.dark ? 0.5 : 0.35,
      shadowRadius: 20,
      elevation: 8,
    },
    hero: { borderRadius: t.radius.xxl, padding: 20 },
    circle1: {
      position: 'absolute',
      width: 220,
      height: 220,
      borderRadius: 110,
      backgroundColor: 'rgba(255,255,255,0.10)',
      right: -70,
      top: -90,
    },
    circle2: {
      position: 'absolute',
      width: 140,
      height: 140,
      borderRadius: 70,
      backgroundColor: 'rgba(255,255,255,0.07)',
      right: 40,
      bottom: -80,
    },
    pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    glassPill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 6,
      paddingHorizontal: 11,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.heroGlass,
    },
    pillShrink: { flexShrink: 1, marginRight: 8 },
    glassPillText: { marginLeft: 6, fontSize: 12, fontWeight: '600', color: t.colors.heroText, flexShrink: 1 },
    glassPillTextBare: { fontSize: 12, fontWeight: '600', color: t.colors.heroText },
    heroBody: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
    ringMid: { alignItems: 'center', justifyContent: 'center' },
    ringBig: { fontSize: 26, fontWeight: '800', color: t.colors.heroText },
    ringSub: { fontSize: 10.5, color: t.colors.heroMuted, fontWeight: '600', marginTop: 1 },
    heroText: { flex: 1, marginLeft: 14 },
    heroLabel: { fontSize: 12.5, color: t.colors.heroMuted, fontWeight: '600' },
    heroAmount: { fontSize: 27, fontWeight: '700', color: t.colors.heroText, marginTop: 2 },
    heroSub: { fontSize: 12, color: t.colors.heroMuted, marginTop: 3, lineHeight: 17 },
    heroStrong: { color: t.colors.heroText, fontWeight: '700' },

    nextCard: { marginTop: 14, paddingVertical: 14 },
    nextTile: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    nextTitle: { fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    nextSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 2 },
    markPill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 7,
      paddingHorizontal: 11,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.accentSoft,
      marginLeft: 8,
    },
    markPillText: { marginLeft: 4, fontSize: 12, fontWeight: '700', color: t.colors.accent },

    sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
    sectionHeading: { fontSize: 17, fontWeight: '700', color: t.colors.text, marginTop: 22, marginBottom: 10 },
    sectionHeadingInline: { marginTop: 0, marginBottom: 0 },
    link: { fontSize: 13, fontWeight: '700', color: t.colors.link },

    stack: { height: 10, borderRadius: 99, overflow: 'hidden', flexDirection: 'row', backgroundColor: t.colors.bg2 },
    legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
    legendItem: { flexDirection: 'row', alignItems: 'center', marginRight: 14, marginBottom: 4 },
    legendSwatch: { width: 9, height: 9, borderRadius: 3, marginRight: 6 },
    legendSwatchEmpty: { backgroundColor: t.colors.bg2, borderWidth: 1, borderColor: t.colors.border },
    legendText: { fontSize: 11.5, color: t.colors.textMuted, fontWeight: '600' },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, marginHorizontal: -5 },
    kvCell: { width: '50%', padding: 5 },
    kv: { backgroundColor: t.colors.surface2, borderRadius: t.radius.md, paddingVertical: 11, paddingHorizontal: 12 },
    kvKey: { fontSize: 11, color: t.colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
    kvValue: { fontSize: 14.5, fontWeight: '700', color: t.colors.text, marginTop: 3 },

    listCard: { paddingVertical: 2, paddingHorizontal: 14 },
    payRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    payRowBorder: { borderTopWidth: 1, borderTopColor: t.colors.border },
    payTile: {
      width: 44,
      height: 44,
      borderRadius: 15,
      backgroundColor: t.colors.creditSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    payName: { fontSize: 14.5, fontWeight: '600', color: t.colors.text },
    payMeta: { fontSize: 12, color: t.colors.textMuted, marginTop: 2 },
    payRight: { alignItems: 'flex-end', marginLeft: 8 },
    payAmount: { fontSize: 15, fontWeight: '700', color: t.colors.text },
    payTag: { fontSize: 11, color: t.colors.textFaint, marginTop: 2, fontWeight: '500' },

    emptyCard: { alignItems: 'center', paddingVertical: 22 },
    emptyText: { fontSize: 13, color: t.colors.textMuted, textAlign: 'center' },

    actions: { marginTop: 22 },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      height: 50,
      borderRadius: t.radius.lg,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      marginBottom: 10,
    },
    deleteBtn: { backgroundColor: t.colors.debitSoft, borderColor: 'transparent' },
    actionText: { marginLeft: 8, fontSize: 14, fontWeight: '700', color: t.colors.text },

    debitText: { color: t.colors.debit },
    creditText: { color: t.colors.credit },
  });
