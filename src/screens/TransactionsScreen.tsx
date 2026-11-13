import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  TextInput, 
  Modal, 
  ScrollView
} from 'react-native';
import { useExpenses } from '../context/ExpenseContext';
import { Transaction, Account } from '../types';
import { getCategoryIcon } from './DashboardScreen';
import { 
  Search, 
  Plus, 
  Trash2, 
  X, 
  CreditCard,
  Tag,
  ChevronDown,
  Building,
  Calendar,
  SlidersHorizontal,
  Check,
  TrendingUp,
  AlertCircle
} from 'lucide-react-native';

interface TransactionsScreenProps {
  onNavigate?: (screen: string, params?: any) => void;
}

export default function TransactionsScreen({ onNavigate }: TransactionsScreenProps) {
  const { 
    transactions, 
    accounts, 
    categories, 
    addTransaction, 
    deleteTransaction,
    changeTransactionCategory 
  } = useExpenses();

  // Search & Filters state
  const [searchQuery, setSearchQuery] = useState('');
  
  // New Compact Filters State
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]); // Empty means All
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<string>('All'); // 'All' | 'debit' | 'credit'
  const [datePreset, setDatePreset] = useState<'all' | 'last3m' | 'last6m' | 'custom'>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Active filter overlay modal state
  const [activeFilterOverlay, setActiveFilterOverlay] = useState<'accounts' | 'date' | 'category' | 'type' | null>(null);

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

    if (datePreset === 'last3m') {
      const limit = new Date();
      limit.setMonth(now.getMonth() - 3);
      matchesDate = txDate >= limit;
    } else if (datePreset === 'last6m') {
      const limit = new Date();
      limit.setMonth(now.getMonth() - 6);
      matchesDate = txDate >= limit;
    } else if (datePreset === 'custom') {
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
      category: type === 'credit' && category !== 'Income' ? 'Income' : category,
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
    if (activeTxId) {
      await changeTransactionCategory(activeTxId, newCategory);
      setReclassifyModalVisible(false);
      setActiveTxId(null);
    }
  };

  const confirmDelete = (id: string, merchant: string) => {
    if (confirm(`Delete transaction at ${merchant}?`)) {
      deleteTransaction(id);
    }
  };

  const toggleAccountFilter = (id: string) => {
    setSelectedAccountIds(prev => {
      if (prev.includes(id)) {
        return prev.filter(item => item !== id);
      } else {
        return [...prev, id];
      }
    });
  };

  const renderTxItem = ({ item }: { item: Transaction }) => {
    const isCredit = item.type === 'credit';
    const txAccount = accounts.find(a => a.id === item.accountId);
    
    return (
      <TouchableOpacity
        style={styles.txItem}
        onPress={() => onNavigate && onNavigate('TransactionDetails', { id: item.id, backTab: 'Transactions' })}
      >
        <View style={styles.txLeft}>
          <View style={styles.txIconContainer}>
            {getCategoryIcon(item.category, 22)}
          </View>
          <View style={styles.txInfo}>
            <View style={styles.merchantRow}>
              <Text style={styles.txMerchant} numberOfLines={1}>{item.merchant}</Text>
              {item.isManual ? (
                <View style={[styles.badge, styles.manualBadge]}>
                  <Text style={styles.badgeText}>Manual</Text>
                </View>
              ) : (
                <View style={[styles.badge, styles.smsBadge]}>
                  <Text style={styles.badgeText}>SMS</Text>
                </View>
              )}
            </View>
            <Text style={styles.txDate}>
              {new Date(item.date).toLocaleDateString('en-IN', { 
                month: 'short', 
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </Text>
            
            {/* Display associated Account Card name if present */}
            {txAccount ? (
              <View style={[styles.acctBadge, { backgroundColor: txAccount.color + '1A' }]}>
                <CreditCard size={10} color={txAccount.color} />
                <Text style={[styles.acctBadgeText, { color: txAccount.color }]}>
                  {txAccount.name} (*{txAccount.number})
                </Text>
              </View>
            ) : item.account ? (
              <View style={styles.acctBadge}>
                <CreditCard size={10} color="#57606a" />
                <Text style={styles.acctBadgeText}>{item.account} (Unlinked)</Text>
              </View>
            ) : null}
            
            {/* Original SMS preview */}
            {item.smsBody && (
              <View style={styles.smsPreview}>
                <Text style={styles.smsPreviewText} numberOfLines={2}>
                  {item.smsBody}
                </Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.txRight}>
          <Text style={[styles.txAmount, isCredit ? styles.greenAmount : styles.redAmount]}>
            {isCredit ? '+' : '-'}₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </Text>
          
          <TouchableOpacity 
            style={styles.reclassifyBadge}
            onPress={() => triggerReclassify(item.id)}
          >
            <Text style={styles.txCategory}>{item.category}</Text>
            <ChevronDown size={10} color="#8E8E93" style={{ marginLeft: 3 }} />
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.deleteBtn} 
            onPress={() => confirmDelete(item.id, item.merchant)}
          >
            <Trash2 size={15} color="#FF2D55" />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      
      {/* Search and manual add header */}
      <View style={styles.headerArea}>
        <View style={styles.searchBox}>
          <Search size={18} color="#8E8E93" style={styles.searchIcon} />
          <TextInput
            placeholder="Search merchants or SMS..."
            placeholderTextColor="#8E8E93"
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={16} color="#8E8E93" />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
          <Plus size={18} color="#FFFFFF" />
          <Text style={styles.addBtnText}>Manual Add</Text>
        </TouchableOpacity>
      </View>

      {/* COMPACT FILTER BUTTONS ROW */}
      <View style={styles.compactFilterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {/* Trend View Premium Trigger */}
          {onNavigate && (
            <TouchableOpacity 
              style={styles.trendButton}
              onPress={() => onNavigate('TrendView')}
            >
              <TrendingUp size={13} color="#FFFFFF" />
              <Text style={styles.trendButtonText}>Trend View</Text>
            </TouchableOpacity>
          )}

          {/* Accounts Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, selectedAccountIds.length > 0 && styles.filterBadgeActive]}
            onPress={() => setActiveFilterOverlay('accounts')}
          >
            <CreditCard size={13} color={selectedAccountIds.length > 0 ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeLabel, selectedAccountIds.length > 0 && styles.filterBadgeLabelActive]}>
              {selectedAccountIds.length === 0 ? 'All Accounts' : `Accounts (${selectedAccountIds.length})`}
            </Text>
            <ChevronDown size={11} color={selectedAccountIds.length > 0 ? '#3b82d4' : '#57606a'} />
          </TouchableOpacity>

          {/* Date Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, datePreset !== 'all' && styles.filterBadgeActive]}
            onPress={() => setActiveFilterOverlay('date')}
          >
            <Calendar size={13} color={datePreset !== 'all' ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeLabel, datePreset !== 'all' && styles.filterBadgeLabelActive]}>
              {datePreset === 'all' ? 'All Time' : datePreset === 'last3m' ? 'Last 3M' : datePreset === 'last6m' ? 'Last 6M' : 'Custom'}
            </Text>
            <ChevronDown size={11} color={datePreset !== 'all' ? '#3b82d4' : '#57606a'} />
          </TouchableOpacity>

          {/* Category Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, selectedCategory !== 'All' && styles.filterBadgeActive]}
            onPress={() => setActiveFilterOverlay('category')}
          >
            <Tag size={13} color={selectedCategory !== 'All' ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeLabel, selectedCategory !== 'All' && styles.filterBadgeLabelActive]}>
              {selectedCategory === 'All' ? 'All Categories' : selectedCategory}
            </Text>
            <ChevronDown size={11} color={selectedCategory !== 'All' ? '#3b82d4' : '#57606a'} />
          </TouchableOpacity>

          {/* Spend Type Badge */}
          <TouchableOpacity 
            style={[styles.filterBadge, selectedType !== 'All' && styles.filterBadgeActive]}
            onPress={() => setActiveFilterOverlay('type')}
          >
            <SlidersHorizontal size={13} color={selectedType !== 'All' ? '#3b82d4' : '#57606a'} />
            <Text style={[styles.filterBadgeLabel, selectedType !== 'All' && styles.filterBadgeLabelActive]}>
              {selectedType === 'All' ? 'All Spends' : selectedType === 'debit' ? 'Expenses' : 'Income'}
            </Text>
            <ChevronDown size={11} color={selectedType !== 'All' ? '#3b82d4' : '#57606a'} />
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* List Feed */}
      <View style={styles.listContainer}>
        {filteredTransactions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <AlertCircle size={32} color="#9CA3AF" />
            <Text style={styles.emptyText}>No matching transaction records</Text>
            {(searchQuery || selectedCategory !== 'All' || selectedType !== 'All' || selectedAccountIds.length > 0 || datePreset !== 'all') && (
              <TouchableOpacity 
                style={styles.resetFiltersBtn} 
                onPress={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setSelectedType('All');
                  setSelectedAccountIds([]);
                  setDatePreset('all');
                  setStartDate('');
                  setEndDate('');
                }}
              >
                <Text style={styles.resetFiltersBtnText}>Clear All Filters</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <FlatList
            data={filteredTransactions}
            renderItem={renderTxItem}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.listScrollContent}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>

      {/* OVERLAY POPUP MODALS */}

      {/* Accounts Multi-Select Modal */}
      <Modal visible={activeFilterOverlay === 'accounts'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.filterModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Accounts</Text>
              <TouchableOpacity onPress={() => setActiveFilterOverlay(null)}>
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
                    onPress={() => toggleAccountFilter(acct.id)}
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
            <TouchableOpacity style={styles.modalApplyBtn} onPress={() => setActiveFilterOverlay(null)}>
              <Text style={styles.modalApplyBtnText}>Apply Account Filter</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Date Filter Modal */}
      <Modal visible={activeFilterOverlay === 'date'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.filterModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Timeframe</Text>
              <TouchableOpacity onPress={() => setActiveFilterOverlay(null)}>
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
                    {preset === 'all' ? 'All Time' : preset === 'last3m' ? 'Last 3 Months' : preset === 'last6m' ? 'Last 6 Months' : 'Custom Date Range'}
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
            <TouchableOpacity style={styles.modalApplyBtn} onPress={() => setActiveFilterOverlay(null)}>
              <Text style={styles.modalApplyBtnText}>Apply Timeframe</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Category Modal */}
      <Modal visible={activeFilterOverlay === 'category'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.filterModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Category</Text>
              <TouchableOpacity onPress={() => setActiveFilterOverlay(null)}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.selectorList}>
              <TouchableOpacity 
                style={styles.selectorRowItem}
                onPress={() => {
                  setSelectedCategory('All');
                  setActiveFilterOverlay(null);
                }}
              >
                <Text style={[styles.selectorRowName, selectedCategory === 'All' && { color: '#3b82d4', fontWeight: '700' }]}>
                  All Categories
                </Text>
                {selectedCategory === 'All' && <Check size={18} color="#3b82d4" />}
              </TouchableOpacity>
              {categories.map(cat => (
                <TouchableOpacity 
                  key={cat} 
                  style={styles.selectorRowItem}
                  onPress={() => {
                    setSelectedCategory(cat);
                    setActiveFilterOverlay(null);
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

      {/* Spend Type Filter Modal */}
      <Modal visible={activeFilterOverlay === 'type'} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.filterModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Spends Type</Text>
              <TouchableOpacity onPress={() => setActiveFilterOverlay(null)}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.selectorList}>
              {([
                { key: 'All', label: 'All Spends (Income + Expenses)' },
                { key: 'debit', label: 'Expenses Only' },
                { key: 'credit', label: 'Income Only' }
              ] as const).map(item => (
                <TouchableOpacity 
                  key={item.key} 
                  style={styles.selectorRowItem}
                  onPress={() => {
                    setSelectedType(item.key);
                    setActiveFilterOverlay(null);
                  }}
                >
                  <Text style={[styles.selectorRowName, selectedType === item.key && { color: '#3b82d4', fontWeight: '700' }]}>
                    {item.label}
                  </Text>
                  {selectedType === item.key && <Check size={18} color="#3b82d4" />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal for manual transaction adding */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Transaction</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeModalBtn}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormScroll}>
              
              {/* Expense/Income type */}
              <Text style={styles.label}>Transaction Type</Text>
              <View style={styles.formTypeRow}>
                <TouchableOpacity 
                  style={[styles.formTypeBtn, type === 'debit' && styles.formTypeBtnActiveDebit]}
                  onPress={() => {
                    setType('debit');
                    if (category === 'Income') setCategory(categories[0] || 'Others');
                  }}
                >
                  <Text style={[styles.formTypeText, type === 'debit' && styles.formTypeTextActive]}>Expense (Debit)</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.formTypeBtn, type === 'credit' && styles.formTypeBtnActiveCredit]}
                  onPress={() => {
                    setType('credit');
                    setCategory('Income');
                  }}
                >
                  <Text style={[styles.formTypeText, type === 'credit' && styles.formTypeTextActive]}>Income (Credit)</Text>
                </TouchableOpacity>
              </View>

              {/* Amount Input */}
              <Text style={styles.label}>Amount (INR)</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  placeholder="e.g. 1500"
                  placeholderTextColor="#8E8E93"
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
                  placeholderTextColor="#8E8E93"
                  value={merchant}
                  onChangeText={setMerchant}
                  style={styles.formInput}
                />
              </View>

              {/* Account Link Dropdown list */}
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
                      style={[styles.pickerSelectorItem, accountId === acct.id && [styles.pickerSelectorItemActive, { backgroundColor: acct.color }]]}
                      onPress={() => setAccountId(acct.id)}
                    >
                      <Text style={[styles.pickerSelectorItemText, accountId === acct.id && styles.pickerSelectorItemTextActive]}>
                        {acct.name} (*{acct.number})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Category Picker list */}
              {type === 'debit' && (
                <>
                  <Text style={styles.label}>Select Category</Text>
                  <View style={styles.categoryPickerRow}>
                    {categories.filter(c => c !== 'Income').map(cat => (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.catPickerItem, category === cat && styles.catPickerItemActive]}
                        onPress={() => setCategory(cat)}
                      >
                        <Text style={[styles.catPickerItemText, category === cat && styles.catPickerItemTextActive]}>{cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              {/* Save Button */}
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveTransaction}>
                <Text style={styles.saveBtnText}>Save Transaction</Text>
              </TouchableOpacity>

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
          <View style={styles.modalContent}>
            
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reclassify Category</Text>
              <TouchableOpacity onPress={() => setReclassifyModalVisible(false)} style={styles.closeModalBtn}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={styles.label}>Select New Category</Text>
              <View style={styles.reclassifyGrid}>
                {categories.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={styles.reclassifyItem}
                    onPress={() => handleReclassify(cat)}
                  >
                    <View style={styles.reclassifyIconWrapper}>
                      {getCategoryIcon(cat, 16)}
                    </View>
                    <Text style={styles.reclassifyText}>{cat}</Text>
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  headerArea: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    alignItems: 'center',
    paddingHorizontal: 10,
    height: 40,
    marginRight: 10,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#1f2328',
    padding: 0,
    fontWeight: '500',
  },
  addBtn: {
    backgroundColor: '#1f2328',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 8,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12.5,
    marginLeft: 4,
  },
  // Compact filter bar layout
  compactFilterBar: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  filterScroll: {
    paddingHorizontal: 16,
    columnGap: 8,
  },
  trendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82d4',
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 5,
    columnGap: 4,
  },
  trendButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  filterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 15,
    paddingHorizontal: 10,
    paddingVertical: 4,
    columnGap: 4,
  },
  filterBadgeActive: {
    borderColor: '#3b82d4',
    backgroundColor: '#3b82d410',
  },
  filterBadgeLabel: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '600',
  },
  filterBadgeLabelActive: {
    color: '#3b82d4',
    fontWeight: '700',
  },
  listContainer: {
    flex: 1,
  },
  listScrollContent: {
    padding: 16,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 80,
  },
  emptyText: {
    color: '#57606a',
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 16,
  },
  resetFiltersBtn: {
    borderWidth: 1.5,
    borderColor: '#3b82d4',
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
  },
  resetFiltersBtnText: {
    color: '#3b82d4',
    fontSize: 12.5,
    fontWeight: '700',
  },
  // Timeline transactions item styling
  txItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  txLeft: {
    flexDirection: 'row',
    flex: 0.7,
  },
  txIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#F1F3F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  txInfo: {
    flex: 1,
  },
  merchantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  txMerchant: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1f2328',
    marginRight: 6,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  manualBadge: {
    backgroundColor: '#E6F0FA',
  },
  smsBadge: {
    backgroundColor: '#FFF1E6',
  },
  badgeText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#57606a',
    textTransform: 'uppercase',
  },
  txDate: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '500',
    marginBottom: 4,
  },
  acctBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginBottom: 6,
    backgroundColor: '#F3F4F6',
  },
  acctBadgeText: {
    fontSize: 10,
    color: '#57606a',
    fontWeight: '600',
    marginLeft: 4,
  },
  smsPreview: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FAF8F5',
    borderWidth: 1,
    borderColor: '#F3E8DB',
    padding: 6,
    borderRadius: 6,
    marginTop: 4,
  },
  smsPreviewText: {
    fontSize: 10,
    color: '#7c5427',
    fontStyle: 'italic',
    flex: 1,
    lineHeight: 14,
  },
  txRight: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flex: 0.3,
  },
  txAmount: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  greenAmount: {
    color: '#2ECC71',
  },
  redAmount: {
    color: '#EF4444',
  },
  reclassifyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    marginTop: 4,
  },
  txCategory: {
    fontSize: 10.5,
    color: '#57606a',
    fontWeight: '600',
  },
  deleteBtn: {
    padding: 4,
    marginTop: 8,
  },
  // Modal architecture styling
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  filterModalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 18,
    maxHeight: '75%',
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
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2328',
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
    marginBottom: 16,
  },
  formTypeBtn: {
    flex: 1,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    marginHorizontal: 4,
  },
  formTypeBtnActiveDebit: {
    backgroundColor: '#FFEBEE',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  formTypeBtnActiveCredit: {
    backgroundColor: '#EAF9EE',
    borderWidth: 1,
    borderColor: '#2ECC71',
  },
  formTypeText: {
    fontSize: 12.5,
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
  formInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#1f2328',
    padding: 0,
    fontWeight: '600',
  },
  pickerSelectorContainer: {
    marginBottom: 16,
  },
  pickerSelectorScroll: {
    columnGap: 8,
  },
  pickerSelectorItem: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F3F4F6',
  },
  pickerSelectorItemActive: {
    backgroundColor: '#1F2328',
    borderColor: '#1F2328',
  },
  pickerSelectorItemText: {
    fontSize: 11.5,
    color: '#57606a',
    fontWeight: '600',
  },
  pickerSelectorItemTextActive: {
    color: '#FFFFFF',
  },
  categoryPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 16,
  },
  catPickerItem: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    margin: 4,
    backgroundColor: '#FFFFFF',
  },
  catPickerItemActive: {
    backgroundColor: '#3b82d4',
    borderColor: '#3b82d4',
  },
  catPickerItemText: {
    fontSize: 11.5,
    color: '#57606a',
    fontWeight: '600',
  },
  catPickerItemTextActive: {
    color: '#FFFFFF',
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
    fontSize: 13.5,
    fontWeight: '700',
  },
  reclassifyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 12,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  reclassifyItem: {
    width: '28%',
    backgroundColor: '#FAF8FA',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reclassifyIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  reclassifyText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1f2328',
    textAlign: 'center',
  },
  // Overlay select modal styling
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
    maxHeight: 220,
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
    height: 42,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  modalApplyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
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
