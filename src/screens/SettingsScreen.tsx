import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Modal
} from 'react-native';
import { useExpenses } from '../context/ExpenseContext';
import {
  Settings,
  DollarSign,
  Save,
  Trash2,
  RotateCcw,
  CheckCircle,
  Plus,
  Tag,
  Building,
  CreditCard,
  X,
  MessageSquare
} from 'lucide-react-native';

export default function SettingsScreen() {
  const {
    budget,
    categories,
    accounts,
    deleteAccount,
    updateBudget,
    addCategory,
    deleteCategory,
    clearAllData,
    addAccount,
    scanMessagesNow,
    autoScanEnabled,
    setAutoScanEnabled,
    lastScanTime
  } = useExpenses();

  // Dynamic Global Limit State
  const [monthlyLimit, setMonthlyLimit] = useState(budget.monthlyLimit.toString());
  
  // Dynamic Category limits state (dictionary)
  const [categoryLimits, setCategoryLimits] = useState<Record<string, string>>({});
  
  // Custom Category insertion state
  const [newCatName, setNewCatName] = useState('');

  const [saveSuccess, setSaveSuccess] = useState(false);

  // Add Account / Card State inside Settings
  const [acctModalVisible, setAcctModalVisible] = useState(false);
  const [acctName, setAcctName] = useState('');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctType, setAcctType] = useState<'bank' | 'credit_card'>('bank');
  const [openingBalance, setOpeningBalance] = useState('');
  const [totalLimit, setTotalLimit] = useState('');
  const [selectedColor, setSelectedColor] = useState('#0F52BA');

  const COLOR_PALETTE = ['#0F52BA', '#1E3F66', '#3B7A57', '#8E44AD', '#D35400', '#C0392B', '#2C3E50', '#16A085'];

  const handleAddAccount = async () => {
    if (!acctName.trim()) {
      alert('Please enter an Account / Bank Name');
      return;
    }
    if (!acctNumber.trim() || acctNumber.length < 3) {
      alert('Please enter a valid Account Last 3-4 Digits');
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
      setAcctModalVisible(false);
      alert('Account added successfully!');
    } catch (err: any) {
      alert(err.message || 'Failed to create account');
    }
  };

  const handleScanInbox = async () => {
    try {
      const res = await scanMessagesNow();
      alert(
        `Message Scan Complete!\n\n` +
        `Scanned: ${res.scanned} SMS messages from device inbox\n` +
        `Imported: ${res.imported} new transaction alerts\n` +
        `Duplicates/Noise skipped: ${res.duplicates}\n\n` +
        (res.imported > 0
          ? `New items successfully mapped and linked to bank accounts / cards!`
          : `No new transaction alerts found. All items are up to date!`)
      );
    } catch (e: any) {
      alert(e?.message || 'Failed to scan messages. Please ensure SMS permissions are granted in device settings.');
    }
  };

  const handleDeleteAccount = (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete "${name}"? This will unlink all transactions associated with this account. Transactions will remain logged as general cash spends.`)) {
      deleteAccount(id);
    }
  };

  // Sync state with budget values on load or update
  useEffect(() => {
    const limits: Record<string, string> = {};
    categories.forEach(cat => {
      if (cat !== 'Income') {
        limits[cat] = (budget.categoryLimits[cat] || 1000).toString();
      }
    });
    setCategoryLimits(limits);
  }, [budget.categoryLimits, categories]);

  const handleLimitChange = (cat: string, value: string) => {
    setCategoryLimits(prev => ({
      ...prev,
      [cat]: value
    }));
  };

  const handleSaveSettings = async () => {
    const parsedLimit = parseFloat(monthlyLimit);
    if (isNaN(parsedLimit) || parsedLimit <= 0) {
      alert('Please enter a valid global monthly limit.');
      return;
    }

    // Parse and validate all category limits
    const updatedCategoryLimits: Record<string, number> = {};
    let hasError = false;

    Object.keys(categoryLimits).forEach(cat => {
      const val = parseFloat(categoryLimits[cat]);
      if (isNaN(val) || val < 0) {
        hasError = true;
      } else {
        updatedCategoryLimits[cat] = val;
      }
    });

    if (hasError) {
      alert('Please make sure all category limits contain positive numbers.');
      return;
    }

    await updateBudget({
      monthlyLimit: parsedLimit,
      categoryLimits: updatedCategoryLimits
    });

    setSaveSuccess(true);
    setTimeout(() => {
      setSaveSuccess(false);
    }, 2500);
  };

  const handleAddCategory = async () => {
    const formatted = newCatName.trim();
    if (!formatted) return;

    if (categories.some(c => c.toLowerCase() === formatted.toLowerCase())) {
      alert('Category already exists!');
      return;
    }

    await addCategory(formatted);
    setNewCatName('');
  };

  const handleDeleteCategory = (cat: string) => {
    const protectedCategories = ['Food', 'Shopping', 'Travel', 'Utilities', 'Others', 'Income'];
    if (protectedCategories.includes(cat)) {
      alert(`System category "${cat}" is protected and cannot be deleted.`);
      return;
    }

    if (confirm(`Are you sure you want to delete category "${cat}"? All existing budget allocations for this category will be removed.`)) {
      deleteCategory(cat);
    }
  };

  const handleResetData = () => {
    if (confirm('Are you absolutely sure you want to clear all transactions, custom categories, accounts, and reset to defaults? This action cannot be undone.')) {
      clearAllData();
      alert('Database cleared! The application has been re-seeded with initial mock transactions.');
      setMonthlyLimit('50000');
    }
  };

  // Filter categories to manage (hide 'Income' since it is credit/earnings)
  const manageableCategories = categories.filter(cat => cat !== 'Income');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      
      {/* Settings Header */}
      <View style={styles.infoCard}>
        <View style={styles.infoTitleRow}>
          <Settings size={20} color="#57606a" />
          <Text style={styles.infoTitle}>Configurations Panel</Text>
        </View>
        <Text style={styles.infoBody}>
          Adjust your active spending allocations. All balances and visual chart progress bars recalculate automatically based on these custom thresholds.
        </Text>
      </View>

      {/* Dynamic Category Manager */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Add New Custom Category</Text>
        <Text style={styles.sectionDesc}>Create custom category buckets. These tags will instantly become selectable in manuals and SMS classifiers.</Text>

        <View style={styles.addCategoryBox}>
          <View style={[styles.inputContainer, { flex: 1, marginBottom: 0 }]}>
            <Tag size={16} color="#57606a" style={styles.inputIcon} />
            <TextInput
              placeholder="e.g. Health, Entertainment, Subscriptions"
              placeholderTextColor="#8E8E93"
              value={newCatName}
              onChangeText={setNewCatName}
              style={styles.formInput}
            />
          </View>
          <TouchableOpacity style={styles.addCatBtn} onPress={handleAddCategory}>
            <Plus size={16} color="#FFFFFF" />
            <Text style={styles.addCatBtnText}>Add</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionSubtitle}>Active Custom Category Buckets</Text>
        <View style={styles.catGrid}>
          {categories.map(cat => {
            const isProtected = ['Food', 'Shopping', 'Travel', 'Utilities', 'Others', 'Income'].includes(cat);
            return (
              <View key={cat} style={styles.catGridItem}>
                <Text style={styles.catGridLabel}>{cat}</Text>
                {!isProtected && (
                  <TouchableOpacity onPress={() => handleDeleteCategory(cat)} style={styles.catDeleteBtn}>
                    <Trash2 size={12} color="#FF2D55" />
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      </View>

      {/* Manage Accounts & Credit Cards */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Manage Accounts & Credit Cards</Text>
          <TouchableOpacity style={styles.addAcctSmallBtn} onPress={() => setAcctModalVisible(true)}>
            <Plus size={13} color="#FFFFFF" />
            <Text style={styles.addAcctSmallBtnText}>Add New</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionDesc}>Delete bank accounts or credit cards. Transactions mapped to deleted accounts will remain in your ledger as general cash/unlinked spends.</Text>

        <View style={styles.accountsList}>
          {accounts.length === 0 ? (
            <Text style={styles.emptyContainer}>No active accounts or cards configured.</Text>
          ) : (
            accounts.map(acct => (
              <View key={acct.id} style={styles.acctItem}>
                <View style={styles.acctItemLeft}>
                  <View style={[styles.acctIconCircle, { backgroundColor: acct.color }]}>
                    {acct.type === 'bank' ? (
                      <Building size={14} color="#FFFFFF" />
                    ) : (
                      <CreditCard size={14} color="#FFFFFF" />
                    )}
                  </View>
                  <View>
                    <Text style={styles.acctName}>{acct.name}</Text>
                    <Text style={styles.acctMeta}>
                      {acct.type === 'bank' ? 'Bank Account' : 'Credit Card'} • •••• *{acct.number}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => handleDeleteAccount(acct.id, acct.name)}
                  style={styles.acctDeleteBtn}
                >
                  <Trash2 size={15} color="#FF2D55" />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </View>

      {/* Message Scan Section */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Message Scan (SMS Inbox Scanner)</Text>
        <Text style={styles.sectionDesc}>
          Scan cellular SMS inbox transaction messages. The parser automatically detects banking alerts (SBI, HDFC, Paytm), checks for duplicate entries, links them to active cards, and appends them silently.
        </Text>
        
        <View style={styles.scannerStatusBox}>
          <View style={styles.scannerStatusRow}>
            <Text style={styles.scannerStatusLabel}>Automatic Daily Message Scan</Text>
            <TouchableOpacity
              style={[styles.toggleBtn, autoScanEnabled ? styles.toggleBtnActive : styles.toggleBtnInactive]}
              onPress={() => setAutoScanEnabled(!autoScanEnabled)}
            >
              <Text style={[styles.toggleBtnText, autoScanEnabled ? styles.toggleBtnTextActive : styles.toggleBtnTextInactive]}>
                {autoScanEnabled ? 'ENABLED' : 'DISABLED'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.lastScanText}>
            Last Scan: <Text style={{ fontWeight: '700', color: '#1F2328' }}>{lastScanTime || 'Never scanned'}</Text>
          </Text>
        </View>

        <TouchableOpacity style={styles.scanBtn} onPress={handleScanInbox}>
          <MessageSquare size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.scanBtnText}>Scan SMS Inbox Now</Text>
        </TouchableOpacity>
      </View>

      {/* Modal for Creating New Account inside Settings */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={acctModalVisible}
        onRequestClose={() => setAcctModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Account / Credit Card</Text>
              <TouchableOpacity onPress={() => setAcctModalVisible(false)} style={styles.closeModalBtn}>
                <X size={20} color="#1f2328" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormScroll}>
              
              {/* Account type */}
              <Text style={styles.label}>Account Category</Text>
              <View style={styles.formTypeRow}>
                <TouchableOpacity
                  style={[styles.formTypeBtn, acctType === 'bank' && styles.formTypeBtnActiveBank]}
                  onPress={() => setAcctType('bank')}
                >
                  <Building size={14} color={acctType === 'bank' ? '#0F52BA' : '#57606a'} style={{ marginRight: 4 }} />
                  <Text style={[styles.formTypeText, acctType === 'bank' && styles.formTypeTextActive]}>Bank Savings</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.formTypeBtn, acctType === 'credit_card' && styles.formTypeBtnActiveCreditCard]}
                  onPress={() => setAcctType('credit_card')}
                >
                  <CreditCard size={14} color={acctType === 'credit_card' ? '#1E3F66' : '#57606a'} style={{ marginRight: 4 }} />
                  <Text style={[styles.formTypeText, acctType === 'credit_card' && styles.formTypeTextActive]}>Credit Card</Text>
                </TouchableOpacity>
              </View>

              {/* Account/Bank Name */}
              <Text style={styles.label}>Account / Bank Name</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  placeholder={acctType === 'bank' ? "e.g. SBI Savings" : "e.g. HDFC Credit Card"}
                  placeholderTextColor="#8E8E93"
                  value={acctName}
                  onChangeText={setAcctName}
                  style={styles.formInput}
                />
              </View>

              {/* Account Number Last 4 Digits */}
              <Text style={styles.label}>Last 3-4 Digits of Account/Card No.</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  placeholder="e.g. 8504"
                  placeholderTextColor="#8E8E93"
                  value={acctNumber}
                  onChangeText={setAcctNumber}
                  keyboardType="numeric"
                  maxLength={4}
                  style={styles.formInput}
                />
              </View>

              {/* Dynamic Field Based on Account Type */}
              {acctType === 'bank' ? (
                <>
                  <Text style={styles.label}>Opening Balance (INR)</Text>
                  <View style={styles.inputContainer}>
                    <TextInput
                      placeholder="e.g. 25000"
                      placeholderTextColor="#8E8E93"
                      value={openingBalance}
                      onChangeText={setOpeningBalance}
                      keyboardType="numeric"
                      style={styles.formInput}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.label}>Total Credit Limit (INR)</Text>
                  <View style={styles.inputContainer}>
                    <TextInput
                      placeholder="e.g. 150000"
                      placeholderTextColor="#8E8E93"
                      value={totalLimit}
                      onChangeText={setTotalLimit}
                      keyboardType="numeric"
                      style={styles.formInput}
                    />
                  </View>
                </>
              )}

              {/* Custom Card Color Palette Picker */}
              <Text style={styles.label}>Select Card Theme Color</Text>
              <View style={styles.colorPickerRow}>
                {COLOR_PALETTE.map(c => (
                  <TouchableOpacity
                    key={c}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      selectedColor === c && styles.colorDotActive
                    ]}
                    onPress={() => setSelectedColor(c)}
                  />
                ))}
              </View>

              {/* Save trigger */}
              <TouchableOpacity style={styles.saveBtn} onPress={handleAddAccount}>
                <Plus size={16} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.saveBtnText}>Add Account / Card</Text>
              </TouchableOpacity>

            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Budget Configurations */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Monthly Allowance Settings</Text>

        {/* Monthly limit */}
        <Text style={styles.label}>Global Monthly Budget Limit (₹)</Text>
        <View style={styles.inputContainer}>
          <DollarSign size={16} color="#57606a" style={styles.inputIcon} />
          <TextInput
            keyboardType="decimal-pad"
            value={monthlyLimit}
            onChangeText={setMonthlyLimit}
            style={styles.formInput}
          />
        </View>

        <Text style={styles.sectionSubtitle}>Category Allowances (₹)</Text>

        {manageableCategories.map(cat => (
          <View key={cat} style={styles.categoryLimitRow}>
            <Text style={styles.categoryLabel}>{cat} Limit</Text>
            <View style={[styles.inputContainer, styles.smallInput]}>
              <TextInput
                keyboardType="decimal-pad"
                value={categoryLimits[cat] || '1000'}
                onChangeText={(val) => handleLimitChange(cat, val)}
                style={styles.formInput}
              />
            </View>
          </View>
        ))}

        {/* Feedback banner */}
        {saveSuccess && (
          <View style={styles.successBanner}>
            <CheckCircle size={16} color="#34C759" style={{ marginRight: 6 }} />
            <Text style={styles.successBannerText}>Budget limits successfully updated!</Text>
          </View>
        )}

        {/* Save Trigger */}
        <TouchableOpacity style={styles.saveBtn} onPress={handleSaveSettings}>
          <Save size={16} color="#FFFFFF" />
          <Text style={styles.saveBtnText}>Save Budget Allocations</Text>
        </TouchableOpacity>
      </View>

      {/* Danger Maintenance Zone */}
      <View style={[styles.sectionCard, styles.dangerZoneCard]}>
        <Text style={[styles.sectionTitle, { color: '#FF2D55' }]}>Maintenance & Recovery</Text>
        <Text style={styles.dangerDesc}>
          Wipe local storage and reinitialize the app cache. This will delete all custom categories, newly created bank/credit accounts, and custom budget limits.
        </Text>

        <TouchableOpacity style={styles.resetBtn} onPress={handleResetData}>
          <RotateCcw size={16} color="#FF2D55" />
          <Text style={styles.resetBtnText}>Clear Cache & Seed Mock Data</Text>
        </TouchableOpacity>
      </View>

      {/* System Details */}
      <View style={styles.systemDetails}>
        <Text style={styles.systemDetailsText}>App Version: 1.0.0 (SMS Engine v1.0)</Text>
        <Text style={styles.systemDetailsText}>Persistent State: AsyncStorage KeyValue Stores</Text>
        <Text style={styles.systemDetailsText}>Platform: Native iOS / Android BroadcastReceiver Ready</Text>
      </View>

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
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2328',
    marginLeft: 8,
  },
  infoBody: {
    fontSize: 13,
    color: '#57606a',
    lineHeight: 18,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  dangerZoneCard: {
    borderColor: '#FFD1D7',
    backgroundColor: '#FFF8F9',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
    marginBottom: 12,
  },
  sectionDesc: {
    fontSize: 12,
    color: '#57606a',
    lineHeight: 16,
    marginBottom: 14,
  },
  addCategoryBox: {
    flexDirection: 'row',
    columnGap: 10,
    alignItems: 'center',
    marginBottom: 18,
  },
  addCatBtn: {
    backgroundColor: '#3b82d4',
    height: 40,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  addCatBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 4,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 8,
  },
  catGridItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  catGridLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1f2328',
  },
  catDeleteBtn: {
    marginLeft: 6,
    padding: 2,
  },
  sectionSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57606a',
    marginTop: 10,
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57606a',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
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
  formInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#1f2328',
    padding: 0,
    fontWeight: '600',
  },
  categoryLimitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryLabel: {
    fontSize: 13,
    color: '#1f2328',
    fontWeight: '600',
  },
  smallInput: {
    width: 90,
    marginBottom: 0,
  },
  saveBtn: {
    backgroundColor: '#1f2328',
    height: 44,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    marginLeft: 6,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF9EE',
    borderWidth: 1,
    borderColor: '#C6F2D4',
    padding: 10,
    borderRadius: 8,
    marginTop: 12,
  },
  successBannerText: {
    fontSize: 12.5,
    color: '#248a3e',
    fontWeight: '600',
  },
  dangerDesc: {
    fontSize: 12,
    color: '#57606a',
    lineHeight: 17,
    marginBottom: 16,
  },
  resetBtn: {
    height: 44,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#FF2D55',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  resetBtnText: {
    color: '#FF2D55',
    fontSize: 13.5,
    fontWeight: '700',
    marginLeft: 6,
  },
  systemDetails: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  systemDetailsText: {
    fontSize: 11,
    color: '#8E8E93',
    lineHeight: 16,
    fontWeight: '500',
  },
  accountsList: {
    rowGap: 10,
  },
  acctItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FAF8FA',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 10,
  },
  acctItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
  },
  acctIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  acctName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1f2328',
  },
  acctMeta: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '500',
  },
  acctDeleteBtn: {
    padding: 4,
  },
  emptyContainer: {
    fontSize: 12,
    color: '#57606a',
    fontStyle: 'italic',
    paddingVertical: 10,
    textAlign: 'center',
  },
  // New settings styles
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  addAcctSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82d4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    columnGap: 4,
  },
  addAcctSmallBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  scannerStatusBox: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 12,
    marginBottom: 14,
  },
  scannerStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  scannerStatusLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1F2328',
  },
  toggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  toggleBtnActive: {
    backgroundColor: '#EAF9EE',
    borderColor: '#2ECC71',
  },
  toggleBtnInactive: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  toggleBtnText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  toggleBtnTextActive: {
    color: '#2ECC71',
  },
  toggleBtnTextInactive: {
    color: '#57606a',
  },
  lastScanText: {
    fontSize: 11.5,
    color: '#57606a',
    fontWeight: '500',
  },
  scanBtn: {
    backgroundColor: '#1F2328',
    height: 40,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  // Modal architectures in Settings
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
  formTypeRow: {
    flexDirection: 'row',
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
    marginHorizontal: 4,
  },
  formTypeBtnActiveBank: {
    backgroundColor: '#E6F0FA',
    borderWidth: 1,
    borderColor: '#0F52BA',
  },
  formTypeBtnActiveCreditCard: {
    backgroundColor: '#EAEFF5',
    borderWidth: 1,
    borderColor: '#1E3F66',
  },
  formTypeText: {
    fontSize: 12.5,
    color: '#57606a',
    fontWeight: '600',
  },
  formTypeTextActive: {
    color: '#1F2328',
    fontWeight: '700',
  },
  colorPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 10,
    rowGap: 10,
    marginBottom: 20,
    marginTop: 4,
  },
  colorDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  colorDotActive: {
    borderColor: '#1F2328',
    transform: [{ scale: 1.15 }],
  },
});
