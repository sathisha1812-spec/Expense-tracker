import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CircleCheckBig,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  X,
} from 'lucide-react-native';
import { useInvestments } from '../../context/InvestmentContext';
import { InvestmentTxn } from '../../types';
import { confirmAsync } from '../../utils/confirm';
import { GOLD_DISCLAIMER, isAutoGold } from '../../utils/goldService';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import GradientView from '../../theme/GradientView';
import { Card, Chip, GradientButton, IconButton } from '../../theme/components';
import { COMPOUNDING_LABEL, holdingSeries, INVESTMENT_TYPE_LABEL, sampleDates } from '../../utils/investMath';
import {
  compact,
  fmtDay,
  fmtFull,
  fmtMonth,
  fmtSmart,
  inr,
  isPos,
  parseNum,
  pct,
  pctPlain,
  price as fmtPrice,
  qty,
  signedInr,
  timeAgo,
} from '../../utils/format';
import { gainColor, INVESTMENT_TYPE_ICON, typeColor, ValueChart } from './investUi';
import RecordInvestTxnSheet, { TXN_KIND_LABEL } from './RecordInvestTxnSheet';

interface Props {
  investmentId: string;
  onBack: () => void;
  onNavigate: (screen: string, params?: any) => void;
}

type Range = '1M' | '6M' | '1Y' | 'ALL';
const RANGE_DAYS: Record<Range, number> = { '1M': 31, '6M': 183, '1Y': 366, ALL: Infinity };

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

export function txnTitle(tx: InvestmentTxn) {
  if (tx.source === 'opening') return tx.kind === 'contribution' ? 'Opening balance' : 'Opening holding';
  return TXN_KIND_LABEL[tx.kind];
}

export function txnIsOut(tx: InvestmentTxn) {
  return tx.kind === 'sell' || tx.kind === 'withdrawal' || tx.kind === 'dividend';
}

export default function InvestmentDetailsScreen({ investmentId, onBack, onNavigate }: Props) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const {
    getInvestment,
    txnsFor,
    txns,
    updateInvestment,
    deleteInvestment,
    refreshNavs,
    refreshing,
    loadHistory,
    lastNavRefresh,
    refreshStocks,
    refreshingStocks,
    lastStockRefresh,
    refreshGold,
    refreshingGold,
  } = useInvestments();
  const inv = getInvestment(investmentId);
  const [range, setRange] = useState<Range>('1Y');
  const [sheet, setSheet] = useState(false);
  const [priceSheet, setPriceSheet] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  // MF: pull NAV history once per day for the chart
  useEffect(() => {
    if (!inv) return;
    const fund = inv.type === 'mf' && !!inv.schemeCode;
    const stock = inv.type === 'stock' && inv.autoPrice !== false && !!(inv.symbol || inv.bseCode);
    if (!fund && !stock) return;
    let alive = true;
    setHistoryLoading(true);
    loadHistory(inv.id).finally(() => alive && setHistoryLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [investmentId]);

  const mine = useMemo(() => (inv ? txnsFor(inv.id) : []), [inv, txnsFor]);

  const series = useMemo(() => {
    if (!inv) return [];
    const now = new Date();
    const firstTx = mine.length ? new Date(mine[mine.length - 1].date) : null;
    const start = inv.type === 'fd' && inv.startDate ? new Date(inv.startDate) : firstTx;
    if (!start) return [];
    const end = inv.closedAt ? new Date(inv.closedAt) : now;
    const days = RANGE_DAYS[range];
    const from = Number.isFinite(days) ? new Date(Math.max(start.getTime(), end.getTime() - days * 86_400_000)) : start;
    if (end.getTime() - from.getTime() < 2 * 86_400_000) return [];
    return holdingSeries(inv, txns, sampleDates(from, end, 60));
  }, [inv, txns, mine, range]);

  if (!inv) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, styles.missingPad]}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Investment</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Card style={[styles.emptyCard, styles.missingPad]}>
          <Text style={styles.emptyText}>This investment no longer exists.</Text>
        </Card>
      </View>
    );
  }

  const s = inv.stats;
  const color = typeColor(t, inv.type);
  const Icon = INVESTMENT_TYPE_ICON[inv.type];
  const closed = !!inv.closedAt;
  const unitWord = inv.type === 'gold' ? 'g' : inv.type === 'stock' ? 'shares' : 'units';
  const recent = mine.slice(0, 4);
  const canAddTxn = inv.type !== 'fd' && !closed;
  const priced = inv.type === 'mf' || inv.type === 'stock' || inv.type === 'gold';

  const handleStockRefresh = async () => {
    const r = await refreshStocks(true);
    if (r.error) Alert.alert('Price refresh failed', r.error);
    else loadHistory(inv.id, true).catch(() => {});
  };

  const autoGold = isAutoGold(inv);
  const handleGoldRefresh = async () => {
    const r = await refreshGold(true);
    if (r.error) Alert.alert('Gold rate refresh failed', r.error);
  };

  const handleRefresh = async () => {
    const r = await refreshNavs(true);
    if (r.error) Alert.alert('NAV refresh failed', r.error);
    else loadHistory(inv.id, true).catch(() => {});
  };

  const toggleClosed = async () => {
    if (!closed) {
      const msg =
        inv.type === 'fd'
          ? (s.daysToMaturity ?? 0) > 0
            ? 'Close this FD before maturity? Its value is counted up to today and it moves to Closed.'
            : 'Mark this FD as matured and paid out? It moves to Closed.'
          : 'Mark this holding as fully redeemed / sold? It moves to Closed and stops SIP reminders.';
      if (!(await confirmAsync(inv.type === 'fd' ? 'Close FD?' : 'Mark as redeemed?', msg, 'Confirm'))) return;
      await updateInvestment(inv.id, {
        closedAt: new Date().toISOString(),
        sip: inv.sip ? { ...inv.sip, active: false } : undefined,
      });
    } else {
      await updateInvestment(inv.id, { closedAt: undefined });
    }
  };

  const handleDelete = async () => {
    const ok = await confirmAsync(
      'Delete investment?',
      `Delete "${inv.name}" and all its transactions? Ledger entries are kept. This can't be undone.`,
      'Delete',
      'Cancel',
      true
    );
    if (!ok) return;
    await deleteInvestment(inv.id);
    onBack();
  };

  // ───── Hero facts ─────
  const heroPills: string[] = [INVESTMENT_TYPE_LABEL[inv.type]];
  if (inv.fundHouse) heroPills[0] = inv.fundHouse;
  if (inv.type === 'stock' && inv.symbol) heroPills.push(`${inv.exchange ?? 'NSE'}: ${inv.symbol}`);
  if (inv.type === 'gold' && inv.purity) heroPills.push(inv.purity);
  if ((inv.type === 'fd' || inv.type === 'epf') && inv.annualRate !== undefined) heroPills.push(`${inv.annualRate}% p.a.`);
  if (inv.type === 'fd' && inv.bank) heroPills[0] = inv.bank;

  // ───── Stat tiles ─────
  const tiles: { k: string; v: string; tone?: 'credit' | 'debit' }[] = [];
  tiles.push({ k: 'Invested', v: inr(s.invested) });
  tiles.push({ k: s.gain >= 0 ? 'Gain' : 'Loss', v: `${signedInr(s.gain)}`, tone: s.gain > 0.5 ? 'credit' : s.gain < -0.5 ? 'debit' : undefined });
  if (priced) {
    tiles.push({ k: inv.type === 'gold' ? 'Weight' : inv.type === 'stock' ? 'Shares' : 'Units', v: `${qty(s.units, inv.type === 'stock' ? 0 : 3)}${inv.type === 'gold' ? ' g' : ''}` });
    tiles.push({ k: inv.type === 'mf' ? 'Avg NAV' : inv.type === 'gold' ? 'Avg cost / g' : 'Avg price', v: s.avgCost ? fmtPrice(s.avgCost) : '—' });
  }
  if (inv.type === 'epf') {
    tiles.push({ k: 'Accrued (this FY)', v: inr(s.accruedInterest ?? 0) });
    tiles.push({ k: 'Monthly', v: inv.monthlyContribution ? inr(inv.monthlyContribution) : '—' });
  }
  if (inv.type === 'fd') {
    tiles.push({ k: 'Maturity value', v: inr(s.maturityValue ?? 0) });
    tiles.push({ k: 'Compounding', v: COMPOUNDING_LABEL[inv.compounding ?? 'quarterly'] });
  }
  tiles.push({ k: 'XIRR', v: s.xirr !== null && Number.isFinite(s.xirr) ? pctPlain(s.xirr) : '—' });
  tiles.push({ k: 'Since', v: s.since ? fmtMonth(s.since) : '—' });
  if (s.realised) tiles.push({ k: 'Booked profit', v: signedInr(s.realised), tone: s.realised >= 0 ? 'credit' : 'debit' });
  if (s.dividends) tiles.push({ k: 'Dividends', v: inr(s.dividends) });

  const priceLine = (() => {
    if (!priced || !inv.price) return null;
    const label = inv.type === 'mf' ? 'NAV' : inv.type === 'gold' ? 'Rate' : 'Price';
    const when = inv.priceDate ? fmtSmart(new Date(inv.priceDate)) : '';
    const src =
      inv.priceSource === 'amfi'
        ? 'AMFI'
        : inv.priceSource === 'nse'
          ? 'NSE close'
          : inv.priceSource === 'bse'
            ? 'BSE close'
            : inv.priceSource === 'gold-approx'
              ? 'approx.'
              : inv.priceSource === 'yahoo'
              ? 'Yahoo close'
              : 'manual';
    return `${label} ${fmtPrice(inv.price)}${inv.type === 'gold' ? '/g' : ''} · ${when} · ${src}`;
  })();

  // FD progress
  const fdProgress =
    inv.type === 'fd' && inv.startDate && inv.maturityDate
      ? Math.max(
          0,
          Math.min(
            1,
            (Date.now() - new Date(inv.startDate).getTime()) /
              Math.max(1, new Date(inv.maturityDate).getTime() - new Date(inv.startDate).getTime())
          )
        )
      : 0;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle} numberOfLines={1}>{inv.name}</Text>
          <IconButton onPress={() => onNavigate('AddInvestment', { id: inv.id })}>
            <Pencil size={17} color={t.colors.text} />
          </IconButton>
        </View>

        {/* Hero */}
        <View style={[styles.heroWrap, { shadowColor: color }]}>
          <GradientView colors={[darken(color, 0.2), darken(color, 0.5)]} style={styles.hero}>
            <View pointerEvents="none" style={styles.circle1} />
            <View pointerEvents="none" style={styles.circle2} />
            <View style={styles.pillRow}>
              <View style={[styles.glassPill, styles.pillShrink]}>
                <Icon size={13} color="#FFFFFF" />
                <Text style={styles.glassPillText} numberOfLines={1}>{heroPills[0]}</Text>
              </View>
              {heroPills[1] ? (
                <View style={styles.glassPill}>
                  <Text style={styles.glassPillTextBare}>{heroPills[1]}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.heroLabel}>{closed ? 'Closed' : 'Current value'}</Text>
            <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
              {closed ? (s.realised ? signedInr(s.realised) : '—') : inr(s.current)}
            </Text>
            {!closed ? (
              <View style={styles.heroGainPill}>
                <Text style={styles.heroGainText}>{`${signedInr(s.gain)} · ${pct(s.gainPct)}`}</Text>
              </View>
            ) : (
              <Text style={styles.heroSub}>{`Closed ${fmtFull(new Date(inv.closedAt!))}${s.realised ? ' · booked profit' : ''}`}</Text>
            )}
            {priceLine ? <Text style={styles.heroSub}>{priceLine}</Text> : null}
          </GradientView>
        </View>

        {/* Price actions */}
        {priced && !closed ? (
          <View style={styles.priceRow}>
            {inv.type === 'mf' ? (
              <TouchableOpacity activeOpacity={0.8} style={styles.pricePill} onPress={handleRefresh} disabled={refreshing}>
                {refreshing ? <ActivityIndicator size="small" color={t.colors.accent} /> : <RefreshCw size={14} color={t.colors.accent} />}
                <Text style={styles.pricePillText}>
                  {refreshing ? 'Updating…' : `Refresh NAV${lastNavRefresh ? ` · ${timeAgo(lastNavRefresh)}` : ''}`}
                </Text>
              </TouchableOpacity>
            ) : autoGold ? (
              <>
                <TouchableOpacity activeOpacity={0.8} style={styles.pricePill} onPress={handleGoldRefresh} disabled={refreshingGold}>
                  {refreshingGold ? <ActivityIndicator size="small" color={t.colors.accent} /> : <RefreshCw size={14} color={t.colors.accent} />}
                  <Text style={styles.pricePillText}>{refreshingGold ? 'Updating…' : 'Refresh 22K rate (approx.)'}</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.8} style={[styles.pricePill, styles.pricePillGap]} onPress={() => setPriceSheet(true)}>
                  <Tag size={14} color={t.colors.accent} />
                  <Text style={styles.pricePillText}>Edit</Text>
                </TouchableOpacity>
              </>
            ) : inv.type === 'stock' && inv.autoPrice !== false && (inv.symbol || inv.bseCode) ? (
              <>
                <TouchableOpacity activeOpacity={0.8} style={styles.pricePill} onPress={handleStockRefresh} disabled={refreshingStocks}>
                  {refreshingStocks ? <ActivityIndicator size="small" color={t.colors.accent} /> : <RefreshCw size={14} color={t.colors.accent} />}
                  <Text style={styles.pricePillText}>
                    {refreshingStocks ? 'Updating…' : `Refresh price${lastStockRefresh ? ` · ${timeAgo(lastStockRefresh)}` : ''}`}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.8} style={[styles.pricePill, styles.pricePillGap]} onPress={() => setPriceSheet(true)}>
                  <Tag size={14} color={t.colors.accent} />
                  <Text style={styles.pricePillText}>Edit</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity activeOpacity={0.8} style={styles.pricePill} onPress={() => setPriceSheet(true)}>
                <Tag size={14} color={t.colors.accent} />
                <Text style={styles.pricePillText}>{inv.type === 'gold' ? 'Update gold rate' : 'Update price'}</Text>
              </TouchableOpacity>
            )}
            {s.priceStale ? <Text style={styles.staleText}>Price is old</Text> : null}
          </View>
        ) : null}

        {autoGold ? <Text style={styles.chartNote}>⚠️ {GOLD_DISCLAIMER}</Text> : null}

        {/* Chart */}
        {series.length > 1 ? (
          <Card style={styles.chartCard}>
            <View style={styles.chartHead}>
              <Text style={styles.cardTitle}>Value over time</Text>
              {historyLoading ? <ActivityIndicator size="small" color={t.colors.textMuted} /> : null}
            </View>
            <ValueChart points={series} color={color} />
            <View style={styles.rangeRow}>
              {(Object.keys(RANGE_DAYS) as Range[]).map(r => (
                <Chip key={r} label={r} active={range === r} onPress={() => setRange(r)} style={styles.rangeChip} />
              ))}
            </View>
            {(inv.type === 'gold' || (inv.type === 'stock' && inv.autoPrice === false)) && (inv.priceHistory?.length ?? 0) < 3 ? (
              <Text style={styles.chartNote}>The line fills in as you update the price over time.</Text>
            ) : null}
          </Card>
        ) : null}

        {/* FD maturity */}
        {inv.type === 'fd' && !closed && inv.maturityDate ? (
          <Card style={styles.infoCard}>
            <View style={styles.rowCenter}>
              <View style={[styles.infoTile, { backgroundColor: t.colors.accentSoft }]}>
                <CalendarClock size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.infoTitle}>
                  {(s.daysToMaturity ?? 0) > 0 ? `Matures in ${s.daysToMaturity} days` : 'Matured'}
                </Text>
                <Text style={styles.infoSub}>{`${fmtFull(new Date(inv.maturityDate))} · ${inr(s.maturityValue ?? 0)}`}</Text>
              </View>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(fdProgress * 100)}%`, backgroundColor: color }]} />
            </View>
            <View style={[styles.between, styles.trackLabels]}>
              <Text style={styles.trackText}>{inv.startDate ? fmtFull(new Date(inv.startDate)) : ''}</Text>
              <Text style={styles.trackText}>{`${Math.round(fdProgress * 100)}% of term`}</Text>
            </View>
          </Card>
        ) : null}

        {/* SIP */}
        {inv.sip?.active && inv.nextSip ? (
          <Card style={styles.infoCard}>
            <View style={styles.rowCenter}>
              <View style={[styles.infoTile, { backgroundColor: t.colors.accentSoft }]}>
                <CalendarClock size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.infoTitle}>{`SIP ${inr(inv.sip.amount)} · every ${inv.sip.day}${ordinal(inv.sip.day)}`}</Text>
                <Text style={styles.infoSub}>
                  {`Next ${fmtDay(inv.nextSip)}${inv.sip.autoTrackSms ? ' · auto-tracked from SMS' : ''}`}
                </Text>
              </View>
              <TouchableOpacity activeOpacity={0.8} style={styles.markPill} onPress={() => setSheet(true)}>
                <Check size={13} color={t.colors.accent} />
                <Text style={styles.markPillText}>Record</Text>
              </TouchableOpacity>
            </View>
          </Card>
        ) : null}

        {/* Stats */}
        <Text style={styles.sectionHeading}>Summary</Text>
        <Card>
          <View style={styles.grid}>
            {tiles.map(item => (
              <View key={item.k} style={styles.kvCell}>
                <View style={styles.kv}>
                  <Text style={styles.kvKey} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{item.k}</Text>
                  <Text
                    style={[styles.kvValue, item.tone === 'credit' && styles.creditText, item.tone === 'debit' && styles.debitText]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {item.v}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          {inv.notes ? <Text style={styles.notes}>{inv.notes}</Text> : null}
        </Card>

        {/* Transactions */}
        {inv.type !== 'fd' ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={[styles.sectionHeading, styles.sectionHeadingInline]}>Transactions</Text>
              <View style={styles.rowCenter}>
                {mine.length > recent.length ? (
                  <TouchableOpacity
                    onPress={() => onNavigate('InvestmentTxns', { id: inv.id })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.link}>{`See all (${mine.length})`}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
            {recent.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyText}>No transactions yet.</Text>
              </Card>
            ) : (
              <Card style={styles.listCard}>
                {recent.map((tx, i) => (
                  <TxnRow key={tx.id} tx={tx} unitWord={unitWord} first={i === 0} />
                ))}
              </Card>
            )}
          </>
        ) : null}

        {/* Actions */}
        <View style={styles.actions}>
          {canAddTxn ? (
            <GradientButton title="Add transaction" icon={<Plus size={18} color="#FFFFFF" />} onPress={() => setSheet(true)} style={styles.addBtn} />
          ) : null}
          <TouchableOpacity activeOpacity={0.8} style={styles.actionBtn} onPress={toggleClosed}>
            {closed ? <LockOpen size={17} color={t.colors.text} /> : inv.type === 'fd' ? <CircleCheckBig size={17} color={t.colors.text} /> : <Lock size={17} color={t.colors.text} />}
            <Text style={styles.actionText}>{closed ? 'Reopen' : inv.type === 'fd' ? 'Close / mark matured' : 'Mark as redeemed'}</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} style={[styles.actionBtn, styles.deleteBtn]} onPress={handleDelete}>
            <Trash2 size={17} color={t.colors.debit} />
            <Text style={[styles.actionText, styles.debitText]}>Delete investment</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <RecordInvestTxnSheet visible={sheet} investmentId={inv.id} onClose={() => setSheet(false)} />
      <PriceSheet
        visible={priceSheet}
        title={inv.type === 'gold' ? `Today's ${inv.purity ?? ''} gold rate per gram`.replace('  ', ' ') : 'Current share price'}
        initial={inv.price}
        onClose={() => setPriceSheet(false)}
        onSave={async p => {
          await updateInvestment(inv.id, { price: p, priceDate: new Date().toISOString(), priceSource: 'manual' });
          setPriceSheet(false);
        }}
      />
    </View>
  );
}

const ordinal = (n: number) => (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

/** One transaction line (shared with the full list screen). */
export function TxnRow({ tx, unitWord, first, onDelete }: { tx: InvestmentTxn; unitWord: string; first?: boolean; onDelete?: () => void }) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const out = txnIsOut(tx);
  const parts = [fmtSmart(new Date(tx.date))];
  if (tx.units) parts.push(`${qty(tx.units)} ${unitWord}${tx.price ? ` @ ${fmtPrice(tx.price)}` : ''}${tx.estimated ? ' (est.)' : ''}`);
  if (tx.note) parts.push(tx.note);
  const tag = tx.source === 'sms' ? 'auto · SMS' : tx.source === 'auto' ? 'auto' : tx.source === 'opening' ? 'opening' : 'manual';
  return (
    <View style={[styles.txRow, !first && styles.txBorder]}>
      <View style={[styles.txDot, { backgroundColor: out ? t.colors.warning : t.colors.credit }]} />
      <View style={styles.flex1}>
        <Text style={styles.txName} numberOfLines={1}>{txnTitle(tx)}</Text>
        <Text style={styles.txMeta} numberOfLines={2}>{parts.join(' · ')}</Text>
      </View>
      <View style={styles.txRight}>
        <Text style={styles.txAmount}>{`${out ? '+' : ''}${inr(tx.amount)}`}</Text>
        <Text style={styles.txTag}>{tag}</Text>
      </View>
      {onDelete ? (
        <TouchableOpacity onPress={onDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.txTrash} accessibilityLabel="Delete transaction">
          <Trash2 size={14} color={t.colors.textFaint} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function PriceSheet({
  visible,
  title,
  initial,
  onClose,
  onSave,
}: {
  visible: boolean;
  title: string;
  initial?: number;
  onClose: () => void;
  onSave: (p: number) => Promise<void>;
}) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const [text, setText] = useState('');
  useEffect(() => {
    if (visible) setText(initial ? String(initial) : '');
  }, [visible, initial]);
  const save = async () => {
    const p = parseNum(text);
    if (!isPos(p)) return Alert.alert('Invalid price', 'Enter a price greater than zero.');
    await onSave(p);
  };
  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.modalBg}>
          <TouchableOpacity style={styles.flex1} activeOpacity={1} onPress={onClose} />
          <View style={styles.sheet}>
            <View style={styles.modalHeader}>
              <Text style={[styles.flex1, styles.modalTitle]}>{title}</Text>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>
            <View style={styles.inputContainer}>
              <Text style={styles.inputPrefix}>₹</Text>
              <TextInput
                value={text}
                onChangeText={setText}
                keyboardType="decimal-pad"
                autoFocus
                style={styles.formInput}
                placeholderTextColor={t.colors.placeholder}
                placeholder="0"
              />
            </View>
            <GradientButton title="Save price" icon={<Check size={18} color="#FFFFFF" />} onPress={save} style={styles.addBtn} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    missingPad: { marginHorizontal: 18, marginTop: 8 },
    flex1: { flex: 1, minWidth: 0 },
    rowCenter: { flexDirection: 'row', alignItems: 'center' },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    headerTitle: { flex: 1, textAlign: 'center', marginHorizontal: 10, fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },

    heroWrap: {
      borderRadius: t.radius.xxl,
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: t.dark ? 0.5 : 0.3,
      shadowRadius: 20,
      elevation: 8,
    },
    hero: { borderRadius: t.radius.xxl, padding: 20 },
    circle1: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,255,255,0.10)', right: -70, top: -90 },
    circle2: { position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.07)', right: 40, bottom: -80 },
    pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    glassPill: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 11, borderRadius: t.radius.pill, backgroundColor: t.colors.heroGlass },
    pillShrink: { flexShrink: 1, marginRight: 8 },
    glassPillText: { marginLeft: 6, fontSize: 12, fontWeight: '600', color: t.colors.heroText, flexShrink: 1 },
    glassPillTextBare: { fontSize: 12, fontWeight: '600', color: t.colors.heroText },
    heroLabel: { fontSize: 12.5, color: t.colors.heroMuted, fontWeight: '600' },
    heroAmount: { fontSize: 30, fontWeight: '700', color: t.colors.heroText, marginTop: 2, letterSpacing: -0.5 },
    heroGainPill: { alignSelf: 'flex-start', marginTop: 6, paddingVertical: 4, paddingHorizontal: 10, borderRadius: t.radius.pill, backgroundColor: 'rgba(0,0,0,0.18)' },
    heroGainText: { fontSize: 13, fontWeight: '700', color: t.colors.heroText },
    heroSub: { fontSize: 12, color: t.colors.heroMuted, marginTop: 8 },

    priceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
    pricePill: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: t.radius.pill, backgroundColor: t.colors.accentSoft },
    pricePillGap: { marginLeft: 8 },
    pricePillText: { marginLeft: 6, fontSize: 12.5, fontWeight: '700', color: t.colors.accent },
    staleText: { marginLeft: 10, fontSize: 12, fontWeight: '700', color: t.colors.warning },

    chartCard: { marginTop: 14, paddingBottom: 12 },
    chartHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
    cardTitle: { fontSize: 15, fontWeight: '700', color: t.colors.text },
    rangeRow: { flexDirection: 'row', marginTop: 10 },
    rangeChip: { paddingVertical: 6, paddingHorizontal: 12 },
    chartNote: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 8 },

    infoCard: { marginTop: 14, paddingVertical: 14 },
    infoTile: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    infoTitle: { fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    infoSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 2 },
    track: { height: 8, borderRadius: 4, backgroundColor: t.colors.bg2, overflow: 'hidden', marginTop: 12 },
    fill: { height: '100%', borderRadius: 4 },
    trackLabels: { marginTop: 6 },
    trackText: { fontSize: 11, color: t.colors.textMuted, fontWeight: '600' },
    markPill: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 11, borderRadius: t.radius.pill, backgroundColor: t.colors.accentSoft, marginLeft: 8 },
    markPillText: { marginLeft: 4, fontSize: 12, fontWeight: '700', color: t.colors.accent },

    sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
    sectionHeading: { fontSize: 17, fontWeight: '700', color: t.colors.text, marginTop: 22, marginBottom: 10 },
    sectionHeadingInline: { marginTop: 0, marginBottom: 0 },
    link: { fontSize: 13, fontWeight: '700', color: t.colors.link },

    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, marginVertical: -5 },
    kvCell: { width: '50%', padding: 5 },
    kv: { backgroundColor: t.colors.surface2, borderRadius: t.radius.md, paddingVertical: 11, paddingHorizontal: 12 },
    kvKey: { fontSize: 11, color: t.colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
    kvValue: { fontSize: 14.5, fontWeight: '700', color: t.colors.text, marginTop: 3 },
    notes: { fontSize: 12.5, color: t.colors.textMuted, marginTop: 12, lineHeight: 18 },

    listCard: { paddingVertical: 2, paddingHorizontal: 14 },
    txRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    txBorder: { borderTopWidth: 1, borderTopColor: t.colors.border },
    txDot: { width: 8, height: 8, borderRadius: 4, marginRight: 12 },
    txName: { fontSize: 14, fontWeight: '600', color: t.colors.text },
    txMeta: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    txRight: { alignItems: 'flex-end', marginLeft: 8 },
    txAmount: { fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    txTag: { fontSize: 10.5, color: t.colors.textFaint, marginTop: 2, fontWeight: '500' },
    txTrash: { marginLeft: 10, padding: 2 },

    emptyCard: { alignItems: 'center', paddingVertical: 22 },
    emptyText: { fontSize: 13, color: t.colors.textMuted, textAlign: 'center' },

    actions: { marginTop: 22 },
    addBtn: { marginBottom: 10, marginTop: 4 },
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

    modalBg: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
    sheet: { backgroundColor: t.colors.surface, borderTopLeftRadius: t.radius.xxl, borderTopRightRadius: t.radius.xxl, paddingHorizontal: 18, paddingBottom: 24, paddingTop: 8 },
    modalHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
    modalTitle: { fontSize: 16, fontWeight: '700', color: t.colors.text },
    closeBtn: { width: 34, height: 34, borderRadius: 11, backgroundColor: t.colors.surface2, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
    inputContainer: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: t.colors.border, borderRadius: t.radius.md, height: 48, paddingHorizontal: 14, backgroundColor: t.colors.surface2, marginBottom: 14 },
    inputPrefix: { fontSize: 15, fontWeight: '700', color: t.colors.textMuted, marginRight: 6 },
    formInput: { flex: 1, fontSize: 15, color: t.colors.text, padding: 0, fontWeight: '600' },
  });
