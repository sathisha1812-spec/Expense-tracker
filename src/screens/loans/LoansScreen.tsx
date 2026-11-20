import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Plus, Wallet } from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';
import { LoanView, overdueCount, useLoans } from '../../context/LoanContext';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme, glowShadow } from '../../theme/palette';
import GradientView from '../../theme/GradientView';
import { withAlpha } from '../../theme/categories';
import { Card, Chip, GradientButton, HeroCard } from '../../theme/components';
import { loanTypeIcon } from './loanIcons';

interface LoansScreenProps {
  onNavigate: (screen: string, params?: any) => void;
  /** Rendered inside the Wealth tab: no own title row / scroll view */
  embedded?: boolean;
}


const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
/** Short lakh form for big amounts: ₹28.46L / ₹4.13L; smaller amounts in full. */
const lakh = (n: number) =>
  n >= 100000 ? '₹' + (n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.0+$/, '') + 'L' : inr(n);
const shortDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function ProgressRing({ pct, size, stroke, track, fill }: { pct: number; size: number; stroke: number; track: string; fill: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const h = size / 2;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <Svg width={size} height={size}>
      <Circle cx={h} cy={h} r={r} fill="none" stroke={track} strokeWidth={stroke} />
      {p > 0 ? (
        <Circle
          cx={h}
          cy={h}
          r={r}
          fill="none"
          stroke={fill}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          rotation={-90}
          originX={h}
          originY={h}
        />
      ) : null}
    </Svg>
  );
}

export default function LoansScreen({ onNavigate, embedded }: LoansScreenProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { activeLoans, closedLoans } = useLoans();
  const [tab, setTab] = useState<'active' | 'closed'>('active');

  const summary = useMemo(() => {
    const principal = activeLoans.reduce((a, l) => a + l.principal, 0);
    const principalPaid = activeLoans.reduce((a, l) => a + l.status.principalPaid, 0);
    const outstanding = activeLoans.reduce((a, l) => a + l.status.outstanding, 0);
    const monthlyEmi = activeLoans.reduce((a, l) => a + l.status.emi, 0);
    let next: LoanView | null = null;
    for (const l of activeLoans) {
      if (!l.nextDue) continue;
      if (!next || (next.nextDue && l.nextDue.getTime() < next.nextDue.getTime())) next = l;
    }
    return { principal, principalPaid, outstanding, monthlyEmi, next, repaid: principal > 0 ? principalPaid / principal : 0 };
  }, [activeLoans]);

  const hasAny = activeLoans.length + closedLoans.length > 0;
  const list = tab === 'active' ? activeLoans : closedLoans;

  const renderHero = () => (
    <HeroCard style={styles.hero}>
      <View style={styles.heroTop}>
        <View style={styles.ringWrap}>
          <ProgressRing pct={summary.repaid} size={104} stroke={11} track={t.colors.heroGlass} fill={t.colors.heroText} />
          <View style={styles.ringCenter}>
            <Text style={styles.ringPct}>{Math.round(summary.repaid * 100)}%</Text>
            <Text style={styles.ringSub}>repaid</Text>
          </View>
        </View>
        <View style={styles.heroText}>
          <Text style={styles.heroLabel}>Total outstanding</Text>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
            {lakh(summary.outstanding)}
          </Text>
          <Text style={styles.heroMeta}>
            {`of ${lakh(summary.principal)} borrowed · ${activeLoans.length} active ${activeLoans.length === 1 ? 'loan' : 'loans'}`}
          </Text>
        </View>
      </View>
      <View style={styles.glassRow}>
        <View style={[styles.glassBox, styles.glassGap]}>
          <Text style={styles.glassKey} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Monthly EMIs</Text>
          <Text style={[styles.glassVal, styles.glassValBig]} numberOfLines={1} adjustsFontSizeToFit>
            {inr(summary.monthlyEmi)}
          </Text>
        </View>
        <View style={styles.glassBox}>
          <Text style={styles.glassKey} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Next due</Text>
          <Text style={styles.glassVal} numberOfLines={1} adjustsFontSizeToFit>
            {summary.next && summary.next.nextDue
              ? `${shortDate(summary.next.nextDue)} · ${inr(summary.next.status.emi)}`
              : '—'}
          </Text>
        </View>
      </View>
    </HeroCard>
  );

  const renderLoan = (loan: LoanView) => {
    const Icon = loanTypeIcon(loan.type);
    const s = loan.status;
    const closed = s.closed;
    const totalMonths = s.emisPaid + s.monthsLeft;
    const overdue = !closed && ((loan.dueInDays !== null && loan.dueInDays < 0) || overdueCount(loan) > 0);
    const soon = !closed && !overdue && loan.dueInDays !== null && loan.dueInDays <= 5;
    const rateText = loan.annualRate > 0 ? `${loan.annualRate}%` : 'No-cost';
    const subtitle = loan.lender ? `${loan.lender} · ${rateText}` : rateText;

    return (
      <TouchableOpacity
        key={loan.id}
        activeOpacity={0.8}
        onPress={() => onNavigate('LoanDetails', { id: loan.id })}
      >
        <Card style={styles.loanCard}>
          <View style={styles.loanRow}>
            <GradientView colors={[loan.color, withAlpha(loan.color, 0.6)]} style={styles.lenderTile}>
              <Icon size={20} color="#FFFFFF" />
            </GradientView>
            <View style={styles.loanInfo}>
              <View style={styles.between}>
                <Text style={styles.loanName} numberOfLines={1}>{loan.name}</Text>
                <Text style={styles.loanAmount}>{closed ? lakh(loan.principal) : lakh(s.outstanding)}</Text>
              </View>
              <View style={[styles.between, styles.loanSubRow]}>
                <Text style={styles.loanSub} numberOfLines={1}>{subtitle}</Text>
                <Text style={styles.loanSubRight}>{closed ? 'borrowed' : 'outstanding'}</Text>
              </View>
            </View>
          </View>

          <View style={styles.pbarTrack}>
            <View style={[styles.pbarFill, { width: `${Math.round((closed ? 1 : s.progress) * 100)}%`, backgroundColor: loan.color }]} />
          </View>

          {closed ? (
            <View style={[styles.between, styles.footRow]}>
              <Text style={styles.footText}>{`Closed · total interest ${inr(s.totalInterest)}`}</Text>
            </View>
          ) : (
            <View style={[styles.between, styles.footRow]}>
              <Text style={styles.footText}>
                <Text style={styles.footStrong}>{String(s.monthsLeft)}</Text>
                {` of ${totalMonths} months left`}
              </Text>
              <View
                style={[
                  styles.dueBadge,
                  overdue ? styles.dueBadgeOverdue : soon ? styles.dueBadgeSoon : styles.dueBadgeNormal,
                ]}
              >
                <Text
                  style={[
                    styles.dueBadgeText,
                    overdue ? styles.dueTextOverdue : soon ? styles.dueTextSoon : styles.dueTextNormal,
                  ]}
                >
                  {overdue
                    ? `Overdue · EMI ${inr(s.emi)}`
                    : `EMI ${inr(s.emi)}${loan.nextDue ? ` · ${shortDate(loan.nextDue)}` : ''}`}
                </Text>
              </View>
            </View>
          )}
        </Card>
      </TouchableOpacity>
    );
  };

  const content = (
    <>
      {!hasAny ? (
        <Card style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Wallet size={28} color={t.colors.accent} />
          </View>
          <Text style={styles.emptyTitle}>Track your loans and EMIs</Text>
          <Text style={styles.emptySub}>
            Add a home, car, personal or no-cost EMI loan to see what you owe, months left and when the next EMI is due.
          </Text>
          <GradientButton
            title="Add your first loan"
            icon={<Plus size={18} color="#FFFFFF" />}
            onPress={() => onNavigate('AddLoan')}
            style={styles.emptyBtn}
          />
        </Card>
      ) : (
        <View>
          {activeLoans.length > 0 ? renderHero() : null}

          <View style={styles.chipRow}>
            <Chip label={`Active (${activeLoans.length})`} active={tab === 'active'} onPress={() => setTab('active')} />
            <Chip label={`Closed (${closedLoans.length})`} active={tab === 'closed'} onPress={() => setTab('closed')} />
          </View>

          {list.length === 0 ? (
            <Card style={styles.listEmpty}>
              <Text style={styles.listEmptyText}>
                {tab === 'active' ? 'No active loans — all paid off!' : 'No closed loans yet'}
              </Text>
            </Card>
          ) : (
            list.map(renderLoan)
          )}
        </View>
      )}
    </>
  );

  if (embedded) return content;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <Text style={styles.h1}>Loans</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.addBtnWrap, glowShadow(t)]}
            onPress={() => onNavigate('AddLoan')}
            accessibilityLabel="Add loan"
          >
            <GradientView colors={t.gradients.hero} style={styles.addBtn}>
              <Plus size={20} color="#FFFFFF" />
            </GradientView>
          </TouchableOpacity>
        </View>

        {content}
      </ScrollView>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 24 },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    h1: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, color: t.colors.text },
    addBtnWrap: { borderRadius: t.radius.md },
    addBtn: { width: 42, height: 42, borderRadius: t.radius.md, alignItems: 'center', justifyContent: 'center' },

    hero: { marginTop: 14 },
    heroTop: { flexDirection: 'row', alignItems: 'center' },
    ringWrap: { width: 104, height: 104, alignItems: 'center', justifyContent: 'center' },
    ringCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
    ringPct: { fontSize: 20, fontWeight: '800', color: t.colors.heroText },
    ringSub: { fontSize: 10.5, color: t.colors.heroMuted, fontWeight: '600' },
    heroText: { flex: 1, marginLeft: 14 },
    heroLabel: { fontSize: 12.5, fontWeight: '600', color: t.colors.heroMuted },
    heroAmount: { fontSize: 30, fontWeight: '700', color: t.colors.heroText, marginTop: 2, letterSpacing: -0.5 },
    heroMeta: { fontSize: 12, color: t.colors.heroMuted, marginTop: 2 },
    glassRow: { flexDirection: 'row', marginTop: 16 },
    glassBox: { flex: 1, backgroundColor: t.colors.heroGlass, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12 },
    glassGap: { marginRight: 10 },
    glassKey: { fontSize: 11.5, color: t.colors.heroMuted },
    glassVal: { fontSize: 15, fontWeight: '700', color: t.colors.heroText, marginTop: 2 },
    glassValBig: { fontSize: 17 },

    chipRow: { flexDirection: 'row', marginTop: 14 },

    loanCard: { marginTop: 12, paddingVertical: 14, paddingHorizontal: 16 },
    loanRow: { flexDirection: 'row', alignItems: 'center' },
    lenderTile: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    loanInfo: { flex: 1, marginLeft: 12, minWidth: 0 },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    loanName: { flex: 1, fontSize: 15, fontWeight: '700', color: t.colors.text, marginRight: 8 },
    loanAmount: { fontSize: 15, fontWeight: '700', color: t.colors.text },
    loanSubRow: { marginTop: 2 },
    loanSub: { flex: 1, fontSize: 12, color: t.colors.textMuted, marginRight: 8 },
    loanSubRight: { fontSize: 12, color: t.colors.textMuted },
    pbarTrack: { height: 7, borderRadius: 99, backgroundColor: t.colors.bg2, overflow: 'hidden', marginTop: 12 },
    pbarFill: { height: '100%', borderRadius: 99 },
    footRow: { marginTop: 8 },
    footText: { fontSize: 12, color: t.colors.textMuted },
    footStrong: { fontWeight: '700', color: t.colors.text },
    dueBadge: { paddingVertical: 4, paddingHorizontal: 9, borderRadius: 99 },
    dueBadgeText: { fontSize: 11, fontWeight: '700' },
    dueBadgeOverdue: { backgroundColor: t.colors.debit },
    dueTextOverdue: { color: t.colors.onAccent },
    dueBadgeSoon: { backgroundColor: t.colors.debitSoft },
    dueTextSoon: { color: t.colors.debit },
    dueBadgeNormal: { backgroundColor: t.colors.accentSoft },
    dueTextNormal: { color: t.colors.accent },

    listEmpty: { marginTop: 12, alignItems: 'center', paddingVertical: 22 },
    listEmptyText: { fontSize: 13, color: t.colors.textMuted },

    emptyCard: { marginTop: 18, alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20 },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 22,
      backgroundColor: t.colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: { fontSize: 17, fontWeight: '700', color: t.colors.text, marginTop: 14, textAlign: 'center' },
    emptySub: { fontSize: 13, lineHeight: 19, color: t.colors.textMuted, marginTop: 6, textAlign: 'center' },
    emptyBtn: { alignSelf: 'stretch', marginTop: 18 },
  });
