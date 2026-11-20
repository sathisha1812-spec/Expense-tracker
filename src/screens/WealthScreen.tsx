import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { useExpenses } from '../context/ExpenseContext';
import { useInvestments } from '../context/InvestmentContext';
import ExportButton from './ExportButton';
import { useLoans } from '../context/LoanContext';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme, glowShadow } from '../theme/palette';
import GradientView from '../theme/GradientView';
import { HeroCard } from '../theme/components';
import { compact, inr } from '../utils/format';
import InvestmentsPanel from './investments/InvestmentsPanel';
import LoansScreen from './loans/LoansScreen';

export type WealthSegment = 'investments' | 'loans';

interface Props {
  segment: WealthSegment;
  onSegmentChange: (s: WealthSegment) => void;
  onNavigate: (screen: string, params?: any) => void;
}

/**
 * Wealth tab: net worth header + Investments / Loans switch.
 * Shows only the parts whose feature is switched on in Settings.
 */
export default function WealthScreen({ segment, onSegmentChange, onNavigate }: Props) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { accounts, getAccountFigures } = useExpenses();
  const invest = useInvestments();
  const loans = useLoans();

  const both = invest.enabled && loans.enabled;
  const active: WealthSegment = !loans.enabled ? 'investments' : !invest.enabled ? 'loans' : segment;

  const worth = useMemo(() => {
    let cash = 0;
    let cardDues = 0;
    for (const a of accounts) {
      const f = getAccountFigures(a);
      if (a.type !== 'credit_card') cash += f.balance;
      else cardDues += Math.max(0, f.outstanding);
    }
    const investments = invest.enabled ? invest.summary.current : 0;
    const loanDues = loans.enabled ? loans.activeLoans.reduce((s, l) => s + l.status.outstanding, 0) : 0;
    const assets = cash + investments;
    const liabilities = loanDues + cardDues;
    return { cash, investments, assets, loanDues, cardDues, liabilities, net: assets - liabilities };
    // getAccountFigures changes with transactions
  }, [accounts, getAccountFigures, invest.enabled, invest.summary.current, loans.enabled, loans.activeLoans]);

  const addTarget = active === 'investments' ? 'AddInvestment' : 'AddLoan';

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <Text style={styles.h1}>{both ? 'Wealth' : active === 'investments' ? 'Investments' : 'Loans'}</Text>
          <View style={styles.titleActions}>
          <View style={styles.exportGap}>
            <ExportButton defaultSections={active === 'investments' ? ['investments'] : ['loans']} />
          </View>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.addBtnWrap, glowShadow(t)]}
            onPress={() => onNavigate(addTarget)}
            accessibilityLabel={active === 'investments' ? 'Add investment' : 'Add loan'}
          >
            <GradientView colors={t.gradients.hero} style={styles.addBtn}>
              <Plus size={20} color="#FFFFFF" />
            </GradientView>
          </TouchableOpacity>
          </View>
        </View>

        {/* Net worth */}
        <HeroCard style={styles.hero}>
          <Text style={styles.heroLabel}>Net worth</Text>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>{inr(worth.net)}</Text>
          <View style={styles.glassRow}>
            <View style={[styles.glassBox, styles.glassGap]}>
              <Text style={styles.glassKey} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Assets</Text>
              <Text style={styles.glassVal} numberOfLines={1} adjustsFontSizeToFit>{compact(worth.assets)}</Text>
              <Text style={styles.glassSub} numberOfLines={1}>
                {invest.enabled ? `Invest ${compact(worth.investments)} · Bank ${compact(worth.cash)}` : `Bank ${compact(worth.cash)}`}
              </Text>
            </View>
            <View style={styles.glassBox}>
              <Text style={styles.glassKey} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Liabilities</Text>
              <Text style={styles.glassVal} numberOfLines={1} adjustsFontSizeToFit>
                {worth.liabilities > 0 ? `−${compact(worth.liabilities)}` : '₹0'}
              </Text>
              <Text style={styles.glassSub} numberOfLines={1}>
                {loans.enabled ? `Loans ${compact(worth.loanDues)} · Cards ${compact(worth.cardDues)}` : `Cards ${compact(worth.cardDues)}`}
              </Text>
            </View>
          </View>
        </HeroCard>

        {/* Segment switch */}
        {both ? (
          <View style={styles.segTrack}>
            {(['investments', 'loans'] as WealthSegment[]).map(k => {
              const on = active === k;
              return (
                <TouchableOpacity
                  key={k}
                  activeOpacity={0.8}
                  style={[styles.segBtn, on && styles.segBtnOn]}
                  onPress={() => onSegmentChange(k)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.segText, on && styles.segTextOn]}>
                    {k === 'investments'
                      ? `Investments · ${compact(invest.summary.current)}`
                      : `Loans · ${compact(worth.loanDues)}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {active === 'investments' ? (
          <InvestmentsPanel onNavigate={onNavigate} />
        ) : (
          <LoansScreen onNavigate={onNavigate} embedded />
        )}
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
    titleActions: { flexDirection: 'row', alignItems: 'center' },
    exportGap: { marginRight: 10 },
    addBtnWrap: { borderRadius: t.radius.md },
    addBtn: { width: 42, height: 42, borderRadius: t.radius.md, alignItems: 'center', justifyContent: 'center' },

    hero: { marginTop: 14 },
    heroLabel: { fontSize: 12.5, fontWeight: '600', color: t.colors.heroMuted },
    heroAmount: { fontSize: 30, fontWeight: '700', color: t.colors.heroText, marginTop: 2, letterSpacing: -0.5 },
    glassRow: { flexDirection: 'row', marginTop: 14 },
    glassBox: { flex: 1, backgroundColor: t.colors.heroGlass, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12 },
    glassGap: { marginRight: 10 },
    glassKey: { fontSize: 11.5, color: t.colors.heroMuted },
    glassVal: { fontSize: 17, fontWeight: '700', color: t.colors.heroText, marginTop: 2 },
    glassSub: { fontSize: 10.5, color: t.colors.heroMuted, marginTop: 2 },

    segTrack: { flexDirection: 'row', backgroundColor: t.colors.bg2, borderRadius: t.radius.md, padding: 4, marginTop: 16 },
    segBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 11 },
    segBtnOn: {
      backgroundColor: t.dark ? t.colors.surface2 : t.colors.surface,
      shadowColor: t.colors.shadow,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: t.dark ? 0.3 : 0.08,
      shadowRadius: 6,
      elevation: 2,
    },
    segText: { fontSize: 13, fontWeight: '600', color: t.colors.textMuted },
    segTextOn: { color: t.colors.text, fontWeight: '700' },
  });
