import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Modal,
  TextInput,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Banknote,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Pencil,
  RefreshCw,
  Repeat,
  X,
} from 'lucide-react-native';
import { Svg, Path, Circle } from 'react-native-svg';
import { useExpenses } from '../context/ExpenseContext';
import { Transaction } from '../types';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme, cardShadow } from '../theme/palette';
import GradientView from '../theme/GradientView';
import { getCategoryColor } from '../theme/categories';
import { CategoryIcon, Card, GradientButton, IconButton } from '../theme/components';
import { cardNumberInfo } from '../utils/accounts';

interface AccountLedgerScreenProps {
  accountId: string;
  onBack: () => void;
  onNavigate?: (screen: string, params?: any) => void;
}

/** Darken a #RRGGBB color by `amount` (0..1). Other formats are returned unchanged. */
const darken = (hex: string, amount: number) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.round(c * (1 - amount)));
  return (
    '#' +
    [f(n >> 16), f((n >> 8) & 255), f(n & 255)]
      .map(c => c.toString(16).padStart(2, '0'))
      .join('')
  );
};

// Math helpers for SVG donut chart
const polarToCartesian = (centerX: number, centerY: number, radius: number, angleInDegrees: number) => {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
};

/** Stroke-only arc path from startAngle to endAngle (degrees, 0 = top, clockwise). */
const getArcPath = (cx: number, cy: number, radius: number, startAngle: number, endAngle: number) => {
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', start.x, start.y, 'A', radius, radius, 0, largeArcFlag, 1, end.x, end.y].join(' ');
};

type SectionTab = 'Transactions' | 'Categories' | 'Merchants';

export default function AccountLedgerScreen({ accountId, onBack, onNavigate }: AccountLedgerScreenProps) {
  const { transactions, accounts, getAccountFigures, updateAccount, replaceCardNumber, addTransfer } = useExpenses();
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const [activeTab, setActiveTab] = useState<SectionTab>('Transactions');

  // Edit figures sheet (card: limit + outstanding; bank: balance)
  const [editVisible, setEditVisible] = useState(false);
  const [editLimit, setEditLimit] = useState('');
  const [editOutstanding, setEditOutstanding] = useState('');
  const [editBalance, setEditBalance] = useState('');
  // Transfer sheet: money between this account and another (bank ↔ bank, bank ↔ cash)
  const [transferVisible, setTransferVisible] = useState(false);
  const [transferOut, setTransferOut] = useState(true);
  const [transferOther, setTransferOther] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  // Replace expired card sheet
  const [replaceVisible, setReplaceVisible] = useState(false);
  const [newCardNumber, setNewCardNumber] = useState('');

  // Month navigation state
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    // Find the latest transaction for this account, or default to current date
    const acctTx = transactions.filter(t => t.accountId === accountId);
    if (acctTx.length > 0) {
      const sorted = [...acctTx].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      return new Date(sorted[0].date);
    }
    return new Date();
  });

  // Collapsible list states
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [expandedMerchants, setExpandedMerchants] = useState<Record<string, boolean>>({});

  // Get active account
  const account = useMemo(() => {
    return accounts.find(a => a.id === accountId);
  }, [accounts, accountId]);

  // Navigate months
  const handlePrevMonth = () => {
    setSelectedDate(prev => {
      const d = new Date(prev);
      d.setMonth(d.getMonth() - 1);
      return d;
    });
    setExpandedCategories({});
    setExpandedMerchants({});
  };

  const handleNextMonth = () => {
    setSelectedDate(prev => {
      const d = new Date(prev);
      d.setMonth(d.getMonth() + 1);
      return d;
    });
    setExpandedCategories({});
    setExpandedMerchants({});
  };

  const formattedMonthYear = useMemo(() => {
    return selectedDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [selectedDate]);

  // Filter transactions by account & selected month
  const monthlyTransactions = useMemo(() => {
    return transactions.filter(tx => {
      if (tx.accountId !== accountId) return false;
      const txDate = new Date(tx.date);
      return txDate.getMonth() === selectedDate.getMonth() &&
             txDate.getFullYear() === selectedDate.getFullYear();
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, accountId, selectedDate]);

  // Outflow (debits) & Inflow (credits) summaries for the month
  const monthlySummary = useMemo(() => {
    let debits = 0;
    let credits = 0;
    monthlyTransactions.forEach(tx => {
      // switched off: not counted as expense / income (a card bill payment still shows as money in on its card)
      if (tx.excluded && !tx.transfer && tx.category !== 'Card Payment') return;
      if (tx.type === 'debit') debits += tx.amount;
      else credits += tx.amount;
    });
    return { debits, credits };
  }, [monthlyTransactions]);

  // Category Spends calculations
  const categoryData = useMemo(() => {
    const debitTx = monthlyTransactions.filter(tx => tx.type === 'debit' && !tx.excluded);
    const groups: Record<string, { category: string; total: number; txs: Transaction[] }> = {};

    debitTx.forEach(tx => {
      if (!groups[tx.category]) {
        groups[tx.category] = { category: tx.category, total: 0, txs: [] };
      }
      groups[tx.category].total += tx.amount;
      groups[tx.category].txs.push(tx);
    });

    const list = Object.values(groups).sort((a, b) => b.total - a.total);
    const totalSpent = list.reduce((sum, item) => sum + item.total, 0);

    return { list, totalSpent };
  }, [monthlyTransactions]);

  // Merchant Spends calculations
  const merchantData = useMemo(() => {
    const debitTx = monthlyTransactions.filter(tx => tx.type === 'debit' && !tx.excluded);
    const groups: Record<string, { merchant: string; total: number; txs: Transaction[] }> = {};

    debitTx.forEach(tx => {
      const merchantKey = tx.merchant.trim() || 'Unknown Merchant';
      if (!groups[merchantKey]) {
        groups[merchantKey] = { merchant: merchantKey, total: 0, txs: [] };
      }
      groups[merchantKey].total += tx.amount;
      groups[merchantKey].txs.push(tx);
    });

    const list = Object.values(groups).sort((a, b) => b.total - a.total);
    return list;
  }, [monthlyTransactions]);

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  const toggleMerchant = (merch: string) => {
    setExpandedMerchants(prev => ({ ...prev, [merch]: !prev[merch] }));
  };

  // Indian number system formatter
  const formatCurrency = (amount: number) => {
    return '₹' + amount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  };

  const formatRounded = (amount: number) =>
    '₹' + amount.toLocaleString('en-IN', { maximumFractionDigits: 0 });

  // Render SVG donut spending chart
  const renderPieChart = () => {
    const { list, totalSpent } = categoryData;
    const size = 120;
    const strokeWidth = 16;
    const radius = (size - strokeWidth) / 2;
    const center = size / 2;

    if (totalSpent === 0) {
      return (
        <Card style={styles.chartCard}>
          <View style={styles.chartRow}>
            <View style={[styles.chartWrapper, { width: size, height: size }]}>
              <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                <Circle cx={center} cy={center} r={radius} fill="none" stroke={t.colors.bg2} strokeWidth={strokeWidth} />
              </Svg>
              <View style={styles.chartInnerLabel}>
                <Text style={styles.chartInnerPercent}>₹0</Text>
                <Text style={styles.chartInnerSub}>Spent</Text>
              </View>
            </View>
            <View style={styles.legendContainer}>
              <Text style={styles.legendEmpty}>No spends this month</Text>
            </View>
          </View>
        </Card>
      );
    }

    // Convert list to percentage values
    const donutData = list.map(item => ({
      category: item.category,
      value: item.total,
      percentage: (item.total / totalSpent) * 100,
      color: getCategoryColor(item.category),
    }));

    const gap = donutData.length > 1 ? 2 : 0; // degrees between slices
    let accumulatedAngle = 0;

    return (
      <Card style={styles.chartCard}>
        <View style={styles.chartRow}>
          <View style={[styles.chartWrapper, { width: size, height: size }]}>
            <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
              <Circle cx={center} cy={center} r={radius} fill="none" stroke={t.colors.bg2} strokeWidth={strokeWidth} />
              {donutData.map((slice, index) => {
                const sweep = (slice.percentage / 100) * 360;
                const start = accumulatedAngle;
                accumulatedAngle += sweep;

                if (sweep >= 359.9) {
                  return (
                    <Circle
                      key={index}
                      cx={center}
                      cy={center}
                      r={radius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={strokeWidth}
                    />
                  );
                }
                const end = sweep > gap * 2 ? start + sweep - gap : start + sweep;
                if (end - start <= 0.05) return null;
                return (
                  <Path
                    key={index}
                    d={getArcPath(center, center, radius, start, end)}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="butt"
                  />
                );
              })}
            </Svg>
            <View style={styles.chartInnerLabel}>
              <Text style={styles.chartInnerPercent} numberOfLines={1} adjustsFontSizeToFit>
                {formatRounded(totalSpent)}
              </Text>
              <Text style={styles.chartInnerSub}>Spent</Text>
            </View>
          </View>

          {/* Legend */}
          <View style={styles.legendContainer}>
            {donutData.map((slice, index) => (
              <View key={index} style={styles.legendItem}>
                <View style={[styles.legendIndicator, { backgroundColor: slice.color }]} />
                <Text style={styles.legendText} numberOfLines={1}>
                  {slice.category}
                </Text>
                <Text style={styles.legendBold}>{formatRounded(slice.value)}</Text>
              </View>
            ))}
          </View>
        </View>
      </Card>
    );
  };

  if (!account) {
    return (
      <View style={styles.errorContainer}>
        <AlertCircle size={40} color={t.colors.debit} />
        <Text style={styles.errorText}>Account not found</Text>
        <GradientButton title="Back to Dashboard" onPress={onBack} style={styles.errorBtn} height={46} />
      </View>
    );
  }

  // Balance (bank) or available limit + outstanding (credit card) — same calculation as the Dashboard
  const figures = getAccountFigures(account);
  const balance = figures.balance;
  const isCard = account.type === 'credit_card';
  const limitUsed = Math.max(figures.outstanding, 0);
  const usedPct = account.totalLimit > 0 ? Math.min(Math.max(limitUsed / account.totalLimit, 0), 1) : 0;
  const availablePct = account.totalLimit > 0 ? ((balance / account.totalLimit) * 100).toFixed(0) : '0';
  const pastNumbers = account.previousNumbers ?? [];

  const openEdit = () => {
    setEditLimit(String(account.totalLimit || ''));
    setEditOutstanding(String(Math.round(figures.outstanding * 100) / 100));
    setEditBalance(String(Math.round(balance * 100) / 100));
    setEditVisible(true);
  };

  const saveEdit = async () => {
    if (isCard) {
      const limit = parseFloat(editLimit);
      const owed = parseFloat(editOutstanding);
      if (isNaN(limit) || limit <= 0) return Alert.alert('Invalid limit', 'Enter the total credit limit.');
      if (isNaN(owed) || owed < 0) return Alert.alert('Invalid outstanding', 'Enter the amount you owe (0 if paid).');
      if (owed > limit) return Alert.alert('Check the numbers', 'Outstanding is more than the credit limit.');
      // Only re-base the outstanding if the user changed it
      const owedChanged = Math.abs(owed - figures.outstanding) >= 0.01;
      await updateAccount(account.id, { totalLimit: limit, ...(owedChanged ? { outstanding: owed } : {}) });
    } else {
      const bal = parseFloat(editBalance);
      if (isNaN(bal)) return Alert.alert('Invalid balance', 'Enter the current balance.');
      if (Math.abs(bal - balance) >= 0.01) await updateAccount(account.id, { balance: bal });
    }
    setEditVisible(false);
  };

  const otherAccounts = accounts.filter(a => a.id !== account.id);
  const saveTransfer = async () => {
    const amount = parseFloat(transferAmount);
    if (!transferOther) return Alert.alert('Pick an account', 'Choose the other account.');
    if (isNaN(amount) || amount <= 0) return Alert.alert('Invalid amount', 'Enter an amount greater than 0.');
    try {
      await addTransfer({
        fromId: transferOut ? account.id : transferOther,
        toId: transferOut ? transferOther : account.id,
        amount,
      });
      setTransferVisible(false);
      setTransferAmount('');
      setTransferOther('');
    } catch (e: any) {
      Alert.alert('Could not transfer', e?.message || 'Please try again.');
    }
  };

  const saveNewCard = async () => {
    try {
      await replaceCardNumber(account.id, newCardNumber);
      setReplaceVisible(false);
      setNewCardNumber('');
      Alert.alert(
        'Card updated',
        `Now using •${newCardNumber.replace(/\D/g, '')}. Transactions on •${account.number} stay on this card and are marked as the expired card.`
      );
    } catch (e: any) {
      Alert.alert('Could not update card', e?.message || 'Please try again.');
    }
  };

  const renderTxRow = (tx: Transaction, index: number) => {
    const isDebit = tx.type === 'debit';
    const card = isCard ? cardNumberInfo(account, tx) : null;
    return (
      <TouchableOpacity
        key={tx.id}
        activeOpacity={0.7}
        style={[styles.txRow, index > 0 && styles.rowDivider]}
        onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'AccountLedger' })}
      >
        <CategoryIcon category={tx.category} size={44} />
        <View style={styles.txTextDetails}>
          <Text style={styles.txMerchantName} numberOfLines={1}>{tx.merchant}</Text>
          <Text style={styles.txMeta} numberOfLines={1}>
            {tx.transfer ? 'Transfer' : tx.category} · {formatDate(tx.date)}
          </Text>
          {card?.expired && (
            <Text style={styles.expiredTag} numberOfLines={1}>
              •{card.number} (expired) → now •{card.current}
            </Text>
          )}
          {!!tx.smsBody && (
            <Text style={styles.smsPreview} numberOfLines={1}>
              {tx.smsBody}
            </Text>
          )}
        </View>
        <View style={styles.txRowRight}>
          <Text style={[styles.txAmountText, isDebit ? styles.debitText : styles.creditText]}>
            {isDebit ? '−' : '+'}{formatCurrency(tx.amount)}
          </Text>
          <Text style={styles.txTime}>{formatTime(tx.date)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Top Navigation Header */}
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle} numberOfLines={1}>Account</Text>
          {onNavigate ? (
            <IconButton onPress={() => onNavigate('TrendView', { selectedAccountId: accountId })}>
              <TrendingUp size={18} color={t.colors.accent} />
            </IconButton>
          ) : (
            <View style={styles.headerSpacer} />
          )}
        </View>

        {/* Bank-card hero */}
        <View style={[styles.heroShadow, { shadowColor: account.color }]}>
          <GradientView colors={[account.color, darken(account.color, 0.45)]} style={styles.heroCard}>
            <View pointerEvents="none" style={styles.heroRing} />
            <View style={styles.heroTopRow}>
              <Text style={styles.heroName} numberOfLines={1}>{account.name}</Text>
              {account.type === 'cash' ? (
                <Banknote size={22} color={t.colors.heroText} />
              ) : account.type === 'bank' ? (
                <Landmark size={22} color={t.colors.heroText} />
              ) : (
                <CreditCard size={22} color={t.colors.heroText} />
              )}
            </View>

            <View>
              <Text style={styles.heroLabel}>{isCard ? 'Available limit' : 'Available balance'}</Text>
              <Text style={styles.heroBalance} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrency(balance)}
              </Text>
            </View>

            {isCard && (
              <View style={styles.limitBox}>
                <View style={styles.limitTrack}>
                  <View style={[styles.limitFill, { width: `${usedPct * 100}%` }]} />
                </View>
                <View style={styles.limitTextRow}>
                  <Text style={[styles.limitText, styles.limitTextMain]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    Outstanding {formatRounded(limitUsed)} of {formatRounded(account.totalLimit)}
                  </Text>
                  <Text style={styles.limitText} numberOfLines={1}>{availablePct}% available</Text>
                </View>
              </View>
            )}

            <View style={styles.heroBottomRow}>
              <Text style={styles.heroNumber} numberOfLines={1}>{account.type === 'cash' ? 'Cash in hand' : `•••• •••• ${account.number}`}</Text>
              <Text style={styles.heroType} numberOfLines={1}>{account.type === 'cash' ? 'Cash' : account.type === 'bank' ? 'Bank account' : 'Credit card'}</Text>
            </View>
          </GradientView>
        </View>

        {/* Card figures + actions */}
        {isCard && (
          <View style={styles.figuresRow}>
            <Card style={styles.figureTile}>
              <Text style={styles.figureLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Outstanding</Text>
              <Text style={[styles.figureValue, styles.debitText]} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrency(limitUsed)}
              </Text>
            </Card>
            <Card style={styles.figureTile}>
              <Text style={styles.figureLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Available</Text>
              <Text style={[styles.figureValue, styles.creditText]} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrency(balance)}
              </Text>
            </Card>
            <Card style={styles.figureTile}>
              <Text style={styles.figureLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Total limit</Text>
              <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatRounded(account.totalLimit)}
              </Text>
            </Card>
          </View>
        )}
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.actionBtn} activeOpacity={0.8} onPress={openEdit}>
            <Pencil size={15} color={t.colors.accent} />
            <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{isCard ? 'Edit' : account.type === 'cash' ? 'Edit Cash' : 'Edit Balance'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnGap]}
            activeOpacity={0.8}
            onPress={() => { setTransferOther(otherAccounts[0]?.id ?? ''); setTransferVisible(true); }}
          >
            <Repeat size={15} color={t.colors.accent} />
            <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Transfer</Text>
          </TouchableOpacity>
          {isCard && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnGap]}
              activeOpacity={0.8}
              onPress={() => setReplaceVisible(true)}
            >
              <RefreshCw size={15} color={t.colors.accent} />
              <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Replace card</Text>
            </TouchableOpacity>
          )}
        </View>
        {pastNumbers.length > 0 && (
          <Text style={styles.pastCards}>
            Earlier cards:{' '}
            {pastNumbers
              .map(p => `•${p.number} (expired ${new Date(p.replacedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })})`)
              .join(', ')}
          </Text>
        )}

        {/* Month Navigation Control */}
        <View style={styles.monthNavigator}>
          <IconButton size={36} onPress={handlePrevMonth}>
            <ChevronLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.monthLabel} numberOfLines={1} adjustsFontSizeToFit>{formattedMonthYear}</Text>
          <IconButton size={36} onPress={handleNextMonth}>
            <ChevronRight size={18} color={t.colors.text} />
          </IconButton>
        </View>

        {/* Inflow/Outflow Summary Tiles */}
        <View style={styles.summaryRow}>
          <Card style={styles.summaryTile}>
            <Text style={styles.summaryLabel} numberOfLines={1}>Money in</Text>
            <Text style={[styles.summaryAmount, styles.creditText]} numberOfLines={1} adjustsFontSizeToFit>
              +{formatCurrency(monthlySummary.credits)}
            </Text>
          </Card>
          <Card style={styles.summaryTile}>
            <Text style={styles.summaryLabel} numberOfLines={1}>Money out</Text>
            <Text style={[styles.summaryAmount, styles.debitText]} numberOfLines={1} adjustsFontSizeToFit>
              −{formatCurrency(monthlySummary.debits)}
            </Text>
          </Card>
        </View>

        {/* Segmented Tab Control */}
        <View style={styles.segTrack}>
          {(['Transactions', 'Categories', 'Merchants'] as SectionTab[]).map(tab => {
            const isActive = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                activeOpacity={0.8}
                style={[styles.segButton, isActive && styles.segButtonActive]}
                onPress={() => setActiveTab(tab)}
              >
                <Text style={[styles.segText, isActive && styles.segTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 1. TRANSACTIONS TAB */}
        {activeTab === 'Transactions' && (
          <View>
            {monthlyTransactions.length === 0 ? (
              <Card style={styles.emptyState}>
                <AlertCircle size={30} color={t.colors.textFaint} />
                <Text style={styles.emptyStateText}>No transactions recorded for this month</Text>
              </Card>
            ) : (
              <Card style={styles.listCard}>
                {monthlyTransactions.map((tx, index) => renderTxRow(tx, index))}
              </Card>
            )}
          </View>
        )}

        {/* 2. CATEGORIES TAB */}
        {activeTab === 'Categories' && (
          <View>
            {renderPieChart()}

            <Text style={styles.sectionHeading}>Category breakdown</Text>

            {categoryData.list.length === 0 ? (
              <Card style={styles.emptyStateCompact}>
                <Text style={styles.emptyStateTextCompact}>No category spends this month</Text>
              </Card>
            ) : (
              categoryData.list.map(group => {
                const isExpanded = expandedCategories[group.category] || false;
                const sharePercentage = categoryData.totalSpent > 0
                  ? ((group.total / categoryData.totalSpent) * 100).toFixed(1)
                  : '0.0';

                return (
                  <Card key={group.category} style={styles.accordionCard}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      style={styles.accordionHeader}
                      onPress={() => toggleCategory(group.category)}
                    >
                      <CategoryIcon category={group.category} size={42} />
                      <View style={styles.accordionTextBox}>
                        <Text style={styles.accordionTitle} numberOfLines={1}>{group.category}</Text>
                        <Text style={styles.accordionSubtitle} numberOfLines={1}>
                          {group.txs.length} {group.txs.length === 1 ? 'transaction' : 'transactions'} · {sharePercentage}% of spends
                        </Text>
                      </View>
                      <View style={styles.accordionHeaderRight}>
                        <Text style={styles.accordionTotalAmount}>{formatCurrency(group.total)}</Text>
                        {isExpanded ? (
                          <ChevronUp size={15} color={t.colors.textFaint} />
                        ) : (
                          <ChevronDown size={15} color={t.colors.textFaint} />
                        )}
                      </View>
                    </TouchableOpacity>

                    {isExpanded && (
                      <View style={styles.accordionContentBox}>
                        {group.txs.map(tx => (
                          <TouchableOpacity
                            key={tx.id}
                            activeOpacity={0.7}
                            style={styles.nestedTxRow}
                            onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'AccountLedger' })}
                          >
                            <View style={styles.nestedTxLeft}>
                              <Text style={styles.nestedTxMerchant} numberOfLines={1}>{tx.merchant}</Text>
                              <Text style={styles.nestedTxDate}>{formatDate(tx.date)} at {formatTime(tx.date)}</Text>
                            </View>
                            <Text style={styles.nestedTxAmount}>−{formatCurrency(tx.amount)}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </Card>
                );
              })
            )}
          </View>
        )}

        {/* 3. MERCHANTS TAB */}
        {activeTab === 'Merchants' && (
          <View>
            <Text style={styles.sectionHeading}>Merchant breakdown</Text>

            {merchantData.length === 0 ? (
              <Card style={styles.emptyStateCompact}>
                <Text style={styles.emptyStateTextCompact}>No merchant spends this month</Text>
              </Card>
            ) : (
              merchantData.map(group => {
                const isExpanded = expandedMerchants[group.merchant] || false;

                return (
                  <Card key={group.merchant} style={styles.accordionCard}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      style={styles.accordionHeader}
                      onPress={() => toggleMerchant(group.merchant)}
                    >
                      <CategoryIcon category={group.txs[0]?.category || ''} size={42} />
                      <View style={styles.accordionTextBox}>
                        <Text style={styles.accordionTitle} numberOfLines={1}>{group.merchant}</Text>
                        <Text style={styles.accordionSubtitle}>
                          {group.txs.length} {group.txs.length === 1 ? 'transaction' : 'transactions'}
                        </Text>
                      </View>
                      <View style={styles.accordionHeaderRight}>
                        <Text style={styles.accordionTotalAmount}>{formatCurrency(group.total)}</Text>
                        {isExpanded ? (
                          <ChevronUp size={15} color={t.colors.textFaint} />
                        ) : (
                          <ChevronDown size={15} color={t.colors.textFaint} />
                        )}
                      </View>
                    </TouchableOpacity>

                    {isExpanded && (
                      <View style={styles.accordionContentBox}>
                        {group.txs.map(tx => (
                          <TouchableOpacity
                            key={tx.id}
                            activeOpacity={0.7}
                            style={styles.nestedTxRow}
                            onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'AccountLedger' })}
                          >
                            <CategoryIcon category={tx.category} size={32} />
                            <View style={[styles.nestedTxLeft, styles.nestedTxLeftWithIcon]}>
                              <Text style={styles.nestedTxCategoryTag}>{tx.category}</Text>
                              <Text style={styles.nestedTxDate}>{formatDate(tx.date)} at {formatTime(tx.date)}</Text>
                            </View>
                            <Text style={styles.nestedTxAmount}>−{formatCurrency(tx.amount)}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </Card>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Edit limit / outstanding (card) or balance (bank) */}
      <Modal visible={editVisible} transparent animationType="slide" onRequestClose={() => setEditVisible(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{isCard ? 'Limit & outstanding' : 'Edit balance'}</Text>
              <IconButton size={34} onPress={() => setEditVisible(false)}>
                <X size={17} color={t.colors.text} />
              </IconButton>
            </View>
            {isCard ? (
              <>
                <Text style={styles.fieldLabel}>Total credit limit (₹)</Text>
                <TextInput
                  value={editLimit}
                  onChangeText={setEditLimit}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 300000"
                  placeholderTextColor={t.colors.placeholder}
                  style={styles.fieldInput}
                />
                <Text style={styles.fieldHint}>Change this when the bank increases (or lowers) your limit.</Text>
                <Text style={styles.fieldLabel}>Current outstanding (₹)</Text>
                <TextInput
                  value={editOutstanding}
                  onChangeText={setEditOutstanding}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 50000"
                  placeholderTextColor={t.colors.placeholder}
                  style={styles.fieldInput}
                />
                <Text style={styles.fieldHint}>
                  Amount you owe today (from your card app or statement). New spends add to it, payments reduce it.
                </Text>
                <Text style={styles.previewText}>
                  Available limit: {formatRounded(Math.max(0, (parseFloat(editLimit) || 0) - (parseFloat(editOutstanding) || 0)))}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>Current balance (₹)</Text>
                <TextInput
                  value={editBalance}
                  onChangeText={setEditBalance}
                  keyboardType="decimal-pad"
                  placeholderTextColor={t.colors.placeholder}
                  style={styles.fieldInput}
                />
                <Text style={styles.fieldHint}>Only transactions after today change it.</Text>
              </>
            )}
            <GradientButton title="Save" onPress={saveEdit} style={styles.sheetSave} height={50} />
          </View>
        </View>
      </Modal>

      {/* Transfer between accounts */}
      <Modal visible={transferVisible} transparent animationType="slide" onRequestClose={() => setTransferVisible(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Transfer</Text>
              <IconButton size={34} onPress={() => setTransferVisible(false)}>
                <X size={17} color={t.colors.text} />
              </IconButton>
            </View>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.actionBtn} activeOpacity={0.8} onPress={() => setTransferOut(true)}>
                <Text style={[styles.actionText, transferOut && { fontWeight: '700' }]}>{transferOut ? '● ' : '○ '}From this account</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, styles.actionBtnGap]} activeOpacity={0.8} onPress={() => setTransferOut(false)}>
                <Text style={[styles.actionText, !transferOut && { fontWeight: '700' }]}>{!transferOut ? '● ' : '○ '}Into this account</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.fieldLabel}>{transferOut ? 'To' : 'From'}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {otherAccounts.map(a => (
                <TouchableOpacity
                  key={a.id}
                  activeOpacity={0.8}
                  onPress={() => setTransferOther(a.id)}
                  style={[styles.actionBtn, styles.actionBtnGap, transferOther === a.id && { borderColor: a.color, borderWidth: 2 }]}
                >
                  <Text style={styles.actionText} numberOfLines={1}>
                    {a.type === 'cash' ? a.name : `${a.name} •${a.number}`}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {otherAccounts.length === 0 && <Text style={styles.fieldHint}>Add another account (or a Cash account) in Settings first.</Text>}
            <Text style={styles.fieldLabel}>Amount (₹)</Text>
            <TextInput
              value={transferAmount}
              onChangeText={setTransferAmount}
              keyboardType="decimal-pad"
              placeholder="e.g. 2000"
              placeholderTextColor={t.colors.placeholder}
              style={styles.fieldInput}
            />
            <Text style={styles.fieldHint}>Both sides are recorded as a transfer and are not counted as spend or income.</Text>
            <GradientButton title="Transfer" onPress={saveTransfer} style={styles.sheetSave} height={50} />
          </View>
        </View>
      </Modal>

      {/* Replace expired card */}
      <Modal visible={replaceVisible} transparent animationType="slide" onRequestClose={() => setReplaceVisible(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Replace card</Text>
              <IconButton size={34} onPress={() => setReplaceVisible(false)}>
                <X size={17} color={t.colors.text} />
              </IconButton>
            </View>
            <Text style={styles.fieldHint}>
              Got a new card because •{account.number} expired or was reissued? Enter the new card's last digits. Limit, outstanding and all
              old transactions stay on this card; SMS for •{account.number} are shown as the expired card.
            </Text>
            <Text style={styles.fieldLabel}>New card · last 3–4 digits</Text>
            <TextInput
              value={newCardNumber}
              onChangeText={setNewCardNumber}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="e.g. 9843"
              placeholderTextColor={t.colors.placeholder}
              style={styles.fieldInput}
            />
            <GradientButton title="Use new card" onPress={saveNewCard} style={styles.sheetSave} height={50} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (t: Theme) => StyleSheet.create({
  // Card figures + actions
  figuresRow: {
    flexDirection: 'row',
    columnGap: 8,
    marginTop: 14,
  },
  figureTile: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  figureLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: t.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  figureValue: {
    fontSize: 15,
    fontWeight: '800',
    color: t.colors.text,
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    marginTop: 10,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    minWidth: 0,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  actionBtnGap: {
    marginLeft: 8,
  },
  actionText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: t.colors.accent,
  },
  pastCards: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 8,
    marginHorizontal: 2,
  },
  expiredTag: {
    fontSize: 11,
    fontWeight: '700',
    color: t.colors.warning,
    marginTop: 2,
  },
  // Bottom sheets
  sheetBackdrop: {
    flex: 1,
    backgroundColor: t.colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: t.colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: t.colors.border,
    marginTop: 10,
    marginBottom: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: t.colors.text,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: t.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 14,
    marginBottom: 7,
  },
  fieldInput: {
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
    borderRadius: t.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
    color: t.colors.text,
  },
  fieldHint: {
    fontSize: 12,
    lineHeight: 17,
    color: t.colors.textMuted,
    marginTop: 6,
  },
  previewText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: t.colors.credit,
    marginTop: 14,
  },
  sheetSave: {
    marginTop: 20,
  },
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 24,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: t.colors.bg,
  },
  errorText: {
    fontSize: 16,
    fontWeight: '700',
    color: t.colors.text,
    marginTop: 12,
    marginBottom: 20,
  },
  errorBtn: {
    alignSelf: 'stretch',
    marginHorizontal: 24,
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
    paddingHorizontal: 12,
  },
  headerSpacer: {
    width: 42,
    height: 42,
  },
  // Bank-card hero
  heroShadow: {
    marginTop: 16,
    borderRadius: t.radius.xl,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: t.dark ? 0.45 : 0.3,
    shadowRadius: 18,
    elevation: 8,
  },
  heroCard: {
    minHeight: 170,
    borderRadius: t.radius.xl,
    padding: 18,
    justifyContent: 'space-between',
  },
  heroRing: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 28,
    borderColor: 'rgba(255,255,255,0.08)',
    right: -60,
    bottom: -80,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: t.colors.heroText,
    marginRight: 10,
  },
  heroLabel: {
    fontSize: 12,
    color: t.colors.heroMuted,
    marginTop: 16,
  },
  heroBalance: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.8,
    color: t.colors.heroText,
    marginTop: 2,
  },
  limitBox: {
    marginTop: 12,
  },
  limitTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: t.colors.heroGlass,
    overflow: 'hidden',
  },
  limitFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: t.colors.heroText,
  },
  limitTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    columnGap: 8,
    marginTop: 6,
  },
  limitTextMain: {
    flex: 1,
  },
  limitText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: t.colors.heroMuted,
  },
  heroBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  heroNumber: {
    flexShrink: 1,
    marginRight: 8,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: t.colors.heroText,
  },
  heroType: {
    fontSize: 13,
    color: t.colors.heroMuted,
  },
  // Month Navigator
  monthNavigator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  monthLabel: {
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
    fontSize: 15,
    fontWeight: '700',
    color: t.colors.text,
  },
  // Summary tiles
  summaryRow: {
    flexDirection: 'row',
    marginTop: 14,
    columnGap: 10,
  },
  summaryTile: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  summaryLabel: {
    fontSize: 12,
    color: t.colors.textMuted,
  },
  summaryAmount: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 3,
  },
  // Segmented control
  segTrack: {
    flexDirection: 'row',
    backgroundColor: t.colors.bg2,
    borderRadius: t.radius.md,
    padding: 4,
    marginTop: 14,
    marginBottom: 12,
  },
  segButton: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 11,
  },
  segButtonActive: {
    backgroundColor: t.colors.surface,
    ...cardShadow(t, 1),
  },
  segText: {
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.textMuted,
  },
  segTextActive: {
    color: t.colors.text,
  },
  // Empty states
  emptyState: {
    paddingVertical: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateText: {
    fontSize: 13,
    color: t.colors.textMuted,
    textAlign: 'center',
    marginTop: 10,
    fontWeight: '500',
  },
  emptyStateCompact: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyStateTextCompact: {
    fontSize: 12.5,
    color: t.colors.textMuted,
    fontWeight: '500',
  },
  // Transaction rows
  listCard: {
    paddingVertical: 2,
    paddingHorizontal: 14,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
  },
  txTextDetails: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  txMerchantName: {
    fontSize: 14.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  txMeta: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  smsPreview: {
    fontSize: 11,
    color: t.colors.textFaint,
    marginTop: 2,
    fontStyle: 'italic',
  },
  txRowRight: {
    alignItems: 'flex-end',
  },
  txAmountText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  txTime: {
    fontSize: 11,
    fontWeight: '500',
    color: t.colors.textFaint,
    marginTop: 2,
  },
  debitText: {
    color: t.colors.debit,
  },
  creditText: {
    color: t.colors.credit,
  },
  // Donut chart
  chartCard: {
    marginBottom: 4,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  chartWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartInnerLabel: {
    position: 'absolute',
    left: 20,
    right: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartInnerPercent: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: t.colors.text,
    textAlign: 'center',
  },
  chartInnerSub: {
    fontSize: 9.5,
    color: t.colors.textMuted,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginTop: 1,
  },
  legendContainer: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  legendEmpty: {
    fontSize: 12.5,
    color: t.colors.textMuted,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  legendIndicator: {
    width: 9,
    height: 9,
    borderRadius: 3,
    marginRight: 7,
  },
  legendText: {
    flex: 1,
    fontSize: 12.5,
    color: t.colors.text,
    marginRight: 6,
  },
  legendBold: {
    fontSize: 12.5,
    fontWeight: '700',
    color: t.colors.text,
  },
  // Accordions
  sectionHeading: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: t.colors.text,
    marginTop: 18,
    marginBottom: 10,
  },
  accordionCard: {
    paddingVertical: 2,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  accordionTextBox: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  accordionTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  accordionSubtitle: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  accordionHeaderRight: {
    alignItems: 'flex-end',
  },
  accordionTotalAmount: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: t.colors.text,
    marginBottom: 2,
  },
  accordionContentBox: {
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
    paddingBottom: 4,
  },
  nestedTxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  nestedTxLeft: {
    flex: 1,
    paddingRight: 10,
  },
  nestedTxLeftWithIcon: {
    marginLeft: 10,
  },
  nestedTxMerchant: {
    fontSize: 13.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  nestedTxCategoryTag: {
    fontSize: 13.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  nestedTxDate: {
    fontSize: 11.5,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  nestedTxAmount: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: t.colors.debit,
  },
});
