import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Landmark } from 'lucide-react-native';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme, cardShadow } from '../../theme/palette';
import GradientView from '../../theme/GradientView';
import { overdueCount, useLoans } from '../../context/LoanContext';
import { loanTypeIcon } from './loanIcons';

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const lakh = (n: number) =>
  n >= 100000 ? '₹' + (n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '') + 'L' : inr(n);

/**
 * Home "Upcoming EMIs" section. Renders nothing unless the Loan Tracker is enabled,
 * "show on Home" is on, and there is at least one active loan.
 */
export default function UpcomingEmisCard({ onNavigate }: { onNavigate: (screen: string, params?: any) => void }) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { enabled, showOnHome, activeLoans } = useLoans();

  if (!enabled || !showOnHome || activeLoans.length === 0) return null;

  const upcoming = activeLoans.slice(0, 3);
  const totalOutstanding = activeLoans.reduce((s, l) => s + l.status.outstanding, 0);
  const totalPrincipal = activeLoans.reduce((s, l) => s + l.principal, 0);
  const repaid = totalPrincipal > 0 ? 1 - totalOutstanding / totalPrincipal : 0;

  return (
    <View>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Upcoming EMIs</Text>
        <TouchableOpacity onPress={() => onNavigate('Wealth', { segment: 'loans' })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.link}>All loans</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        {upcoming.map((loan, i) => {
          const Icon = loanTypeIcon(loan.type);
          const overdue = (loan.dueInDays ?? 0) < 0 || overdueCount(loan) > 0;
          const soon = !overdue && loan.dueInDays !== null && loan.dueInDays <= 5;
          const dueLabel = loan.nextDue
            ? loan.nextDue.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
            : '';
          const sub = overdue
            ? 'Overdue'
            : soon
              ? loan.dueInDays === 0
                ? 'Today'
                : `${loan.dueInDays} day${loan.dueInDays === 1 ? '' : 's'}`
              : '';
          return (
            <TouchableOpacity
              key={loan.id}
              activeOpacity={0.7}
              style={[styles.row, i > 0 && styles.rowDivider]}
              onPress={() => onNavigate('LoanDetails', { id: loan.id, backTab: 'Dashboard' })}
            >
              <GradientView colors={[loan.color, loan.color + 'AA']} style={styles.tile}>
                <Icon size={18} color="#FFFFFF" />
              </GradientView>
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>{loan.name}</Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {loan.lender} · {loan.status.monthsLeft} month{loan.status.monthsLeft === 1 ? '' : 's'} left
                </Text>
              </View>
              <View style={styles.right}>
                <Text style={styles.amount}>{inr(loan.status.emi)}</Text>
                <Text style={[styles.due, (overdue || soon) && styles.dueAlert]}>
                  {sub ? `${dueLabel} · ${sub}` : dueLabel}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <TouchableOpacity activeOpacity={0.8} style={[styles.card, styles.totalCard]} onPress={() => onNavigate('Wealth', { segment: 'loans' })}>
        <View style={styles.totalRow}>
          <View style={styles.totalLeft}>
            <Landmark size={15} color={t.colors.textMuted} />
            <Text style={styles.totalLabel}>Loans outstanding</Text>
          </View>
          <Text style={styles.totalValue}>{lakh(totalOutstanding)}</Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(0, Math.min(repaid, 1)) * 100}%` }]} />
        </View>
        <Text style={styles.totalHint}>{Math.round(repaid * 100)}% of {lakh(totalPrincipal)} repaid</Text>
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
    title: { fontSize: 17, fontWeight: '700', color: t.colors.text, letterSpacing: -0.2 },
    link: { fontSize: 13, fontWeight: '600', color: t.colors.link },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: 1,
      borderColor: t.colors.border,
      paddingHorizontal: 14,
      ...cardShadow(t),
    },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    rowDivider: { borderTopWidth: 1, borderTopColor: t.colors.border },
    tile: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    info: { flex: 1, marginLeft: 12, marginRight: 8 },
    name: { fontSize: 14.5, fontWeight: '600', color: t.colors.text },
    meta: { fontSize: 12, color: t.colors.textMuted, marginTop: 2 },
    right: { alignItems: 'flex-end' },
    amount: { fontSize: 15, fontWeight: '700', color: t.colors.text },
    due: { fontSize: 11, fontWeight: '500', color: t.colors.textFaint, marginTop: 2 },
    dueAlert: { color: t.colors.debit, fontWeight: '700' },
    totalCard: { marginTop: 12, paddingVertical: 12, paddingHorizontal: 16 },
    totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    totalLeft: { flexDirection: 'row', alignItems: 'center' },
    totalLabel: { marginLeft: 6, fontSize: 12.5, color: t.colors.textMuted, fontWeight: '600' },
    totalValue: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    track: { height: 7, borderRadius: 99, backgroundColor: t.colors.bg2, marginTop: 8, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: 99, backgroundColor: t.colors.credit },
    totalHint: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 6 },
  });
