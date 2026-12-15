import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView
} from 'react-native';
import { useExpenses, isCounted } from '../context/ExpenseContext';
import ExportButton from './ExportButton';
import { cardNumberInfo } from '../utils/accounts';
import { confirmAsync } from '../utils/confirm';
import { Transaction } from '../types';
import {
  Search,
  Plus,
  Trash2,
  X,
  CreditCard,
  ChevronDown,
  Calendar,
  SlidersHorizontal,
  Check,
  TrendingUp,
  PieChart,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight
} from 'lucide-react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme, glowShadow } from '../theme/palette';
import GradientView from '../theme/GradientView';
import { getCategoryColor, withAlpha } from '../theme/categories';
import { CategoryIcon, Card, Chip, GradientButton } from '../theme/components';
import MonthPickerModal, { formatMonthYear, isSameMonth, startOfMonth } from '../theme/MonthPickerModal';

export type LedgerPeriod = 'month' | 'last3m' | 'last6m' | 'all' | 'custom';

/** All Ledger filters. Kept by App while visiting a transaction; reset when the Ledger tab is tapped. */
export interface LedgerFilters {
  period: LedgerPeriod;
  /** First day of the month shown when period === 'month' (ISO) */
  month: string;
  startDate: string;
  endDate: string;
  accountIds: string[];
  category: string;
  type: 'All' | 'debit' | 'credit';
}

export const defaultLedgerFilters = (month?: Date): LedgerFilters => ({
  period: 'month',
  month: startOfMonth(month ?? new Date()).toISOString(),
  startDate: '',
  endDate: '',
  accountIds: [],
  category: 'All',
  type: 'All',
});

interface TransactionsScreenProps {
  onNavigate?: (screen: string, params?: any) => void;
  initialFilters?: LedgerFilters | null;
  onFiltersChange?: (filters: LedgerFilters) => void;
}

interface DaySection {
  key: string;
  title: string;
  net: number;
  data: Transaction[];
}

const formatINR = (n: number) =>
  Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const dayTitle = (d: Date) => {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return 'Today';
  if (dayKey(d) === dayKey(yesterday)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' as const } : {})
  });
};

/** Group an already-ordered list into day sections (keeps the incoming order). */
const groupByDay = (list: Transaction[]): DaySection[] => {
  const map = new Map<string, DaySection>();
  for (const tx of list) {
    const d = new Date(tx.date);
    const k = dayKey(d);
    let section = map.get(k);
    if (!section) {
      section = { key: k, title: dayTitle(d), net: 0, data: [] };
      map.set(k, section);
    }
    section.data.push(tx);
    if (isCounted(tx)) section.net += tx.type === 'credit' ? tx.amount : -tx.amount;
  }
  return Array.from(map.values());
};

export default function TransactionsScreen({ onNavigate, initialFilters, onFiltersChange }: TransactionsScreenProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { 
    transactions, 
    accounts, 
    categories,
    incomeCategories,
    categoriesFor,
    addTransaction,
    deleteTransaction,
    changeTransactionCategory,
    countSameMerchant,
    setTransactionExcluded
  } = useExpenses();

  // Search & Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  
  // Applied filters (default: current month, everything else "All")
  const [filters, setFiltersState] = useState<LedgerFilters>(() => initialFilters ?? defaultLedgerFilters());
  const setFilters = (next: LedgerFilters) => {
    setFiltersState(next);
    onFiltersChange?.(next);
  };
  const { period, startDate, endDate } = filters;
  const selectedAccountIds = filters.accountIds;
  // A category deleted in Settings while it was the active filter no longer exists: treat it as "All"
  const selectedCategory =
    filters.category !== 'All' && !categories.includes(filters.category) && !incomeCategories.includes(filters.category)
      ? 'All'
      : filters.category;
  const selectedType = filters.type;
  const viewMonth = new Date(filters.month);

  // Filter sheet edits a draft; "Apply filters" commits it
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [draft, setDraft] = useState<LedgerFilters>(filters);
  const [monthPickerVisible, setMonthPickerVisible] = useState(false);
  const [monthPickerTarget, setMonthPickerTarget] = useState<'applied' | 'draft'>('applied');

  const openFilterSheet = () => {
    setDraft(filters);
    setFilterSheetVisible(true);
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + delta, 1);
    if (d > startOfMonth(new Date())) return;
    setFilters({ ...filters, period: 'month', month: d.toISOString() });
  };

  // Add Manual Transaction Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState('Food');
  const [type, setType] = useState<'debit' | 'credit'>('debit');
  const [accountId, setAccountId] = useState<string>(''); // Linked account

  // Reclassify Modal State
  const [reclassifyModalVisible, setReclassifyModalVisible] = useState(false);
  const [activeTxId, setActiveTxId] = useState<string | null>(null);

  // Filtered transactions (Combines all filters dynamically)
  const filteredTransactions = transactions.filter(tx => {
    // 1. Search Query
    const matchesSearch = tx.merchant.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (tx.smsBody && tx.smsBody.toLowerCase().includes(searchQuery.toLowerCase()));
    
    // 2. Category Filter
    const matchesCategory = selectedCategory === 'All' || tx.category === selectedCategory;
    
    // 3. Spends Type Filter (debit / credit)
    const matchesType = selectedType === 'All' || tx.type === selectedType;
    
    // 4. Accounts Filter (Multi-select)
    const matchesAccount = selectedAccountIds.length === 0 || 
                           (tx.accountId && selectedAccountIds.includes(tx.accountId));

    // 5. Date Filter (Presets and custom range)
    let matchesDate = true;
    const txDate = new Date(tx.date);
    const now = new Date();

    if (period === 'month') {
      matchesDate = isSameMonth(txDate, viewMonth);
    } else if (period === 'last3m') {
      const limit = new Date();
      limit.setMonth(now.getMonth() - 3);
      matchesDate = txDate >= limit;
    } else if (period === 'last6m') {
      const limit = new Date();
      limit.setMonth(now.getMonth() - 6);
      matchesDate = txDate >= limit;
    } else if (period === 'custom') {
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        if (!isNaN(s.getTime())) matchesDate = matchesDate && txDate >= s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        if (!isNaN(e.getTime())) matchesDate = matchesDate && txDate <= e;
      }
    }

    return matchesSearch && matchesCategory && matchesType && matchesAccount && matchesDate;
  });

  // Handle manual transaction save
  const handleSaveTransaction = async () => {
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      alert('Please enter a valid amount');
      return;
    }
    if (!merchant.trim()) {
      alert('Please enter a merchant name');
      return;
    }

    // Determine card text reference if account selected
    let selectedAcctText = undefined;
    if (accountId) {
      const matched = accounts.find(a => a.id === accountId);
      if (matched) {
        selectedAcctText = `x${matched.number}`;
      }
    }

    await addTransaction({
      amount: numAmount,
      currency: 'INR',
      merchant: merchant.trim(),
      category: categoriesFor(type).includes(category) ? category : type === 'credit' ? 'Income' : 'Others',
      type,
      accountId: accountId || undefined,
      account: selectedAcctText,
      isManual: true
    });

    // Reset Form
    setAmount('');
    setMerchant('');
    setCategory(categories[0] || 'Others');
    setType('debit');
    setAccountId('');
    setModalVisible(false);
  };

  const triggerReclassify = (txId: string) => {
    setActiveTxId(txId);
    setReclassifyModalVisible(true);
  };

  const handleReclassify = async (newCategory: string) => {
    if (!activeTxId) return;
    const txId = activeTxId;
    const tx = transactions.find(t => t.id === txId);
    setReclassifyModalVisible(false);
    setActiveTxId(null);
    if (!tx || tx.category === newCategory) return;

    // Always remember the choice for future SMS from this merchant. Only ask
    // whether to also fix older transactions; Cancel = just this one.
    const others = countSameMerchant(txId);
    let applyToPast = false;
    if (others > 0) {
      applyToPast = await confirmAsync(
        'Apply to past transactions?',
        `Also change ${others} earlier transaction${others === 1 ? '' : 's'} from "${tx.merchant}" to ${newCategory}?\n\n` +
          `Future transactions from this merchant will use ${newCategory} either way.`,
        'Apply to all',
        'Only this one'
      );
    }
    await changeTransactionCategory(txId, newCategory, { applyToPast, remember: true });
  };

  const confirmDelete = async (id: string, merchant: string) => {
    if (await confirmAsync('Delete transaction?', `Delete transaction at ${merchant}?`, 'Delete', 'Cancel', true)) {
      deleteTransaction(id);
    }
  };

  const toggleAccountFilter = (id: string) => {
    setDraft(prev => ({
      ...prev,
      accountIds: prev.accountIds.includes(id)
        ? prev.accountIds.filter(item => item !== id)
        : [...prev.accountIds, id],
    }));
  };

  // Category filter options follow the chosen type (expense / income / both)
  const filterCategoryOptions =
    draft.type === 'debit'
      ? categories
      : draft.type === 'credit'
        ? incomeCategories
        : [...categories, ...incomeCategories.filter(c => !categories.includes(c))];

  // Categories offered in the reclassify sheet match the transaction type
  const reclassifyTx = activeTxId ? transactions.find(tx => tx.id === activeTxId) : undefined;
  const reclassifyOptions = categoriesFor(reclassifyTx?.type ?? 'debit');

  const isCurrentMonth = isSameMonth(viewMonth, new Date());
  const periodLabel = (f: LedgerFilters) =>
    f.period === 'month'
      ? formatMonthYear(new Date(f.month))
      : f.period === 'last3m'
        ? 'Last 3 months'
        : f.period === 'last6m'
          ? 'Last 6 months'
          : f.period === 'all'
            ? 'All time'
            : !f.startDate && !f.endDate
              ? 'Custom range'
              : `${f.startDate || 'Start'} → ${f.endDate || 'Today'}`;

  // Number of non-period filters applied, and the badge count on the filter icon
  const extraFilterCount =
    (selectedAccountIds.length > 0 ? 1 : 0) + (selectedCategory !== 'All' ? 1 : 0) + (selectedType !== 'All' ? 1 : 0);
  const isDefaultPeriod = period === 'month' && isCurrentMonth;
  const filterBadgeCount = extraFilterCount + (isDefaultPeriod ? 0 : 1);


  const hasActiveFilters = !!searchQuery || filterBadgeCount > 0;

  // Derived display values (computed from the already-filtered list)
  const sections = groupByDay(filteredTransactions);
  let totalSpent = 0;
  let totalReceived = 0;
  for (const tx of filteredTransactions) {
    if (!isCounted(tx)) continue; // switched off: not counted as expense / income
    if (tx.type === 'credit') totalReceived += tx.amount;
    else totalSpent += tx.amount;
  }

  const renderTxItem = ({ item, index, section }: { item: Transaction; index: number; section: DaySection }) => {
    const isCredit = item.type === 'credit';
    const counted = isCounted(item);
    const toggleColor = isCredit ? t.colors.credit : t.colors.debit;
    const txAccount = accounts.find(a => a.id === item.accountId);
    const isFirst = index === 0;
    const isLast = index === section.data.length - 1;

    return (
      <View style={[styles.rowShell, isFirst && styles.rowShellFirst, isLast && styles.rowShellLast]}>
        <TouchableOpacity
          activeOpacity={0.7}
          style={[styles.txItem, !isFirst && styles.txItemDivider]}
          onPress={() => onNavigate && onNavigate('TransactionDetails', { id: item.id, backTab: 'Transactions' })}
        >
          <CategoryIcon category={item.category} size={44} />

          <View style={styles.txInfo}>
            <View style={styles.merchantRow}>
              <Text style={styles.txMerchant} numberOfLines={1}>{item.merchant}</Text>
              {item.isManual ? (
                <View style={[styles.sourceBadge, { backgroundColor: t.colors.warningSoft }]}>
                  <Text style={[styles.sourceBadgeText, { color: t.colors.warning }]}>Manual</Text>
                </View>
              ) : (
                <View style={[styles.sourceBadge, { backgroundColor: t.colors.accentSoft }]}>
                  <Text style={[styles.sourceBadgeText, { color: t.colors.accent }]}>SMS</Text>
                </View>
              )}
            </View>

            <View style={styles.metaRow}>
              {/* Category badge → reclassify drawer */}
              <TouchableOpacity
                style={[styles.categoryBadge, { backgroundColor: withAlpha(getCategoryColor(item.category), 0.14) }]}
                onPress={() => triggerReclassify(item.id)}
                hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={`Change category ${item.category}`}
              >
                <Text style={[styles.categoryBadgeText, { color: getCategoryColor(item.category) }]} numberOfLines={1}>
                  {item.transfer ? 'Transfer' : item.category}
                </Text>
                <ChevronDown size={11} color={getCategoryColor(item.category)} style={styles.categoryChevron} />
              </TouchableOpacity>

              {/* Associated account, if present */}
              {txAccount ? (
                <View style={styles.acctMeta}>
                  <Text style={styles.metaDot}>·</Text>
                  <View style={[styles.acctColorDot, { backgroundColor: txAccount.color }]} />
                  <Text style={[styles.acctMetaText, { color: txAccount.color }]} numberOfLines={1}>
                    {(() => {
                      // Old card number (e.g. •7441 expired → now •9843)
                      const card = txAccount.type === 'credit_card' ? cardNumberInfo(txAccount, item) : null;
                      return card?.expired
                        ? `${txAccount.name} •${card.number} (expired)`
                        : txAccount.type === 'cash' ? txAccount.name : `${txAccount.name} •${txAccount.number}`;
                    })()}
                  </Text>
                </View>
              ) : item.account ? (
                <View style={styles.acctMeta}>
                  <Text style={styles.metaDot}>·</Text>
                  <CreditCard size={11} color={t.colors.textMuted} />
                  <Text style={styles.acctMetaText} numberOfLines={1}>{item.account} (Unlinked)</Text>
                </View>
              ) : null}
            </View>

            {/* Original SMS preview */}
            {!!item.smsBody && (
              <View style={styles.smsPreview}>
                <Text style={styles.smsPreviewText} numberOfLines={2}>
                  {item.smsBody}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.txRight}>
            <Text
              style={[
                styles.txAmount,
                { color: !counted ? t.colors.textFaint : isCredit ? t.colors.credit : t.colors.debit },
                !counted && styles.txAmountExcluded,
              ]}
              numberOfLines={1}
            >
              {isCredit ? '+' : '−'}₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </Text>
            {/* Count as expense (debit) / income (credit) — tap to switch on/off */}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[styles.countToggle, { backgroundColor: counted ? withAlpha(toggleColor, 0.14) : t.colors.bg2 }]}
              onPress={() => setTransactionExcluded(item.id, counted)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="switch"
              accessibilityState={{ checked: counted }}
              accessibilityLabel={isCredit ? 'Count as income' : 'Count as expense'}
            >
              <View style={[styles.countToggleTrack, { backgroundColor: counted ? toggleColor : t.colors.border }]}>
                <View style={[styles.countToggleKnob, counted && styles.countToggleKnobOn]} />
              </View>
              <Text style={[styles.countToggleText, { color: counted ? toggleColor : t.colors.textMuted }]}>
                {isCredit ? 'Income' : 'Expense'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.txTime}>
              {new Date(item.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </Text>
            <TouchableOpacity
              style={styles.deleteBtn}
              onPress={() => confirmDelete(item.id, item.merchant)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Trash2 size={14} color={t.colors.debit} />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </View>
    );
  };

  const renderSectionHeader = ({ section }: { section: DaySection }) => (
    <View style={styles.dayHeader}>
      <Text style={styles.dayLabel}>{section.title}</Text>
      <Text style={styles.dayNet}>
        {section.net < 0 ? '−' : '+'}₹{formatINR(section.net)}
      </Text>
    </View>
  );

  // Received / Spent tiles open the category breakdown (pie + list) for that type, like the Home page
  const openCategoryView = (type: 'credit' | 'debit') =>
    onNavigate?.('CategoryView', {
      month: (period === 'month' ? startOfMonth(viewMonth) : startOfMonth(new Date())).toISOString(),
      accountId: selectedAccountIds.length === 1 ? selectedAccountIds[0] : null,
      type,
      backTab: 'Transactions',
    });

  const listHeader = (
    <View style={styles.summaryRow}>
      <TouchableOpacity
        style={styles.summaryTapWrap}
        activeOpacity={0.75}
        onPress={() => openCategoryView('credit')}
        accessibilityRole="button"
        accessibilityLabel="Open income breakdown"
      >
      <Card style={styles.summaryTile}>
        <View style={styles.summaryLabelRow}>
          <View style={[styles.summaryIcon, { backgroundColor: t.colors.creditSoft }]}>
            <ArrowDownLeft size={13} color={t.colors.credit} />
          </View>
          <Text style={styles.summaryLabel}>Received</Text>
        </View>
        <Text style={[styles.summaryValue, { color: t.colors.credit }]} numberOfLines={1} adjustsFontSizeToFit>
          ₹{formatINR(totalReceived)}
        </Text>
      </Card>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.summaryTapWrap}
        activeOpacity={0.75}
        onPress={() => openCategoryView('debit')}
        accessibilityRole="button"
        accessibilityLabel="Open spend breakdown"
      >
      <Card style={styles.summaryTile}>
        <View style={styles.summaryLabelRow}>
          <View style={[styles.summaryIcon, { backgroundColor: t.colors.debitSoft }]}>
            <ArrowUpRight size={13} color={t.colors.debit} />
          </View>
          <Text style={styles.summaryLabel}>Spent</Text>
        </View>
        <Text style={[styles.summaryValue, { color: t.colors.debit }]} numberOfLines={1} adjustsFontSizeToFit>
          ₹{formatINR(totalSpent)}
        </Text>
      </Card>
      </TouchableOpacity>
    </View>
  );

  const emptyState = (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyIconTile}>
        <AlertCircle size={28} color={t.colors.textMuted} />
      </View>
      <Text style={styles.emptyText}>No matching transaction records</Text>
      {hasActiveFilters && (
        <TouchableOpacity
          style={styles.resetFiltersBtn}
          onPress={() => {
            setSearchQuery('');
            setFilters(defaultLedgerFilters());
          }}
        >
          <Text style={styles.resetFiltersBtnText}>Clear All Filters</Text>
        </TouchableOpacity>
      )}
    </View>
  );


  return (
    <View style={styles.container}>

      {/* Title + Categories / Trend View triggers */}
      <View style={styles.titleRow}>
        <Text style={styles.h1}>Ledger</Text>
        {!!onNavigate && (
          <View style={styles.titleActions}>
            <View style={styles.titleActionGap}>
              <ExportButton defaultSections={['summary', 'transactions']} />
            </View>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.filterBtn, styles.titleActionGap, (searchOpen || !!searchQuery) && styles.filterBtnActive]}
              onPress={() => {
                if (searchOpen) {
                  setSearchOpen(false);
                  setSearchQuery('');
                } else {
                  setSearchOpen(true);
                }
              }}
              accessibilityLabel="Search"
            >
              <Search size={19} color={searchOpen || !!searchQuery ? t.colors.accent : t.colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.filterBtn, styles.titleActionGap, filterBadgeCount > 0 && styles.filterBtnActive]}
              onPress={openFilterSheet}
              accessibilityLabel="Filters"
            >
              <SlidersHorizontal size={19} color={filterBadgeCount > 0 ? t.colors.accent : t.colors.text} />
              {filterBadgeCount > 0 && (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>{filterBadgeCount}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.trendBtnWrap, styles.titleActionGap, glowShadow(t)]}
              onPress={() => onNavigate('CategoryView')}
              accessibilityLabel="Category View"
            >
              <GradientView colors={t.gradients.hero} style={styles.trendBtn}>
                <PieChart size={20} color="#FFFFFF" />
              </GradientView>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.trendBtnWrap, glowShadow(t)]}
              onPress={() => onNavigate('TrendView')}
              accessibilityLabel="Trend View"
            >
              <GradientView colors={t.gradients.hero} style={styles.trendBtn}>
                <TrendingUp size={20} color="#FFFFFF" />
              </GradientView>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Search (opened from the search icon) */}
      {(searchOpen || !!searchQuery) && (
        <View style={styles.searchBox}>
          <Search size={18} color={t.colors.textMuted} />
          <TextInput
            placeholder="Search merchants or SMS..."
            placeholderTextColor={t.colors.placeholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
            autoFocus={searchOpen && !searchQuery}
            returnKeyType="search"
          />
          <TouchableOpacity
            onPress={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Close search"
          >
            <X size={16} color={t.colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Period bar: month navigation (default = current month) or the chosen range */}
      <View style={styles.periodBar}>
        {period === 'month' ? (
          <>
            <TouchableOpacity style={styles.periodArrow} onPress={() => shiftMonth(-1)} accessibilityLabel="Previous month">
              <ChevronLeft size={18} color={t.colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.periodCenter}
              onPress={() => {
                setMonthPickerTarget('applied');
                setMonthPickerVisible(true);
              }}
            >
              <Calendar size={14} color={t.colors.accent} />
              <Text style={styles.periodText}>{formatMonthYear(viewMonth)}</Text>
              <ChevronDown size={14} color={t.colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.periodArrow, isCurrentMonth && styles.periodArrowDisabled]}
              onPress={() => shiftMonth(1)}
              disabled={isCurrentMonth}
              accessibilityLabel="Next month"
            >
              <ChevronRight size={18} color={t.colors.text} />
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity style={styles.periodCenter} onPress={openFilterSheet}>
              <Calendar size={14} color={t.colors.accent} />
              <Text style={styles.periodText} numberOfLines={1}>{periodLabel(filters)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.periodReset}
              onPress={() => setFilters({ ...filters, period: 'month', month: startOfMonth(new Date()).toISOString() })}
            >
              <Text style={styles.periodResetText}>This month</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* Active (non-period) filters — tap to remove */}
      {extraFilterCount > 0 && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
            {selectedType !== 'All' && (
              <Chip
                label={selectedType === 'debit' ? 'Expenses' : 'Income'}
                active
                onPress={() => setFilters({ ...filters, type: 'All' })}
                icon={c => <X size={13} color={c} />}
              />
            )}
            {selectedCategory !== 'All' && (
              <Chip
                label={selectedCategory}
                active
                onPress={() => setFilters({ ...filters, category: 'All' })}
                icon={c => <X size={13} color={c} />}
              />
            )}
            {selectedAccountIds.length > 0 && (
              <Chip
                label={
                  selectedAccountIds.length === 1
                    ? (accounts.find(a => a.id === selectedAccountIds[0])?.name ?? '1 account')
                    : `${selectedAccountIds.length} accounts`
                }
                active
                onPress={() => setFilters({ ...filters, accountIds: [] })}
                icon={c => <X size={13} color={c} />}
              />
            )}
          </ScrollView>
        </View>
      )}

      {/* List Feed (virtualized, grouped by day) */}
      <SectionList
        style={styles.list}
        sections={sections}
        keyExtractor={item => item.id}
        renderItem={renderTxItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={filteredTransactions.length > 0 ? listHeader : null}
        ListEmptyComponent={emptyState}
        contentContainerStyle={styles.listScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={11}
      />

      {/* Manual add FAB */}
      <TouchableOpacity
        activeOpacity={0.85}
        style={[styles.fabWrap, glowShadow(t)]}
        onPress={() => setModalVisible(true)}
        accessibilityLabel="Manual Add"
      >
        <GradientView colors={t.gradients.hero} style={styles.fab}>
          <Plus size={26} color="#FFFFFF" />
        </GradientView>
      </TouchableOpacity>

      {/* OVERLAY POPUP MODALS */}

      {/* Single filter sheet: period, type, category, accounts */}
      <Modal
        visible={filterSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterSheetVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={[styles.sheet, styles.filterSheet]}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filters</Text>
              <TouchableOpacity onPress={() => setFilterSheetVisible(false)} style={styles.closeModalBtn}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.filterSheetScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {/* Period */}
              <Text style={styles.filterSectionLabel}>Period</Text>
              <View style={styles.optionWrap}>
                {([
                  { key: 'month', label: 'Month' },
                  { key: 'last3m', label: 'Last 3 months' },
                  { key: 'last6m', label: 'Last 6 months' },
                  { key: 'all', label: 'All time' },
                  { key: 'custom', label: 'Custom range' },
                ] as const).map(opt => (
                  <Chip
                    key={opt.key}
                    label={opt.label}
                    active={draft.period === opt.key}
                    onPress={() => setDraft(prev => ({ ...prev, period: opt.key }))}
                    style={styles.optionChip}
                  />
                ))}
              </View>
              {draft.period === 'month' && (
                <TouchableOpacity
                  style={styles.monthSelectRow}
                  onPress={() => {
                    setMonthPickerTarget('draft');
                    setMonthPickerVisible(true);
                  }}
                >
                  <Calendar size={16} color={t.colors.accent} />
                  <Text style={styles.monthSelectText}>{formatMonthYear(new Date(draft.month))}</Text>
                  <Text style={styles.monthSelectChange}>Change</Text>
                </TouchableOpacity>
              )}
              {draft.period === 'custom' && (
                <View style={styles.customDateBox}>
                  <Text style={styles.label}>Start Date (YYYY-MM-DD)</Text>
                  <TextInput
                    placeholder="e.g. 2026-06-01"
                    placeholderTextColor={t.colors.placeholder}
                    value={draft.startDate}
                    onChangeText={v => setDraft(prev => ({ ...prev, startDate: v }))}
                    style={styles.customDateInput}
                    keyboardType="numeric"
                  />
                  <Text style={styles.label}>End Date (YYYY-MM-DD)</Text>
                  <TextInput
                    placeholder="e.g. 2026-11-30"
                    placeholderTextColor={t.colors.placeholder}
                    value={draft.endDate}
                    onChangeText={v => setDraft(prev => ({ ...prev, endDate: v }))}
                    style={styles.customDateInput}
                    keyboardType="numeric"
                  />
                </View>
              )}

              {/* Type */}
              <Text style={styles.filterSectionLabel}>Type</Text>
              <View style={styles.optionWrap}>
                {([
                  { key: 'All', label: 'All' },
                  { key: 'debit', label: 'Expenses' },
                  { key: 'credit', label: 'Income' },
                ] as const).map(opt => (
                  <Chip
                    key={opt.key}
                    label={opt.label}
                    active={draft.type === opt.key}
                    onPress={() =>
                      setDraft(prev => {
                        const keep =
                          prev.category === 'All' ||
                          opt.key === 'All' ||
                          categoriesFor(opt.key).includes(prev.category);
                        return { ...prev, type: opt.key, category: keep ? prev.category : 'All' };
                      })
                    }
                    style={styles.optionChip}
                  />
                ))}
              </View>

              {/* Category */}
              <Text style={styles.filterSectionLabel}>Category</Text>
              <View style={styles.optionWrap}>
                <Chip
                  label="All"
                  active={draft.category === 'All'}
                  onPress={() => setDraft(prev => ({ ...prev, category: 'All' }))}
                  style={styles.optionChip}
                />
                {filterCategoryOptions.map(cat => (
                  <Chip
                    key={cat}
                    label={cat}
                    active={draft.category === cat}
                    onPress={() => setDraft(prev => ({ ...prev, category: cat }))}
                    style={styles.optionChip}
                    icon={c => (
                      <View style={[styles.optionDot, { backgroundColor: draft.category === cat ? c : getCategoryColor(cat) }]} />
                    )}
                  />
                ))}
              </View>

              {/* Accounts (multi-select) */}
              {accounts.length > 0 && (
                <>
                  <Text style={styles.filterSectionLabel}>Accounts</Text>
                  <View style={styles.optionWrap}>
                    <Chip
                      label="All accounts"
                      active={draft.accountIds.length === 0}
                      onPress={() => setDraft(prev => ({ ...prev, accountIds: [] }))}
                      style={styles.optionChip}
                    />
                    {accounts.map(acct => {
                      const on = draft.accountIds.includes(acct.id);
                      return (
                        <Chip
                          key={acct.id}
                          label={`${acct.name} •${acct.number}`}
                          active={on}
                          onPress={() => toggleAccountFilter(acct.id)}
                          style={styles.optionChip}
                          icon={c => (on ? <Check size={13} color={c} /> : <View style={[styles.optionDot, { backgroundColor: acct.color }]} />)}
                        />
                      );
                    })}
                  </View>
                </>
              )}
            </ScrollView>

            <View style={styles.filterActions}>
              <TouchableOpacity style={styles.resetBtn} onPress={() => setDraft(defaultLedgerFilters())}>
                <RotateCcw size={15} color={t.colors.text} />
                <Text style={styles.resetBtnText}>Reset</Text>
              </TouchableOpacity>
              <GradientButton
                title="Apply filters"
                onPress={() => {
                  setFilters(draft);
                  setFilterSheetVisible(false);
                }}
                style={styles.applyBtn}
                height={50}
              />
            </View>
          </View>
        </View>

        {/* Month picker opened from inside the sheet */}
        <MonthPickerModal
          visible={monthPickerVisible && monthPickerTarget === 'draft'}
          value={new Date(draft.month)}
          onSelect={m => setDraft(prev => ({ ...prev, period: 'month', month: startOfMonth(m).toISOString() }))}
          onClose={() => setMonthPickerVisible(false)}
        />
      </Modal>

      {/* Month picker opened from the period bar */}
      <MonthPickerModal
        visible={monthPickerVisible && monthPickerTarget === 'applied'}
        value={viewMonth}
        onSelect={m => setFilters({ ...filters, period: 'month', month: startOfMonth(m).toISOString() })}
        onClose={() => setMonthPickerVisible(false)}
      />

      {/* Modal for manual transaction adding (bottom sheet) */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={[styles.sheet, styles.formSheet]}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Transaction</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeModalBtn}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormScroll} keyboardShouldPersistTaps="handled">

              {/* Expense/Income type */}
              <Text style={styles.label}>Transaction Type</Text>
              <View style={styles.segTrack}>
                <TouchableOpacity
                  style={[styles.segBtn, type === 'debit' && styles.segBtnActiveDebit]}
                  onPress={() => {
                    setType('debit');
                    if (!categories.includes(category)) setCategory(categories[0] || 'Others');
                  }}
                >
                  <ArrowUpRight size={14} color={type === 'debit' ? t.colors.debit : t.colors.textMuted} />
                  <Text style={[styles.segText, type === 'debit' && { color: t.colors.debit }]}>Expense (Debit)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segBtn, type === 'credit' && styles.segBtnActiveCredit]}
                  onPress={() => {
                    setType('credit');
                    if (!incomeCategories.includes(category)) setCategory('Income');
                  }}
                >
                  <ArrowDownLeft size={14} color={type === 'credit' ? t.colors.credit : t.colors.textMuted} />
                  <Text style={[styles.segText, type === 'credit' && { color: t.colors.credit }]}>Income (Credit)</Text>
                </TouchableOpacity>
              </View>

              {/* Amount Input */}
              <Text style={styles.label}>Amount (INR)</Text>
              <View style={styles.inputContainer}>
                <Text style={styles.inputPrefix}>₹</Text>
                <TextInput
                  placeholder="e.g. 1500"
                  placeholderTextColor={t.colors.placeholder}
                  value={amount}
                  onChangeText={setAmount}
                  style={styles.formInput}
                  keyboardType="numeric"
                />
              </View>

              {/* Merchant / Description */}
              <Text style={styles.label}>Merchant / Payee Name</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  placeholder="e.g. Reliance Fresh, Rent, etc."
                  placeholderTextColor={t.colors.placeholder}
                  value={merchant}
                  onChangeText={setMerchant}
                  style={styles.formInput}
                />
              </View>

              {/* Account Link selector */}
              <Text style={styles.label}>Link Account / Credit Card (Optional)</Text>
              <View style={styles.pickerSelectorContainer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerSelectorScroll}>
                  <TouchableOpacity
                    style={[styles.pickerSelectorItem, accountId === '' && styles.pickerSelectorItemActive]}
                    onPress={() => setAccountId('')}
                  >
                    <Text style={[styles.pickerSelectorItemText, accountId === '' && styles.pickerSelectorItemTextActive]}>Cash spend / Unlinked</Text>
                  </TouchableOpacity>
                  {accounts.map(acct => (
                    <TouchableOpacity
                      key={acct.id}
                      style={[styles.pickerSelectorItem, accountId === acct.id && [styles.pickerSelectorItemActive, { backgroundColor: acct.color, borderColor: acct.color }]]}
                      onPress={() => setAccountId(acct.id)}
                    >
                      {accountId !== acct.id && <View style={[styles.pickerAcctDot, { backgroundColor: acct.color }]} />}
                      <Text style={[styles.pickerSelectorItemText, accountId === acct.id && styles.pickerSelectorItemTextActive]}>
                        {acct.type === 'cash' ? acct.name : `${acct.name} (*${acct.number})`}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Category Picker list */}
              {(
                <>
                  <Text style={styles.label}>{type === 'credit' ? 'Income Category' : 'Select Category'}</Text>
                  <View style={styles.categoryPickerRow}>
                    {categoriesFor(type).map(cat => (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.catPickerItem, category === cat && styles.catPickerItemActive]}
                        onPress={() => setCategory(cat)}
                      >
                        <View style={[styles.catPickerDot, { backgroundColor: category === cat ? t.colors.onAccent : getCategoryColor(cat) }]} />
                        <Text style={[styles.catPickerItemText, category === cat && styles.catPickerItemTextActive]}>{cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              {/* Save Button */}
              <GradientButton
                title="Save Transaction"
                onPress={handleSaveTransaction}
                icon={<Check size={18} color="#FFFFFF" />}
                style={styles.saveBtn}
              />

            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Category Reclassifier Drawer Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={reclassifyModalVisible}
        onRequestClose={() => setReclassifyModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={[styles.sheet, styles.formSheet]}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reclassify Category</Text>
              <TouchableOpacity onPress={() => setReclassifyModalVisible(false)} style={styles.closeModalBtn}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.reclassifyScroll}>
              <Text style={styles.label}>
                {reclassifyTx?.type === 'credit' ? 'Income categories' : 'Expense categories'}
              </Text>
              <View style={styles.reclassifyGrid}>
                {reclassifyOptions.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={styles.reclassifyItem}
                    onPress={() => handleReclassify(cat)}
                  >
                    <CategoryIcon category={cat} size={38} />
                    <Text style={styles.reclassifyText} numberOfLines={1}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.colors.bg,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 14,
    },
    h1: {
      fontSize: 26,
      fontWeight: '700',
      letterSpacing: -0.5,
      color: t.colors.text,
    },
    filterBtn: {
      width: 42,
      height: 42,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterBtnActive: { borderColor: t.colors.accent, backgroundColor: t.colors.accentSoft },
    filterBadge: {
      position: 'absolute',
      top: -5,
      right: -5,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: t.colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: t.colors.bg,
    },
    filterBadgeText: { color: t.colors.onAccent, fontSize: 10, fontWeight: '800' },
    periodBar: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 18,
      marginTop: 12,
      marginBottom: 4,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.lg,
      padding: 4,
    },
    periodArrow: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    periodArrowDisabled: { opacity: 0.35 },
    periodCenter: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 38 },
    periodText: { fontSize: 14.5, fontWeight: '700', color: t.colors.text, marginHorizontal: 7 },
    periodReset: {
      height: 38,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: t.colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    periodResetText: { fontSize: 12.5, fontWeight: '700', color: t.colors.accent },
    filterSheet: { maxHeight: '88%' },
    filterSheetScroll: { flexGrow: 0 },
    filterSectionLabel: {
      fontSize: 11.5,
      fontWeight: '700',
      color: t.colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginTop: 14,
      marginBottom: 8,
    },
    optionWrap: { flexDirection: 'row', flexWrap: 'wrap' },
    optionChip: { marginBottom: 8 },
    optionDot: { width: 9, height: 9, borderRadius: 3 },
    monthSelectRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      paddingHorizontal: 14,
      height: 46,
      marginTop: 2,
    },
    monthSelectText: { flex: 1, marginLeft: 8, fontSize: 14.5, fontWeight: '700', color: t.colors.text },
    monthSelectChange: { fontSize: 13, fontWeight: '700', color: t.colors.link },
    filterActions: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
    resetBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      height: 50,
      paddingHorizontal: 18,
      borderRadius: t.radius.lg,
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      marginRight: 10,
    },
    resetBtnText: { marginLeft: 6, fontSize: 14, fontWeight: '700', color: t.colors.text },
    applyBtn: { flex: 1 },
    titleActions: { flexDirection: 'row', alignItems: 'center' },
    titleActionGap: { marginRight: 10 },
    trendBtnWrap: {
      borderRadius: t.radius.md,
    },
    trendBtn: {
      width: 42,
      height: 42,
      borderRadius: t.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 18,
      marginTop: 14,
      paddingHorizontal: 14,
      height: 48,
      borderRadius: 16,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      columnGap: 10,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: t.colors.text,
      padding: 0,
      fontWeight: '500',
    },
    filterScroll: {
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 4,
    },
    list: {
      flex: 1,
    },
    listScrollContent: {
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 100,
      flexGrow: 1,
    },
    // Spent / Received tiles
    summaryRow: {
      flexDirection: 'row',
      columnGap: 10,
      marginBottom: 2,
    },
    summaryTapWrap: {
      flex: 1,
    },
    summaryTile: {
      flex: 1,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    summaryLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      columnGap: 7,
    },
    summaryIcon: {
      width: 22,
      height: 22,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summaryLabel: {
      fontSize: 12,
      color: t.colors.textMuted,
      fontWeight: '500',
    },
    summaryValue: {
      fontSize: 19,
      fontWeight: '700',
      letterSpacing: -0.5,
      marginTop: 6,
    },
    // Day groups
    dayHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 18,
      marginBottom: 8,
      marginHorizontal: 2,
    },
    dayLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: t.colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    dayNet: {
      fontSize: 12,
      fontWeight: '700',
      color: t.colors.textMuted,
      letterSpacing: 0.3,
    },
    // A day group is drawn as one card: each row is a slice of it
    rowShell: {
      backgroundColor: t.colors.surface,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: t.colors.border,
      paddingHorizontal: 14,
    },
    rowShellFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: t.radius.xl,
      borderTopRightRadius: t.radius.xl,
      paddingTop: 2,
    },
    rowShellLast: {
      borderBottomWidth: 1,
      borderBottomLeftRadius: t.radius.xl,
      borderBottomRightRadius: t.radius.xl,
      paddingBottom: 2,
    },
    txItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingVertical: 12,
      columnGap: 12,
    },
    txItemDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    txInfo: {
      flex: 1,
      minWidth: 0,
    },
    merchantRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 1,
    },
    txMerchant: {
      flexShrink: 1,
      fontSize: 14.5,
      fontWeight: '600',
      color: t.colors.text,
      marginRight: 6,
    },
    sourceBadge: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: t.radius.pill,
    },
    sourceBadgeText: {
      fontSize: 9,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      marginTop: 5,
    },
    categoryBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: t.radius.pill,
    },
    categoryBadgeText: {
      fontSize: 11.5,
      fontWeight: '700',
    },
    categoryChevron: {
      marginLeft: 2,
    },
    acctMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      columnGap: 4,
    },
    metaDot: {
      fontSize: 12,
      color: t.colors.textMuted,
      marginHorizontal: 4,
    },
    acctColorDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    acctMetaText: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '600',
      color: t.colors.textMuted,
    },
    smsPreview: {
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderTopLeftRadius: 12,
      borderTopRightRadius: 12,
      borderBottomRightRadius: 12,
      borderBottomLeftRadius: 4,
      paddingVertical: 6,
      paddingHorizontal: 9,
      marginTop: 7,
    },
    smsPreviewText: {
      fontSize: 11,
      color: t.colors.textMuted,
      lineHeight: 15,
    },
    txRight: {
      alignItems: 'flex-end',
      maxWidth: '38%',
    },
    txAmount: {
      fontSize: 14.5,
      fontWeight: '700',
      letterSpacing: -0.5,
      marginTop: 1,
    },
    txAmountExcluded: {
      textDecorationLine: 'line-through',
    },
    countToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 5,
      paddingLeft: 3,
      paddingRight: 7,
      paddingVertical: 3,
      borderRadius: t.radius.pill,
    },
    countToggleTrack: {
      width: 22,
      height: 13,
      borderRadius: 7,
      padding: 2,
      justifyContent: 'center',
    },
    countToggleKnob: {
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: '#FFFFFF',
    },
    countToggleKnobOn: {
      alignSelf: 'flex-end',
    },
    countToggleText: {
      marginLeft: 5,
      fontSize: 9.5,
      fontWeight: '700',
      textTransform: 'uppercase',
    },
    txTime: {
      fontSize: 11.5,
      color: t.colors.textFaint,
      marginTop: 4,
    },
    deleteBtn: {
      marginTop: 8,
      width: 28,
      height: 28,
      borderRadius: 9,
      backgroundColor: t.colors.debitSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Empty state
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingTop: 70,
    },
    emptyIconTile: {
      width: 60,
      height: 60,
      borderRadius: 20,
      backgroundColor: t.colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: {
      color: t.colors.textMuted,
      fontSize: 14,
      fontWeight: '600',
      marginTop: 12,
      marginBottom: 16,
    },
    resetFiltersBtn: {
      borderWidth: 1,
      borderColor: t.colors.accent,
      borderRadius: t.radius.pill,
      paddingVertical: 9,
      paddingHorizontal: 18,
      backgroundColor: t.colors.accentSoft,
    },
    resetFiltersBtnText: {
      color: t.colors.accent,
      fontSize: 13,
      fontWeight: '700',
    },
    // FAB
    fabWrap: {
      position: 'absolute',
      right: 20,
      bottom: 20,
      borderRadius: 20,
    },
    fab: {
      width: 58,
      height: 58,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Modal / bottom-sheet styling
    modalBg: {
      flex: 1,
      backgroundColor: t.colors.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: t.colors.surface,
      borderTopLeftRadius: t.radius.xxl,
      borderTopRightRadius: t.radius.xxl,
      paddingHorizontal: 18,
      paddingBottom: 24,
      maxHeight: '75%',
    },
    formSheet: {
      maxHeight: '88%',
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: t.colors.border,
      marginTop: 10,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingTop: 12,
      paddingBottom: 12,
    },
    modalTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: t.colors.text,
    },
    closeModalBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalFormScroll: {
      paddingBottom: 8,
    },
    label: {
      fontSize: 11.5,
      fontWeight: '700',
      color: t.colors.textMuted,
      marginTop: 12,
      marginBottom: 8,
      marginHorizontal: 2,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    segTrack: {
      flexDirection: 'row',
      backgroundColor: t.colors.bg2,
      borderRadius: t.radius.md,
      padding: 4,
      columnGap: 4,
    },
    segBtn: {
      flex: 1,
      height: 40,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 11,
      borderWidth: 1,
      borderColor: 'transparent',
      columnGap: 6,
    },
    segBtnActiveDebit: {
      backgroundColor: t.colors.debitSoft,
      borderColor: t.colors.debit,
    },
    segBtnActiveCredit: {
      backgroundColor: t.colors.creditSoft,
      borderColor: t.colors.credit,
    },
    segText: {
      fontSize: 13,
      color: t.colors.textMuted,
      fontWeight: '700',
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      height: 48,
      paddingHorizontal: 14,
      backgroundColor: t.colors.surface2,
    },
    inputPrefix: {
      fontSize: 15,
      fontWeight: '700',
      color: t.colors.textMuted,
      marginRight: 6,
    },
    formInput: {
      flex: 1,
      fontSize: 14.5,
      color: t.colors.text,
      padding: 0,
      fontWeight: '600',
    },
    pickerSelectorContainer: {
      marginHorizontal: -18,
    },
    pickerSelectorScroll: {
      paddingHorizontal: 18,
      columnGap: 8,
    },
    pickerSelectorItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: t.radius.pill,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
    },
    pickerSelectorItemActive: {
      backgroundColor: t.colors.accent,
      borderColor: t.colors.accent,
    },
    pickerAcctDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 6,
    },
    pickerSelectorItemText: {
      fontSize: 12.5,
      color: t.colors.text,
      fontWeight: '600',
    },
    pickerSelectorItemTextActive: {
      color: t.colors.onAccent,
    },
    categoryPickerRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 8,
      rowGap: 8,
    },
    catPickerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: t.radius.pill,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
    },
    catPickerItemActive: {
      backgroundColor: t.colors.accent,
      borderColor: t.colors.accent,
    },
    catPickerDot: {
      width: 8,
      height: 8,
      borderRadius: 3,
      marginRight: 6,
    },
    catPickerItemText: {
      fontSize: 12.5,
      color: t.colors.text,
      fontWeight: '600',
    },
    catPickerItemTextActive: {
      color: t.colors.onAccent,
    },
    saveBtn: {
      marginTop: 22,
    },
    reclassifyScroll: {
      paddingBottom: 8,
    },
    reclassifyGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 10,
      paddingTop: 2,
    },
    reclassifyItem: {
      width: '31.5%',
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.lg,
      paddingVertical: 12,
      paddingHorizontal: 6,
      alignItems: 'center',
      justifyContent: 'center',
      rowGap: 8,
    },
    reclassifyText: {
      fontSize: 12,
      fontWeight: '600',
      color: t.colors.text,
      textAlign: 'center',
    },
    // Overlay select modal styling
    customDateBox: {
      paddingTop: 4,
      marginTop: 6,
    },
    customDateInput: {
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      height: 46,
      paddingHorizontal: 14,
      fontSize: 14,
      color: t.colors.text,
      backgroundColor: t.colors.surface2,
      fontWeight: '600',
    },
  });
