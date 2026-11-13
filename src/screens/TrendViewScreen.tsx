import React, { useState, useMemo } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  ScrollView, 
  TextInput,
  Modal
} from 'react-native';
import { 
  ArrowLeft, 
  CreditCard, 
  Calendar, 
  Tag, 
  ShoppingBag, 
  TrendingUp, 
  Search,
  Check,
  X,
  Building,
  AlertCircle
} from 'lucide-react-native';
import { Svg, Rect, Text as SvgText, Line, G } from 'react-native-svg';
import { useExpenses } from '../context/ExpenseContext';
import { Account, Transaction } from '../types';

interface TrendViewScreenProps {
  initialParams?: {
    selectedAccountId?: string;
  } | null;
  onBack: () => void;
}

export default function TrendViewScreen({ initialParams, onBack }: TrendViewScreenProps) {
  const { transactions, accounts, categories } = useExpenses();

  // Filter States
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(() => {
    if (initialParams?.selectedAccountId) {
      return [initialParams.selectedAccountId];
    }
    return []; // Empty means ALL accounts/cards
  });
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [merchantSearch, setMerchantSearch] = useState<string>('');
  
  // Date Preset State
  const [datePreset, setDatePreset] = useState<'all' | 'last3m' | 'last6m' | 'custom'>('last6m');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Active overlay selector modal
  const [activeOverlay, setActiveOverlay] = useState<'accounts' | 'category' | 'date' | null>(null);

  // Toggle multiple accounts selection
  const handleToggleAccount = (id: string) => {
    setSelectedAccountIds(prev => {
      if (prev.includes(id)) {
        return prev.filter(item => item !== id);
      } else {
        return [...prev, id];
      }
    });
  };

  // Indian number formatting helper
  const formatCurrency = (amount: number, round = false) => {
    return '₹' + amount.toLocaleString('en-IN', {
      minimumFractionDigits: round ? 0 : 2,
      maximumFractionDigits: round ? 0 : 2,
    });
  };

  // Monthly Spending Trend Grouping Engine
  const trendData = useMemo(() => {
    // 1. Filter debit transactions based on active combined parameters
    const spends = transactions.filter(tx => {
      if (tx.type !== 'debit') return false;

      // Account filter (multi-select)
      if (selectedAccountIds.length > 0 && (!tx.accountId || !selectedAccountIds.includes(tx.accountId))) {
        return false;
      }

      // Category filter
      if (selectedCategory !== 'All' && tx.category !== selectedCategory) {
        return false;
      }

      // Merchant text search filter
      if (merchantSearch.trim() !== '') {
        const text = merchantSearch.toLowerCase().trim();
        const matchesMerchant = tx.merchant.toLowerCase().includes(text);
        const matchesBody = tx.smsBody ? tx.smsBody.toLowerCase().includes(text) : false;
        if (!matchesMerchant && !matchesBody) return false;
      }

      // Date Range Filters
      const txDate = new Date(tx.date);
      const now = new Date();

      if (datePreset === 'last3m') {
        const limit = new Date();
        limit.setMonth(now.getMonth() - 3);
        if (txDate < limit) return false;
      } else if (datePreset === 'last6m') {
        const limit = new Date();
        limit.setMonth(now.getMonth() - 6);
        if (txDate < limit) return false;
      } else if (datePreset === 'custom') {
        if (startDate) {
          const s = new Date(startDate);
          s.setHours(0, 0, 0, 0);
          if (isNaN(s.getTime()) || txDate < s) return false;
        }
        if (endDate) {
          const e = new Date(endDate);
          e.setHours(23, 59, 59, 999);
          if (isNaN(e.getTime()) || txDate > e) return false;
        }
      }

      return true;
    });

    // 2. Generate list of month keys to present a continuous visual flow
    const groups: Record<string, { label: string; total: number; key: string }> = {};
    const now = new Date();
    
    let monthsToGenerate = 6;
    if (datePreset === 'last3m') monthsToGenerate = 3;
    else if (datePreset === 'last6m') monthsToGenerate = 6;
    else if (datePreset === 'all') monthsToGenerate = 12; // Show last 12 months for general All Time

    // Seed empty groups
    if (datePreset !== 'custom') {
      for (let i = monthsToGenerate - 1; i >= 0; i--) {
        const d = new Date();
        d.setMonth(now.getMonth() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
        groups[key] = { label, total: 0, key };
      }
    }

    // Populate actual spending data
    spends.forEach(tx => {
      const d = new Date(tx.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

      if (!groups[key]) {
        groups[key] = { label, total: 0, key };
      }
      groups[key].total += tx.amount;
    });

    // Sort and return
    return Object.values(groups).sort((a, b) => a.key.localeCompare(b.key));
  }, [transactions, selectedAccountIds, selectedCategory, merchantSearch, datePreset, startDate, endDate]);

  // Aggregate stats
  const totalTrendSpends = useMemo(() => {
    return trendData.reduce((sum, item) => sum + item.total, 0);
  }, [trendData]);

  const maxMonthSpend = useMemo(() => {
    return Math.max(...trendData.map(d => d.total), 100);
  }, [trendData]);

  // Helper to render columns inside Svg
  const chartHeight = 160;
  const chartWidth = 320;

  return (
    <View style={styles.container}>
      {/* Header Area */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <ArrowLeft size={20} color="#1f2328" />
        </TouchableOpacity>
        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>Spending Trends</Text>
          <Text style={styles.headerSubtitle}>Month-on-Month spending analysis</Text>
        </View>
        <TrendingUp size={22} color="#3b82d4" />
      </View>

      {/* Mini Active Filter Summary Bar */}
      <View style={styles.filterSummaryArea}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.summaryScroll}>
          {/* Account Filter Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, selectedAccountIds.length > 0 && styles.filterBadgeActive]}
            onPress={() => setActiveOverlay('accounts')}
          >
            <CreditCard size={13} color={selectedAccountIds.length > 0 ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeText, selectedAccountIds.length > 0 && styles.filterBadgeTextActive]}>
              {selectedAccountIds.length === 0 
                ? 'All Accounts' 
                : selectedAccountIds.length === 1 
                  ? accounts.find(a => a.id === selectedAccountIds[0])?.name || '1 Account'
                  : `${selectedAccountIds.length} Accounts`}
            </Text>
          </TouchableOpacity>

          {/* Date Range Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, datePreset !== 'all' && styles.filterBadgeActive]}
            onPress={() => setActiveOverlay('date')}
          >
            <Calendar size={13} color={datePreset !== 'all' ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeText, datePreset !== 'all' && styles.filterBadgeTextActive]}>
              {datePreset === 'all' 
                ? 'All Time' 
                : datePreset === 'last3m' 
                  ? 'Last 3M' 
                  : datePreset === 'last6m' 
                    ? 'Last 6M' 
                    : 'Custom Range'}
            </Text>
          </TouchableOpacity>

          {/* Category Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, selectedCategory !== 'All' && styles.filterBadgeActive]}
            onPress={() => setActiveOverlay('category')}
          >
            <Tag size={13} color={selectedCategory !== 'All' ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeText, selectedCategory !== 'All' && styles.filterBadgeTextActive]}>
              {selectedCategory === 'All' ? 'All Categories' : selectedCategory}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Dynamic Merchant Text Search Input */}
      <View style={styles.searchBarBox}>
        <View style={styles.searchInputWrapper}>
          <Search size={16} color="#8E8E93" style={styles.searchIcon} />
          <TextInput
            placeholder="Filter by specific merchant (e.g., Swiggy, Uber)..."
            placeholderTextColor="#8E8E93"
            value={merchantSearch}
            onChangeText={setMerchantSearch}
            style={styles.merchantInput}
          />
          {merchantSearch.length > 0 && (
            <TouchableOpacity onPress={() => setMerchantSearch('')} style={styles.clearSearchBtn}>
              <X size={14} color="#8E8E93" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Visual Chart Content */}
      <ScrollView style={styles.mainScroll} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        
        {/* Trend Summary Card */}
        <View style={styles.chartCard}>
          <Text style={styles.chartCardTitle}>Monthly Spending Curve</Text>
          <Text style={styles.chartCardTotal}>{formatCurrency(totalTrendSpends)}</Text>
          <Text style={styles.chartCardSubtitle}>Total spends for selected filters</Text>

          {/* SVG Multi-Column Visualizer */}
          <View style={styles.svgWrapper}>
            {trendData.length === 0 ? (
              <View style={styles.chartEmpty}>
                <AlertCircle size={32} color="#9CA3AF" />
                <Text style={styles.chartEmptyText}>No spend data matching filters</Text>
              </View>
            ) : (
              <Svg width={chartWidth} height={chartHeight}>
                <G>
                  {/* Draw Horizontal Grid Lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, index) => {
                    const y = 20 + ratio * (chartHeight - 50);
                    return (
                      <Line 
                        key={index}
                        x1={10} 
                        y1={y} 
                        x2={chartWidth - 10} 
                        y2={y} 
                        stroke="#E5E7EB" 
                        strokeWidth={1} 
                        strokeDasharray="4 4"
                      />
                    );
                  })}

                  {/* Plot Columns */}
                  {trendData.map((item, i) => {
                    const columnWidth = Math.max(12, (chartWidth - 40) / trendData.length - 12);
                    const gap = (chartWidth - 40) / trendData.length;
                    const x = 20 + i * gap + (gap - columnWidth) / 2;

                    const barHeight = (item.total / maxMonthSpend) * (chartHeight - 60);
                    const y = chartHeight - 30 - barHeight;

                    return (
                      <G key={item.key}>
                        {/* Column Bar */}
                        <Rect
                          x={x}
                          y={y}
                          width={columnWidth}
                          height={Math.max(barHeight, 2)} // Min height 2px to show tiny values
                          fill="#3b82d4"
                          rx={4}
                        />
                        {/* Spending label above bar (only if there is any spend) */}
                        {item.total > 0 && (
                          <SvgText
                            x={x + columnWidth / 2}
                            y={Math.max(y - 6, 12)}
                            fontSize={8.5}
                            fontWeight="bold"
                            fill="#1F2328"
                            textAnchor="middle"
                          >
                            {formatCurrency(item.total, true)}
                          </SvgText>
                        )}
                        {/* Month Label */}
                        <SvgText
                          x={x + columnWidth / 2}
                          y={chartHeight - 12}
                          fontSize={9}
                          fontWeight="600"
                          fill="#57606a"
                          textAnchor="middle"
                        >
                          {item.label}
                        </SvgText>
                      </G>
                    );
                  })}
                </G>
              </Svg>
            )}
          </View>
        </View>

        {/* Detailed Breakdown Log */}
        <View style={styles.breakdownCard}>
          <Text style={styles.breakdownTitle}>Monthly Logs</Text>
          {trendData.length === 0 ? (
            <Text style={styles.emptyLogText}>No records found</Text>
          ) : (
            trendData.map(item => (
              <View key={item.key} style={styles.breakdownRow}>
                <View style={styles.breakdownRowLeft}>
                  <Calendar size={15} color="#57606a" style={{ marginRight: 8 }} />
                  <Text style={styles.breakdownMonthName}>{item.label}</Text>
                </View>
                <Text style={styles.breakdownRowAmount}>{formatCurrency(item.total)}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* MULTI-SELECT ACCOUNTS FILTER MODAL */}
      <Modal visible={activeOverlay === 'accounts'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Accounts</Text>
              <TouchableOpacity onPress={() => setActiveOverlay(null)}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>
            
            <TouchableOpacity 
              style={styles.allSelectOption}
              onPress={() => setSelectedAccountIds([])}
            >
              <Text style={styles.allSelectLabel}>All Accounts Combined</Text>
              {selectedAccountIds.length === 0 && <Check size={18} color="#3b82d4" />}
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
                      <Text style={styles.selectorRowName}>{acct.name} (*{acct.number})</Text>
                    </View>
                    {isChecked && <Check size={18} color="#3b82d4" />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity style={styles.modalApplyBtn} onPress={() => setActiveOverlay(null)}>
              <Text style={styles.modalApplyBtnText}>Apply Filter</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* SINGLE-SELECT CATEGORY FILTER MODAL */}
      <Modal visible={activeOverlay === 'category'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Category</Text>
              <TouchableOpacity onPress={() => setActiveOverlay(null)}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.selectorList}>
              <TouchableOpacity 
                style={styles.selectorRowItem}
                onPress={() => {
                  setSelectedCategory('All');
                  setActiveOverlay(null);
                }}
              >
                <Text style={[styles.selectorRowName, selectedCategory === 'All' && { color: '#3b82d4', fontWeight: '700' }]}>
                  All Categories
                </Text>
                {selectedCategory === 'All' && <Check size={18} color="#3b82d4" />}
              </TouchableOpacity>

              {categories.filter(c => c !== 'Income').map(cat => (
                <TouchableOpacity 
                  key={cat} 
                  style={styles.selectorRowItem}
                  onPress={() => {
                    setSelectedCategory(cat);
                    setActiveOverlay(null);
                  }}
                >
                  <Text style={[styles.selectorRowName, selectedCategory === cat && { color: '#3b82d4', fontWeight: '700' }]}>
                    {cat}
                  </Text>
                  {selectedCategory === cat && <Check size={18} color="#3b82d4" />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* DATE FILTER MODAL */}
      <Modal visible={activeOverlay === 'date'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Timeframe</Text>
              <TouchableOpacity onPress={() => setActiveOverlay(null)}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.selectorList}>
              {(['all', 'last3m', 'last6m', 'custom'] as const).map(preset => (
                <TouchableOpacity 
                  key={preset} 
                  style={styles.selectorRowItem}
                  onPress={() => setDatePreset(preset)}
                >
                  <Text style={[
                    styles.selectorRowName, 
                    datePreset === preset && { color: '#3b82d4', fontWeight: '700' }
                  ]}>
                    {preset === 'all' 
                      ? 'All Time' 
                      : preset === 'last3m' 
                        ? 'Last 3 Months' 
                        : preset === 'last6m' 
                          ? 'Last 6 Months' 
                          : 'Custom Date Range'}
                  </Text>
                  {datePreset === preset && <Check size={18} color="#3b82d4" />}
                </TouchableOpacity>
              ))}
            </ScrollView>

            {datePreset === 'custom' && (
              <View style={styles.customDateBox}>
                <Text style={styles.customDateLabel}>Start Date (YYYY-MM-DD)</Text>
                <TextInput
                  placeholder="e.g. 2026-06-01"
                  placeholderTextColor="#9CA3AF"
                  value={startDate}
                  onChangeText={setStartDate}
                  style={styles.customDateInput}
                  keyboardType="numeric"
                />
                
                <Text style={styles.customDateLabel}>End Date (YYYY-MM-DD)</Text>
                <TextInput
                  placeholder="e.g. 2026-11-30"
                  placeholderTextColor="#9CA3AF"
                  value={endDate}
                  onChangeText={setEndDate}
                  style={styles.customDateInput}
                  keyboardType="numeric"
                />
              </View>
            )}

            <TouchableOpacity style={styles.modalApplyBtn} onPress={() => setActiveOverlay(null)}>
              <Text style={styles.modalApplyBtnText}>Apply Timeframe</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  backBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    marginRight: 12,
  },
  headerTitleBox: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2328',
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#57606a',
    marginTop: 2,
    fontWeight: '500',
  },
  filterSummaryArea: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  summaryScroll: {
    paddingHorizontal: 16,
    columnGap: 8,
  },
  filterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    columnGap: 6,
  },
  filterBadgeActive: {
    borderColor: '#3b82d4',
    backgroundColor: '#3b82d410',
  },
  filterBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#57606a',
  },
  filterBadgeTextActive: {
    color: '#3b82d4',
  },
  // Merchant search bar
  searchBarBox: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 36,
  },
  searchIcon: {
    marginRight: 6,
  },
  merchantInput: {
    flex: 1,
    fontSize: 12,
    color: '#1F2328',
    padding: 0,
    fontWeight: '500',
  },
  clearSearchBtn: {
    padding: 4,
  },
  mainScroll: {
    flex: 1,
    padding: 16,
  },
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  chartCardTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#57606a',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  chartCardTotal: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1F2328',
    marginTop: 8,
  },
  chartCardSubtitle: {
    fontSize: 11,
    color: '#8E8E93',
    marginTop: 2,
    fontWeight: '500',
  },
  svgWrapper: {
    marginTop: 20,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartEmpty: {
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartEmptyText: {
    fontSize: 12,
    color: '#57606a',
    marginTop: 8,
    fontWeight: '500',
  },
  breakdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
  },
  breakdownTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2328',
    marginBottom: 12,
  },
  emptyLogText: {
    fontSize: 12,
    color: '#8E8E93',
    textAlign: 'center',
    paddingVertical: 12,
    fontStyle: 'italic',
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  breakdownRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  breakdownMonthName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2328',
  },
  breakdownRowAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: '#EF4444',
  },
  // Modal layout
  modalBg: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: '#00000040',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 18,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
    paddingBottom: 10,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2328',
  },
  allSelectOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1.5,
    borderColor: '#E5E7EB',
    marginBottom: 8,
  },
  allSelectLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2328',
  },
  selectorList: {
    maxHeight: 240,
  },
  selectorRowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  selectorRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectorColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  selectorRowName: {
    fontSize: 13,
    fontWeight: '500',
    color: '#1F2328',
  },
  modalApplyBtn: {
    backgroundColor: '#1F2328',
    height: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  modalApplyBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  // Custom Date inputs
  customDateBox: {
    paddingVertical: 10,
    rowGap: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    marginTop: 10,
  },
  customDateLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57606a',
  },
  customDateInput: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 6,
    height: 36,
    paddingHorizontal: 10,
    fontSize: 12.5,
    color: '#1F2328',
    backgroundColor: '#F9FAFB',
    fontWeight: '600',
  },
});
