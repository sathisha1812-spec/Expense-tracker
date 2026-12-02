import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Modal,
  ActivityIndicator
} from 'react-native';
import { useExpenses, PROTECTED_CATEGORIES } from '../context/ExpenseContext';
import { confirmAsync } from '../utils/confirm';
import {
  Wallet,
  Save,
  Trash2,
  CheckCircle,
  Plus,
  Tag,
  Building,
  CreditCard,
  X,
  MessageSquare,
  RefreshCw,
  Smartphone,
  Sun,
  Moon,
  Info,
  Fingerprint,
  ScanFace,
  Lock,
  Timer,
  Landmark,
  Home as HomeIcon,
  Bell,
  BellRing,
  TrendingUp,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  EyeOff,
  User,
  Palette,
  Sparkles,
  Store,
  Stethoscope,
  DatabaseBackup,
  TriangleAlert,
  Banknote,
} from 'lucide-react-native';
import { SectionCard, Warn } from '../theme/SectionCard';
import { useOpenSections } from '../utils/useOpenSections';
import { useStyles, useTheme, useThemeMode } from '../theme/ThemeContext';
import { useAppLock, methodLabel, RELOCK_OPTIONS } from '../security/AppLockContext';
import { useProfile, initialOf } from '../context/ProfileContext';
import { useLoans } from '../context/LoanContext';
import { useInvestments } from '../context/InvestmentContext';
import { useSpendSummary } from '../context/SpendSummaryBridge';
import { showSmsPermissionHelp } from '../utils/smsPermissionHelp';
import NameModal from '../theme/NameModal';
import BackupSection from './BackupSection';
import DiagnosticsSection from './DiagnosticsSection';
import SmsTesterSection from './SmsTesterSection';
import BankPicker from '../theme/BankPicker';
import GradientView from '../theme/GradientView';
import { Theme, ThemeMode, cardShadow } from '../theme/palette';
import { getCategoryColor, withAlpha } from '../theme/categories';
import { Card, CategoryIcon, GradientButton, HeroCard, IconButton, SectionLabel } from '../theme/components';

const APPEARANCE_OPTIONS: { mode: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { mode: 'system', label: 'System', Icon: Smartphone },
  { mode: 'light', label: 'Light', Icon: Sun },
  { mode: 'dark', label: 'Dark', Icon: Moon },
];


const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

const SYSTEM_DETAILS: [string, string][] = [
  ['App version', '1.0.0 (SMS Engine v2 · full scan)'],
  ['Persistent state', 'AsyncStorage key-value stores'],
  ['Platform', 'Native iOS / Android'],
];

export default function SettingsScreen() {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { mode, setMode } = useThemeMode();
  const appLock = useAppLock();
  const { name: profileName, setName: setProfileName } = useProfile();
  const loanSettings = useLoans();
  const toggleReminders = async () => {
    const ok = await loanSettings.setRemindersOn(!loanSettings.remindersOn);
    if (!ok) {
      Alert.alert('Notifications are off', 'Allow notifications for this app in your phone Settings to get EMI reminders.');
    }
  };
  const investSettings = useInvestments();
  const summaries = useSpendSummary();
  const SUMMARY_KINDS = [
    { key: 'daily' as const, title: 'Daily', sub: 'Every night: what you spent today' },
    { key: 'weekly' as const, title: 'Weekly', sub: 'Sunday night: this week (Mon–Sun)' },
    { key: 'monthly' as const, title: 'Monthly', sub: 'Last day of the month' },
    { key: 'quarterly' as const, title: 'Quarterly', sub: 'Last day of Mar, Jun, Sep and Dec' },
  ];
  const toggleSummaries = async () => {
    const ok = await summaries.setEnabled(!summaries.enabled);
    if (!ok) {
      Alert.alert('Notifications are off', 'Allow notifications for this app in your phone Settings to get spend summaries.');
    }
  };
  const toggleSipReminders = async () => {
    const ok = await investSettings.setRemindersOn(!investSettings.remindersOn);
    if (!ok) {
      Alert.alert('Notifications are off', 'Allow notifications for this app in your phone Settings to get SIP reminders.');
    }
  };
  const [nameModalVisible, setNameModalVisible] = useState(false);
  const LockIcon = appLock.method === 'face' ? ScanFace : appLock.method === 'fingerprint' ? Fingerprint : Lock;
  const toggleAppLock = async () => {
    const turningOn = !appLock.enabled;
    const ok = await appLock.setEnabled(turningOn);
    if (!ok && turningOn && !appLock.deviceSecure) {
      Alert.alert(
        'No screen lock on this phone',
        'Set up a PIN, pattern, password, fingerprint or face unlock in your phone Settings → Security, then turn on app lock here.'
      );
    }
  };

  const {
    budget,
    categories,
    incomeCategories,
    categoriesFor,
    accounts,
    deleteAccount,
    updateBudget,
    addCategory,
    deleteCategory,
    clearAllData,
    addAccount,
    scanMessagesNow,
    liveAlertsEnabled,
    setLiveAlertsEnabled,
    ignorePersonalSenders,
    setIgnorePersonalSenders,
    lastScanTime,
    merchantRules,
    deleteMerchantRule
  } = useExpenses();

  const toggleLiveAlerts = async () => {
    const turningOn = !liveAlertsEnabled;
    const granted = await setLiveAlertsEnabled(turningOn);
    if (turningOn && !granted) {
      Alert.alert(
        'Notifications are off',
        'New transactions will still be recorded, but to see alerts allow notifications for this app in your phone Settings → Apps → Notifications.'
      );
    }
  };

  // Dynamic Global Limit State
  const [monthlyLimit, setMonthlyLimit] = useState(budget.monthlyLimit.toString());
  
  // Dynamic Category limits state (dictionary)
  const [categoryLimits, setCategoryLimits] = useState<Record<string, string>>({});
  
  // Custom Category insertion state
  const [newCatName, setNewCatName] = useState('');
  // Which category list the Categories card edits: expense (debit) or income (credit)
  const [catType, setCatType] = useState<'debit' | 'credit'>('debit');

  const [saveSuccess, setSaveSuccess] = useState(false);
  // Budget / Remembered merchants start closed; tap the header to open
  const sections = useOpenSections('settings');
  const budgetOpen = sections.isOpen('budget');
  const merchantsOpen = sections.isOpen('merchants');
  const profileOpen = sections.isOpen('profile');
  const featuresOpen = sections.isOpen('features');
  const appearanceOpen = sections.isOpen('appearance');
  const securityOpen = sections.isOpen('security');
  const categoriesOpen = sections.isOpen('categories');
  const accountsOpen = sections.isOpen('accounts');
  const backupOpen = sections.isOpen('backup');
  const dangerOpen = sections.isOpen('danger');
  const systemOpen = sections.isOpen('system');
  const diagnosticsOpen = sections.isOpen('diagnostics');
  /** Props for a purple section card: <SectionCard {...card('key', 'Title', 'summary', <Icon/>)}>…options…</SectionCard> */
  const card = (key: string, title: string, meta: string, icon: React.ReactNode) => ({
    title,
    meta,
    icon,
    open: sections.isOpen(key),
    onToggle: () => sections.toggle(key),
  });
  const iconColor = t.colors.heroText;

  // Add Account / Card State inside Settings
  const [acctModalVisible, setAcctModalVisible] = useState(false);
  const [acctName, setAcctName] = useState('');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctType, setAcctType] = useState<'bank' | 'credit_card' | 'cash'>('bank');
  const [openingBalance, setOpeningBalance] = useState('');
  const [totalLimit, setTotalLimit] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [selectedColor, setSelectedColor] = useState('#0F52BA');

  const COLOR_PALETTE = ['#0F52BA', '#1E3F66', '#3B7A57', '#8E44AD', '#D35400', '#C0392B', '#2C3E50', '#16A085'];

  const handleAddAccount = async () => {
    const isCash = acctType === 'cash';
    if (!isCash && !acctName.trim()) {
      alert('Please select your bank, or choose "Other bank" and type its name');
      return;
    }
    if (!isCash && (!acctNumber.trim() || acctNumber.length < 3)) {
      alert('Please enter a valid Account Last 3-4 Digits');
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
        name: isCash ? (acctName.trim() || 'Cash') : acctName.trim(),
        number: isCash ? '' : acctNumber.trim(),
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
      setAcctModalVisible(false);
      alert('Account added successfully!');
    } catch (err: any) {
      alert(err.message || 'Failed to create account');
    }
  };

  const [scanning, setScanning] = useState(false);
  const handleScanInbox = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      // Scan button = always read every SMS on the phone
      const res = await scanMessagesNow({ full: true });
      const fmtDay = (ms: number) =>
        new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      const range = res.scanned
        ? `${fmtDay(res.oldestSms)} – ${fmtDay(res.newestSms)}`
        : '—';
      Alert.alert(
        'Full scan complete',
        `Whole inbox read: ${res.scanned} SMS\n` +
          `Covering: ${range}\n` +
          `Bank / card alerts: ${res.bankLike}\n\n` +
          `New transactions added: ${res.imported}\n` +
          `Already in your ledger: ${res.duplicates}\n` +
          `Not transactions (OTP, offers…): ${res.notTransaction}` +
          (res.imported > 0
            ? `\n\nAdded transactions are dated ${fmtDay(res.importedFrom)} – ${fmtDay(res.importedTo)}. ` +
              'The Ledger opens on the current month; use ‹ or the month picker to see older months.'
            : '') +
          (res.scanned < 20
            ? '\n\nThe phone gave the app very few messages. Your SMS may still be stored inside another app ' +
              '(e.g. Truecaller) instead of the phone\'s SMS inbox — see the tip below.'
            : '')
      );
    } catch (e: any) {
      if (showSmsPermissionHelp(e)) return;
      alert(e?.message || 'Failed to scan messages. Please ensure SMS permissions are granted in device settings.');
    } finally {
      setScanning(false);
    }
  };

  const handleDeleteAccount = async (id: string, name: string) => {
    if (await confirmAsync(
      'Delete account?',
      `Are you sure you want to delete "${name}"? This will unlink all transactions associated with this account. Transactions will remain logged as general cash spends.`,
      'Delete', 'Cancel', true
    )) {
      deleteAccount(id);
    }
  };

  const handleDeleteRule = async (key: string, label: string) => {
    if (await confirmAsync(
      'Forget this rule?',
      `Future SMS from "${label}" will go back to the automatic name and category. Existing transactions are not changed.`,
      'Forget', 'Cancel', true
    )) {
      deleteMerchantRule(key);
    }
  };

  // Sync state with budget values on load or update
  useEffect(() => {
    const limits: Record<string, string> = {};
    categories.forEach(cat => {
      limits[cat] = (budget.categoryLimits[cat] || 1000).toString();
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

    if (categoriesFor(catType).some(c => c.toLowerCase() === formatted.toLowerCase())) {
      alert('Category already exists!');
      return;
    }

    await addCategory(formatted, catType);
    setNewCatName('');
  };

  const handleDeleteCategory = async (cat: string) => {
    if (PROTECTED_CATEGORIES.includes(cat)) {
      alert(`System category "${cat}" is protected and cannot be deleted.`);
      return;
    }

    if (await confirmAsync(
      'Delete category?',
      catType === 'credit'
        ? `Delete income category "${cat}"? Transactions in it move to "Income".`
        : `Are you sure you want to delete category "${cat}"? Transactions in it move to "Others", and its budget limit is removed.`,
      'Delete', 'Cancel', true
    )) {
      deleteCategory(cat, catType);
    }
  };

  const handleResetData = async () => {
    if (await confirmAsync(
      'Clear all data?',
      'Are you absolutely sure you want to clear all transactions, custom categories, accounts, merchant rules, and reset to defaults? This action cannot be undone.',
      'Clear everything', 'Cancel', true
    )) {
      await clearAllData();
      alert('All data cleared. Scan your SMS inbox again to re-import transactions.');
      setMonthlyLimit('0');
    }
  };

  // Budgets apply to expense categories only (income has its own list)
  const manageableCategories = categories;
  const shownCategories = categoriesFor(catType);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.h1}>Settings</Text>

      {/* SMS scan: one purple card, always open, two options */}
      <SectionCard
        title="SMS scan"
        meta={lastScanTime ? `Last scan: ${lastScanTime}` : 'Never scanned'}
        icon={<MessageSquare size={20} color={iconColor} />}
        open
        collapsible={false}
        tone="purple"
      >
        <Text style={styles.smsSub}>SMS settings</Text>

        <View style={styles.heroRow}>
          <View style={styles.flex1}>
            <Text style={styles.heroToggleLabel}>Full scan</Text>
            <Text style={styles.heroHint}>Reads every SMS on the phone</Text>
          </View>
          <TouchableOpacity
            style={styles.heroPill}
            activeOpacity={0.8}
            onPress={handleScanInbox}
            disabled={scanning}
            accessibilityRole="button"
            accessibilityState={{ busy: scanning }}
          >
            {scanning ? (
              <ActivityIndicator size="small" color={t.colors.heroText} />
            ) : (
              <RefreshCw size={14} color={t.colors.heroText} />
            )}
            <Text style={styles.heroPillText}>{scanning ? 'Scanning…' : 'Full scan'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.heroDivider} />

        <View style={styles.heroToggleRow}>
          <View style={styles.flex1}>
            <Text style={styles.heroToggleLabel}>Live alerts for new bank SMS</Text>
            <Text style={styles.heroHint}>
              Records a transaction the moment the SMS arrives, even when the app is closed, and notifies you. Tap the notification to open it.
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Live alerts for new bank SMS"
            accessibilityState={{ checked: liveAlertsEnabled }}
            style={[styles.switchTrack, liveAlertsEnabled && styles.switchTrackOn]}
            onPress={toggleLiveAlerts}
          >
            <View style={[styles.switchKnob, liveAlertsEnabled && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>

        <View style={styles.heroDivider} />

        <View style={styles.heroToggleRow}>
          <View style={styles.flex1}>
            <Text style={styles.heroToggleLabel}>Ignore messages from mobile numbers</Text>
            <Text style={styles.heroHint}>
              Skips SMS sent from a person's phone number. Banks send from names like JM-HDFCBK-S, so their alerts are not affected.
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Ignore messages from mobile numbers"
            accessibilityState={{ checked: ignorePersonalSenders }}
            style={[styles.switchTrack, ignorePersonalSenders && styles.switchTrackOn]}
            onPress={() => setIgnorePersonalSenders(!ignorePersonalSenders)}
          >
            <View style={[styles.switchKnob, ignorePersonalSenders && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>

        <Warn tone="purple" style={styles.warnGap}>
          Only SMS in the phone's own inbox can be read. Few messages found? They may be stored inside another app (e.g. Truecaller).
        </Warn>
      </SectionCard>

      {/* Profile */}
      <SectionCard {...card('profile', 'Profile', profileName || 'Not set', <User size={20} color={iconColor} />)}>
        <TouchableOpacity style={styles.row} activeOpacity={0.75} onPress={() => setNameModalVisible(true)}>
          <GradientView colors={t.gradients.hero} style={styles.profileAvatar}>
            {profileName ? (
              <Text style={styles.profileInitial}>{initialOf(profileName)}</Text>
            ) : (
              <Wallet size={18} color="#FFFFFF" />
            )}
          </GradientView>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>{profileName || 'Add your name'}</Text>
            <Text style={styles.rowSub}>Shown in the Home greeting · stays on this phone</Text>
          </View>
          <Text style={styles.editLink}>{profileName ? 'Edit' : 'Add'}</Text>
        </TouchableOpacity>
      </SectionCard>
      <NameModal
        visible={nameModalVisible}
        initialName={profileName}
        onSave={setProfileName}
        onClose={() => setNameModalVisible(false)}
      />

      {/* Appearance */}
      <SectionCard {...card('appearance', 'Appearance', APPEARANCE_OPTIONS.find(o => o.mode === mode)?.label ?? '', <Palette size={20} color={iconColor} />)}>
        <View style={[styles.seg, styles.segInCard]}>
          {APPEARANCE_OPTIONS.map(opt => {
            const active = mode === opt.mode;
            return (
              <TouchableOpacity
                key={opt.mode}
                activeOpacity={0.8}
                style={[styles.segItem, active && styles.segItemActive]}
                onPress={() => setMode(opt.mode)}
              >
                <opt.Icon size={15} color={active ? t.colors.accent : t.colors.textMuted} />
                <Text style={[styles.segText, active && styles.segTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Warn style={styles.warnInCard}>System follows your phone's dark mode setting.</Warn>
      </SectionCard>

      {/* Accounts & cards */}
      <SectionCard {...card('accounts', 'Accounts & cards', `${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'}`, <CreditCard size={20} color={iconColor} />)}>
        {accounts.length === 0 ? (
          <View style={styles.row}>
            <Text style={styles.emptyText}>No accounts or cards configured yet.</Text>
          </View>
        ) : (
          accounts.map((acct, i) => (
            <View key={acct.id} style={[styles.row, i > 0 && styles.rowBorder]}>
              <View style={[styles.tile, { backgroundColor: withAlpha(acct.color, t.dark ? 0.4 : 0.15) }]}>
                {acct.type === 'cash' ? (
                  <Banknote size={18} color={t.dark ? t.colors.text : acct.color} />
                ) : acct.type === 'bank' ? (
                  <Building size={18} color={t.dark ? t.colors.text : acct.color} />
                ) : (
                  <CreditCard size={18} color={t.dark ? t.colors.text : acct.color} />
                )}
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle} numberOfLines={1}>{acct.name}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {acct.type === 'cash'
                    ? 'Cash in hand'
                    : acct.type === 'bank'
                    ? `Bank account · •${acct.number}`
                    : `Limit ₹${(acct.totalLimit || 0).toLocaleString('en-IN')} · •${acct.number}`}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => handleDeleteAccount(acct.id, acct.name)}
                style={styles.trashBtn}
                hitSlop={HIT_SLOP}
              >
                <Trash2 size={17} color={t.colors.textMuted} />
              </TouchableOpacity>
            </View>
          ))
        )}
        <TouchableOpacity
          activeOpacity={0.8}
          style={[styles.row, styles.rowBorder]}
          onPress={() => setAcctModalVisible(true)}
        >
          <View style={[styles.tile, styles.tileAccent]}>
            <Plus size={18} color={t.colors.accent} />
          </View>
          <Text style={styles.addRowText}>Add account, card or cash</Text>
        </TouchableOpacity>
        <Warn style={styles.warnInCard}>
          Deleting an account keeps its transactions in your ledger as unlinked cash spends.
        </Warn>
      </SectionCard>

      {/* Categories manager */}
      <SectionCard {...card('categories', 'Categories', catType === 'credit' ? 'Income' : 'Expense', <Tag size={20} color={iconColor} />)}>
        {/* Expense / Income category lists are kept separate */}
        <View style={[styles.seg, styles.catTypeSeg, styles.segInCard]}>
          {([
            { key: 'debit', label: 'Expense' },
            { key: 'credit', label: 'Income' },
          ] as const).map(opt => {
            const active = catType === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                activeOpacity={0.8}
                style={[styles.segItem, active && styles.segItemActive]}
                onPress={() => setCatType(opt.key)}
              >
                <Text style={[styles.segText, active && styles.segTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.addCategoryBox}>
          <View style={[styles.inputContainer, styles.flex1]}>
            <Tag size={16} color={t.colors.textMuted} />
            <TextInput
              placeholder={catType === 'credit' ? 'e.g. Rental income, Freelance' : 'e.g. Health, Entertainment'}
              placeholderTextColor={t.colors.placeholder}
              value={newCatName}
              onChangeText={setNewCatName}
              style={styles.formInput}
            />
          </View>
          <TouchableOpacity style={styles.addCatBtn} activeOpacity={0.85} onPress={handleAddCategory}>
            <Plus size={16} color={t.colors.onAccent} />
            <Text style={styles.addCatBtnText}>Add</Text>
          </TouchableOpacity>
        </View>

        <Warn style={styles.warnInCard}>
          {catType === 'credit'
            ? `${incomeCategories.length} income categories · used for credits (money received).`
            : `${categories.length} expense categories · used for debits and budgets.`}
        </Warn>

        <View style={styles.catGrid}>
          {shownCategories.map(cat => {
            const isProtected = PROTECTED_CATEGORIES.includes(cat);
            return (
              <View key={cat} style={styles.catChip}>
                <View style={[styles.catDot, { backgroundColor: getCategoryColor(cat) }]} />
                <Text style={styles.catChipLabel}>{cat}</Text>
                {!isProtected && (
                  <TouchableOpacity
                    onPress={() => handleDeleteCategory(cat)}
                    style={styles.catDeleteBtn}
                    hitSlop={HIT_SLOP}
                  >
                    <Trash2 size={13} color={t.colors.debit} />
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      </SectionCard>

      {/* Optional features */}
      <SectionCard {...card('features', 'Features', `${(loanSettings.enabled ? 1 : 0) + (investSettings.enabled ? 1 : 0)} on`, <Sparkles size={20} color={iconColor} />)}>
        <View style={styles.row}>
          <View style={[styles.tile, styles.tileAccent]}>
            <Landmark size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Loan Tracker</Text>
            <Text style={styles.rowSub}>
              {loanSettings.enabled ? 'Loans in the Wealth tab + upcoming EMIs on Home' : 'Track loans, EMIs and months left'}
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Loan Tracker"
            accessibilityState={{ checked: loanSettings.enabled }}
            style={[styles.switchTrack, styles.switchTrackPlain, loanSettings.enabled && styles.switchTrackOn]}
            onPress={() => loanSettings.setEnabled(!loanSettings.enabled)}
          >
            <View style={[styles.switchKnob, loanSettings.enabled && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>

        {loanSettings.enabled && (
          <>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={[styles.tile, styles.tileAccent]}>
                <HomeIcon size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>Show upcoming EMIs on Home</Text>
                <Text style={styles.rowSub}>Next 3 EMIs below your recent transactions</Text>
              </View>
              <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Show upcoming EMIs on Home"
            accessibilityState={{ checked: loanSettings.showOnHome }}
            style={[styles.switchTrack, styles.switchTrackPlain, loanSettings.showOnHome && styles.switchTrackOn]}
            onPress={() => loanSettings.setShowOnHome(!loanSettings.showOnHome)}
          >
            <View style={[styles.switchKnob, loanSettings.showOnHome && styles.switchKnobOn]} />
          </TouchableOpacity>
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={[styles.tile, styles.tileAccent]}>
                <Bell size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>EMI reminder</Text>
                <Text style={styles.rowSub}>Notification 2 days before each due date</Text>
              </View>
              <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="EMI reminder"
            accessibilityState={{ checked: loanSettings.remindersOn }}
            style={[styles.switchTrack, styles.switchTrackPlain, loanSettings.remindersOn && styles.switchTrackOn]}
            onPress={toggleReminders}
          >
            <View style={[styles.switchKnob, loanSettings.remindersOn && styles.switchKnobOn]} />
          </TouchableOpacity>
            </View>
          </>
        )}
        <Warn style={styles.warnInCard}>
          {loanSettings.enabled
            ? 'Turning it off hides loans from Wealth and Home. Your loan data is kept.'
            : 'Off by default. Turn on to add loans to the Wealth tab.'}
        </Warn>

        <View style={[styles.row, styles.rowBorder]}>
          <View style={[styles.tile, styles.tileAccent]}>
            <TrendingUp size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Investments</Text>
            <Text style={styles.rowSub}>
              {investSettings.enabled ? 'MF, stocks, FD, EPF & gold in the Wealth tab' : 'Track MF, stocks, FD, EPF and gold'}
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Investments"
            accessibilityState={{ checked: investSettings.enabled }}
            style={[styles.switchTrack, styles.switchTrackPlain, investSettings.enabled && styles.switchTrackOn]}
            onPress={() => investSettings.setEnabled(!investSettings.enabled)}
          >
            <View style={[styles.switchKnob, investSettings.enabled && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>

        {investSettings.enabled && (
          <>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={[styles.tile, styles.tileAccent]}>
                <HomeIcon size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>Show portfolio on Home</Text>
                <Text style={styles.rowSub}>Value, returns and next SIP</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityLabel="Show portfolio on Home"
                accessibilityState={{ checked: investSettings.showOnHome }}
                style={[styles.switchTrack, styles.switchTrackPlain, investSettings.showOnHome && styles.switchTrackOn]}
                onPress={() => investSettings.setShowOnHome(!investSettings.showOnHome)}
              >
                <View style={[styles.switchKnob, investSettings.showOnHome && styles.switchKnobOn]} />
              </TouchableOpacity>
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={[styles.tile, styles.tileAccent]}>
                <RefreshCw size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>Auto-update prices</Text>
                <Text style={styles.rowSub}>MF NAV daily (AMFI) · stock prices weekly (NSE/BSE)</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityLabel="Auto-update prices"
                accessibilityState={{ checked: investSettings.autoNav }}
                style={[styles.switchTrack, styles.switchTrackPlain, investSettings.autoNav && styles.switchTrackOn]}
                onPress={() => investSettings.setAutoNav(!investSettings.autoNav)}
              >
                <View style={[styles.switchKnob, investSettings.autoNav && styles.switchKnobOn]} />
              </TouchableOpacity>
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={[styles.tile, styles.tileAccent]}>
                <CalendarClock size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>SIP reminder</Text>
                <Text style={styles.rowSub}>Notification the day before each SIP</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityLabel="SIP reminder"
                accessibilityState={{ checked: investSettings.remindersOn }}
                style={[styles.switchTrack, styles.switchTrackPlain, investSettings.remindersOn && styles.switchTrackOn]}
                onPress={toggleSipReminders}
              >
                <View style={[styles.switchKnob, investSettings.remindersOn && styles.switchKnobOn]} />
              </TouchableOpacity>
            </View>
          </>
        )}
        <Warn style={styles.warnInCard}>
          {investSettings.enabled
            ? 'Turning it off hides investments from Wealth and Home. Your data is kept.'
            : 'Off by default. Loans and Investments share the Wealth tab.'}
        </Warn>
        <Warn style={styles.warnInCard}>
          Gold rates are approximate: worked out from international prices, so they can differ from your jeweller's rate.
        </Warn>
      </SectionCard>

      {/* Spend summary notifications */}
      <SectionCard
        {...card(
          'summaries',
          'Spend summaries',
          summaries.enabled ? `${SUMMARY_KINDS.filter(k => summaries.kinds[k.key]).length} of 4 on` : 'Off',
          <BellRing size={20} color={iconColor} />
        )}
      >
        <View style={styles.row}>
          <View style={[styles.tile, styles.tileAccent]}>
            <Bell size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Spend summary notifications</Text>
            <Text style={styles.rowSub}>A short note about what you spent, sent at 9 PM</Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityLabel="Spend summary notifications"
            accessibilityState={{ checked: summaries.enabled }}
            style={[styles.switchTrack, styles.switchTrackPlain, summaries.enabled && styles.switchTrackOn]}
            onPress={toggleSummaries}
          >
            <View style={[styles.switchKnob, summaries.enabled && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>

        {summaries.enabled &&
          SUMMARY_KINDS.map(k => (
            <View key={k.key} style={[styles.row, styles.rowBorder]}>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>{k.title}</Text>
                <Text style={styles.rowSub}>{k.sub}</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityLabel={k.title}
                accessibilityState={{ checked: summaries.kinds[k.key] }}
                style={[styles.switchTrack, styles.switchTrackPlain, summaries.kinds[k.key] && styles.switchTrackOn]}
                onPress={() => summaries.setKind(k.key, !summaries.kinds[k.key])}
              >
                <View style={[styles.switchKnob, summaries.kinds[k.key] && styles.switchKnobOn]} />
              </TouchableOpacity>
            </View>
          ))}

        <Warn style={styles.warnInCard}>
          Totals are worked out when the app opens and when a new bank SMS arrives. If a bank SMS comes in after the app has
          last run, tonight's summary may be a little behind.
        </Warn>
      </SectionCard>

      {/* Budget */}
      <SectionCard {...card('budget', 'Budget', budget.monthlyLimit > 0 ? `₹${budget.monthlyLimit.toLocaleString('en-IN')}/month` : 'Not set', <Wallet size={20} color={iconColor} />)}>
        <View style={styles.row}>
          <View style={[styles.tile, styles.tileAccent]}>
            <Wallet size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Monthly limit</Text>
            <Text style={styles.rowSub}>Overall spending cap</Text>
          </View>
          <View style={styles.amountInput}>
            <Text style={styles.rupee}>₹</Text>
            <TextInput
              keyboardType="decimal-pad"
              value={monthlyLimit}
              onChangeText={setMonthlyLimit}
              placeholderTextColor={t.colors.placeholder}
              style={styles.amountField}
            />
          </View>
        </View>

        {manageableCategories.map(cat => (
          <View key={cat} style={[styles.row, styles.rowBorder]}>
            <CategoryIcon category={cat} size={38} />
            <View style={styles.flex1}>
              <Text style={styles.rowTitle} numberOfLines={1}>{cat}</Text>
              <Text style={styles.rowSub}>Category limit</Text>
            </View>
            <View style={styles.amountInput}>
              <Text style={styles.rupee}>₹</Text>
              <TextInput
                keyboardType="decimal-pad"
                value={categoryLimits[cat] || '1000'}
                onChangeText={(val) => handleLimitChange(cat, val)}
                placeholderTextColor={t.colors.placeholder}
                style={styles.amountField}
              />
            </View>
          </View>
        ))}

        <View style={styles.cardFooter}>
          {/* Feedback banner */}
          {saveSuccess && (
            <View style={styles.successBanner}>
              <CheckCircle size={16} color={t.colors.credit} />
              <Text style={styles.successBannerText}>Budget limits successfully updated!</Text>
            </View>
          )}
          <GradientButton
            title="Save Budget Allocations"
            height={48}
            icon={<Save size={16} color="#FFFFFF" />}
            onPress={handleSaveSettings}
          />
        </View>
      </SectionCard>

      {/* Security / app lock */}
      <SectionCard {...card('security', 'Security', appLock.enabled && appLock.deviceSecure ? 'Lock on' : 'Lock off', <LockIcon size={20} color={iconColor} />)}>
        <View style={styles.row}>
          <View style={[styles.tile, styles.tileAccent]}>
            <LockIcon size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>App lock</Text>
            <Text style={styles.rowSub}>
              {appLock.deviceSecure
                ? `Unlock with ${methodLabel(appLock.method).toLowerCase()}`
                : 'Set up a screen lock on your phone to use this'}
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityState={{ checked: appLock.enabled && appLock.deviceSecure }}
            style={[styles.switchTrack, styles.switchTrackPlain, appLock.enabled && appLock.deviceSecure && styles.switchTrackOn]}
            onPress={toggleAppLock}
          >
            <View style={[styles.switchKnob, appLock.enabled && appLock.deviceSecure && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>

        {appLock.enabled && appLock.deviceSecure && (
          <View style={[styles.row, styles.rowBorder, styles.rowColumn]}>
            <View style={styles.rowInline}>
              <View style={[styles.tile, styles.tileAccent]}>
                <Timer size={18} color={t.colors.accent} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.rowTitle}>Lock again after</Text>
                <Text style={styles.rowSub}>Time the app can stay in the background</Text>
              </View>
            </View>
            <View style={[styles.seg, styles.segFull]}>
              {RELOCK_OPTIONS.map(opt => {
                const active = appLock.relockAfterMs === opt.ms;
                return (
                  <TouchableOpacity
                    key={opt.ms}
                    activeOpacity={0.8}
                    style={[styles.segItem, active && styles.segItemActive]}
                    onPress={() => appLock.setRelockAfterMs(opt.ms)}
                  >
                    <Text style={[styles.segText, active && styles.segTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        <View style={[styles.row, styles.rowBorder]}>
          <View style={[styles.tile, styles.tileAccent]}>
            <EyeOff size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Block screenshots</Text>
            <Text style={styles.rowSub}>
              {appLock.screenProtection
                ? 'Screenshots, screen recording and the recent-apps preview are hidden'
                : 'Screenshots allowed. Balances show in the recent-apps preview'}
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="switch"
            accessibilityState={{ checked: appLock.screenProtection }}
            style={[styles.switchTrack, styles.switchTrackPlain, appLock.screenProtection && styles.switchTrackOn]}
            onPress={() => appLock.setScreenProtection(!appLock.screenProtection)}
          >
            <View style={[styles.switchKnob, appLock.screenProtection && styles.switchKnobOn]} />
          </TouchableOpacity>
        </View>
        {!appLock.screenProtection && (
          <Warn style={styles.warnInCard}>
            Screenshots are allowed, so your balances show in the recent-apps preview. You confirmed this with your phone lock.
          </Warn>
        )}
        {!!appLock.lastError && !appLock.deviceSecure && <Warn style={styles.warnInCard}>{appLock.lastError}</Warn>}
      </SectionCard>

      {/* Remembered merchants */}
      <SectionCard {...card('merchants', 'Remembered merchants', `${merchantRules.length} ${merchantRules.length === 1 ? 'merchant' : 'merchants'}`, <Store size={20} color={iconColor} />)}>
        {merchantRules.length === 0 ? (
          <View style={styles.row}>
            <Text style={styles.emptyText}>No remembered merchants yet.</Text>
          </View>
        ) : (
          merchantRules.map((rule, i) => {
            const label = rule.merchant || rule.sourceMerchant;
            const details = [
              rule.merchant && rule.merchant !== rule.sourceMerchant ? `SMS name: ${rule.sourceMerchant}` : null,
              rule.category ? `Category: ${rule.category}${rule.categoryType === 'credit' ? ' (credits)' : ''}` : null,
            ].filter(Boolean).join(' · ');
            return (
              <View key={rule.key} style={[styles.row, i > 0 && styles.rowBorder]}>
                {rule.category ? (
                  <CategoryIcon category={rule.category} size={38} />
                ) : (
                  <View style={[styles.tile, styles.tileAccent]}>
                    <Tag size={18} color={t.colors.accent} />
                  </View>
                )}
                <View style={styles.flex1}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{label}</Text>
                  {!!details && <Text style={styles.rowSub} numberOfLines={2}>{details}</Text>}
                </View>
                <TouchableOpacity
                  onPress={() => handleDeleteRule(rule.key, label)}
                  style={styles.trashBtn}
                  hitSlop={HIT_SLOP}
                >
                  <Trash2 size={17} color={t.colors.textMuted} />
                </TouchableOpacity>
              </View>
            );
          })
        )}
        <Warn style={styles.warnInCard}>
          Renames and category changes you make are applied to future SMS from the same merchant. Delete a rule to go back to automatic detection.
        </Warn>
      </SectionCard>

      <SectionCard {...card('backup', 'Backup & restore', 'Password-encrypted', <DatabaseBackup size={20} color={iconColor} />)}>
        <BackupSection />
      </SectionCard>

      {/* Diagnostics: SMS check + shareable app log (for troubleshooting without a USB cable) */}
      <SectionCard {...card('diagnostics', 'Diagnostics', 'For troubleshooting', <Stethoscope size={20} color={iconColor} />)}>
        <DiagnosticsSection />
      </SectionCard>

      {/* SMS tester: paste SMS, see how they parse and which remembered rule applies */}
      <SectionCard {...card('smstester', 'SMS tester', 'Test SMS formats', <Stethoscope size={20} color={iconColor} />)}>
        <SmsTesterSection />
      </SectionCard>

      {/* System details */}
      <SectionCard {...card('system', 'System details', 'About this app', <Info size={20} color={iconColor} />)}>
        {SYSTEM_DETAILS.map(([k, v], i) => (
          <View key={k} style={[styles.infoRow, i > 0 && styles.rowBorder]}>
            <Info size={15} color={t.colors.textFaint} />
            <Text style={styles.infoKey}>{k}</Text>
            <Text style={styles.infoValue} numberOfLines={1}>{v}</Text>
          </View>
        ))}
      </SectionCard>

      {/* Danger zone */}
      <SectionCard {...card('danger', 'Danger zone', 'Clear all data', <TriangleAlert size={20} color={iconColor} />)}>
        <TouchableOpacity activeOpacity={0.8} style={styles.row} onPress={handleResetData}>
          <View style={[styles.tile, styles.tileDebit]}>
            <Trash2 size={18} color={t.colors.debit} />
          </View>
          <View style={styles.flex1}>
            <Text style={[styles.rowTitle, styles.debitText]}>Clear all data</Text>
          </View>
        </TouchableOpacity>
        <Warn style={styles.warnInCard}>
          Removes transactions, categories, accounts, rules & budgets. Cannot be undone.
        </Warn>
      </SectionCard>

      {/* Modal for Creating New Account inside Settings */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={acctModalVisible}
        onRequestClose={() => setAcctModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add account or card</Text>
              <IconButton size={36} onPress={() => setAcctModalVisible(false)}>
                <X size={18} color={t.colors.text} />
              </IconButton>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormScroll} keyboardShouldPersistTaps="handled">
              {/* Account type */}
              <Text style={styles.label}>Account type</Text>
              <View style={[styles.seg, styles.fieldGap]}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={[styles.segItem, acctType === 'bank' && styles.segItemActive]}
                  onPress={() => setAcctType('bank')}
                >
                  <Building size={15} color={acctType === 'bank' ? t.colors.accent : t.colors.textMuted} />
                  <Text style={[styles.segText, acctType === 'bank' && styles.segTextActive]}>Bank Savings</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={[styles.segItem, acctType === 'credit_card' && styles.segItemActive]}
                  onPress={() => setAcctType('credit_card')}
                >
                  <CreditCard size={15} color={acctType === 'credit_card' ? t.colors.accent : t.colors.textMuted} />
                  <Text style={[styles.segText, acctType === 'credit_card' && styles.segTextActive]}>Credit Card</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={[styles.segItem, acctType === 'cash' && styles.segItemActive]}
                  onPress={() => setAcctType('cash')}
                >
                  <Banknote size={15} color={acctType === 'cash' ? t.colors.accent : t.colors.textMuted} />
                  <Text style={[styles.segText, acctType === 'cash' && styles.segTextActive]}>Cash</Text>
                </TouchableOpacity>
              </View>

              {/* Account/Bank Name */}
              {acctType !== 'cash' && (
                <>
              <Text style={styles.label}>{acctType === 'bank' ? 'Bank' : 'Card issuer'}</Text>
              <BankPicker
                value={acctName}
                onChange={setAcctName}
                accountType={acctType}
                fieldStyle={[styles.inputContainer, styles.fieldGap]}
                inputStyle={styles.formInput}
              />

              {/* Account Number Last 4 Digits */}
              <Text style={styles.label}>Last 3-4 digits of account / card no.</Text>
              <View style={[styles.inputContainer, styles.fieldGap]}>
                <TextInput
                  placeholder="e.g. 8504"
                  placeholderTextColor={t.colors.placeholder}
                  value={acctNumber}
                  onChangeText={setAcctNumber}
                  keyboardType="numeric"
                  maxLength={4}
                  style={styles.formInput}
                />
              </View>
                </>
              )}

              {/* Dynamic Field Based on Account Type */}
              {acctType !== 'credit_card' ? (
                <>
                  <Text style={styles.label}>{acctType === 'cash' ? 'Cash in hand now (₹)' : 'Current balance (₹)'} · only new transactions change it</Text>
                  <View style={[styles.inputContainer, styles.fieldGap]}>
                    <TextInput
                      placeholder="e.g. 25000"
                      placeholderTextColor={t.colors.placeholder}
                      value={openingBalance}
                      onChangeText={setOpeningBalance}
                      keyboardType="numeric"
                      style={styles.formInput}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.label}>Total credit limit (INR)</Text>
                  <View style={[styles.inputContainer, styles.fieldGap]}>
                    <TextInput
                      placeholder="e.g. 300000"
                      placeholderTextColor={t.colors.placeholder}
                      value={totalLimit}
                      onChangeText={setTotalLimit}
                      keyboardType="numeric"
                      style={styles.formInput}
                    />
                  </View>
                  <Text style={styles.label}>Current outstanding (INR) · amount you owe today</Text>
                  <View style={[styles.inputContainer, styles.fieldGap]}>
                    <TextInput
                      placeholder="e.g. 50000 (0 if fully paid)"
                      placeholderTextColor={t.colors.placeholder}
                      value={outstanding}
                      onChangeText={setOutstanding}
                      keyboardType="numeric"
                      style={styles.formInput}
                    />
                  </View>
                </>
              )}

              {/* Custom Card Color Palette Picker */}
              <Text style={styles.label}>Card color</Text>
              <View style={styles.colorPickerRow}>
                {COLOR_PALETTE.map(c => (
                  <TouchableOpacity
                    key={c}
                    activeOpacity={0.8}
                    style={[styles.colorRing, selectedColor === c && styles.colorRingActive]}
                    onPress={() => setSelectedColor(c)}
                  >
                    <View style={[styles.colorDot, { backgroundColor: c }]} />
                  </TouchableOpacity>
                ))}
              </View>

              {/* Save trigger */}
              <GradientButton
                title="Add Account / Card"
                icon={<Plus size={16} color="#FFFFFF" />}
                onPress={handleAddAccount}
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
  flex1: {
    flex: 1,
  },
  h1: {
    fontSize: 26,
    fontWeight: '700',
    color: t.colors.text,
    letterSpacing: -0.5,
    marginTop: 4,
  },

  // Hero
  hero: {
    marginTop: 14,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 12,
  },
  heroTile: {
    width: 44,
    height: 44,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.heroGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: t.colors.heroText,
  },
  heroMeta: {
    fontSize: 12,
    color: t.colors.heroMuted,
    marginTop: 2,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
    backgroundColor: t.colors.heroGlass,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: t.radius.pill,
  },
  heroPillText: {
    color: t.colors.heroText,
    fontSize: 13,
    fontWeight: '700',
  },
  heroDivider: {
    height: 1,
    backgroundColor: t.colors.heroGlass,
    marginVertical: 14,
  },
  heroToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 12,
  },
  heroToggleLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: t.colors.heroText,
  },
  heroHint: {
    fontSize: 11.5,
    lineHeight: 16,
    color: t.colors.heroMuted,
    marginTop: 3,
  },
  heroHintGap: {
    marginTop: 10,
  },
  smsSub: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: t.colors.heroMuted,
    marginBottom: 12,
  },
  warnGap: {
    marginTop: 10,
  },
  // Inside the light panel of a section card
  segInCard: {
    marginTop: 10,
  },
  warnInCard: {
    marginTop: 10,
    marginBottom: 10,
  },
  cardPad: {
    paddingTop: 10,
    paddingBottom: 4,
  },
  switchTrack: {
    width: 46,
    height: 28,
    borderRadius: 14,
    padding: 3,
    backgroundColor: t.colors.heroGlass,
    justifyContent: 'center',
  },
  // Same switch on a normal card (the hero version uses a translucent track)
  switchTrackPlain: {
    backgroundColor: t.colors.bg2,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  switchTrackOn: {
    backgroundColor: t.colors.credit,
  },
  switchKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  switchKnobOn: {
    alignSelf: 'flex-end',
  },

  // Segmented control
  seg: {
    flexDirection: 'row',
    backgroundColor: t.colors.bg2,
    borderRadius: t.radius.md,
    padding: 4,
  },
  segItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 6,
    paddingVertical: 9,
    borderRadius: 11,
  },
  segItemActive: {
    backgroundColor: t.dark ? t.colors.surface2 : t.colors.surface,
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
  hint: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 10,
    marginHorizontal: 2,
  },

  // Setting rows
  listCard: {
    paddingVertical: 2,
  },
  featureGap: {
    marginTop: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 12,
    paddingVertical: 12,
  },
  profileAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInitial: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  editLink: {
    fontSize: 13.5,
    fontWeight: '700',
    color: t.colors.link,
  },
  rowColumn: {
    flexDirection: 'column',
    alignItems: 'stretch',
    rowGap: 12,
  },
  rowInline: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 12,
  },
  segFull: {
    alignSelf: 'stretch',
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
  },
  tile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileAccent: {
    backgroundColor: t.colors.accentSoft,
  },
  tileDebit: {
    backgroundColor: t.colors.debitSoft,
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  rowSub: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 1,
  },
  addRowText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: t.colors.accent,
  },
  trashBtn: {
    padding: 6,
  },
  emptyText: {
    flex: 1,
    fontSize: 13,
    color: t.colors.textMuted,
    textAlign: 'center',
    paddingVertical: 6,
  },
  sectionHeadCard: {
    padding: 0,
    marginTop: 14,
    marginBottom: 8,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  sectionHeadLabel: {
    flex: 1,
    marginTop: 0,
    marginBottom: 0,
  },
  sectionHeadMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: t.colors.textMuted,
    marginRight: 6,
  },
  footHint: {
    fontSize: 11.5,
    lineHeight: 16,
    color: t.colors.textFaint,
    marginTop: 8,
    marginHorizontal: 4,
  },

  // Budget inputs
  amountInput: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 112,
    height: 38,
    paddingHorizontal: 10,
    borderRadius: t.radius.sm,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  rupee: {
    fontSize: 14,
    fontWeight: '700',
    color: t.colors.textMuted,
    marginRight: 4,
  },
  amountField: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: t.colors.text,
    textAlign: 'right',
    padding: 0,
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
    paddingTop: 14,
    paddingBottom: 14,
    rowGap: 12,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
    backgroundColor: t.colors.creditSoft,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: t.radius.md,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.credit,
  },

  // Categories
  catTypeSeg: {
    marginBottom: 12,
  },
  addCategoryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
  },
  addCatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 4,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.accent,
  },
  addCatBtnText: {
    color: t.colors.onAccent,
    fontSize: 13.5,
    fontWeight: '700',
  },
  catHint: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 10,
    marginBottom: 12,
    marginHorizontal: 2,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: t.radius.pill,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  catDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 7,
  },
  catChipLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: t.colors.text,
  },
  catDeleteBtn: {
    marginLeft: 8,
  },

  // Danger zone
  dangerCard: {
    borderColor: t.colors.debitSoft,
  },
  debitText: {
    color: t.colors.debit,
  },

  // System details
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 10,
    paddingVertical: 12,
  },
  infoKey: {
    fontSize: 13,
    color: t.colors.textMuted,
  },
  infoValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '600',
    color: t.colors.text,
  },

  // Inputs
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    color: t.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginHorizontal: 2,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  formInput: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: t.colors.text,
    padding: 0,
  },
  fieldGap: {
    marginBottom: 16,
  },

  // Bottom sheet modal
  modalBg: {
    flex: 1,
    backgroundColor: t.colors.overlay,
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: t.colors.surface,
    borderTopLeftRadius: t.radius.xxl,
    borderTopRightRadius: t.radius.xxl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: t.colors.border,
    maxHeight: '88%',
    paddingBottom: 24,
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
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: t.colors.text,
  },
  modalFormScroll: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 8,
  },
  colorPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 10,
    rowGap: 10,
    marginBottom: 22,
  },
  colorRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRingActive: {
    borderColor: t.colors.text,
  },
  colorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
});

