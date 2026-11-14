import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  Modal, 
  TextInput,
  Dimensions 
} from 'react-native';
import { Svg, Circle, G } from 'react-native-svg';
import { useExpenses } from '../context/ExpenseContext';
import { Transaction, Account } from '../types';
import { 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  Plus, 
  ArrowRight,
  Coffee,
  ShoppingBag,
  Car,
  Tv,
  HelpCircle,
  PiggyBank,
  CreditCard,
  Building,
  X,
  Check
} from 'lucide-react-native';

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#FF9500',
  Shopping: '#AF52DE',
  Travel: '#5AC8FA',
  Utilities: '#FF2D55',
  Income: '#34C759',
  Others: '#8E8E93',
};

const CARD_COLORS = [
  '#0F52BA', // Dark Blue
  '#1E3F66', // Deep Slate
  '#3B7A57', // Forest Green
  '#8B0000', // Crimson
  '#5D2E8C', // Imperial Purple
  '#2E4053', // Charcoal
];

export const getCategoryIcon = (category: string, size = 18) => {
  switch (category) {
    case 'Food':
      return <Coffee size={size} color={CATEGORY_COLORS.Food || '#FF9500'} />;
    case 'Shopping':
      return <ShoppingBag size={size} color={CATEGORY_COLORS.Shopping || '#AF52DE'} />;
    case 'Travel':
      return <Car size={size} color={CATEGORY_COLORS.Travel || '#5AC8FA'} />;
    case 'Utilities':
      return <Tv size={size} color={CATEGORY_COLORS.Utilities || '#FF2D55'} />;
    case 'Income':
      return <PiggyBank size={size} color={CATEGORY_COLORS.Income || '#34C759'} />;
    default:
      return <HelpCircle size={size} color={CATEGORY_COLORS.Others || '#8E8E93'} />;
  }
};

export default function DashboardScreen({ onNavigate }: { onNavigate: (screen: string, params?: any) => void }) {
  const {
    transactions, 
    accounts, 
    categories, 
    budget, 
    addAccount, 
    getAccountBalance 
  } = useExpenses();

  // Active Card Filter
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  // Account Creation Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [acctName, setAcctName] = useState('');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctType, setAcctType] = useState<'bank' | 'credit_card'>('bank');
  const [openingBalance, setOpeningBalance] = useState('');
  const [totalLimit, setTotalLimit] = useState('');
  const [selectedColor, setSelectedColor] = useState(CARD_COLORS[0]);

  // Calculations
  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();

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

  const totalIncome = monthlyTransactions
    .filter(tx => tx.type === 'credit')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalExpense = monthlyTransactions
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
    const bankAccounts = accounts.filter(a => a.type === 'bank');
    return bankAccounts.reduce((sum, acct) => sum + getAccountBalance(acct), 0);
  };

  const netBalance = getNetBalance();

  // Budget progress percentage (uses total monthly budget vs actual total spending)
  const budgetPercentage = budget.monthlyLimit > 0
    ? Math.min((totalExpense / budget.monthlyLimit) * 100, 100)
    : 0;
  const isBudgetExceeded = budget.monthlyLimit > 0 && totalExpense > budget.monthlyLimit;

  // Category distribution for chart
  const categoryTotals = monthlyTransactions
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
      color: CATEGORY_COLORS[category] || '#8E8E93',
    };
  }).filter(d => d.value > 0);

  // Save Account trigger
  const handleCreateAccount = async () => {
    if (!acctName.trim()) {
      alert('Please enter an Account/Bank name');
      return;
    }
    if (!acctNumber.trim() || acctNumber.trim().length < 3) {
      alert('Please enter the last 3 or 4 digits of your account/card');
      return;
    }

    const startBalance = parseFloat(openingBalance) || 0;
    const credLimit = parseFloat(totalLimit) || 0;

    if (acctType === 'bank' && startBalance < 0) {
      alert('Opening balance cannot be negative');
      return;
    }
    if (acctType === 'credit_card' && credLimit <= 0) {
      alert('Please enter a valid Credit Limit');
      return;
    }

    try {
      await addAccount({
        name: acctName.trim(),
        number: acctNumber.trim(),
        type: acctType,
        openingBalance: acctType === 'bank' ? startBalance : 0,
        totalLimit: acctType === 'credit_card' ? credLimit : 0,
        color: selectedColor,
      });

      // Reset Form
      setAcctName('');
      setAcctNumber('');
      setOpeningBalance('');
      setTotalLimit('');
      setModalVisible(false);
    } catch (err: any) {
      alert(err.message || 'Failed to create account');
    }
  };

  const renderDonutChart = () => {
    if (donutData.length === 0) {
      return (
        <View style={styles.emptyChartContainer}>
          <Text style={styles.emptyChartText}>No expenses logged under this filter</Text>
        </View>
      );
    }

    let accumulatedAngle = 0;
    const radius = 55;
    const strokeWidth = 14;
    const size = 140;
    const center = size / 2;
    const circumference = 2 * Math.PI * radius;

    return (
      <View style={styles.chartSection}>
        <View style={styles.chartWrapper}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <G rotation="-90" origin={`${center}, ${center}`}>
              {donutData.map((slice, index) => {
                const strokeDashoffset = circumference - (slice.percentage / 100) * circumference;
                const rotation = accumulatedAngle;
                accumulatedAngle += (slice.percentage / 100) * 360;

                return (
                  <Circle
                    key={index}
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={slice.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    fill="transparent"
                    transform={`rotate(${rotation} ${center} ${center})`}
                  />
                );
              })}
            </G>
          </Svg>
          <View style={styles.chartInnerLabel}>
            <Text style={styles.chartInnerPercent}>
              {budgetPercentage.toFixed(0)}%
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
                {slice.category}: <Text style={styles.legendBold}>₹{slice.value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const getBudgetBarColor = () => {
    if (budget.monthlyLimit <= 0) return '#3b82d4';
    const ratio = totalExpense / budget.monthlyLimit;
    if (ratio >= 1) return '#FF2D55';
    if (ratio >= 0.85) return '#FF9500';
    return '#34C759';
  };

  // Filter ledger list based on active card
  const getRecentFilteredTransactions = () => {
    const list = selectedAccountId 
      ? transactions.filter(tx => tx.accountId === selectedAccountId)
      : transactions;
    return list.slice(0, 6);
  };

  const recentTransactions = getRecentFilteredTransactions();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      
      {/* Welcome Banner */}
      <View style={styles.header}>
        <View>
          <Text style={styles.welcomeText}>Hi, Welcome Back!</Text>
          <Text style={styles.appName}>Smart Wallet</Text>
        </View>
        <TouchableOpacity style={styles.simButton} onPress={() => onNavigate('Simulator')}>
          <Text style={styles.simButtonText}>Simulate SMS</Text>
        </TouchableOpacity>
      </View>

      {/* Prominent Total Spends and Income display */}
      <View style={styles.balanceSummaryCard}>
        <View style={styles.summaryTopRow}>
          <View>
            <Text style={styles.summarySubLabel}>
              {selectedAccountId 
                ? `${accounts.find(a => a.id === selectedAccountId)?.name.toUpperCase()} AVAILABLE` 
                : 'NET CASH COMBINED (LIQUID)'}
            </Text>
            <Text style={styles.summaryBalanceVal}>
              ₹{netBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
          </View>
          <View style={styles.summaryWalletCircle}>
            <Wallet size={22} color="#FFFFFF" />
          </View>
        </View>

        <View style={styles.summaryDivider} />

        <View style={styles.summaryMetricsRow}>
          <View style={styles.summaryMetricItem}>
            <View style={styles.summaryMetricHeader}>
              <View style={[styles.miniIconCircle, { backgroundColor: '#EAF9EE' }]}>
                <TrendingUp size={12} color="#34C759" />
              </View>
              <Text style={styles.summaryMetricLabel}>Income</Text>
            </View>
            <Text style={[styles.summaryMetricVal, { color: '#34C759' }]}>
              +₹{totalIncome.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </Text>
          </View>

          <View style={styles.summaryMetricDivider} />

          <View style={styles.summaryMetricItem}>
            <View style={styles.summaryMetricHeader}>
              <View style={[styles.miniIconCircle, { backgroundColor: '#FEEBF0' }]}>
                <TrendingDown size={12} color="#FF2D55" />
              </View>
              <Text style={styles.summaryMetricLabel}>Total Spends</Text>
            </View>
            <Text style={[styles.summaryMetricVal, { color: '#FF2D55' }]}>
              -₹{totalExpense.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </Text>
          </View>
        </View>
      </View>

      {/* Budget Monitor Section */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Monthly Allowance Monitor</Text>
          <Text style={[styles.budgetLimitText, isBudgetExceeded && styles.redText]}>
            {budget.monthlyLimit > 0
              ? `₹${totalExpense.toLocaleString('en-IN', { maximumFractionDigits: 0 })} / ₹${budget.monthlyLimit.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
              : `₹${totalExpense.toLocaleString('en-IN', { maximumFractionDigits: 0 })} Spent`}
          </Text>
        </View>
        
        {/* Progress Bar */}
        <View style={styles.progressBarBg}>
          <View
            style={[
              styles.progressBarFill,
              {
                width: `${budgetPercentage}%`,
                backgroundColor: getBudgetBarColor()
              }
            ]}
          />
        </View>

        <View style={styles.budgetStatusRow}>
          <Text style={styles.budgetStatusMsg}>
            {budget.monthlyLimit === 0
              ? 'Set a monthly budget in Settings to track your allowance'
              : isBudgetExceeded
                ? '🚨 Budget limit exceeded! Control your expenses.'
                : `${(100 - budgetPercentage).toFixed(0)}% of monthly budget remaining`}
          </Text>
        </View>
      </View>

      {/* Recent Transactions with Horizontal Scroll */}
      <View style={styles.carouselHeaderRow}>
        <Text style={styles.carouselHeaderTitle}>Recent Spends</Text>
        <TouchableOpacity style={styles.viewAllBtn} onPress={() => onNavigate('Transactions')}>
          <Text style={styles.viewAllBtnText}>See All</Text>
          <ArrowRight size={14} color="#3b82d4" />
        </TouchableOpacity>
      </View>

      {recentTransactions.length === 0 ? (
        <View style={styles.emptyContainerCard}>
          <Text style={styles.noTxText}>No transactions logged for this account filter</Text>
        </View>
      ) : (
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false} 
          contentContainerStyle={styles.txHorizontalScroll}
        >
          {recentTransactions.map((tx) => {
            const isCredit = tx.type === 'credit';
            const txAccount = accounts.find(a => a.id === tx.accountId);

            return (
              <View key={tx.id} style={styles.horizontalTxCard}>
                <View style={styles.hzCardTopRow}>
                  <View style={styles.hzCardIconBg}>
                    {getCategoryIcon(tx.category, 16)}
                  </View>
                  <Text style={[
                    styles.hzCardAmountText,
                    isCredit ? styles.greenAmount : styles.redAmount
                  ]}>
                    {isCredit ? '+' : '-'}₹{tx.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                </View>

                <View style={styles.hzCardMiddleRow}>
                  <Text style={styles.hzCardMerchantText} numberOfLines={1}>
                    {tx.merchant}
                  </Text>
                </View>

                <View style={styles.hzCardBottomRow}>
                  <Text style={styles.hzCardDateText}>
                    {new Date(tx.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                  </Text>
                  <Text style={styles.hzCardAccountText} numberOfLines={1}>
                    {txAccount ? txAccount.name.split(' ')[0] : 'Cash'}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Accounts & Cards stacked Vertically below recent transactions */}
      <View style={styles.verticalHeaderRow}>
        <Text style={styles.verticalHeaderTitle}>Accounts & Credit Cards</Text>
        <TouchableOpacity style={styles.addCardBtn} onPress={() => setModalVisible(true)}>
          <Plus size={14} color="#3b82d4" style={{ marginRight: 4 }} />
          <Text style={styles.addCardBtnText}>Add Account</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.verticalAccountsList}>
        
        {/* All accounts filter widget */}
        <TouchableOpacity 
          style={[
            styles.verticalAccountCard, 
            { backgroundColor: '#1F2328', borderColor: '#E5E7EB' },
            selectedAccountId === null && styles.verticalAccountCardActive
          ]}
          onPress={() => setSelectedAccountId(null)}
        >
          <View style={styles.acctCardLeftRow}>
            <View style={styles.acctCardIconCircle}>
              <Wallet size={16} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.acctCardTitle}>All Bank Accounts</Text>
              <Text style={styles.acctCardMeta}>Combined liquid balance</Text>
            </View>
          </View>
          <View style={styles.acctCardRightRow}>
            <Text style={styles.acctCardBalanceText}>
              ₹{accounts.filter(a => a.type === 'bank').reduce((sum, a) => sum + getAccountBalance(a), 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </Text>
            <Text style={styles.acctCardTypeLabel}>LIQUID CASH</Text>
          </View>
        </TouchableOpacity>

        {accounts.map(acct => {
          const bal = getAccountBalance(acct);
          const isSelected = selectedAccountId === acct.id;
          
          return (
            <TouchableOpacity
              key={acct.id}
              style={[
                styles.verticalAccountCard,
                { backgroundColor: acct.color },
                isSelected && styles.verticalAccountCardActive
              ]}
              onPress={() => onNavigate('AccountLedger', acct.id)}
            >
              <View style={styles.acctCardLeftRow}>
                <View style={styles.acctCardIconCircle}>
                  {acct.type === 'bank' ? (
                    <Building size={16} color="#FFFFFF" />
                  ) : (
                    <CreditCard size={16} color="#FFFFFF" />
                  )}
                </View>
                <View style={styles.acctCardTextContainer}>
                  <Text style={styles.acctCardTitle} numberOfLines={1}>{acct.name}</Text>
                  <Text style={styles.acctCardMeta}>•••• *{acct.number}</Text>
                </View>
              </View>

              <View style={styles.acctCardRightRow}>
                <Text style={styles.acctCardBalanceText}>
                  ₹{bal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </Text>
                
                {acct.type === 'credit_card' ? (
                  <Text style={styles.acctCardTypeLabel}>
                    Limit: ₹{acct.totalLimit.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                ) : (
                  <Text style={styles.acctCardTypeLabel}>BANK SAVINGS</Text>
                )}
              </View>

              {/* Limit spent indicator inside credit cards */}
              {acct.type === 'credit_card' && (
                <View style={styles.miniCardProgressBox}>
                  <View style={styles.miniCardProgressBg}>
                    <View 
                      style={[
                        styles.miniCardProgressFill, 
                        { width: `${acct.totalLimit > 0 ? Math.min((bal / acct.totalLimit) * 100, 100) : 0}%` }
                      ]}
                    />
                  </View>
                  <Text style={styles.miniCardProgressText}>
                    Available Limit: {acct.totalLimit > 0 ? ((bal / acct.totalLimit) * 100).toFixed(0) : 0}%
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* SVG Category breakdown chart */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Category Spending Split</Text>
        {renderDonutChart()}
      </View>

      {/* Modal for Creating New Account */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Account / Credit Card</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeModalBtn}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormScroll}>
              
              {/* Account Type Selector */}
              <Text style={styles.label}>Account Type</Text>
              <View style={styles.formTypeRow}>
                <TouchableOpacity 
                  style={[styles.formTypeBtn, acctType === 'bank' && styles.formTypeBtnActiveBank]}
                  onPress={() => setAcctType('bank')}
                >
                  <Building size={16} color={acctType === 'bank' ? '#3b82d4' : '#57606a'} />
                  <Text style={[styles.formTypeText, acctType === 'bank' && styles.formTypeTextActive]}>Bank Account</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.formTypeBtn, acctType === 'credit_card' && styles.formTypeBtnActiveCredit]}
                  onPress={() => setAcctType('credit_card')}
                >
                  <CreditCard size={16} color={acctType === 'credit_card' ? '#FF2D55' : '#57606a'} />
                  <Text style={[styles.formTypeText, acctType === 'credit_card' && styles.formTypeTextActive]}>Credit Card</Text>
                </TouchableOpacity>
              </View>

              {/* Account Name */}
              <Text style={styles.label}>Bank / Card Name</Text>
              <View style={styles.inputContainer}>
                <Building size={18} color="#57606a" style={styles.inputIcon} />
                <TextInput
                  placeholder="e.g. SBI Bank, HDFC Card, Paytm Wallet"
                  placeholderTextColor="#8E8E93"
                  value={acctName}
                  onChangeText={setAcctName}
                  style={styles.formInput}
                />
              </View>

              {/* Account Number Last 4 digits */}
              <Text style={styles.label}>Last 3-4 Digits (To Match SMS Parsing)</Text>
              <View style={styles.inputContainer}>
                <Text style={styles.prefixDigitText}>•••• *</Text>
                <TextInput
                  placeholder="8504"
                  placeholderTextColor="#8E8E93"
                  keyboardType="number-pad"
                  maxLength={4}
                  value={acctNumber}
                  onChangeText={setAcctNumber}
                  style={styles.formInput}
                />
              </View>

              {/* Opening balance / Credit limit fields */}
              {acctType === 'bank' ? (
                <>
                  <Text style={styles.label}>Opening Balance / Starting Cash (₹)</Text>
                  <View style={styles.inputContainer}>
                    <Text style={styles.prefixDigitText}>₹</Text>
                    <TextInput
                      placeholder="e.g. 10000"
                      placeholderTextColor="#8E8E93"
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
                      placeholder="e.g. 150000"
                      placeholderTextColor="#8E8E93"
                      keyboardType="decimal-pad"
                      value={totalLimit}
                      onChangeText={setTotalLimit}
                      style={styles.formInput}
                    />
                  </View>
                </>
              )}

              {/* Card Style Color Swatches */}
              <Text style={styles.label}>Choose Card UI Theme Color</Text>
              <View style={styles.colorPaletteRow}>
                {CARD_COLORS.map(color => (
                  <TouchableOpacity
                    key={color}
                    style={[styles.colorSwatch, { backgroundColor: color }]}
                    onPress={() => setSelectedColor(color)}
                  >
                    {selectedColor === color && <Check size={14} color="#FFFFFF" />}
                  </TouchableOpacity>
                ))}
              </View>

              {/* Save Trigger */}
              <TouchableOpacity style={styles.saveBtn} onPress={handleCreateAccount}>
                <Text style={styles.saveBtnText}>Activate Account/Card</Text>
              </TouchableOpacity>

            </ScrollView>

          </View>
        </View>
      </Modal>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    marginTop: 8,
  },
  welcomeText: {
    fontSize: 13,
    color: '#57606a',
    fontWeight: '500',
  },
  appName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1f2328',
  },
  simButton: {
    backgroundColor: '#EAF4FC',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3b82d4',
  },
  simButtonText: {
    color: '#3b82d4',
    fontSize: 12,
    fontWeight: '600',
  },
  balanceSummaryCard: {
    backgroundColor: '#1F2328',
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summarySubLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
    opacity: 0.6,
    letterSpacing: 1.2,
  },
  summaryBalanceVal: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 4,
  },
  summaryWalletCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginVertical: 12,
  },
  summaryMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryMetricItem: {
    flex: 1,
  },
  summaryMetricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  miniIconCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  summaryMetricLabel: {
    fontSize: 11.5,
    color: '#FFFFFF',
    opacity: 0.7,
    fontWeight: '500',
  },
  summaryMetricVal: {
    fontSize: 15,
    fontWeight: '700',
  },
  summaryMetricDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginHorizontal: 12,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2328',
  },
  budgetLimitText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#57606a',
  },
  redText: {
    color: '#FF2D55',
  },
  progressBarBg: {
    height: 6,
    backgroundColor: '#E5E7EB',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  budgetStatusRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  budgetStatusMsg: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '500',
  },
  carouselHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    marginTop: 4,
  },
  carouselHeaderTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#57606a',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewAllBtnText: {
    fontSize: 12,
    color: '#3b82d4',
    fontWeight: '600',
    marginRight: 4,
  },
  txHorizontalScroll: {
    paddingRight: 16,
    marginBottom: 16,
    columnGap: 10,
    paddingVertical: 2,
  },
  horizontalTxCard: {
    width: 170,
    height: 90,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 10,
    backgroundColor: '#FFFFFF',
    justifyContent: 'space-between',
  },
  hzCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hzCardIconBg: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: '#F1F3F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hzCardAmountText: {
    fontSize: 13,
    fontWeight: '800',
  },
  hzCardMiddleRow: {
    marginTop: 4,
  },
  hzCardMerchantText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1f2328',
  },
  hzCardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  hzCardDateText: {
    fontSize: 10,
    color: '#8E8E93',
    fontWeight: '500',
  },
  hzCardAccountText: {
    fontSize: 9.5,
    color: '#57606a',
    fontWeight: '600',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    maxWidth: 80,
  },
  verticalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    marginTop: 4,
  },
  verticalHeaderTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#57606a',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  addCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addCardBtnText: {
    fontSize: 12,
    color: '#3b82d4',
    fontWeight: '700',
  },
  verticalAccountsList: {
    rowGap: 10,
    marginBottom: 16,
  },
  verticalAccountCard: {
    width: '100%',
    height: 70,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  verticalAccountCardActive: {
    borderColor: '#3b82d4',
    borderWidth: 2,
  },
  acctCardLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
    flex: 0.65,
  },
  acctCardIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acctCardTextContainer: {
    flex: 1,
  },
  acctCardTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  acctCardMeta: {
    color: '#FFFFFF',
    opacity: 0.8,
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  acctCardRightRow: {
    alignItems: 'flex-end',
    flex: 0.35,
  },
  acctCardBalanceText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
  },
  acctCardTypeLabel: {
    color: '#FFFFFF',
    opacity: 0.8,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  miniCardProgressBox: {
    position: 'absolute',
    bottom: 4,
    left: 56,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniCardProgressBg: {
    flex: 0.7,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 1,
    overflow: 'hidden',
  },
  miniCardProgressFill: {
    height: '100%',
    backgroundColor: '#34C759',
  },
  miniCardProgressText: {
    fontSize: 7.5,
    color: '#FFFFFF',
    opacity: 0.8,
    fontWeight: '600',
  },
  chartSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  chartWrapper: {
    width: 140,
    height: 140,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartInnerLabel: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartInnerPercent: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1f2328',
  },
  chartInnerSub: {
    fontSize: 9,
    color: '#57606a',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  legendContainer: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  legendIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  legendText: {
    fontSize: 11,
    color: '#1f2328',
    flexShrink: 1,
  },
  legendBold: {
    fontWeight: '700',
  },
  emptyChartContainer: {
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyChartText: {
    color: '#57606a',
    fontSize: 12,
  },
  noTxText: {
    textAlign: 'center',
    color: '#57606a',
    fontSize: 12.5,
  },
  emptyContainerCard: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '85%',
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2328',
  },
  closeModalBtn: {
    padding: 4,
  },
  modalFormScroll: {
    padding: 16,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57606a',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  formTypeRow: {
    flexDirection: 'row',
    columnGap: 10,
    marginBottom: 16,
  },
  formTypeBtn: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    columnGap: 6,
  },
  formTypeBtnActiveBank: {
    backgroundColor: '#EAF4FC',
    borderWidth: 1.5,
    borderColor: '#3b82d4',
  },
  formTypeBtnActiveCredit: {
    backgroundColor: '#FEEBF0',
    borderWidth: 1.5,
    borderColor: '#FF2D55',
  },
  formTypeText: {
    fontSize: 13,
    color: '#57606a',
    fontWeight: '600',
  },
  formTypeTextActive: {
    color: '#1f2328',
    fontWeight: '700',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    height: 40,
    paddingHorizontal: 12,
    marginBottom: 16,
    backgroundColor: '#FAF8FA',
  },
  inputIcon: {
    marginRight: 6,
  },
  prefixDigitText: {
    fontSize: 14,
    color: '#1f2328',
    fontWeight: '700',
    marginRight: 6,
  },
  formInput: {
    flex: 1,
    fontSize: 14,
    color: '#1f2328',
    padding: 0,
    fontWeight: '500',
  },
  colorPaletteRow: {
    flexDirection: 'row',
    columnGap: 10,
    marginBottom: 20,
    marginTop: 4,
  },
  colorSwatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBtn: {
    backgroundColor: '#1f2328',
    height: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  greenAmount: {
    color: '#34C759',
  },
  redAmount: {
    color: '#FF2D55',
  },
});
