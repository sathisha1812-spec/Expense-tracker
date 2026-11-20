import React, { useMemo, useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ScrollView } from 'react-native';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CreditCard,
  PieChart,
} from 'lucide-react-native';
import { Svg, Path, Circle } from 'react-native-svg';
import { useExpenses, isCounted } from '../context/ExpenseContext';
import { Transaction, TransactionType } from '../types';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { getCategoryColor } from '../theme/categories';
import { CategoryIcon, Card, Chip, IconButton } from '../theme/components';

export interface CategoryViewState {
  /** First day of the month being viewed (ISO) */
  month: string;
  /** null = all accounts */
  accountId: string | null;
  type: TransactionType;
}

interface CategoryViewScreenProps {
  /** Restores the view (month/account/type) when coming back from transaction details */
  initialState?: CategoryViewState | null;
  onStateChange?: (state: CategoryViewState) => void;
  onBack: () => void;
  onNavigate?: (screen: string, params?: any) => void;
}

// Math helpers for SVG donut chart (same as the account ledger)
const polarToCartesian = (cx: number, cy: number, r: number, angle: number) => {
  const rad = ((angle - 90) * Math.PI) / 180.0;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
};

const getArcPath = (cx: number, cy: number, r: number, startAngle: number, endAngle: number) => {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', start.x, start.y, 'A', r, r, 0, largeArcFlag, 1, end.x, end.y].join(' ');
};

const formatCurrency = (amount: number) =>
  '₹' + amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatRounded = (amount: number) => '₹' + amount.toLocaleString('en-IN', { maximumFractionDigits: 0 });
const formatDate = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const formatTime = (dateStr: string) =>
  new Date(dateStr).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

export default function CategoryViewScreen({
  initialState,
  onStateChange,
  onBack,
  onNavigate,
}: CategoryViewScreenProps) {
  const { transactions, accounts } = useExpenses();
  const t = useTheme();
  const styles = useStyles(makeStyles);

  const [selectedMonth, setSelectedMonth] = useState<Date>(() => {
    if (initialState?.month) return new Date(initialState.month);
    // Default: current month (same as the Ledger)
    return startOfMonth(new Date());
  });
  const [accountId, setAccountId] = useState<string | null>(initialState?.accountId ?? null);
  const [txType, setTxType] = useState<TransactionType>(initialState?.type ?? 'debit');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const update = (next: Partial<CategoryViewState>) => {
    const state: CategoryViewState = {
      month: (next.month ?? selectedMonth.toISOString()),
      accountId: next.accountId !== undefined ? next.accountId : accountId,
      type: next.type ?? txType,
    };
    onStateChange?.(state);
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + delta, 1);
    setSelectedMonth(d);
    setExpanded({});
    update({ month: d.toISOString() });
  };

  const selectAccount = (id: string | null) => {
    setAccountId(id);
    setExpanded({});
    update({ accountId: id });
  };

  const selectType = (type: TransactionType) => {
    setTxType(type);
    setExpanded({});
    update({ type });
  };

  const monthLabel = selectedMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const filtered = useMemo(() => {
    return transactions
      .filter(tx => {
        if (tx.type !== txType || !isCounted(tx)) return false;
        if (accountId && tx.accountId !== accountId) return false;
        const d = new Date(tx.date);
        return d.getMonth() === selectedMonth.getMonth() && d.getFullYear() === selectedMonth.getFullYear();
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, txType, accountId, selectedMonth]);

  const categoryData = useMemo(() => {
    const groups: Record<string, { category: string; total: number; txs: Transaction[] }> = {};
    filtered.forEach(tx => {
      if (!groups[tx.category]) groups[tx.category] = { category: tx.category, total: 0, txs: [] };
      groups[tx.category].total += tx.amount;
      groups[tx.category].txs.push(tx);
    });
    const list = Object.values(groups).sort((a, b) => b.total - a.total);
    const total = list.reduce((sum, g) => sum + g.total, 0);
    return { list, total };
  }, [filtered]);

  const isDebit = txType === 'debit';
  const typeWord = isDebit ? 'Spent' : 'Received';

  const renderDonut = () => {
    const { list, total } = categoryData;
    const size = 170;
    const strokeWidth = 22;
    const radius = (size - strokeWidth) / 2;
    const center = size / 2;
    const gap = list.length > 1 ? 2 : 0;
    let acc = 0;

    return (
      <Card style={styles.chartCard}>
        <View style={[styles.chartWrapper, { width: size, height: size }]}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <Circle cx={center} cy={center} r={radius} fill="none" stroke={t.colors.bg2} strokeWidth={strokeWidth} />
            {total > 0 &&
              list.map((g, i) => {
                const sweep = (g.total / total) * 360;
                const start = acc;
                acc += sweep;
                const color = getCategoryColor(g.category);
                if (sweep >= 359.9) {
                  return (
                    <Circle key={i} cx={center} cy={center} r={radius} fill="none" stroke={color} strokeWidth={strokeWidth} />
                  );
                }
                const end = sweep > gap * 2 ? start + sweep - gap : start + sweep;
                if (end - start <= 0.05) return null;
                return (
                  <Path
                    key={i}
                    d={getArcPath(center, center, radius, start, end)}
                    fill="none"
                    stroke={color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="butt"
                  />
                );
              })}
          </Svg>
          <View style={styles.chartInner}>
            <Text style={styles.chartInnerSub}>{typeWord}</Text>
            <Text style={styles.chartInnerAmount} numberOfLines={1} adjustsFontSizeToFit>
              {formatRounded(total)}
            </Text>
            <Text style={styles.chartInnerSub}>
              {filtered.length} {filtered.length === 1 ? 'txn' : 'txns'}
            </Text>
          </View>
        </View>

        {total === 0 ? (
          <Text style={styles.legendEmpty}>
            {isDebit ? 'No spends' : 'No income'} in {monthLabel}
          </Text>
        ) : (
          <View style={styles.legendGrid}>
            {list.map(g => (
              <View key={g.category} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: getCategoryColor(g.category) }]} />
                <Text style={styles.legendText} numberOfLines={1}>{g.category}</Text>
                <Text style={styles.legendPct}>{((g.total / total) * 100).toFixed(0)}%</Text>
              </View>
            ))}
          </View>
        )}
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>{isDebit ? 'Spending' : 'Income'}</Text>
          <View style={styles.headerSpacer} />
        </View>

        {/* Month navigation */}
        <View style={styles.monthNavigator}>
          <IconButton size={36} onPress={() => shiftMonth(-1)}>
            <ChevronLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.monthLabel}>{monthLabel}</Text>
          <IconButton size={36} onPress={() => shiftMonth(1)}>
            <ChevronRight size={18} color={t.colors.text} />
          </IconButton>
        </View>

        {/* Spends / Income toggle */}
        <View style={styles.segTrack}>
          {(['debit', 'credit'] as TransactionType[]).map(type => {
            const active = txType === type;
            return (
              <TouchableOpacity
                key={type}
                activeOpacity={0.8}
                style={[styles.segButton, active && styles.segButtonActive]}
                onPress={() => selectType(type)}
              >
                <Text style={[styles.segText, active && styles.segTextActive]}>
                  {type === 'debit' ? 'Spends' : 'Income'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Account filter */}
        {accounts.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipScroll}
            contentContainerStyle={styles.chipRow}
          >
            <Chip
              label="All accounts"
              active={accountId === null}
              onPress={() => selectAccount(null)}
              icon={c => <PieChart size={13} color={c} />}
            />
            {accounts.map(a => (
              <Chip
                key={a.id}
                label={`${a.name} •${a.number}`}
                active={accountId === a.id}
                onPress={() => selectAccount(a.id)}
                icon={c => <CreditCard size={13} color={accountId === a.id ? c : a.color} />}
              />
            ))}
          </ScrollView>
        )}

        {renderDonut()}

        <Text style={styles.sectionHeading}>{isDebit ? 'Category breakdown' : 'Income sources'}</Text>

        {categoryData.list.length === 0 ? (
          <Card style={styles.emptyState}>
            <AlertCircle size={28} color={t.colors.textFaint} />
            <Text style={styles.emptyStateText}>Nothing to show for this month</Text>
          </Card>
        ) : (
          categoryData.list.map(group => {
            const isOpen = !!expanded[group.category];
            const share = categoryData.total > 0 ? (group.total / categoryData.total) * 100 : 0;
            const color = getCategoryColor(group.category);
            return (
              <Card key={group.category} style={styles.accordionCard}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  style={styles.accordionHeader}
                  onPress={() => setExpanded(prev => ({ ...prev, [group.category]: !prev[group.category] }))}
                >
                  <CategoryIcon category={group.category} size={42} />
                  <View style={styles.accordionText}>
                    <Text style={styles.accordionTitle} numberOfLines={1}>{group.category}</Text>
                    <Text style={styles.accordionSub} numberOfLines={1}>
                      {group.txs.length} {group.txs.length === 1 ? 'transaction' : 'transactions'} · {share.toFixed(1)}%
                    </Text>
                    <View style={styles.shareTrack}>
                      <View style={[styles.shareFill, { width: `${share}%`, backgroundColor: color }]} />
                    </View>
                  </View>
                  <View style={styles.accordionRight}>
                    <Text style={[styles.accordionAmount, isDebit ? styles.debitText : styles.creditText]}>
                      {isDebit ? '−' : '+'}{formatRounded(group.total)}
                    </Text>
                    {isOpen ? (
                      <ChevronUp size={15} color={t.colors.textFaint} />
                    ) : (
                      <ChevronDown size={15} color={t.colors.textFaint} />
                    )}
                  </View>
                </TouchableOpacity>

                {isOpen && (
                  <View style={styles.nestedBox}>
                    {group.txs.map(tx => {
                      const acct = accounts.find(a => a.id === tx.accountId);
                      return (
                        <TouchableOpacity
                          key={tx.id}
                          activeOpacity={0.7}
                          style={styles.nestedRow}
                          onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'CategoryView' })}
                        >
                          <View style={styles.nestedLeft}>
                            <Text style={styles.nestedMerchant} numberOfLines={1}>{tx.merchant}</Text>
                            <Text style={styles.nestedMeta} numberOfLines={1}>
                              {formatDate(tx.date)} · {formatTime(tx.date)}
                              {acct ? ` · ${acct.name} •${acct.number}` : ''}
                            </Text>
                          </View>
                          <Text style={styles.nestedAmount}>
                            {isDebit ? '−' : '+'}{formatCurrency(tx.amount)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </Card>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    headerTitle: { fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },

    monthNavigator: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    monthLabel: { fontSize: 15, fontWeight: '700', color: t.colors.text },

    segTrack: { flexDirection: 'row', backgroundColor: t.colors.bg2, borderRadius: t.radius.md, padding: 4, marginBottom: 12 },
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

    chipScroll: { marginHorizontal: -18, marginBottom: 12 },
    chipRow: { paddingHorizontal: 18 },

    chartCard: { alignItems: 'center', paddingVertical: 20 },
    chartWrapper: { alignItems: 'center', justifyContent: 'center' },
    chartInner: { position: 'absolute', alignItems: 'center', justifyContent: 'center', width: 110 },
    chartInnerAmount: { fontSize: 22, fontWeight: '800', color: t.colors.text, letterSpacing: -0.5 },
    chartInnerSub: { fontSize: 11.5, fontWeight: '600', color: t.colors.textMuted },
    legendEmpty: { marginTop: 14, fontSize: 13, color: t.colors.textMuted },
    legendGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 18, width: '100%' },
    legendItem: { width: '50%', flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingRight: 10 },
    legendDot: { width: 10, height: 10, borderRadius: 3, marginRight: 8 },
    legendText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: t.colors.text },
    legendPct: { fontSize: 12.5, fontWeight: '700', color: t.colors.textMuted },

    sectionHeading: { fontSize: 17, fontWeight: '700', color: t.colors.text, marginTop: 22, marginBottom: 10 },

    emptyState: { alignItems: 'center', paddingVertical: 28 },
    emptyStateText: { marginTop: 10, fontSize: 13, color: t.colors.textMuted },

    accordionCard: { padding: 0, marginBottom: 10, overflow: 'hidden' },
    accordionHeader: { flexDirection: 'row', alignItems: 'center', padding: 14 },
    accordionText: { flex: 1, marginLeft: 12, marginRight: 8 },
    accordionTitle: { fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    accordionSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 2 },
    shareTrack: { height: 5, borderRadius: 99, backgroundColor: t.colors.bg2, marginTop: 7, overflow: 'hidden' },
    shareFill: { height: '100%', borderRadius: 99 },
    accordionRight: { alignItems: 'flex-end' },
    accordionAmount: { fontSize: 14.5, fontWeight: '700', marginBottom: 2 },

    nestedBox: { borderTopWidth: 1, borderTopColor: t.colors.border, backgroundColor: t.colors.surface2 },
    nestedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 11,
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: t.colors.border,
    },
    nestedLeft: { flex: 1, marginRight: 10 },
    nestedMerchant: { fontSize: 13.5, fontWeight: '600', color: t.colors.text },
    nestedMeta: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    nestedAmount: { fontSize: 13.5, fontWeight: '700', color: t.colors.text },

    debitText: { color: t.colors.debit },
    creditText: { color: t.colors.credit },
  });
