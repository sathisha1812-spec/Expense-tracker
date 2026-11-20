import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ArrowLeft, Link2, Plus, ReceiptText, Trash2 } from 'lucide-react-native';
import { useLoans } from '../../context/LoanContext';
import { useExpenses } from '../../context/ExpenseContext';
import { LoanPayment } from '../../types';
import { daysUntil, emiDueDate, monthsToClear, PaymentSplit } from '../../utils/loanMath';
import { confirmAsync } from '../../utils/confirm';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import { Card, IconButton } from '../../theme/components';
import RecordPaymentSheet from './RecordPaymentSheet';

interface LoanPaymentsScreenProps {
  loanId: string;
  onBack: () => void;
}

export interface PaymentRow {
  payment: LoanPayment;
  split: PaymentSplit;
}

/**
 * Pair each recorded payment with its principal/interest split.
 * loanStatus() sorts the loan's payments by date (stable sort, in the order they are stored),
 * so sorting the same list the same way gives the same order as status.splits.
 * Returned oldest-first.
 */
export function pairPaymentsWithSplits(allPayments: LoanPayment[], loanId: string, splits: PaymentSplit[]): PaymentRow[] {
  const sorted = allPayments.filter(p => p.loanId === loanId).sort((a, b) => a.date.localeCompare(b.date));
  const rows: PaymentRow[] = [];
  sorted.forEach((payment, i) => {
    const split = splits[i];
    if (split) rows.push({ payment, split });
  });
  return rows;
}

/** Days an EMI was paid after its due date (0 if on time or early). */
export function daysLate(firstEmiDate: string, row: PaymentRow): number {
  if (row.payment.kind !== 'emi' || !row.split.emiNumber) return 0;
  const due = emiDueDate(firstEmiDate, row.split.emiNumber);
  return Math.max(0, daysUntil(new Date(row.payment.date), due));
}

const LATE_GRACE_DAYS = 3;

type Filter = 'all' | 'emi' | 'prepaid' | 'late';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'emi', label: 'EMIs' },
  { key: 'prepaid', label: 'Prepaid' },
  { key: 'late', label: 'Late' },
];

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const fmtDate = (d: Date) => {
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-IN', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function LoanPaymentsScreen({ loanId, onBack }: LoanPaymentsScreenProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { getLoan, payments, deletePayment } = useLoans();
  const { transactions } = useExpenses();
  const loan = getLoan(loanId);

  const [filter, setFilter] = useState<Filter>('all');
  const [sheetVisible, setSheetVisible] = useState(false);

  const rows = useMemo(
    () => (loan ? pairPaymentsWithSplits(payments, loan.id, loan.status.splits).reverse() : []),
    [payments, loan]
  );

  const visibleRows = useMemo(() => {
    if (!loan) return [];
    switch (filter) {
      case 'emi':
        return rows.filter(r => r.payment.kind === 'emi');
      case 'prepaid':
        return rows.filter(r => r.payment.kind === 'prepayment');
      case 'late':
        return rows.filter(r => daysLate(loan.firstEmiDate, r) > LATE_GRACE_DAYS);
      default:
        return rows;
    }
  }, [rows, filter, loan]);

  if (!loan) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, styles.headerPad]}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Payments</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Card style={[styles.emptyState, styles.headerPad]}>
          <Text style={styles.emptyText}>This loan no longer exists.</Text>
        </Card>
      </View>
    );
  }

  const { status } = loan;
  const showUpcoming = !status.closed && !!loan.nextDue && (filter === 'all' || filter === 'emi');

  const upcomingBadge = (() => {
    const d = loan.dueInDays ?? 0;
    if (d < 0) return { label: `Overdue by ${-d} ${-d === 1 ? 'day' : 'days'}`, bg: t.colors.debitSoft, fg: t.colors.debit };
    const label = d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : `Due in ${d} days`;
    return d <= 5
      ? { label, bg: t.colors.debitSoft, fg: t.colors.debit }
      : { label, bg: t.colors.accentSoft, fg: t.colors.accent };
  })();

  const handleDelete = async (row: PaymentRow) => {
    const what =
      row.payment.kind === 'prepayment'
        ? 'this prepayment'
        : `EMI ${row.split.emiNumber ?? ''}`.trim();
    const linked = row.payment.transactionId && row.payment.source === 'manual'
      ? ' The ledger expense added with it is kept — delete it from the Ledger if needed.'
      : '';
    const ok = await confirmAsync(
      'Delete payment?',
      `Remove ${what} of ${inr(row.payment.amount)} on ${fmtDate(new Date(row.payment.date))}? Months left and outstanding will be recalculated.${linked}`,
      'Delete',
      'Cancel',
      true
    );
    if (ok) await deletePayment(row.payment.id);
  };

  const renderRow = (row: PaymentRow, isLast: boolean) => {
    const { payment, split } = row;
    const late = daysLate(loan.firstEmiDate, row);
    let badge: { label: string; bg: string; fg: string };
    let note: string | null = null;

    if (payment.kind === 'prepayment') {
      badge = { label: 'Prepayment', bg: t.colors.accentSoft, fg: t.colors.accent2 };
      const before = monthsToClear(split.balance + split.principal, loan.annualRate, status.emi);
      const after = monthsToClear(split.balance, loan.annualRate, status.emi);
      const saved = Number.isFinite(before) && Number.isFinite(after) ? before - after : 0;
      note = saved > 0 ? `Reduced tenure by ${saved} ${saved === 1 ? 'month' : 'months'}` : 'Reduced principal';
    } else if (payment.source === 'opening') {
      badge = { label: 'Opening balance', bg: t.colors.surface2, fg: t.colors.textMuted };
    } else if (late > LATE_GRACE_DAYS) {
      badge = { label: `Paid ${late} days late`, bg: t.colors.warningSoft, fg: t.colors.warning };
    } else {
      badge = { label: 'Paid', bg: t.colors.creditSoft, fg: t.colors.credit };
    }

    const title = payment.kind === 'prepayment' ? 'Prepayment' : `EMI ${split.emiNumber ?? ''}`.trim();
    const parts = [fmtDate(new Date(payment.date))];
    if (split.principal > 0) parts.push(`P ${inr(split.principal)}`);
    if (split.interest > 0) parts.push(`I ${inr(split.interest)}`);

    const smsText =
      payment.source === 'sms' && payment.transactionId
        ? transactions.find(tx => tx.id === payment.transactionId)?.smsBody
        : undefined;

    return (
      <TouchableOpacity
        key={payment.id}
        activeOpacity={0.8}
        delayLongPress={350}
        onLongPress={() => handleDelete(row)}
        style={[styles.tlRow, isLast && styles.tlRowLast]}
      >
        <View style={[styles.dot, { backgroundColor: badge.fg }]} />
        <View style={styles.rowBetween}>
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
          <View style={styles.amountWrap}>
            <Text style={styles.rowAmount}>−{inr(payment.amount)}</Text>
            <TouchableOpacity
              onPress={() => handleDelete(row)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.trashBtn}
              accessibilityLabel="Delete payment"
            >
              <Trash2 size={14} color={t.colors.textFaint} />
            </TouchableOpacity>
          </View>
        </View>
        <View style={[styles.rowBetween, styles.rowMetaLine]}>
          <Text style={styles.rowMeta} numberOfLines={1}>{parts.join(' · ')}</Text>
          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
          </View>
        </View>
        {smsText ? (
          <View style={styles.bubble}>
            <Link2 size={12} color={t.colors.textMuted} />
            <Text style={styles.bubbleText} numberOfLines={3}>Matched SMS: {smsText}</Text>
          </View>
        ) : null}
        {note ? (
          <View style={styles.bubble}>
            <Text style={styles.bubbleText}>{note}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  const remaining = status.closed ? 0 : status.emi * status.monthsLeft;
  const hasAny = showUpcoming || visibleRows.length > 0;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle} numberOfLines={1}>{loan.name} · Payments</Text>
          {status.closed ? (
            <View style={styles.headerSpacer} />
          ) : (
            <IconButton onPress={() => setSheetVisible(true)}>
              <Plus size={18} color={t.colors.text} />
            </IconButton>
          )}
        </View>

        {/* Totals */}
        <View style={styles.tiles}>
          <Card style={styles.tile}>
            <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Paid so far</Text>
            <Text style={[styles.tileValue, styles.creditText]} numberOfLines={1} adjustsFontSizeToFit>
              {inr(status.totalPaid)}
            </Text>
          </Card>
          <View style={styles.tileGap} />
          <Card style={styles.tile}>
            <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Remaining (approx.)</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {inr(remaining)}
            </Text>
          </Card>
        </View>

        {/* Filter */}
        <View style={styles.segTrack}>
          {FILTERS.map(f => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                activeOpacity={0.8}
                style={[styles.segButton, active && styles.segButtonActive]}
                onPress={() => setFilter(f.key)}
              >
                <Text style={[styles.segText, active && styles.segTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Timeline */}
        {hasAny ? (
          <Card style={styles.timelineCard}>
            <View style={styles.tl}>
              <View style={styles.tlLine} />
              {showUpcoming && loan.nextDue ? (
                <View style={[styles.tlRow, visibleRows.length === 0 && styles.tlRowLast]}>
                  <View style={[styles.dot, { backgroundColor: upcomingBadge.fg }]} />
                  <View style={styles.rowBetween}>
                    <Text style={styles.rowTitle} numberOfLines={1}>EMI {status.emisPaid + 1} · upcoming</Text>
                    <Text style={styles.rowAmount}>{inr(status.emi)}</Text>
                  </View>
                  <View style={[styles.rowBetween, styles.rowMetaLine]}>
                    <Text style={styles.rowMeta}>{fmtDate(loan.nextDue)}</Text>
                    <View style={[styles.badge, { backgroundColor: upcomingBadge.bg }]}>
                      <Text style={[styles.badgeText, { color: upcomingBadge.fg }]}>{upcomingBadge.label}</Text>
                    </View>
                  </View>
                </View>
              ) : null}
              {visibleRows.map((r, i) => renderRow(r, i === visibleRows.length - 1))}
            </View>
          </Card>
        ) : null}

        {visibleRows.length === 0 ? (
          <Card style={styles.emptyState}>
            <ReceiptText size={28} color={t.colors.textFaint} />
            <Text style={styles.emptyTitle}>
              {rows.length === 0 ? 'No payments recorded yet' : 'No payments match this filter'}
            </Text>
            <Text style={styles.emptyText}>
              {rows.length === 0
                ? status.closed
                  ? 'This loan is closed.'
                  : 'Tap + to record an EMI or a prepayment.'
                : filter === 'late'
                  ? `No EMI was paid more than ${LATE_GRACE_DAYS} days after its due date.`
                  : 'Try another filter.'}
            </Text>
          </Card>
        ) : (
          <Text style={styles.footHint}>Long-press a payment or tap the bin to delete it.</Text>
        )}
      </ScrollView>

      <RecordPaymentSheet visible={sheetVisible} loanId={loan.id} onClose={() => setSheetVisible(false)} />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    headerPad: { marginHorizontal: 18, marginTop: 8 },
    headerTitle: { flex: 1, textAlign: 'center', marginHorizontal: 10, fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },

    tiles: { flexDirection: 'row' },
    tile: { flex: 1, paddingVertical: 12, paddingHorizontal: 14 },
    tileGap: { width: 10 },
    tileLabel: { fontSize: 12, color: t.colors.textMuted, fontWeight: '600' },
    tileValue: { fontSize: 19, fontWeight: '700', color: t.colors.text, marginTop: 3 },
    creditText: { color: t.colors.credit },

    segTrack: { flexDirection: 'row', backgroundColor: t.colors.bg2, borderRadius: t.radius.md, padding: 4, marginTop: 14 },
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

    timelineCard: { marginTop: 12, paddingTop: 16, paddingBottom: 4 },
    tl: { position: 'relative', paddingLeft: 22 },
    tlLine: { position: 'absolute', left: 7, top: 6, bottom: 22, width: 2, backgroundColor: t.colors.border },
    tlRow: { position: 'relative', paddingBottom: 16 },
    tlRowLast: { paddingBottom: 12 },
    dot: {
      position: 'absolute',
      top: 2,
      left: -22,
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 3,
      borderColor: t.colors.surface,
    },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    rowTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: t.colors.text, marginRight: 8 },
    amountWrap: { flexDirection: 'row', alignItems: 'center' },
    rowAmount: { fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    trashBtn: { marginLeft: 10, padding: 2 },
    rowMetaLine: { marginTop: 3 },
    rowMeta: { flex: 1, fontSize: 12, color: t.colors.textMuted, marginRight: 8 },
    badge: { paddingVertical: 4, paddingHorizontal: 9, borderRadius: t.radius.pill },
    badgeText: { fontSize: 11, fontWeight: '700' },
    bubble: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 7,
      backgroundColor: t.colors.surface2,
      borderRadius: 10,
      paddingVertical: 7,
      paddingHorizontal: 9,
    },
    bubbleText: { flex: 1, marginLeft: 5, fontSize: 11.5, color: t.colors.textMuted, lineHeight: 16 },

    emptyState: { alignItems: 'center', paddingVertical: 28, marginTop: 12 },
    emptyTitle: { marginTop: 10, fontSize: 14, fontWeight: '700', color: t.colors.text },
    emptyText: { marginTop: 4, fontSize: 12.5, color: t.colors.textMuted, textAlign: 'center' },
    footHint: { marginTop: 10, fontSize: 11.5, color: t.colors.textFaint, textAlign: 'center' },
  });
