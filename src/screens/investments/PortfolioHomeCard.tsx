import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useInvestments } from '../../context/InvestmentContext';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme, cardShadow } from '../../theme/palette';
import { compact, fmtDay, inr, pct, signedInr } from '../../utils/format';
import { AllocationBar, gainColor } from './investUi';

/**
 * Home "Portfolio" card. Renders nothing unless Investments is enabled,
 * "show on Home" is on, and there is at least one active holding.
 */
export default function PortfolioHomeCard({ onNavigate }: { onNavigate: (screen: string, params?: any) => void }) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { enabled, showOnHome, activeInvestments, summary } = useInvestments();
  if (!enabled || !showOnHome || activeInvestments.length === 0) return null;

  const nextSip = activeInvestments
    .filter(i => i.nextSip)
    .sort((a, b) => a.nextSip!.getTime() - b.nextSip!.getTime())[0];

  return (
    <View>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Portfolio</Text>
        <TouchableOpacity onPress={() => onNavigate('Wealth', { segment: 'investments' })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.link}>All investments</Text>
        </TouchableOpacity>
      </View>
      <TouchableOpacity activeOpacity={0.85} style={styles.card} onPress={() => onNavigate('Wealth', { segment: 'investments' })}>
        <View style={styles.row}>
          <View style={styles.flex1}>
            <Text style={styles.value}>{inr(summary.current)}</Text>
            <Text style={[styles.gain, { color: gainColor(t, summary.gain) }]}>
              {`${signedInr(summary.gain)} (${pct(summary.gainPct)})`}
              <Text style={styles.muted}>{` · ${compact(summary.invested)} invested`}</Text>
            </Text>
          </View>
          <ChevronRight size={18} color={t.colors.textMuted} />
        </View>
        <View style={styles.alloc}>
          <AllocationBar slices={summary.byType.map(b => ({ type: b.type, value: b.current }))} gapColor={t.colors.surface} />
        </View>
        {nextSip ? (
          <Text style={styles.sip}>
            {`Next SIP ${inr(nextSip.sip!.amount)} · ${nextSip.name} · ${fmtDay(nextSip.nextSip!)}`}
          </Text>
        ) : null}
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
      paddingHorizontal: 16,
      paddingVertical: 14,
      ...cardShadow(t),
    },
    row: { flexDirection: 'row', alignItems: 'center' },
    flex1: { flex: 1 },
    value: { fontSize: 22, fontWeight: '700', color: t.colors.text, letterSpacing: -0.3 },
    gain: { fontSize: 12.5, fontWeight: '700', marginTop: 2 },
    muted: { color: t.colors.textMuted, fontWeight: '500' },
    alloc: { marginTop: 12 },
    sip: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 6 },
  });
