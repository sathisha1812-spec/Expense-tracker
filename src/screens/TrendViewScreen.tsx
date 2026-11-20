import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Modal,
} from 'react-native';
import {
  ArrowLeft,
  CreditCard,
  Check,
  X,
  AlertCircle,
  ChevronDown,
  List,
  CalendarRange,
} from 'lucide-react-native';
import { Svg, Rect, Text as SvgText, Line, G, Defs, LinearGradient, Stop, Polyline, Circle } from 'react-native-svg';
import { useExpenses } from '../context/ExpenseContext';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { Card, GradientButton, IconButton } from '../theme/components';
import MonthPickerModal, { startOfMonth } from '../theme/MonthPickerModal';
import {
  CUSTOM_MAX_MONTHS,
  TREND_PERIODS,
  TREND_PERIOD_AVG_LABEL,
  TREND_PERIOD_LABEL,
  TREND_PERIOD_RANGE_HINT,
  TrendPeriod,
  buildBuckets,
  buildMonthRange,
  bucketIndex,
  formatMonthRange,
  monthSpan,
  ymd,
} from '../utils/trendPeriods';

/** A fixed window (Day / Week / Month / Quarter) or a custom month-to-month range. */
type PeriodChoice = TrendPeriod | 'custom';

interface TrendViewScreenProps {
  initialParams?: {
    selectedAccountId?: string;
  } | null;
  onBack: () => void;
  /** "View in Ledger": opens the Ledger on the selected period + accounts */
  onNavigate?: (screen: string, params?: any) => void;
}

const CHART_HEIGHT = 224;
const PIE_SIZE = 150;
/** Width of the fixed amount axis on the left of the chart */
const AXIS_W = 46;
/** Narrowest a period's column may get; more periods than fit means the chart scrolls sideways */
const MIN_SLOT = 46;

/** Round a maximum up to a "nice" number (1, 2, 2.5, 5 × 10ⁿ) so the axis reads 0 / 25k / 50k / 75k / 100k. */
function niceCeil(v: number): number {
  if (v <= 0) return 100;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * pow;
}

export default function TrendViewScreen({ initialParams, onBack, onNavigate }: TrendViewScreenProps) {
  const { transactions, accounts } = useExpenses();
  const t = useTheme();
  const styles = useStyles(makeStyles);

  // Filter States
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(() => {
    if (initialParams?.selectedAccountId) {
      return [initialParams.selectedAccountId];
    }
    return []; // Empty means ALL accounts/cards
  });

  // Period (Day / Week / Month / Quarter / Custom) and the tapped bar (null = the latest period)
  const [period, setPeriod] = useState<PeriodChoice>('month');
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);

  // Custom range: first and last month (defaults to the last 12 months)
  const [customTo, setCustomTo] = useState<Date>(() => startOfMonth(new Date()));
  const [customFrom, setCustomFrom] = useState<Date>(() => {
    const n = startOfMonth(new Date());
    return new Date(n.getFullYear(), n.getMonth() - 11, 1);
  });
  const [pickerTarget, setPickerTarget] = useState<'from' | 'to' | null>(null);

  // Active overlay selector modal
  const [activeOverlay, setActiveOverlay] = useState<'accounts' | 'period' | null>(null);

  // Measured chart width (falls back to a phone-sized default)
  const [chartWidth, setChartWidth] = useState<number>(320);

  const handleToggleAccount = (id: string) => {
    setSelectedAccountIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  // Indian number formatting helper
  const formatCurrency = (amount: number, round = false) => {
    return '₹' + amount.toLocaleString('en-IN', {
      minimumFractionDigits: round ? 0 : 2,
      maximumFractionDigits: round ? 0 : 2,
    });
  };

  // Compact label for chart bars (e.g. ₹21.4k)
  const formatCompact = (amount: number) => {
    if (amount >= 100000) return '₹' + (amount / 100000).toFixed(1) + 'L';
    if (amount >= 1000) return '₹' + (amount / 1000).toFixed(1) + 'k';
    return formatCurrency(amount, true);
  };

  // Spending and income per period, for the chosen accounts
  const buckets = useMemo(() => {
    const list = period === 'custom' ? buildMonthRange(customFrom, customTo) : buildBuckets(period);

    for (const tx of transactions) {
      if (tx.excluded) continue;
      if (selectedAccountIds.length > 0 && (!tx.accountId || !selectedAccountIds.includes(tx.accountId))) continue;
      const i = bucketIndex(list, new Date(tx.date).getTime());
      if (i < 0) continue;
      if (tx.type === 'debit') list[i].spent += tx.amount;
      else list[i].income += tx.amount;
    }
    return list;
  }, [transactions, period, customFrom, customTo, selectedAccountIds]);

  const selectedIndex = pickedIndex !== null && pickedIndex < buckets.length ? pickedIndex : buckets.length - 1;
  const selected = buckets[selectedIndex];

  const totalSpent = buckets.reduce((s, b) => s + b.spent, 0);
  const totalIncome = buckets.reduce((s, b) => s + b.income, 0);
  const averageSpent = buckets.length ? totalSpent / buckets.length : 0;
  const maxValue = Math.max(...buckets.map(b => Math.max(b.spent, b.income)), 100);
  const hasData = totalSpent > 0 || totalIncome > 0;

  const changePeriod = (p: TrendPeriod) => {
    setPeriod(p);
    setPickedIndex(null);
    setActiveOverlay(null);
  };

  /** A month was chosen for the custom range. Keeps the range valid: start <= end, at most 36 months. */
  const pickCustomMonth = (which: 'from' | 'to', picked: Date) => {
    const month = startOfMonth(picked);
    let from = which === 'from' ? month : customFrom;
    let to = which === 'to' ? month : customTo;
    if (from > to) {
      // The month just picked wins; the other end follows it
      if (which === 'from') to = from;
      else from = to;
    }
    if (monthSpan(from, to) > CUSTOM_MAX_MONTHS) {
      if (which === 'from') to = new Date(from.getFullYear(), from.getMonth() + CUSTOM_MAX_MONTHS - 1, 1);
      else from = new Date(to.getFullYear(), to.getMonth() - (CUSTOM_MAX_MONTHS - 1), 1);
      const now = startOfMonth(new Date());
      if (to > now) to = now; // never into the future
    }
    setCustomFrom(from);
    setCustomTo(to);
    setPeriod('custom');
    setPickedIndex(null);
    setPickerTarget(null);
  };

  const periodLabel = period === 'custom' ? formatMonthRange(customFrom, customTo) : TREND_PERIOD_LABEL[period];

  const accountChipLabel =
    selectedAccountIds.length === 0
      ? 'All accounts'
      : selectedAccountIds.length === 1
        ? accounts.find(a => a.id === selectedAccountIds[0])?.name || '1 account'
        : `${selectedAccountIds.length} accounts`;

  // Same period + accounts in the Ledger (its custom date range takes YYYY-MM-DD)
  const openInLedger = () => {
    onNavigate?.('Transactions', {
      filters: {
        period: 'custom',
        month: startOfMonth(selected.start).toISOString(),
        startDate: ymd(selected.start),
        endDate: ymd(selected.end),
        accountIds: selectedAccountIds,
        category: 'All',
        type: 'All',
      },
    });
  };

  // ── chart geometry ──
  // Left: a fixed amount axis. Right: the plot, which scrolls sideways when there are many periods.
  const padTop = 34; // room for two stacked value labels above the tallest bar
  const padBottom = 28;
  const plotH = CHART_HEIGHT - padTop - padBottom;
  const availW = Math.max(chartWidth - AXIS_W, 120);
  const plotW = Math.max(availW, buckets.length * MIN_SLOT);
  const scrollable = plotW > availW + 1;
  const slot = plotW / buckets.length;
  const barW = Math.min(34, Math.max(10, slot * 0.55));
  const niceMax = niceCeil(maxValue);
  const yOf = (v: number) => padTop + plotH - (v / niceMax) * plotH;
  const linePoints = buckets.map((b, i) => ({ x: i * slot + slot / 2, y: yOf(b.income) }));
  const scrollRef = React.useRef<ScrollView>(null);

  // ── pie geometry ──
  const pieR = 52;
  const pieC = 2 * Math.PI * pieR;
  const pieTotal = selected.spent + selected.income;
  const incomeLen = pieTotal > 0 ? (pieC * selected.income) / pieTotal : 0;
  const spentLen = pieTotal > 0 ? (pieC * selected.spent) / pieTotal : 0;
  const saved = selected.income - selected.spent;
  const pct = (v: number) => (pieTotal > 0 ? Math.round((v / pieTotal) * 100) : 0);

  const renderSheetHeader = (title: string) => (
    <View>
      <View style={styles.sheetHandle} />
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>{title}</Text>
        <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setActiveOverlay(null)}>
          <X size={18} color={t.colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header: back · title · period menu */}
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Spending trend</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.periodBtn}
            onPress={() => setActiveOverlay('period')}
            accessibilityRole="button"
            accessibilityLabel={`Period: ${periodLabel}`}
          >
            <Text style={styles.periodBtnText} numberOfLines={1}>{periodLabel}</Text>
            <ChevronDown size={15} color={t.colors.accent} />
          </TouchableOpacity>
        </View>

        {/* CHART CARD: spending bars + income line */}
        <Card style={styles.chartCard}>
          <View style={styles.chartTop}>
            <View style={styles.flex1}>
              <Text style={styles.chartCardTitle}>{period === 'custom' ? 'Average / month' : TREND_PERIOD_AVG_LABEL[period]}</Text>
              <Text style={styles.chartCardTotal}>{formatCurrency(averageSpent, true)}</Text>
              <Text style={styles.chartCardSubtitle}>
                Total {formatCurrency(totalSpent, true)} · Income {formatCurrency(totalIncome, true)}
              </Text>
            </View>
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendSwatch, { backgroundColor: t.colors.accent }]} />
                <Text style={styles.legendText}>Spent</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendLine, { backgroundColor: t.colors.credit }]} />
                <Text style={styles.legendText}>Income</Text>
              </View>
            </View>
          </View>

          <View
            style={styles.svgWrapper}
            onLayout={e => {
              const w = Math.floor(e.nativeEvent.layout.width);
              if (w > 0 && w !== chartWidth) setChartWidth(w);
            }}
          >
            {!hasData ? (
              <View style={styles.chartEmpty}>
                <AlertCircle size={30} color={t.colors.textFaint} />
                <Text style={styles.chartEmptyText}>No data matching filters</Text>
              </View>
            ) : (
              <View style={styles.chartRow}>
                {/* Fixed amount axis: stays put while the plot scrolls */}
                <Svg width={AXIS_W} height={CHART_HEIGHT}>
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, index) => {
                    const y = padTop + plotH - ratio * plotH;
                    return (
                      <SvgText key={index} x={AXIS_W - 6} y={y + 3.5} fontSize={9.5} fontWeight="600" fill={t.colors.textMuted} textAnchor="end">
                        {ratio === 0 ? '₹0' : formatCompact(niceMax * ratio)}
                      </SvgText>
                    );
                  })}
                  <Line x1={AXIS_W - 1} y1={padTop} x2={AXIS_W - 1} y2={padTop + plotH} stroke={t.colors.border} strokeWidth={1} />
                </Svg>

                <ScrollView
                  ref={scrollRef}
                  horizontal
                  scrollEnabled={scrollable}
                  showsHorizontalScrollIndicator={false}
                  style={styles.flex1}
                  // Open on the newest periods (right end), like a stock chart
                  onContentSizeChange={() => scrollable && scrollRef.current?.scrollToEnd({ animated: false })}
                >
                  <Svg width={plotW} height={CHART_HEIGHT}>
                    <Defs>
                      <LinearGradient id="trendBarGradient" x1="0" y1="0" x2="0" y2="1">
                        {t.gradients.hero.map((c, i) => (
                          <Stop key={i} offset={i / (t.gradients.hero.length - 1)} stopColor={c} />
                        ))}
                      </LinearGradient>
                    </Defs>

                    {/* Grid lines line up with the axis labels */}
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio, index) => {
                      const y = padTop + plotH - ratio * plotH;
                      return <Line key={index} x1={0} y1={y} x2={plotW} y2={y} stroke={t.colors.border} strokeWidth={1} />;
                    })}

                    {/* Spending bars */}
                    {buckets.map((b, i) => {
                      const x = i * slot + (slot - barW) / 2;
                      const y = yOf(b.spent);
                      const h = Math.max(padTop + plotH - y, b.spent > 0 ? 2 : 0);
                      const on = i === selectedIndex;
                      return (
                        <Rect key={b.key} x={x} y={padTop + plotH - h} width={barW} height={h} rx={Math.min(8, barW / 2)} fill={on ? 'url(#trendBarGradient)' : t.colors.accentSoft} />
                      );
                    })}

                    {/* Income line */}
                    <Polyline
                      points={linePoints.map(p => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke={t.colors.credit}
                      strokeWidth={2.4}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {linePoints.map((p, i) => (
                      <Circle key={i} cx={p.x} cy={p.y} r={i === selectedIndex ? 5 : 3.2} fill={t.colors.credit} stroke={t.colors.surface} strokeWidth={1.8} />
                    ))}

                    {/* Amounts above every period: spent (purple) over income (green). Zero is left blank. */}
                    {buckets.map((b, i) => {
                      const cx = i * slot + slot / 2;
                      const on = i === selectedIndex;
                      const top = Math.min(yOf(b.spent), yOf(b.income));
                      const lines: { text: string; color: string }[] = [];
                      if (b.income > 0) lines.push({ text: formatCompact(b.income), color: t.colors.credit });
                      if (b.spent > 0) lines.push({ text: formatCompact(b.spent), color: t.colors.accent });
                      return lines.map((ln, k) => (
                        <SvgText
                          key={`v-${b.key}-${k}`}
                          x={cx}
                          y={Math.max(top - 6 - (lines.length - 1 - k) * 11, 9 + k * 11)}
                          fontSize={on ? 10 : 9}
                          fontWeight={on ? 'bold' : '600'}
                          fill={ln.color}
                          textAnchor="middle"
                        >
                          {ln.text}
                        </SvgText>
                      ));
                    })}

                    {/* Period names along the bottom */}
                    {buckets.map((b, i) => (
                      <SvgText
                        key={`l-${b.key}`}
                        x={i * slot + slot / 2}
                        y={CHART_HEIGHT - 9}
                        fontSize={10}
                        fontWeight={i === selectedIndex ? 'bold' : '600'}
                        fill={i === selectedIndex ? t.colors.text : t.colors.textMuted}
                        textAnchor="middle"
                      >
                        {b.label}
                      </SvgText>
                    ))}

                    {/* Tap targets: one full-height column per period */}
                    {buckets.map((b, i) => (
                      <Rect
                        key={`t-${b.key}`}
                        x={i * slot}
                        y={0}
                        width={slot}
                        height={CHART_HEIGHT}
                        fill="transparent"
                        onPress={() => setPickedIndex(i)}
                      />
                    ))}
                  </Svg>
                </ScrollView>
              </View>
            )}
          </View>
          {hasData && (
            <Text style={styles.chartHint}>
              {scrollable ? 'Swipe the chart sideways for earlier periods · tap a bar to see it below' : 'Tap a bar to see that period below'}
            </Text>
          )}
        </Card>

        {/* DETAIL CARD: selected period + account filter */}
        <Card style={styles.detailCard}>
          <View style={styles.flex1}>
            <Text style={styles.detailKicker}>Selected period</Text>
            <Text style={styles.detailTitle} numberOfLines={1}>{selected.title}</Text>
          </View>
          <TouchableOpacity activeOpacity={0.8} style={styles.acctBtn} onPress={() => setActiveOverlay('accounts')}>
            <CreditCard size={14} color={t.colors.textMuted} />
            <Text style={styles.acctBtnText} numberOfLines={1}>{accountChipLabel}</Text>
            <ChevronDown size={14} color={t.colors.textMuted} />
          </TouchableOpacity>
        </Card>

        {/* PIE CARD: income vs spent for the selected period */}
        <Card style={styles.pieCard}>
          <Text style={styles.chartCardTitle}>Income vs Spent</Text>
          <View style={styles.pieRow}>
            <Svg width={PIE_SIZE} height={PIE_SIZE}>
              <G rotation={-90} origin={`${PIE_SIZE / 2}, ${PIE_SIZE / 2}`}>
                {pieTotal === 0 ? (
                  <Circle cx={PIE_SIZE / 2} cy={PIE_SIZE / 2} r={pieR} fill="none" stroke={t.colors.border} strokeWidth={24} />
                ) : (
                  <>
                    <Circle cx={PIE_SIZE / 2} cy={PIE_SIZE / 2} r={pieR} fill="none" stroke={t.colors.credit} strokeWidth={24} strokeDasharray={`${incomeLen} ${pieC - incomeLen}`} />
                    <Circle cx={PIE_SIZE / 2} cy={PIE_SIZE / 2} r={pieR} fill="none" stroke={t.colors.debit} strokeWidth={24} strokeDasharray={`${spentLen} ${pieC - spentLen}`} strokeDashoffset={-incomeLen} />
                  </>
                )}
              </G>
              <SvgText x={PIE_SIZE / 2} y={PIE_SIZE / 2 - 2} fontSize={10} fontWeight="600" fill={t.colors.textMuted} textAnchor="middle">
                {saved >= 0 ? 'Saved' : 'Over'}
              </SvgText>
              <SvgText x={PIE_SIZE / 2} y={PIE_SIZE / 2 + 14} fontSize={13} fontWeight="bold" fill={pieTotal === 0 ? t.colors.textMuted : saved >= 0 ? t.colors.credit : t.colors.debit} textAnchor="middle">
                {pieTotal === 0 ? '–' : formatCompact(Math.abs(saved))}
              </SvgText>
            </Svg>
            <View style={styles.pieLegend}>
              <View>
                <View style={styles.pieLegendHead}>
                  <View style={[styles.pieDot, { backgroundColor: t.colors.credit }]} />
                  <Text style={styles.pieLegendName}>Income</Text>
                  <Text style={styles.pieLegendPct}>{pct(selected.income)}%</Text>
                </View>
                <Text style={styles.pieLegendAmt}>{formatCurrency(selected.income, true)}</Text>
              </View>
              <View>
                <View style={styles.pieLegendHead}>
                  <View style={[styles.pieDot, { backgroundColor: t.colors.debit }]} />
                  <Text style={styles.pieLegendName}>Spent</Text>
                  <Text style={styles.pieLegendPct}>{pct(selected.spent)}%</Text>
                </View>
                <Text style={styles.pieLegendAmt}>{formatCurrency(selected.spent, true)}</Text>
              </View>
            </View>
          </View>
        </Card>

        {/* Open the same period + accounts in the Ledger */}
        <GradientButton
          title={`View ${selected.title} in Ledger`}
          icon={<List size={17} color="#FFFFFF" />}
          onPress={openInLedger}
          style={styles.ledgerBtn}
        />
      </ScrollView>

      {/* PERIOD MENU */}
      <Modal visible={activeOverlay === 'period'} transparent animationType="fade" onRequestClose={() => setActiveOverlay(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            {renderSheetHeader('Show trend by')}
            {TREND_PERIODS.map(p => (
              <TouchableOpacity key={p} style={styles.selectorRowItem} onPress={() => changePeriod(p)}>
                <View>
                  <Text style={[styles.selectorRowName, period === p && styles.selectorRowNameActive]}>{TREND_PERIOD_LABEL[p]}</Text>
                  <Text style={styles.periodHint}>{TREND_PERIOD_RANGE_HINT[p]}</Text>
                </View>
                {period === p && <Check size={18} color={t.colors.accent} />}
              </TouchableOpacity>
            ))}

            <View style={[styles.selectorRowItem, styles.customRow]}>
              <View style={styles.flex1}>
                <Text style={[styles.selectorRowName, period === 'custom' && styles.selectorRowNameActive]}>Custom range</Text>
                <Text style={styles.periodHint}>Pick the first and last month (up to {CUSTOM_MAX_MONTHS} months)</Text>
              </View>
              {period === 'custom' && <Check size={18} color={t.colors.accent} />}
            </View>
            <View style={styles.customPickers}>
              <TouchableOpacity activeOpacity={0.8} style={styles.monthBtn} onPress={() => setPickerTarget('from')}>
                <Text style={styles.monthBtnKicker}>From</Text>
                <View style={styles.monthBtnRow}>
                  <CalendarRange size={15} color={t.colors.accent} />
                  <Text style={styles.monthBtnText}>{formatMonthRange(customFrom, customFrom).split(' – ')[0]}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.8} style={styles.monthBtn} onPress={() => setPickerTarget('to')}>
                <Text style={styles.monthBtnKicker}>To</Text>
                <View style={styles.monthBtnRow}>
                  <CalendarRange size={15} color={t.colors.accent} />
                  <Text style={styles.monthBtnText}>{formatMonthRange(customTo, customTo).split(' – ')[0]}</Text>
                </View>
              </TouchableOpacity>
            </View>
            <GradientButton
              title={period === 'custom' ? 'Update range' : 'Use this range'}
              onPress={() => {
                setPeriod('custom');
                setPickedIndex(null);
                setActiveOverlay(null);
              }}
              style={styles.modalApplyBtn}
            />
          </View>
        </View>
      </Modal>

      {/* Month pickers for the custom range */}
      <MonthPickerModal
        visible={pickerTarget === 'from'}
        value={customFrom}
        title="First month"
        onSelect={m => pickCustomMonth('from', m)}
        onClose={() => setPickerTarget(null)}
      />
      <MonthPickerModal
        visible={pickerTarget === 'to'}
        value={customTo}
        title="Last month"
        onSelect={m => pickCustomMonth('to', m)}
        onClose={() => setPickerTarget(null)}
      />

      {/* MULTI-SELECT ACCOUNTS FILTER MODAL */}
      <Modal visible={activeOverlay === 'accounts'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            {renderSheetHeader('Select Accounts')}

            <TouchableOpacity
              style={styles.allSelectOption}
              onPress={() => setSelectedAccountIds([])}
            >
              <Text style={styles.allSelectLabel}>All Accounts Combined</Text>
              {selectedAccountIds.length === 0 && <Check size={18} color={t.colors.accent} />}
            </TouchableOpacity>

            <ScrollView style={styles.selectorList}>
              {accounts.map(acct => {
                const isChecked = selectedAccountIds.includes(acct.id);
                return (
                  <TouchableOpacity
                    key={acct.id}
                    style={styles.selectorRowItem}
                    onPress={() => handleToggleAccount(acct.id)}
                  >
                    <View style={styles.selectorRowLeft}>
                      <View style={[styles.selectorColorDot, { backgroundColor: acct.color }]} />
                      <Text style={[styles.selectorRowName, isChecked && styles.selectorRowNameActive]}>
                        {acct.name} (*{acct.number})
                      </Text>
                    </View>
                    {isChecked && <Check size={18} color={t.colors.accent} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <GradientButton title="Apply Filter" onPress={() => setActiveOverlay(null)} style={styles.modalApplyBtn} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (t: Theme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 24,
  },
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: t.colors.text,
  },
  periodBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 5,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: t.colors.accentSoft,
  },
  periodBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: t.colors.accent,
  },
  customRow: {
    borderBottomWidth: 0,
    paddingBottom: 4,
  },
  customPickers: {
    flexDirection: 'row',
    columnGap: 10,
    marginTop: 6,
  },
  monthBtn: {
    flex: 1,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
    borderRadius: t.radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  monthBtnKicker: {
    fontSize: 10.5,
    fontWeight: '700',
    color: t.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  monthBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
    marginTop: 4,
  },
  monthBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: t.colors.text,
  },
  periodHint: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  // Chips
  chipScroll: {
    marginTop: 16,
    marginHorizontal: -18,
  },
  chipScrollContent: {
    paddingHorizontal: 18,
  },
  // Merchant search bar
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
    marginTop: 12,
  },
  merchantInput: {
    flex: 1,
    fontSize: 14,
    color: t.colors.text,
    padding: 0,
    marginLeft: 10,
    fontWeight: '500',
  },
  clearSearchBtn: {
    padding: 4,
  },
  // Chart card
  chartCard: {
    marginTop: 14,
  },
  chartCardTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: t.colors.textMuted,
  },
  chartCardTotal: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.8,
    color: t.colors.text,
    marginTop: 2,
  },
  chartCardSubtitle: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 2,
    fontWeight: '500',
  },
  chartRow: {
    flexDirection: 'row',
    width: '100%',
  },
  svgWrapper: {
    marginTop: 16,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartEmpty: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartEmptyText: {
    fontSize: 12.5,
    color: t.colors.textMuted,
    marginTop: 8,
    fontWeight: '500',
  },
  flex1: {
    flex: 1,
  },
  chartTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  legend: {
    rowGap: 6,
    paddingLeft: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
  },
  legendSwatch: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },
  legendLine: {
    width: 14,
    height: 3,
    borderRadius: 2,
  },
  legendText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: t.colors.textMuted,
  },
  chartHint: {
    fontSize: 11,
    color: t.colors.textFaint,
    textAlign: 'center',
    marginTop: 4,
  },
  // Detail card
  detailCard: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
  },
  detailKicker: {
    fontSize: 11,
    fontWeight: '600',
    color: t.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  detailTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: t.colors.text,
    marginTop: 2,
  },
  acctBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
    maxWidth: 190,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  acctBtnText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.text,
  },
  // Pie card
  pieCard: {
    marginTop: 12,
  },
  pieRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 18,
    marginTop: 8,
  },
  pieLegend: {
    flex: 1,
    rowGap: 16,
  },
  pieLegendHead: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 7,
  },
  pieDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  pieLegendName: {
    fontSize: 13,
    fontWeight: '700',
    color: t.colors.text,
  },
  pieLegendPct: {
    fontSize: 12.5,
    fontWeight: '600',
    color: t.colors.textMuted,
  },
  pieLegendAmt: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: t.colors.text,
    marginTop: 2,
  },
  ledgerBtn: {
    marginTop: 16,
  },
  // Bottom sheet modals
  modalBg: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: t.colors.overlay,
  },
  modalContent: {
    backgroundColor: t.colors.surface,
    borderTopLeftRadius: t.radius.xxl,
    borderTopRightRadius: t.radius.xxl,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '80%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 99,
    backgroundColor: t.colors.border,
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: t.colors.text,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allSelectOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderColor: t.colors.border,
    marginBottom: 4,
  },
  allSelectLabel: {
    fontSize: 14.5,
    fontWeight: '700',
    color: t.colors.text,
  },
  selectorList: {
    maxHeight: 300,
  },
  selectorRowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  selectorRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10,
  },
  selectorColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 12,
  },
  allCategoriesTile: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: t.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  selectorRowName: {
    fontSize: 14.5,
    fontWeight: '500',
    color: t.colors.text,
  },
  selectorRowNameWithIcon: {
    marginLeft: 12,
  },
  selectorRowNameActive: {
    color: t.colors.accent,
    fontWeight: '700',
  },
  modalApplyBtn: {
    marginTop: 18,
  },
});
