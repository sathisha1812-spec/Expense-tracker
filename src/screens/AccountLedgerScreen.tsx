import React, { useState, useMemo } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  ScrollView, 
  FlatList,
  Dimensions
} from 'react-native';
import { 
  ArrowLeft, 
  ChevronLeft, 
  ChevronRight, 
  CreditCard, 
  Building, 
  TrendingDown, 
  TrendingUp, 
  Tag, 
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  AlertCircle
} from 'lucide-react-native';
import { Svg, Path, Circle, G, Text as SvgText } from 'react-native-svg';
import { useExpenses } from '../context/ExpenseContext';
import { Transaction, Account } from '../types';

interface AccountLedgerScreenProps {
  accountId: string;
  onBack: () => void;
  onNavigate?: (screen: string, params?: any) => void;
}

// Category configuration colors
const CATEGORY_COLORS: Record<string, string> = {
  Food: '#FF5733',       // Coral Red
  Shopping: '#E0115F',   // Ruby
  Travel: '#33C4FF',     // Sky Blue
  Utilities: '#FFBF00',  // Amber Yellow
  Others: '#8E44AD',     // Amethyst Purple
  Income: '#2ECC71',     // Emerald Green
};

const getCategoryColor = (category: string, index: number) => {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category];
  // Stable fallback colors for custom categories
  const fallbacks = ['#E67E22', '#1ABC9C', '#34495E', '#D35400', '#27AE60', '#2980B9', '#16A085', '#C0392B'];
  return fallbacks[index % fallbacks.length];
};

// Math helpers for SVG Pie Chart
const polarToCartesian = (centerX: number, centerY: number, radius: number, angleInDegrees: number) => {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
};

const getSlicePath = (cx: number, cy: number, radius: number, startAngle: number, endAngle: number) => {
  if (endAngle - startAngle >= 359.9) {
    return null; // Draw complete circle outside instead of path
  }
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  
  return [
    'M', cx, cy,
    'L', start.x, start.y,
    'A', radius, radius, 0, largeArcFlag, 1, end.x, end.y,
    'Z'
  ].join(' ');
};

type SectionTab = 'Transactions' | 'Categories' | 'Merchants';

export default function AccountLedgerScreen({ accountId, onBack, onNavigate }: AccountLedgerScreenProps) {
  const { transactions, accounts } = useExpenses();
  const [activeTab, setActiveTab] = useState<SectionTab>('Transactions');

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
      if (tx.type === 'debit') debits += tx.amount;
      else credits += tx.amount;
    });
    return { debits, credits };
  }, [monthlyTransactions]);

  // Category Spends calculations
  const categoryData = useMemo(() => {
    const debitTx = monthlyTransactions.filter(tx => tx.type === 'debit');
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
    const debitTx = monthlyTransactions.filter(tx => tx.type === 'debit');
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

  // Render SVG Pie (Donut) spending chart
  const renderPieChart = () => {
    const { list, totalSpent } = categoryData;

    if (totalSpent === 0) {
      return (
        <View style={styles.chartContainer}>
          <View style={styles.chartWrapper}>
            <Svg width={140} height={140} viewBox="0 0 140 140">
              <Circle cx={70} cy={70} r={55} fill="transparent" stroke="#E5E7EB" strokeWidth={14} />
            </Svg>
            <View style={styles.chartInnerLabel}>
              <Text style={styles.chartInnerPercent}>₹0</Text>
              <Text style={styles.chartInnerSub}>Spent</Text>
            </View>
          </View>
        </View>
      );
    }

    let accumulatedAngle = 0;
    const radius = 55;
    const strokeWidth = 14;
    const size = 140;
    const center = size / 2;
    const circumference = 2 * Math.PI * radius;

    // Convert list to percentage values
    const donutData = list.map((item, index) => ({
      category: item.category,
      value: item.total,
      percentage: (item.total / totalSpent) * 100,
      color: getCategoryColor(item.category, index)
    }));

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
            <Text style={styles.chartInnerPercent} numberOfLines={1}>
              ₹{totalSpent.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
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

  if (!account) {
    return (
      <View style={styles.errorContainer}>
        <AlertCircle size={40} color="#EF4444" />
        <Text style={styles.errorText}>Account not found</Text>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>Back to Dashboard</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Top Navigation Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBackBtn} onPress={onBack}>
          <ArrowLeft size={20} color="#1f2328" />
          <Text style={styles.headerBackText}>Back</Text>
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle} numberOfLines={1}>{account.name}</Text>
          <Text style={styles.headerSubtitle}>
            {account.type === 'bank' ? 'Bank Account' : 'Credit Card'} •••• *{account.number}
          </Text>
        </View>
        <View style={styles.rightHeaderActions}>
          {onNavigate && (
            <TouchableOpacity
              style={styles.headerTrendBtn}
              onPress={() => onNavigate('TrendView', { selectedAccountId: accountId })}
            >
              <TrendingUp size={16} color="#3b82d4" />
              <Text style={styles.headerTrendText}>Trends</Text>
            </TouchableOpacity>
          )}
          <View style={styles.headerIcon}>
            {account.type === 'bank' ? (
              <Building size={18} color={account.color} />
            ) : (
              <CreditCard size={18} color={account.color} />
            )}
          </View>
        </View>
      </View>

      {/* Month Navigation Control */}
      <View style={styles.monthNavigator}>
        <TouchableOpacity style={styles.navArrow} onPress={handlePrevMonth}>
          <ChevronLeft size={20} color="#1f2328" />
        </TouchableOpacity>
        <Text style={styles.monthLabel}>{formattedMonthYear}</Text>
        <TouchableOpacity style={styles.navArrow} onPress={handleNextMonth}>
          <ChevronRight size={20} color="#1f2328" />
        </TouchableOpacity>
      </View>

      {/* Inflow/Outflow Summary Box */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryItem}>
          <View style={[styles.summaryIconCircle, { backgroundColor: '#E8F5E9' }]}>
            <TrendingUp size={16} color="#2ECC71" />
          </View>
          <View>
            <Text style={styles.summaryLabel}>Inflow (Credits)</Text>
            <Text style={[styles.summaryAmount, { color: '#2ECC71' }]}>
              {formatCurrency(monthlySummary.credits)}
            </Text>
          </View>
        </View>
        
        <View style={styles.divider} />

        <View style={styles.summaryItem}>
          <View style={[styles.summaryIconCircle, { backgroundColor: '#FFEBEE' }]}>
            <TrendingDown size={16} color="#EF4444" />
          </View>
          <View>
            <Text style={styles.summaryLabel}>Outflow (Spends)</Text>
            <Text style={[styles.summaryAmount, { color: '#EF4444' }]}>
              {formatCurrency(monthlySummary.debits)}
            </Text>
          </View>
        </View>
      </View>

      {/* Segmented Tab Control */}
      <View style={styles.tabContainer}>
        {(['Transactions', 'Categories', 'Merchants'] as SectionTab[]).map(tab => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity 
              key={tab} 
              style={[styles.tabButton, isActive && styles.tabButtonActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabButtonText, isActive && styles.tabButtonTextActive]}>
                {tab}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Main Ledger Content Scroll Area */}
      <ScrollView style={styles.contentScroll} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        
        {/* 1. TRANSACTIONS TAB */}
        {activeTab === 'Transactions' && (
          <View>
            {monthlyTransactions.length === 0 ? (
              <View style={styles.emptyState}>
                <AlertCircle size={32} color="#9CA3AF" />
                <Text style={styles.emptyStateText}>No transactions recorded for this month</Text>
              </View>
            ) : (
              monthlyTransactions.map((tx) => {
                const isDebit = tx.type === 'debit';
                return (
                  <TouchableOpacity
                    key={tx.id}
                    style={styles.txRowCard}
                    onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'AccountLedger' })}
                  >
                    <View style={styles.txRowLeft}>
                      <View style={[
                        styles.categoryBadge,
                        { backgroundColor: getCategoryColor(tx.category, 0) + '20' }
                      ]}>
                        <Tag size={14} color={getCategoryColor(tx.category, 0)} />
                      </View>
                      <View style={styles.txTextDetails}>
                        <Text style={styles.txMerchantName} numberOfLines={1}>{tx.merchant}</Text>
                        <View style={styles.txMetaRow}>
                          <Text style={styles.txCategoryTag}>{tx.category}</Text>
                          <Text style={styles.txMetaDot}>•</Text>
                          <Text style={styles.txTimeText}>{formatDate(tx.date)} at {formatTime(tx.date)}</Text>
                        </View>
                        {tx.smsBody && (
                          <Text style={styles.smsPreview} numberOfLines={1}>
                            {tx.smsBody}
                          </Text>
                        )}
                      </View>
                    </View>
                    <View style={styles.txRowRight}>
                      <Text style={[
                        styles.txAmountText,
                        isDebit ? styles.debitText : styles.creditText
                      ]}>
                        {isDebit ? '-' : '+'}{formatCurrency(tx.amount)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}

        {/* 2. CATEGORIES TAB */}
        {activeTab === 'Categories' && (
          <View>
            {/* SVG Pie Representation */}
            {renderPieChart()}

            {/* List breakdown with expandables */}
            <View style={styles.listSection}>
              <Text style={styles.sectionHeading}>Category-wise Spend Breakdown</Text>
              
              {categoryData.list.length === 0 ? (
                <View style={styles.emptyStateCompact}>
                  <Text style={styles.emptyStateTextCompact}>No category spends this month</Text>
                </View>
              ) : (
                categoryData.list.map((group, index) => {
                  const isExpanded = expandedCategories[group.category] || false;
                  const groupColor = getCategoryColor(group.category, index);
                  const sharePercentage = categoryData.totalSpent > 0 
                    ? ((group.total / categoryData.totalSpent) * 100).toFixed(1) 
                    : '0.0';

                  return (
                    <View key={group.category} style={styles.collapsibleContainer}>
                      {/* Accordion Trigger Header */}
                      <TouchableOpacity 
                        style={styles.accordionHeader} 
                        onPress={() => toggleCategory(group.category)}
                      >
                        <View style={styles.accordionHeaderLeft}>
                          <View style={[styles.colorIndicatorCircle, { backgroundColor: groupColor }]} />
                          <View>
                            <Text style={styles.accordionTitle}>{group.category}</Text>
                            <Text style={styles.accordionSubtitle}>
                              {group.txs.length} {group.txs.length === 1 ? 'transaction' : 'transactions'} • {sharePercentage}% of spends
                            </Text>
                          </View>
                        </View>
                        <View style={styles.accordionHeaderRight}>
                          <Text style={styles.accordionTotalAmount}>{formatCurrency(group.total)}</Text>
                          {isExpanded ? (
                            <ChevronUp size={16} color="#57606a" style={styles.chevron} />
                          ) : (
                            <ChevronDown size={16} color="#57606a" style={styles.chevron} />
                          )}
                        </View>
                      </TouchableOpacity>

                      {/* Accordion Expandable Content */}
                      {isExpanded && (
                        <View style={styles.accordionContentBox}>
                          {group.txs.map((tx) => (
                            <TouchableOpacity
                              key={tx.id}
                              style={styles.nestedTxRow}
                              onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'AccountLedger' })}
                            >
                              <View style={styles.nestedTxLeft}>
                                <Text style={styles.nestedTxMerchant} numberOfLines={1}>{tx.merchant}</Text>
                                <Text style={styles.nestedTxDate}>{formatDate(tx.date)} at {formatTime(tx.date)}</Text>
                              </View>
                              <Text style={styles.nestedTxAmount}>-{formatCurrency(tx.amount)}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          </View>
        )}

        {/* 3. MERCHANTS TAB */}
        {activeTab === 'Merchants' && (
          <View>
            <View style={styles.listSection}>
              <Text style={styles.sectionHeading}>Merchant-wise Spend Breakdown</Text>

              {merchantData.length === 0 ? (
                <View style={styles.emptyStateCompact}>
                  <Text style={styles.emptyStateTextCompact}>No merchant spends this month</Text>
                </View>
              ) : (
                merchantData.map((group) => {
                  const isExpanded = expandedMerchants[group.merchant] || false;
                  
                  return (
                    <View key={group.merchant} style={styles.collapsibleContainer}>
                      {/* Accordion Trigger Header */}
                      <TouchableOpacity 
                        style={styles.accordionHeader} 
                        onPress={() => toggleMerchant(group.merchant)}
                      >
                        <View style={styles.accordionHeaderLeft}>
                          <View style={[styles.iconCircleCircle, { backgroundColor: '#F3F4F6' }]}>
                            <ShoppingBag size={14} color="#1F2328" />
                          </View>
                          <View>
                            <Text style={styles.accordionTitle} numberOfLines={1}>{group.merchant}</Text>
                            <Text style={styles.accordionSubtitle}>
                              {group.txs.length} {group.txs.length === 1 ? 'transaction' : 'transactions'}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.accordionHeaderRight}>
                          <Text style={styles.accordionTotalAmount}>{formatCurrency(group.total)}</Text>
                          {isExpanded ? (
                            <ChevronUp size={16} color="#57606a" style={styles.chevron} />
                          ) : (
                            <ChevronDown size={16} color="#57606a" style={styles.chevron} />
                          )}
                        </View>
                      </TouchableOpacity>

                      {/* Accordion Expandable Content */}
                      {isExpanded && (
                        <View style={styles.accordionContentBox}>
                          {group.txs.map((tx) => (
                            <TouchableOpacity
                              key={tx.id}
                              style={styles.nestedTxRow}
                              onPress={() => onNavigate && onNavigate('TransactionDetails', { id: tx.id, backTab: 'AccountLedger' })}
                            >
                              <View style={styles.nestedTxLeft}>
                                <Text style={styles.nestedTxCategoryTag}>{tx.category}</Text>
                                <Text style={styles.nestedTxDate}>{formatDate(tx.date)} at {formatTime(tx.date)}</Text>
                              </View>
                              <Text style={styles.nestedTxAmount}>-{formatCurrency(tx.amount)}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          </View>
        )}

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F7F8FA',
  },
  errorText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2328',
    marginTop: 12,
    marginBottom: 20,
  },
  backBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: '#3b82d4',
    borderRadius: 8,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  // Header Style
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  headerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerBackText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2328',
    marginLeft: 4,
  },
  headerTitleContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#57606a',
    marginTop: 2,
    fontWeight: '500',
  },
  headerIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  rightHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
  },
  headerTrendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82d41A',
    borderWidth: 1,
    borderColor: '#3b82d430',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    columnGap: 4,
  },
  headerTrendText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#3b82d4',
  },
  // Month Navigator
  monthNavigator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  navArrow: {
    padding: 6,
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
  },
  monthLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2328',
  },
  // Summary Bar
  summaryBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  summaryItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  summaryLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#57606a',
  },
  summaryAmount: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  divider: {
    width: 1,
    height: 28,
    backgroundColor: '#E5E7EB',
    marginHorizontal: 12,
  },
  // Segmented Tabs
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderColor: 'transparent',
  },
  tabButtonActive: {
    borderColor: '#3b82d4',
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#57606a',
  },
  tabButtonTextActive: {
    color: '#3b82d4',
    fontWeight: '700',
  },
  // Content scroll
  contentScroll: {
    flex: 1,
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateText: {
    fontSize: 13,
    color: '#57606a',
    textAlign: 'center',
    marginTop: 10,
    fontWeight: '500',
  },
  emptyStateCompact: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  emptyStateTextCompact: {
    fontSize: 12,
    color: '#57606a',
    fontWeight: '500',
  },
  // Transaction rows
  txRowCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  txRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10,
  },
  categoryBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  txTextDetails: {
    flex: 1,
  },
  txMerchantName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1F2328',
  },
  txMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  txCategoryTag: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3b82d4',
  },
  txMetaDot: {
    fontSize: 10,
    color: '#9CA3AF',
    marginHorizontal: 4,
  },
  txTimeText: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '500',
  },
  smsPreview: {
    fontSize: 10,
    color: '#8C95A0',
    marginTop: 3,
    fontStyle: 'italic',
  },
  txRowRight: {
    alignItems: 'flex-end',
  },
  txAmountText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  debitText: {
    color: '#EF4444',
  },
  creditText: {
    color: '#2ECC71',
  },
  // Pie Chart Styles
  chartContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 20,
    alignSelf: 'center',
  },
  chartSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginVertical: 20,
  },
  chartWrapper: {
    width: 140,
    height: 140,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  chartInnerLabel: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartInnerPercent: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1f2328',
    textAlign: 'center',
  },
  chartInnerSub: {
    fontSize: 9,
    color: '#57606a',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  legendContainer: {
    flex: 1,
    marginLeft: 16,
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
  // Expandable list items
  listSection: {
    paddingHorizontal: 16,
    marginTop: 10,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#57606a',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  collapsibleContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 8,
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: '#FFFFFF',
  },
  accordionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10,
  },
  colorIndicatorCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 10,
  },
  iconCircleCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  accordionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2328',
  },
  accordionSubtitle: {
    fontSize: 11,
    color: '#57606a',
    marginTop: 2,
    fontWeight: '500',
  },
  accordionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  accordionTotalAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2328',
    marginRight: 8,
  },
  chevron: {
    marginLeft: 2,
  },
  accordionContentBox: {
    backgroundColor: '#F9FAFB',
    borderTopWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingBottom: 4,
  },
  nestedTxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  nestedTxLeft: {
    flex: 1,
    paddingRight: 10,
  },
  nestedTxMerchant: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1F2328',
  },
  nestedTxCategoryTag: {
    fontSize: 12,
    fontWeight: '600',
    color: '#3b82d4',
  },
  nestedTxDate: {
    fontSize: 10.5,
    color: '#57606a',
    marginTop: 2,
  },
  nestedTxAmount: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#EF4444',
  },
});
