import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CalendarClock, ChevronDown, ChevronUp, Plus, RefreshCw, TrendingUp } from 'lucide-react-native';
import { InvestmentView, useInvestments } from '../../context/InvestmentContext';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import GradientView from '../../theme/GradientView';
import { withAlpha } from '../../theme/categories';
import { Card, Chip, GradientButton } from '../../theme/components';
import { INVESTMENT_TYPE_LABEL, INVESTMENT_TYPES } from '../../utils/investMath';
import { compact, fmtDay, inr, pct, pctPlain, qty, signedInr, timeAgo } from '../../utils/format';
import { AllocationBar, gainColor, INVESTMENT_TYPE_ICON, typeColor } from './investUi';
import { useOpenSections } from '../../utils/useOpenSections';

interface Props {
  onNavigate: (screen: string, params?: any) => void;
}

/** Investments half of the Wealth tab: portfolio card, allocation, upcoming SIPs, holdings grouped by asset class. */
export default function InvestmentsPanel({ onNavigate }: Props) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const {
    activeInvestments,
    closedInvestments,
    summary,
    refreshNavs,
    refreshing,
    lastNavRefresh,
    refreshStocks,
    refreshingStocks,
    lastStockRefresh,
  } = useInvestments();
  // Sections start closed; tapping a header opens it (kept while you visit a holding and come back)
  const sections = useOpenSections('wealth');
  const [showClosed, setShowClosed] = useState(false);

  const groups = useMemo(
    () =>
      INVESTMENT_TYPES.map(type => {
        const items = activeInvestments.filter(i => i.type === type);
        const invested = items.reduce((s, i) => s + i.stats.invested, 0);
        const current = items.reduce((s, i) => s + i.stats.current, 0);
        return { type, items, invested, current, gain: current - invested };
      }).filter(g => g.items.length > 0),
    [activeInvestments]
  );

  const upcomingSips = useMemo(
    () =>
      activeInvestments
        .filter(i => i.nextSip)
        .sort((a, b) => a.nextSip!.getTime() - b.nextSip!.getTime())
        .slice(0, 3),
    [activeInvestments]
  );

  const hasFunds = activeInvestments.some(i => i.type === 'mf' && i.schemeCode);
  const hasStocks = activeInvestments.some(i => i.type === 'stock' && i.autoPrice !== false && (i.symbol || i.bseCode));
  const staleCount = activeInvestments.filter(i => i.stats.priceStale).length;
  const busy = refreshing || refreshingStocks;
  const lastRefresh = Math.max(hasFunds ? lastNavRefresh ?? 0 : 0, hasStocks ? lastStockRefresh ?? 0 : 0) || null;

  /** One button refreshes both: mutual fund NAVs (AMFI) and stock closes (NSE → BSE → Yahoo). */
  const doRefresh = async () => {
    const [nav, stk] = await Promise.all([
      hasFunds ? refreshNavs(true) : Promise.resolve(null),
      hasStocks ? refreshStocks(true) : Promise.resolve(null),
    ]);
    const problems: string[] = [];
    if (nav?.error) problems.push(`Mutual funds: ${nav.error}`);
    else if (nav && nav.missing > 0) problems.push(`${nav.missing} fund(s) are not in today's AMFI list; their last NAV is kept.`);
    if (stk?.error) problems.push(`Stocks: ${stk.error}`);
    else if (stk && stk.missing > 0) problems.push(`${stk.missing} stock(s) had no price today; their last price is kept.`);
    if (problems.length) Alert.alert('Some prices not updated', problems.join('\n\n'));
  };

  if (!activeInvestments.length && !closedInvestments.length) {
    return (
      <Card style={styles.emptyCard}>
        <View style={styles.emptyIcon}>
          <TrendingUp size={28} color={t.colors.accent} />
        </View>
        <Text style={styles.emptyTitle}>Track your investments</Text>
        <Text style={styles.emptySub}>
          Add mutual funds, stocks, FDs, EPF and physical gold to see your portfolio value, returns and upcoming SIPs. Mutual
          fund NAVs update automatically from AMFI.
        </Text>
        <GradientButton
          title="Add your first investment"
          icon={<Plus size={18} color="#FFFFFF" />}
          onPress={() => onNavigate('AddInvestment')}
          style={styles.emptyBtn}
        />
      </Card>
    );
  }

  const renderHolding = (inv: InvestmentView, i: number) => {
    const s = inv.stats;
    const color = typeColor(t, inv.type);
    let sub: string;
    switch (inv.type) {
      case 'mf':
        sub = `${qty(s.units)} units${inv.sip?.active ? ` · SIP ${inr(inv.sip.amount)}` : ''}`;
        break;
      case 'stock':
        sub = `${qty(s.units, 0)} shares${inv.price ? ` · ${inr(inv.price)}` : ''}`;
        break;
      case 'gold':
        sub = `${qty(s.units)} g ${inv.purity ?? ''}`.trim();
        break;
      case 'fd':
        sub =
          s.daysToMaturity !== undefined
            ? s.daysToMaturity > 0
              ? `${inv.annualRate}% · matures in ${s.daysToMaturity} days`
              : `${inv.annualRate}% · matured`
            : `${inv.annualRate}%`;
        break;
      case 'epf':
        sub = `${inv.annualRate ?? ''}% p.a.${inv.monthlyContribution ? ` · ${inr(inv.monthlyContribution)}/mo` : ''}`;
        break;
    }
    const showPct = inv.type === 'mf' || inv.type === 'stock' || inv.type === 'gold';
    return (
      <TouchableOpacity
        key={inv.id}
        activeOpacity={0.75}
        style={[styles.holdRow, i > 0 && styles.holdRowBorder]}
        onPress={() => onNavigate('InvestmentDetails', { id: inv.id })}
      >
        <View style={[styles.holdTick, { backgroundColor: color }]} />
        <View style={styles.flex1}>
          <Text style={styles.holdName} numberOfLines={1}>{inv.name}</Text>
          <Text style={styles.holdSub} numberOfLines={1}>
            {sub}
            {s.priceStale ? ' · price old' : ''}
          </Text>
        </View>
        <View style={styles.holdRight}>
          <Text style={styles.holdValue}>{inr(s.current)}</Text>
          <Text style={[styles.holdGain, { color: gainColor(t, s.gain) }]}>
            {showPct || inv.type === 'epf' || inv.type === 'fd' ? `${signedInr(s.gain)} · ${pct(s.gainPct)}` : signedInr(s.gain)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View>
      {/* Portfolio card */}
      <Card style={styles.portCard}>
        <View style={styles.between}>
          <Text style={styles.portLabel}>Current value</Text>
          {hasFunds || hasStocks ? (
            <TouchableOpacity
              style={styles.navPill}
              activeOpacity={0.8}
              onPress={doRefresh}
              disabled={busy}
              accessibilityLabel="Refresh prices"
            >
              {busy ? (
                <ActivityIndicator size="small" color={t.colors.accent} />
              ) : (
                <RefreshCw size={13} color={t.colors.accent} />
              )}
              <Text style={styles.navPillText}>
                {busy ? 'Updating prices…' : lastRefresh ? `Prices ${timeAgo(lastRefresh)}` : 'Update prices'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.portValue} numberOfLines={1} adjustsFontSizeToFit>{inr(summary.current)}</Text>
        <View style={styles.portRow}>
          <Text style={[styles.portGain, { color: gainColor(t, summary.gain) }]}>
            {`${signedInr(summary.gain)} (${pct(summary.gainPct)})`}
          </Text>
          <Text style={styles.portMeta}>{`  on ${compact(summary.invested)} invested`}</Text>
        </View>
        {summary.dayChange !== null ? (
          <Text style={styles.portMeta}>
            {'1-day change '}
            <Text style={{ color: gainColor(t, summary.dayChange), fontWeight: '700' }}>{signedInr(summary.dayChange)}</Text>
          </Text>
        ) : null}

        <View style={styles.allocWrap}>
          <AllocationBar slices={summary.byType.map(b => ({ type: b.type, value: b.current }))} gapColor={t.colors.surface} />
        </View>
        {staleCount > 0 ? (
          <Text style={styles.staleHint}>{`${staleCount} holding${staleCount === 1 ? '' : 's'} with an old price. Open to update.`}</Text>
        ) : null}
      </Card>

      {/* Upcoming SIPs */}
      {upcomingSips.length > 0 ? (
        <>
          <TouchableOpacity
            activeOpacity={0.75}
            style={styles.sectionRow}
            onPress={() => sections.toggle('sips')}
            accessibilityRole="button"
            accessibilityState={{ expanded: sections.isOpen('sips') }}
          >
            <Text style={styles.sectionTitle}>Upcoming SIPs</Text>
            <View style={styles.sectionRight}>
              <Text style={styles.sectionMeta}>{`${inr(summary.monthlySip)}/month`}</Text>
              {sections.isOpen('sips') ? (
                <ChevronUp size={18} color={t.colors.textMuted} style={styles.chev} />
              ) : (
                <ChevronDown size={18} color={t.colors.textMuted} style={styles.chev} />
              )}
            </View>
          </TouchableOpacity>
          {sections.isOpen('sips') ? <Card style={styles.listCard}>
            {upcomingSips.map((inv, i) => {
              const days = Math.round((inv.nextSip!.getTime() - Date.now()) / 86_400_000);
              const soon = days <= 2;
              return (
                <TouchableOpacity
                  key={inv.id}
                  activeOpacity={0.75}
                  style={[styles.sipRow, i > 0 && styles.holdRowBorder]}
                  onPress={() => onNavigate('InvestmentDetails', { id: inv.id })}
                >
                  <View style={[styles.sipTile, { backgroundColor: soon ? t.colors.warningSoft : t.colors.accentSoft }]}>
                    <CalendarClock size={17} color={soon ? t.colors.warning : t.colors.accent} />
                  </View>
                  <Text style={[styles.flex1, styles.holdName]} numberOfLines={1}>{inv.name}</Text>
                  <View style={styles.holdRight}>
                    <Text style={styles.holdValue}>{inr(inv.sip!.amount)}</Text>
                    <Text style={styles.holdSub}>
                      {fmtDay(inv.nextSip!)}
                      {days <= 0 ? ' · today' : days === 1 ? ' · tomorrow' : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </Card> : null}
        </>
      ) : null}

      {/* Holdings grouped by asset class */}
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Holdings</Text>
        <TouchableOpacity onPress={() => onNavigate('AddInvestment')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.link}>+ Add</Text>
        </TouchableOpacity>
      </View>

      {groups.map(g => {
        const Icon = INVESTMENT_TYPE_ICON[g.type];
        const color = typeColor(t, g.type);
        const isCollapsed = !sections.isOpen('type:' + g.type);
        const gainF = g.invested > 0 ? g.gain / g.invested : 0;
        return (
          <Card key={g.type} style={styles.groupCard}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.groupHead}
              onPress={() => sections.toggle('type:' + g.type)}
              accessibilityRole="button"
              accessibilityState={{ expanded: !isCollapsed }}
            >
              <GradientView colors={[color, withAlpha(color, 0.65)]} style={styles.groupTile}>
                <Icon size={18} color="#FFFFFF" />
              </GradientView>
              <View style={styles.flex1}>
                <Text style={styles.groupName}>{INVESTMENT_TYPE_LABEL[g.type]}</Text>
                <Text style={styles.holdSub}>
                  {`${g.items.length} ${g.items.length === 1 ? 'holding' : 'holdings'} · ${pctPlain(
                    summary.current > 0 ? g.current / summary.current : 0,
                    0
                  )} of portfolio`}
                </Text>
              </View>
              <View style={styles.holdRight}>
                <Text style={styles.groupValue}>{compact(g.current)}</Text>
                <Text style={[styles.holdGain, { color: gainColor(t, g.gain) }]}>{pct(gainF)}</Text>
              </View>
              {isCollapsed ? (
                <ChevronDown size={18} color={t.colors.textMuted} style={styles.chev} />
              ) : (
                <ChevronUp size={18} color={t.colors.textMuted} style={styles.chev} />
              )}
            </TouchableOpacity>
            {!isCollapsed ? <View style={styles.groupBody}>{g.items.map(renderHolding)}</View> : null}
          </Card>
        );
      })}

      {closedInvestments.length > 0 ? (
        <View style={styles.closedWrap}>
          <Chip
            label={`${showClosed ? 'Hide' : 'Show'} redeemed / closed (${closedInvestments.length})`}
            active={showClosed}
            onPress={() => setShowClosed(v => !v)}
          />
          {showClosed ? <Card style={[styles.listCard, styles.closedCard]}>{closedInvestments.map(renderHolding)}</Card> : null}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    flex1: { flex: 1, minWidth: 0 },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

    portCard: { marginTop: 14, paddingVertical: 16 },
    portLabel: { fontSize: 12.5, fontWeight: '600', color: t.colors.textMuted },
    portValue: { fontSize: 28, fontWeight: '700', color: t.colors.text, marginTop: 2, letterSpacing: -0.5 },
    portRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', marginTop: 2 },
    portGain: { fontSize: 13.5, fontWeight: '700' },
    portMeta: { fontSize: 12, color: t.colors.textMuted, marginTop: 2 },
    allocWrap: { marginTop: 14 },
    staleHint: { fontSize: 11.5, color: t.colors.warning, marginTop: 6, fontWeight: '600' },
    navPill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: t.radius.pill,
      backgroundColor: t.colors.accentSoft,
    },
    navPillText: { marginLeft: 5, fontSize: 11.5, fontWeight: '700', color: t.colors.accent },

    sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
    sectionTitle: { fontSize: 17, fontWeight: '700', color: t.colors.text, letterSpacing: -0.2 },
    sectionRight: { flexDirection: 'row', alignItems: 'center' },
    sectionMeta: { fontSize: 12.5, fontWeight: '600', color: t.colors.textMuted },
    link: { fontSize: 13, fontWeight: '700', color: t.colors.link },

    listCard: { paddingVertical: 2, paddingHorizontal: 14 },
    sipRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    sipTile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12 },

    groupCard: { marginBottom: 12, paddingVertical: 4, paddingHorizontal: 14 },
    groupHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
    groupTile: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    groupName: { fontSize: 15, fontWeight: '700', color: t.colors.text },
    groupValue: { fontSize: 15.5, fontWeight: '700', color: t.colors.text },
    chev: { marginLeft: 8 },
    groupBody: { borderTopWidth: 1, borderTopColor: t.colors.border },

    holdRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    holdRowBorder: { borderTopWidth: 1, borderTopColor: t.colors.border },
    holdTick: { width: 4, height: 30, borderRadius: 2, marginRight: 12 },
    holdName: { fontSize: 14, fontWeight: '600', color: t.colors.text },
    holdSub: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    holdRight: { alignItems: 'flex-end', marginLeft: 8 },
    holdValue: { fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    holdGain: { fontSize: 11.5, fontWeight: '700', marginTop: 2 },

    closedWrap: { marginTop: 6, alignItems: 'flex-start' },
    closedCard: { alignSelf: 'stretch', marginTop: 10 },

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
