import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useExpenses, isCounted } from '../context/ExpenseContext';
import {
  Wallet,
  Plus,
  ArrowDownLeft,
  CalendarDays,
  CreditCard,
  Building,
  Banknote,
  X,
  Check,
  RefreshCw,
  PiggyBank,
  ReceiptText,
  ChevronDown,
  ChevronRight,
} from 'lucide-react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme, cardShadow } from '../theme/palette';
import GradientView from '../theme/GradientView';
import {
  getCategoryColor,
} from '../theme/categories';
import { CategoryIcon, HeroCard, GradientButton, IconButton } from '../theme/components';
import MonthPickerModal, { startOfMonth } from '../theme/MonthPickerModal';
import NameModal from '../theme/NameModal';
import BankPicker from '../theme/BankPicker';
import UpcomingEmisCard from './loans/UpcomingEmisCard';
import PortfolioHomeCard from './investments/PortfolioHomeCard';
import CategoryDonut from '../theme/CategoryDonut';
import { showSmsPermissionHelp } from '../utils/smsPermissionHelp';
import { useProfile, firstName, initialOf } from '../context/ProfileContext';

// Card UI color options offered when creating an account (stored as user data on the account)
const CARD_COLORS = [
  '#0F52BA', // Dark Blue
  '#1E3F66', // Deep Slate
  '#3B7A57', // Forest Green
  '#8B0000', // Crimson
  '#5D2E8C', // Imperial Purple
  '#2E4053', // Charcoal
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Category icon in the category's theme color (kept for screens that import it). */

/** Scale a #RRGGBB color's channels (factor < 1 darkens, > 1 lightens). */
const shadeColor = (hex: string, factor: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * factor))).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};

const inr0 = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 });


const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

export default function DashboardScreen({ onNavigate }: { onNavigate: (screen: string, params?: any) => void }) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const {
    transactions,
    accounts,
    budget,
    addAccount,
    getAccountBalance,
    scanMessagesNow,
  } = useExpenses();

  // Active Card Filter
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  // Header inbox scan state
  const [scanning, setScanning] = useState(false);

  // Account Creation Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [acctName, setAcctName] = useState('');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctType, setAcctType] = useState<'bank' | 'credit_card' | 'cash'>('bank');
  const [openingBalance, setOpeningBalance] = useState('');
  const [totalLimit, setTotalLimit] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [selectedColor, setSelectedColor] = useState(CARD_COLORS[0]);

  // Month shown on the dashboard: defaults to this month, pick another from the calendar pill
  const [viewMonth, setViewMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [monthPickerVisible, setMonthPickerVisible] = useState(false);

  // Greeting name (set once, editable from Home or Settings)
  const { name: profileName, loaded: profileLoaded, setName: setProfileName } = useProfile();
  const [nameModalVisible, setNameModalVisible] = useState(false);
  const displayName = firstName(profileName);

  // Calculations
  const currentMonth = viewMonth.getMonth();
  const currentYear = viewMonth.getFullYear();

  // Filter transaction by month and by selected account card
  const getFilteredMonthlyTransactions = () => {
    return transactions.filter(tx => {
      const txDate = new Date(tx.date);
      const isThisMonth = txDate.getMonth() === currentMonth && txDate.getFullYear() === currentYear;
      const matchesAccount = !selectedAccountId || tx.accountId === selectedAccountId;
      return isThisMonth && matchesAccount;
    });
  };

  const monthlyTransactions = getFilteredMonthlyTransactions();

  // Transactions switched off ("Count as expense / income") stay out of totals, charts and budget
  const countedTransactions = monthlyTransactions.filter(isCounted);

  const totalIncome = countedTransactions
    .filter(tx => tx.type === 'credit')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalExpense = countedTransactions
    .filter(tx => tx.type === 'debit')
    .reduce((sum, tx) => sum + tx.amount, 0);

  // Calculate Net balance representing Cash on Hand (Bank totals) or active credit card totals
  const getNetBalance = () => {
    if (selectedAccountId) {
      const activeAcct = accounts.find(a => a.id === selectedAccountId);
      if (activeAcct) {
        return getAccountBalance(activeAcct);
      }
    }
    // Default overall balance: sum of bank balances
    const bankAccounts = accounts.filter(a => a.type !== 'credit_card');
    return bankAccounts.reduce((sum, acct) => sum + getAccountBalance(acct), 0);
  };

  const netBalance = getNetBalance();

  // Budget progress percentage (uses total monthly budget vs actual total spending)
  const budgetPercentage = budget.monthlyLimit > 0
    ? Math.min((totalExpense / budget.monthlyLimit) * 100, 100)
    : 0;
  const isBudgetExceeded = budget.monthlyLimit > 0 && totalExpense > budget.monthlyLimit;
  const hasBudget = budget.monthlyLimit > 0;
  const leftToSpend = budget.monthlyLimit - totalExpense;

  // Category distribution for chart
  const categoryTotals = countedTransactions
    .filter(tx => tx.type === 'debit')
    .reduce((acc, tx) => {
      acc[tx.category] = (acc[tx.category] || 0) + tx.amount;
      return acc;
    }, {} as Record<string, number>);

  const totalDebitForChart = Object.values(categoryTotals).reduce((sum, val) => sum + val, 0);

  const donutData = Object.keys(categoryTotals).map(category => {
    const value = categoryTotals[category] || 0;
    const percentage = totalDebitForChart > 0 ? (value / totalDebitForChart) * 100 : 0;
    return {
      category,
      value,
      percentage,
      color: getCategoryColor(category),
    };
  }).filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value);

  // Save Account trigger
  const handleCreateAccount = async () => {
    if (!acctName.trim()) {
      alert('Please select your bank, or choose "Other bank" and type its name');
      return;
    }
    if (acctType !== 'cash' && (!acctNumber.trim() || acctNumber.trim().length < 3)) {
      alert('Please enter the last 3 or 4 digits of your account/card');
      return;
    }

    const startBalance = parseFloat(openingBalance) || 0;
    const credLimit = parseFloat(totalLimit) || 0;

    if (acctType !== 'credit_card' && startBalance < 0) {
      alert('Opening balance cannot be negative');
      return;
    }
    if (acctType === 'credit_card' && credLimit <= 0) {
      alert('Please enter a valid Credit Limit');
      return;
    }
    const owed = parseFloat(outstanding) || 0;
    if (acctType === 'credit_card' && (owed < 0 || owed > credLimit)) {
      alert('Current outstanding must be between 0 and the credit limit');
      return;
    }

    try {
      await addAccount({
        name: acctType === 'cash' ? (acctName.trim() || 'Cash') : acctName.trim(),
        number: acctType === 'cash' ? '' : acctNumber.trim(),
        type: acctType,
        openingBalance: acctType !== 'credit_card' ? startBalance : 0,
        totalLimit: acctType === 'credit_card' ? credLimit : 0,
        openingOutstanding: acctType === 'credit_card' ? owed : undefined,
        color: selectedColor,
      });

      // Reset Form
      setAcctName('');
      setAcctNumber('');
      setOpeningBalance('');
      setTotalLimit('');
      setOutstanding('');
      setModalVisible(false);
    } catch (err: any) {
      alert(err.message || 'Failed to create account');
    }
  };

  // Header refresh button: scan the SMS inbox for new transactions
  const handleScanInbox = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      // Refresh button = full scan of every SMS on the phone
      const res = await scanMessagesNow({ full: true });
      Alert.alert(
        'Inbox scanned',
        res.imported > 0
          ? `Added ${res.imported} new transaction${res.imported === 1 ? '' : 's'} ` +
              `(${new Date(res.importedFrom).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ` +
              `${new Date(res.importedTo).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}) ` +
              `from ${res.scanned} messages. ${res.duplicates} were already in your ledger.`
          : `No new transactions. ${res.scanned} messages checked, ${res.bankLike} bank alerts, all already in your ledger.`
      );
    } catch (e: any) {
      if (showSmsPermissionHelp(e)) return;
      Alert.alert(
        'Scan failed',
        e?.message || 'Failed to scan messages. Please ensure SMS permissions are granted in device settings.'
      );
    } finally {
      setScanning(false);
    }
  };


  const getBudgetBarColor = () => {
    if (budget.monthlyLimit <= 0) return t.colors.heroText;
    const ratio = totalExpense / budget.monthlyLimit;
    if (ratio >= 1) return t.colors.debit;
    if (ratio >= 0.85) return t.colors.warning;
    return t.colors.heroText;
  };

  // Filter ledger list based on active card
  const getRecentFilteredTransactions = () => {
    const list = selectedAccountId
      ? transactions.filter(tx => tx.accountId === selectedAccountId)
      : transactions;
    return list.slice(0, 6);
  };

  const recentTransactions = getRecentFilteredTransactions();

  // Spending / income breakdown page for the month (and account) shown on Home
  const openCategoryView = (type: 'debit' | 'credit') =>
    onNavigate('CategoryView', { month: viewMonth.toISOString(), accountId: selectedAccountId, type, backTab: 'Dashboard' });

  const selectedAccount = selectedAccountId ? accounts.find(a => a.id === selectedAccountId) : undefined;
  const allBankBalance = accounts
    .filter(a => a.type !== 'credit_card')
    .reduce((sum, a) => sum + getAccountBalance(a), 0);

  const [spentWhole, spentPaise] = totalExpense.toFixed(2).split('.');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
    >
      {/* Greeting header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerLeft}
          activeOpacity={0.75}
          onPress={() => setNameModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={displayName ? 'Edit your name' : 'Add your name'}
        >
          <GradientView colors={t.gradients.hero} style={styles.avatar}>
            {displayName ? (
              <Text style={styles.avatarInitial}>{initialOf(displayName)}</Text>
            ) : (
              <Wallet size={20} color="#FFFFFF" />
            )}
          </GradientView>
          <View style={styles.greetingBox}>
            <Text style={styles.greetingText}>{getGreeting()}</Text>
            {displayName ? (
              <Text style={styles.titleText} numberOfLines={1}>
                {displayName} 👋
              </Text>
            ) : (
              <Text style={styles.titleText} numberOfLines={1}>
                Your Money
              </Text>
            )}
            {profileLoaded && !displayName && <Text style={styles.addNameText}>Tap to add your name</Text>}
          </View>
        </TouchableOpacity>
        <View style={styles.headerRight}>
          <IconButton onPress={handleScanInbox}>
            {scanning ? (
              <ActivityIndicator size="small" color={t.colors.text} />
            ) : (
              <RefreshCw size={19} color={t.colors.text} />
            )}
          </IconButton>
        </View>
      </View>

      {/* Hero: this month's spend + budget — tap to open the ledger */}
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => onNavigate('Transactions', { month: viewMonth.toISOString() })}
        accessibilityRole="button"
        accessibilityLabel="Open ledger"
      >
      <HeroCard style={styles.hero}>
        <View style={styles.heroTopRow}>
          <Text style={styles.heroLabel} numberOfLines={1}>
            Spent in {MONTH_NAMES[currentMonth]}
          </Text>
          <TouchableOpacity
            style={styles.glassPill}
            activeOpacity={0.8}
            onPress={() => setMonthPickerVisible(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Select month"
          >
            <CalendarDays size={13} color={t.colors.heroText} />
            <Text style={styles.glassPillText}>
              {MONTH_NAMES[currentMonth].slice(0, 3)} {currentYear}
            </Text>
            <ChevronDown size={13} color={t.colors.heroText} />
          </TouchableOpacity>
        </View>

        <Text style={styles.heroAmount}>
          ₹{inr0(Number(spentWhole))}
          <Text style={styles.heroAmountDecimals}>.{spentPaise}</Text>
        </Text>

        <View style={styles.heroBalanceRow}>
          <View style={styles.glassPillSmall}>
            <Wallet size={12} color={t.colors.heroText} />
            <Text style={styles.glassPillText} numberOfLines={1}>
              {selectedAccount
                ? `${selectedAccount.name} available`
                : 'Net cash (liquid)'}
              {' '}
              <Text style={styles.glassPillStrong}>
                ₹{netBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Text>
            </Text>
          </View>
        </View>

        {/* Monthly allowance monitor */}
        <View style={styles.budgetHeaderRow}>
          <Text style={styles.heroMeta}>Monthly budget</Text>
          <Text style={styles.heroMetaStrong}>
            {hasBudget
              ? `₹${inr0(totalExpense)} of ₹${inr0(budget.monthlyLimit)}`
              : 'Not set'}
          </Text>
        </View>
        {hasBudget ? (
          <View style={styles.heroBarTrack}>
            <View
              style={[
                styles.heroBarFill,
                { width: `${budgetPercentage}%`, backgroundColor: getBudgetBarColor() },
              ]}
            />
          </View>
        ) : null}
        <Text style={[styles.heroStatusMsg, isBudgetExceeded && styles.heroStatusMsgAlert]}>
          {budget.monthlyLimit === 0
            ? 'Set a monthly budget in Settings to track your allowance'
            : isBudgetExceeded
              ? 'Budget limit exceeded! Control your expenses.'
              : `${(100 - budgetPercentage).toFixed(0)}% of monthly budget remaining`}
        </Text>

        <View style={styles.glassBoxRow}>
          {/* Income → income page (pie chart by income category + list) */}
          <TouchableOpacity
            style={styles.glassBox}
            activeOpacity={0.75}
            onPress={() => openCategoryView('credit')}
            accessibilityRole="button"
            accessibilityLabel="Open income breakdown"
          >
            <View style={styles.glassBoxLabelRow}>
              <ArrowDownLeft size={13} color={t.colors.heroMuted} />
              <Text style={styles.glassBoxLabel}>Income</Text>
              <ChevronRight size={13} color={t.colors.heroMuted} style={styles.glassBoxChevron} />
            </View>
            <Text style={styles.glassBoxValue} numberOfLines={1}>+₹{inr0(totalIncome)}</Text>
          </TouchableOpacity>
          <View style={[styles.glassBox, styles.glassBoxGap]}>
            {hasBudget ? (
              <>
                <View style={styles.glassBoxLabelRow}>
                  <PiggyBank size={13} color={t.colors.heroMuted} />
                  <Text style={styles.glassBoxLabel}>
                    {leftToSpend >= 0 ? 'Left to spend' : 'Over budget by'}
                  </Text>
                </View>
                <Text style={styles.glassBoxValue} numberOfLines={1}>₹{inr0(Math.abs(leftToSpend))}</Text>
              </>
            ) : (
              <>
                <View style={styles.glassBoxLabelRow}>
                  <ReceiptText size={13} color={t.colors.heroMuted} />
                  <Text style={styles.glassBoxLabel}>Transactions</Text>
                </View>
                <Text style={styles.glassBoxValue} numberOfLines={1}>{monthlyTransactions.length}</Text>
              </>
            )}
          </View>
        </View>
      </HeroCard>
      </TouchableOpacity>

      {/* Accounts & Cards */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Accounts & Cards</Text>
        <TouchableOpacity style={styles.linkBtn} onPress={() => setModalVisible(true)}>
          <Plus size={14} color={t.colors.link} />
          <Text style={styles.linkText}>Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.cardsScroll}
        contentContainerStyle={styles.cardsScrollContent}
      >
        {/* All accounts filter tile */}
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.allAcctCard, selectedAccountId === null && styles.allAcctCardActive]}
          onPress={() => setSelectedAccountId(null)}
        >
          <View style={styles.bankCardTopRow}>
            <Text style={styles.allAcctTitle} numberOfLines={1}>All Bank Accounts</Text>
            <View style={styles.allAcctIcon}>
              <Wallet size={16} color={t.colors.accent} />
            </View>
          </View>
          <View>
            <Text style={styles.allAcctMeta}>Combined liquid balance</Text>
            <Text style={styles.allAcctBalance} numberOfLines={1}>₹{inr0(allBankBalance)}</Text>
          </View>
          <Text style={styles.allAcctTypeLabel}>LIQUID CASH</Text>
        </TouchableOpacity>

        {accounts.map(acct => {
          const bal = getAccountBalance(acct);
          const isSelected = selectedAccountId === acct.id;
          const isCredit = acct.type === 'credit_card';
          const availablePct = acct.totalLimit > 0 ? (bal / acct.totalLimit) * 100 : 0;

          return (
            <TouchableOpacity
              key={acct.id}
              activeOpacity={0.85}
              style={styles.bankCardTouch}
              onPress={() => onNavigate('AccountLedger', acct.id)}
            >
              <GradientView
                colors={[shadeColor(acct.color, 1.2), shadeColor(acct.color, 0.55)]}
                style={[styles.bankCard, isSelected && styles.bankCardActive]}
              >
                <View pointerEvents="none" style={styles.bankCardRing} />

                <View style={styles.bankCardTopRow}>
                  <Text style={styles.bankCardTitle} numberOfLines={1}>{acct.name}</Text>
                  {acct.type === 'cash' ? (
                    <Banknote size={18} color="#FFFFFF" />
                  ) : acct.type === 'bank' ? (
                    <Building size={18} color="#FFFFFF" />
                  ) : (
                    <CreditCard size={18} color="#FFFFFF" />
                  )}
                </View>

                <View>
                  <Text style={styles.bankCardLabel}>{isCredit ? 'Available limit' : 'Balance'}</Text>
                  <Text style={styles.bankCardBalance} numberOfLines={1}>₹{inr0(bal)}</Text>
                </View>

                <View>
                  {isCredit ? (
                    <View style={styles.miniCardProgressBox}>
                      <View style={styles.miniCardProgressBg}>
                        <View
                          style={[
                            styles.miniCardProgressFill,
                            { width: `${acct.totalLimit > 0 ? Math.max(0, Math.min(availablePct, 100)) : 0}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.miniCardProgressText}>
                        {acct.totalLimit > 0 ? availablePct.toFixed(0) : 0}% available
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.bankCardBottomRow}>
                    <Text style={styles.bankCardMeta}>•••• {acct.number}</Text>
                    <Text style={styles.bankCardMeta} numberOfLines={1}>
                      {isCredit
                        ? `Due ₹${inr0(Math.max(0, acct.totalLimit - bal))} · Limit ₹${inr0(acct.totalLimit)}`
                        : 'Bank savings'}
                    </Text>
                  </View>
                </View>
              </GradientView>
            </TouchableOpacity>
          );
        })}

        {/* Add account tile */}
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.addAcctCard}
          onPress={() => setModalVisible(true)}
        >
          <View style={styles.addAcctIcon}>
            <Plus size={20} color={t.colors.accent} />
          </View>
          <Text style={styles.addAcctText}>Add account</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Recent transactions */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Recent</Text>
        <TouchableOpacity onPress={() => onNavigate('Transactions')}>
          <Text style={styles.linkText}>See all</Text>
        </TouchableOpacity>
      </View>

      {recentTransactions.length === 0 ? (
        <View style={[styles.card, styles.emptyCard]}>
          <Text style={styles.emptyText}>No transactions logged for this account filter</Text>
        </View>
      ) : (
        <View style={[styles.card, styles.txListCard]}>
          {recentTransactions.map((tx, index) => {
            const isCredit = tx.type === 'credit';
            const txAccount = accounts.find(a => a.id === tx.accountId);

            return (
              <TouchableOpacity
                key={tx.id}
                activeOpacity={0.7}
                style={[styles.txRow, index > 0 && styles.txRowDivider]}
                onPress={() => onNavigate('TransactionDetails', { id: tx.id, backTab: 'Dashboard' })}
              >
                <CategoryIcon category={tx.category} size={44} />
                <View style={styles.txInfo}>
                  <Text style={styles.txName} numberOfLines={1}>{tx.merchant}</Text>
                  <Text style={styles.txMeta} numberOfLines={1}>
                    {tx.category} · {txAccount ? (txAccount.type === 'cash' ? 'Cash' : `${txAccount.name.split(' ')[0]} •${txAccount.number}`) : 'Cash'}
                  </Text>
                </View>
                <View style={styles.txRight}>
                  <Text style={[styles.txAmount, isCredit ? styles.creditText : styles.debitText]}>
                    {isCredit ? '+' : '−'}₹{inr0(tx.amount)}
                  </Text>
                  <Text style={styles.txTime}>
                    {new Date(tx.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Upcoming EMIs (only when Loan Tracker is enabled and there are active loans) */}
      <UpcomingEmisCard onNavigate={onNavigate} />

      {/* Portfolio (only when Investments is enabled and there are holdings) */}
      <PortfolioHomeCard onNavigate={onNavigate} />

      {/* Category spending split */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Category Spending Split</Text>
      </View>
      <TouchableOpacity activeOpacity={0.85} style={styles.card} onPress={() => openCategoryView('debit')}>
        <CategoryDonut
          slices={donutData.map(d => ({ category: d.category, total: d.value }))}
          label="Spent"
          caption={`${MONTH_NAMES[currentMonth].slice(0, 3)} ${currentYear}`}
          emptyText="No expenses logged under this filter"
        />
      </TouchableOpacity>

      <NameModal
        visible={nameModalVisible}
        initialName={profileName}
        onSave={setProfileName}
        onClose={() => setNameModalVisible(false)}
      />

      {/* Calendar month picker for the hero */}
      <MonthPickerModal
        visible={monthPickerVisible}
        value={viewMonth}
        onSelect={m => setViewMonth(startOfMonth(m))}
        onClose={() => setMonthPickerVisible(false)}
      />

      {/* Bottom sheet for Creating New Account */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />

            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Account / Credit Card</Text>
              <IconButton size={36} onPress={() => setModalVisible(false)}>
                <X size={18} color={t.colors.text} />
              </IconButton>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormScroll} keyboardShouldPersistTaps="handled">

              {/* Account Type Selector */}
              <Text style={styles.label}>Account Type</Text>
              <View style={styles.formTypeRow}>
                <TouchableOpacity
                  style={[styles.formTypeBtn, acctType === 'bank' && styles.formTypeBtnActiveBank]}
                  onPress={() => setAcctType('bank')}
                >
                  <Building size={16} color={acctType === 'bank' ? t.colors.accent : t.colors.textMuted} />
                  <Text style={[styles.formTypeText, acctType === 'bank' && styles.formTypeTextActive]}>Bank Account</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.formTypeBtn, styles.formTypeBtnGap, acctType === 'credit_card' && styles.formTypeBtnActiveCredit]}
                  onPress={() => setAcctType('credit_card')}
                >
                  <CreditCard size={16} color={acctType === 'credit_card' ? t.colors.debit : t.colors.textMuted} />
                  <Text style={[styles.formTypeText, acctType === 'credit_card' && styles.formTypeTextActive]}>Credit Card</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.formTypeBtn, styles.formTypeBtnGap, acctType === 'cash' && styles.formTypeBtnActiveBank]}
                  onPress={() => setAcctType('cash')}
                >
                  <Banknote size={16} color={acctType === 'cash' ? t.colors.accent : t.colors.textMuted} />
                  <Text style={[styles.formTypeText, acctType === 'cash' && styles.formTypeTextActive]}>Cash</Text>
                </TouchableOpacity>
              </View>

              {acctType !== 'cash' && (<>
              {/* Account Name */}
              <Text style={styles.label}>{acctType === 'bank' ? 'Bank' : 'Card Issuer'}</Text>
              <BankPicker
                value={acctName}
                onChange={setAcctName}
                accountType={acctType}
                fieldStyle={styles.inputContainer}
                inputStyle={styles.formInput}
              />

              {/* Account Number Last 4 digits */}
              <Text style={styles.label}>Last 3-4 Digits (To Match SMS Parsing)</Text>
              <View style={styles.inputContainer}>
                <Text style={styles.prefixDigitText}>•••• *</Text>
                <TextInput
                  placeholder="8504"
                  placeholderTextColor={t.colors.placeholder}
                  keyboardType="number-pad"
                  maxLength={4}
                  value={acctNumber}
                  onChangeText={setAcctNumber}
                  style={styles.formInput}
                />
              </View>

              </>)}

              {/* Opening balance / Credit limit fields */}
              {acctType !== 'credit_card' ? (
                <>
                  <Text style={styles.label}>{acctType === 'cash' ? 'Cash in hand now (₹)' : 'Current balance (₹)'} · only new transactions change it</Text>
                  <View style={styles.inputContainer}>
                    <Text style={styles.prefixDigitText}>₹</Text>
                    <TextInput
                      placeholder="e.g. 10000"
                      placeholderTextColor={t.colors.placeholder}
                      keyboardType="decimal-pad"
                      value={openingBalance}
                      onChangeText={setOpeningBalance}
                      style={styles.formInput}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.label}>Total Credit Limit (₹)</Text>
                  <View style={styles.inputContainer}>
                    <Text style={styles.prefixDigitText}>₹</Text>
                    <TextInput
                      placeholder="e.g. 300000"
                      placeholderTextColor={t.colors.placeholder}
                      keyboardType="decimal-pad"
                      value={totalLimit}
                      onChangeText={setTotalLimit}
                      style={styles.formInput}
                    />
                  </View>
                  <Text style={styles.label}>Current outstanding (₹) · amount you owe today</Text>
                  <View style={styles.inputContainer}>
                    <Text style={styles.prefixDigitText}>₹</Text>
                    <TextInput
                      placeholder="e.g. 50000 (0 if fully paid)"
                      placeholderTextColor={t.colors.placeholder}
                      keyboardType="decimal-pad"
                      value={outstanding}
                      onChangeText={setOutstanding}
                      style={styles.formInput}
                    />
                  </View>
                  {(parseFloat(totalLimit) || 0) > 0 && (
                    <Text style={styles.formHint}>
                      Available limit: ₹{inr0(Math.max(0, (parseFloat(totalLimit) || 0) - (parseFloat(outstanding) || 0)))}
                      {' '}· new spends add to outstanding, payments reduce it
                    </Text>
                  )}
                </>
              )}

              {/* Card Style Color Swatches */}
              <Text style={styles.label}>Choose Card UI Theme Color</Text>
              <View style={styles.colorPaletteRow}>
                {CARD_COLORS.map(color => (
                  <TouchableOpacity
                    key={color}
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: color },
                      selectedColor === color && styles.colorSwatchActive,
                    ]}
                    onPress={() => setSelectedColor(color)}
                  >
                    {selectedColor === color ? <Check size={14} color="#FFFFFF" /> : null}
                  </TouchableOpacity>
                ))}
              </View>

              {/* Save Trigger */}
              <GradientButton
                title="Activate Account/Card"
                onPress={handleCreateAccount}
                style={styles.saveBtn}
              />

            </ScrollView>

          </View>
        </View>
      </Modal>

    </ScrollView>
  );
}

const makeStyles = (t: Theme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  contentContainer: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 24,
  },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarInitial: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  greetingBox: {
    flexShrink: 1,
  },
  addNameText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: t.colors.link,
    marginTop: 1,
  },
  greetingText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: t.colors.textMuted,
  },
  titleText: {
    fontSize: 18,
    fontWeight: '700',
    color: t.colors.text,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  // Hero
  hero: {
    marginTop: 18,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.heroMuted,
    marginRight: 8,
  },
  glassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: t.colors.heroGlass,
    borderRadius: t.radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  glassPillSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: t.colors.heroGlass,
    borderRadius: t.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  glassPillText: {
    color: t.colors.heroText,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
    flexShrink: 1,
  },
  glassPillStrong: {
    fontWeight: '800',
  },
  heroAmount: {
    color: t.colors.heroText,
    fontSize: 40,
    fontWeight: '700',
    letterSpacing: -1,
    marginTop: 6,
  },
  heroAmountDecimals: {
    fontSize: 22,
    color: t.colors.heroMuted,
    letterSpacing: -0.5,
  },
  heroBalanceRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  budgetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
  },
  heroMeta: {
    fontSize: 12,
    color: t.colors.heroMuted,
    fontWeight: '500',
  },
  heroMetaStrong: {
    fontSize: 12,
    color: t.colors.heroText,
    fontWeight: '700',
  },
  heroBarTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
    marginTop: 7,
  },
  heroBarFill: {
    height: '100%',
    borderRadius: 99,
  },
  heroStatusMsg: {
    fontSize: 11.5,
    color: t.colors.heroMuted,
    fontWeight: '500',
    marginTop: 7,
  },
  heroStatusMsgAlert: {
    color: t.colors.heroText,
    fontWeight: '700',
  },
  glassBoxRow: {
    flexDirection: 'row',
    marginTop: 14,
  },
  glassBox: {
    flex: 1,
    backgroundColor: t.colors.heroGlass,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  glassBoxGap: {
    marginLeft: 10,
  },
  glassBoxLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  glassBoxChevron: {
    marginLeft: 'auto',
  },
  glassBoxLabel: {
    fontSize: 11.5,
    color: t.colors.heroMuted,
    fontWeight: '500',
    marginLeft: 5,
  },
  glassBoxValue: {
    fontSize: 17,
    fontWeight: '700',
    color: t.colors.heroText,
    letterSpacing: -0.5,
    marginTop: 2,
  },

  // Sections
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: t.colors.text,
    letterSpacing: -0.2,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  linkText: {
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.link,
    marginLeft: 2,
  },
  card: {
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.xl,
    borderWidth: 1,
    borderColor: t.colors.border,
    padding: 16,
    ...cardShadow(t),
  },

  // Accounts & Cards
  cardsScroll: {
    marginHorizontal: -18,
  },
  cardsScrollContent: {
    paddingHorizontal: 18,
    paddingVertical: 4,
  },
  allAcctCard: {
    width: 200,
    height: 150,
    borderRadius: t.radius.xl,
    padding: 16,
    marginRight: 12,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
    justifyContent: 'space-between',
    ...cardShadow(t),
  },
  allAcctCardActive: {
    borderWidth: 2,
    borderColor: t.colors.accent,
  },
  allAcctIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: t.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allAcctTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: t.colors.text,
    marginRight: 8,
  },
  allAcctMeta: {
    fontSize: 11,
    color: t.colors.textMuted,
    fontWeight: '500',
  },
  allAcctBalance: {
    fontSize: 22,
    fontWeight: '700',
    color: t.colors.text,
    letterSpacing: -0.5,
    marginTop: 1,
  },
  allAcctTypeLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: t.colors.textMuted,
    letterSpacing: 0.6,
  },
  bankCardTouch: {
    marginRight: 12,
    borderRadius: t.radius.xl,
    ...cardShadow(t),
  },
  bankCard: {
    width: 228,
    height: 150,
    borderRadius: t.radius.xl,
    padding: 16,
    justifyContent: 'space-between',
  },
  bankCardActive: {
    borderWidth: 2,
    borderColor: t.colors.accent2,
  },
  bankCardRing: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 26,
    borderColor: 'rgba(255,255,255,0.08)',
    right: -60,
    bottom: -70,
  },
  bankCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bankCardTitle: {
    flex: 1,
    color: t.colors.heroText,
    fontSize: 14,
    fontWeight: '700',
    marginRight: 8,
  },
  bankCardLabel: {
    color: t.colors.heroMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  bankCardBalance: {
    color: t.colors.heroText,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 1,
  },
  bankCardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bankCardMeta: {
    color: t.colors.heroMuted,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  miniCardProgressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  miniCardProgressBg: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderRadius: 99,
    overflow: 'hidden',
    marginRight: 8,
  },
  miniCardProgressFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: t.colors.heroText,
  },
  miniCardProgressText: {
    fontSize: 10.5,
    color: t.colors.heroMuted,
    fontWeight: '600',
  },
  addAcctCard: {
    width: 120,
    height: 150,
    borderRadius: t.radius.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: t.colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addAcctIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: t.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addAcctText: {
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.text,
    marginTop: 8,
  },

  // Recent transactions
  txListCard: {
    paddingVertical: 4,
    paddingHorizontal: 14,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  txRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: t.colors.border,
  },
  txInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  txName: {
    fontSize: 14.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  txMeta: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  txRight: {
    alignItems: 'flex-end',
  },
  txAmount: {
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
  emptyCard: {
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
    color: t.colors.textMuted,
    fontSize: 12.5,
  },

  // Donut

  // Bottom sheet
  modalBg: {
    flex: 1,
    backgroundColor: t.colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: t.colors.surface,
    borderTopLeftRadius: t.radius.xxl,
    borderTopRightRadius: t.radius.xxl,
    maxHeight: '88%',
    paddingBottom: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: t.colors.border,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 99,
    backgroundColor: t.colors.border,
    marginTop: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  modalTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: t.colors.text,
    marginRight: 12,
  },
  modalFormScroll: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    color: t.colors.textMuted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  formTypeRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  formTypeBtn: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: t.colors.surface2,
    borderRadius: t.radius.md,
    borderWidth: 1.5,
    borderColor: t.colors.border,
  },
  formTypeBtnGap: {
    marginLeft: 10,
  },
  formTypeBtnActiveBank: {
    backgroundColor: t.colors.accentSoft,
    borderColor: t.colors.accent,
  },
  formTypeBtnActiveCredit: {
    backgroundColor: t.colors.debitSoft,
    borderColor: t.colors.debit,
  },
  formTypeText: {
    fontSize: 13,
    color: t.colors.textMuted,
    fontWeight: '600',
    marginLeft: 6,
  },
  formTypeTextActive: {
    color: t.colors.text,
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
    marginBottom: 16,
    backgroundColor: t.colors.surface2,
  },
  inputIcon: {
    marginRight: 8,
  },
  prefixDigitText: {
    fontSize: 14,
    color: t.colors.text,
    fontWeight: '700',
    marginRight: 6,
  },
  formHint: {
    fontSize: 12.5,
    color: t.colors.credit,
    fontWeight: '600',
    marginTop: -6,
    marginBottom: 14,
  },
  formInput: {
    flex: 1,
    fontSize: 14.5,
    color: t.colors.text,
    padding: 0,
    fontWeight: '500',
  },
  colorPaletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 20,
    marginTop: 4,
  },
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorSwatchActive: {
    borderColor: t.colors.text,
  },
  saveBtn: {
    marginTop: 8,
  },
});
