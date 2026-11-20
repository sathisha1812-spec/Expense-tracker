import React, { useEffect, useState } from 'react';
import { BackHandler, DeviceEventEmitter, StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { ExpenseProvider, useExpenses } from './src/context/ExpenseContext';
import { ThemeProvider, useStyles, useTheme } from './src/theme/ThemeContext';
import { Theme } from './src/theme/palette';
import GradientView from './src/theme/GradientView';
import DashboardScreen from './src/screens/DashboardScreen';
import TransactionsScreen, { LedgerFilters, defaultLedgerFilters } from './src/screens/TransactionsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import AccountLedgerScreen from './src/screens/AccountLedgerScreen';
import TrendViewScreen from './src/screens/TrendViewScreen';
import TransactionDetailsScreen from './src/screens/TransactionDetailsScreen';
import CategoryViewScreen, { CategoryViewState } from './src/screens/CategoryViewScreen';
import LockScreen from './src/screens/LockScreen';
import { AppLockProvider, useAppLock } from './src/security/AppLockContext';
import { ProfileProvider } from './src/context/ProfileContext';
import { LoanProvider, useLoans } from './src/context/LoanContext';
import LoanSmsBridge from './src/context/LoanSmsBridge';
import { SpendSummaryProvider } from './src/context/SpendSummaryBridge';
import AddLoanScreen from './src/screens/loans/AddLoanScreen';
import LoanDetailsScreen from './src/screens/loans/LoanDetailsScreen';
import LoanPaymentsScreen from './src/screens/loans/LoanPaymentsScreen';
import { InvestmentProvider, useInvestments } from './src/context/InvestmentContext';
import InvestmentSmsBridge from './src/context/InvestmentSmsBridge';
import WealthScreen, { WealthSegment } from './src/screens/WealthScreen';
import AddInvestmentScreen from './src/screens/investments/AddInvestmentScreen';
import InvestmentDetailsScreen from './src/screens/investments/InvestmentDetailsScreen';
import InvestmentTxnsScreen from './src/screens/investments/InvestmentTxnsScreen';
import { RESTORE_DONE_EVENT } from './src/utils/backup';
import { Home, List, SlidersHorizontal, WalletCards, type LucideIcon } from 'lucide-react-native';

type Tab =
  | 'Dashboard'
  | 'Transactions'
  | 'Wealth'
  | 'Settings'
  | 'AccountLedger'
  | 'TrendView'
  | 'TransactionDetails'
  | 'CategoryView'
  | 'LoanDetails'
  | 'LoanPayments'
  | 'AddLoan'
  | 'InvestmentDetails'
  | 'InvestmentTxns'
  | 'AddInvestment';

const ALL_TABS: { key: Tab; label: string; icon: LucideIcon; optional?: 'wealth' }[] = [
  { key: 'Dashboard', label: 'Home', icon: Home },
  { key: 'Transactions', label: 'Ledger', icon: List },
  { key: 'Wealth', label: 'Wealth', icon: WalletCards, optional: 'wealth' },
  { key: 'Settings', label: 'Settings', icon: SlidersHorizontal },
];

/** Full-screen sub-pages that hide the tab bar */
const NO_TAB_BAR: Tab[] = [
  'TransactionDetails',
  'LoanDetails',
  'LoanPayments',
  'AddLoan',
  'InvestmentDetails',
  'InvestmentTxns',
  'AddInvestment',
];

const LOAN_PAGES: Tab[] = ['LoanDetails', 'LoanPayments', 'AddLoan'];
const INVEST_PAGES: Tab[] = ['InvestmentDetails', 'InvestmentTxns', 'AddInvestment'];

/** Which tab is highlighted while a sub-screen is open */
const PARENT_TAB: Partial<Record<Tab, Tab>> = {
  AccountLedger: 'Dashboard',
  TrendView: 'Transactions',
  CategoryView: 'Transactions',
  LoanDetails: 'Wealth',
  LoanPayments: 'Wealth',
  AddLoan: 'Wealth',
  InvestmentDetails: 'Wealth',
  InvestmentTxns: 'Wealth',
  AddInvestment: 'Wealth',
};

export default function App() {
  // A restore rewrites storage; remounting the data providers makes them reload everything
  const [dataKey, setDataKey] = useState(0);
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(RESTORE_DONE_EVENT, () => setDataKey(k => k + 1));
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
    <ThemeProvider>
      <AppLockProvider>
        <ProfileProvider key={dataKey}>
          <ExpenseProvider>
            <SpendSummaryProvider>
              <LoanProvider>
                <InvestmentProvider>
                  <LoanSmsBridge />
                  <InvestmentSmsBridge />
                  <LockGate />
                </InvestmentProvider>
              </LoanProvider>
            </SpendSummaryProvider>
          </ExpenseProvider>
        </ProfileProvider>
      </AppLockProvider>
    </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * Covers the app with the lock screen while locked. The app stays mounted underneath, so after
 * unlocking you are back exactly where you left off (same page, scroll position, filters, open
 * sections). Until the first unlock nothing is mounted, so no data is shown before unlocking.
 * The hidden app is removed from the accessibility tree while locked.
 */
function LockGate() {
  const theme = useTheme();
  const { locked } = useAppLock();
  const [everUnlocked, setEverUnlocked] = useState(!locked);
  React.useEffect(() => {
    if (!locked) setEverUnlocked(true);
  }, [locked]);

  return (
    <>
      <StatusBar style={locked || theme.dark ? 'light' : 'dark'} translucent backgroundColor="transparent" />
      {everUnlocked ? (
        <View
          style={StyleSheet.absoluteFill}
          importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={locked}
          pointerEvents={locked ? 'none' : 'auto'}
        >
          <AppShell locked={locked} />
        </View>
      ) : null}
      {locked ? (
        <View style={StyleSheet.absoluteFill}>
          <LockScreen />
        </View>
      ) : null}
    </>
  );
}

function AppShell({ locked }: { locked: boolean }) {
  const theme = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<Tab>('Dashboard');
  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState<string | null>(null);
  const [trendViewParams, setTrendViewParams] = useState<any>(null);
  const [selectedTransactionId, setSelectedTransactionId] = useState<string | null>(null);
  const [transactionDetailsBackTab, setTransactionDetailsBackTab] = useState<Tab>('Transactions');
  // Remembers month/account/type on the category page while visiting a transaction
  const [categoryViewState, setCategoryViewState] = useState<CategoryViewState | null>(null);
  // Where Back goes from the spending / income page (Ledger or Home)
  const [categoryBackTab, setCategoryBackTab] = useState<Tab>('Transactions');
  // Ledger filters survive a visit to a transaction; tapping the Ledger tab resets to the current month
  const [ledgerFilters, setLedgerFilters] = useState<LedgerFilters | null>(null);

  // Loan Tracker (optional feature)
  const { enabled: loansEnabled } = useLoans();
  const [loanId, setLoanId] = useState<string | null>(null);
  const [editLoanId, setEditLoanId] = useState<string | null>(null);
  const [loanBackTab, setLoanBackTab] = useState<Tab>('Wealth');
  const [addLoanBackTab, setAddLoanBackTab] = useState<Tab>('Wealth');

  // Investments (optional feature) — shares the Wealth tab with Loans
  const { enabled: investEnabled } = useInvestments();
  const [wealthSegment, setWealthSegment] = useState<WealthSegment>('investments');
  const [investmentId, setInvestmentId] = useState<string | null>(null);
  const [editInvestmentId, setEditInvestmentId] = useState<string | null>(null);
  const [investBackTab, setInvestBackTab] = useState<Tab>('Wealth');
  const [addInvestBackTab, setAddInvestBackTab] = useState<Tab>('Wealth');

  const wealthEnabled = loansEnabled || investEnabled;
  const TABS = ALL_TABS.filter(tab => tab.optional !== 'wealth' || wealthEnabled);

  // If a feature is switched off while one of its pages is open, go home
  React.useEffect(() => {
    if (
      (!wealthEnabled && activeTab === 'Wealth') ||
      (!loansEnabled && LOAN_PAGES.includes(activeTab)) ||
      (!investEnabled && INVEST_PAGES.includes(activeTab))
    ) {
      setActiveTab('Dashboard');
    }
  }, [wealthEnabled, loansEnabled, investEnabled, activeTab]);

  // Navigation controller for deep-links/buttons from screens
  const handleNavigate = (tab: string, params?: any) => {
    setActiveTab(tab as Tab);
    if (tab === 'Transactions') {
      // e.g. Home spends card → open the ledger on the month shown there
      // e.g. Trend page → open the ledger on an exact date range + accounts
      setLedgerFilters(
        params?.filters
          ? { ...defaultLedgerFilters(), ...params.filters }
          : params?.month
            ? defaultLedgerFilters(new Date(params.month))
            : null
      );
    }
    if (tab === 'AccountLedger' && params) {
      setSelectedLedgerAccountId(params);
    } else if (tab === 'CategoryView') {
      // Opened fresh: start from the given month/account/type (defaults: this month, spends)
      setCategoryViewState(
        params?.type || params?.month
          ? {
              month: params.month ?? new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(),
              accountId: params.accountId ?? null,
              type: params.type ?? 'debit',
            }
          : null
      );
      setCategoryBackTab(params?.backTab ?? (activeTab === 'Dashboard' ? 'Dashboard' : 'Transactions'));
    } else if (tab === 'TrendView') {
      setTrendViewParams(params || null);
    } else if (tab === 'Wealth') {
      if (params?.segment) setWealthSegment(params.segment);
    } else if (tab === 'LoanDetails' && params?.id) {
      setLoanId(params.id);
      setWealthSegment('loans');
      setLoanBackTab(params.backTab ?? (activeTab === 'Dashboard' ? 'Dashboard' : 'Wealth'));
    } else if (tab === 'LoanPayments' && params?.id) {
      setLoanId(params.id);
    } else if (tab === 'AddLoan') {
      setEditLoanId(params?.id ?? null);
      setWealthSegment('loans');
      setAddLoanBackTab(activeTab === 'LoanDetails' ? 'LoanDetails' : 'Wealth');
    } else if (tab === 'InvestmentDetails' && params?.id) {
      setInvestmentId(params.id);
      setWealthSegment('investments');
      setInvestBackTab(params.backTab ?? (activeTab === 'Dashboard' ? 'Dashboard' : 'Wealth'));
    } else if (tab === 'InvestmentTxns' && params?.id) {
      setInvestmentId(params.id);
    } else if (tab === 'AddInvestment') {
      setEditInvestmentId(params?.id ?? null);
      setWealthSegment('investments');
      setAddInvestBackTab(activeTab === 'InvestmentDetails' ? 'InvestmentDetails' : 'Wealth');
    } else if (tab === 'TransactionDetails' && params) {
      setSelectedTransactionId(params.id);
      if (params.backTab) {
        setTransactionDetailsBackTab(params.backTab);
      } else {
        setTransactionDetailsBackTab(activeTab);
      }
    }
  };

  // What "back" does on each sub-screen (on-screen back buttons and the phone's Back key)
  const backActions: Partial<Record<Tab, () => void>> = {
    LoanDetails: () => {
      setActiveTab(loanBackTab);
      setLoanId(null);
    },
    LoanPayments: () => setActiveTab('LoanDetails'),
    AddLoan: () => {
      setActiveTab(addLoanBackTab);
      setEditLoanId(null);
    },
    InvestmentDetails: () => {
      setActiveTab(investBackTab);
      setInvestmentId(null);
    },
    InvestmentTxns: () => setActiveTab('InvestmentDetails'),
    AddInvestment: () => {
      setActiveTab(addInvestBackTab);
      setEditInvestmentId(null);
    },
    AccountLedger: () => {
      setActiveTab('Dashboard');
      setSelectedLedgerAccountId(null);
    },
    TrendView: () => {
      setActiveTab(selectedLedgerAccountId ? 'AccountLedger' : 'Transactions');
      setTrendViewParams(null);
    },
    CategoryView: () => {
      setActiveTab(categoryBackTab);
      setCategoryViewState(null);
    },
    TransactionDetails: () => {
      setActiveTab(transactionDetailsBackTab);
      setSelectedTransactionId(null);
    },
  };

  // Tapping a "new transaction" notification opens that transaction (also when it launched the app)
  const { transactions, ready } = useExpenses();
  const lastNotificationResponse = Notifications.useLastNotificationResponse();
  const handledNotification = React.useRef<string | null>(null);
  React.useEffect(() => {
    const response = lastNotificationResponse;
    if (!response || !ready) return;
    const id = response.notification.request.identifier;
    if (handledNotification.current === id) return;
    const data = response.notification.request.content.data as { tag?: string; transactionId?: string } | undefined;
    if (data?.tag === 'spend-summary') {
      handledNotification.current = id;
      handleNavigate('TrendView'); // a spend summary opens the Trend page
      return;
    }
    if (data?.tag !== 'new-tx') return;
    handledNotification.current = id;
    if (data.transactionId && transactions.some(tx => tx.id === data.transactionId)) {
      handleNavigate('TransactionDetails', { id: data.transactionId, backTab: 'Transactions' });
    } else {
      handleNavigate('Transactions'); // summary notification, or the transaction was deleted
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastNotificationResponse, ready, transactions]);

  // Android Back: sub-screen → its parent; other tabs → Home; Home → leave the app
  const backRef = React.useRef<() => boolean>(() => false);
  backRef.current = () => {
    // Lock screen is showing: Back leaves the app, it does not move around the hidden pages
    if (locked) return false;
    const action = backActions[activeTab];
    if (action) {
      action();
      return true;
    }
    if (activeTab !== 'Dashboard') {
      setActiveTab('Dashboard');
      return true;
    }
    return false; // let Android close/minimise the app
  };
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []);

  const wealthHome = (
    <WealthScreen segment={wealthSegment} onSegmentChange={setWealthSegment} onNavigate={handleNavigate} />
  );

  // Render current screen
  const renderScreen = () => {
    switch (activeTab) {
      case 'Dashboard':
        return <DashboardScreen onNavigate={handleNavigate} />;
      case 'Transactions':
        return (
          <TransactionsScreen
            onNavigate={handleNavigate}
            initialFilters={ledgerFilters}
            onFiltersChange={setLedgerFilters}
          />
        );
      case 'Settings':
        return <SettingsScreen />;
      case 'Wealth':
        return wealthHome;
      case 'InvestmentDetails':
        return investmentId ? (
          <InvestmentDetailsScreen
            investmentId={investmentId}
            onBack={backActions.InvestmentDetails!}
            onNavigate={handleNavigate}
          />
        ) : (
          wealthHome
        );
      case 'InvestmentTxns':
        return investmentId ? (
          <InvestmentTxnsScreen investmentId={investmentId} onBack={backActions.InvestmentTxns!} />
        ) : (
          wealthHome
        );
      case 'AddInvestment':
        return (
          <AddInvestmentScreen
            investmentId={editInvestmentId}
            onBack={backActions.AddInvestment!}
            onSaved={id => {
              setEditInvestmentId(null);
              setInvestmentId(id);
              setInvestBackTab('Wealth');
              setActiveTab('InvestmentDetails');
            }}
          />
        );
      case 'LoanDetails':
        return loanId ? (
          <LoanDetailsScreen
            loanId={loanId}
            onBack={backActions.LoanDetails!}
            onNavigate={handleNavigate}
          />
        ) : (
          wealthHome
        );
      case 'LoanPayments':
        return loanId ? (
          <LoanPaymentsScreen loanId={loanId} onBack={backActions.LoanPayments!} />
        ) : (
          wealthHome
        );
      case 'AddLoan':
        return (
          <AddLoanScreen
            loanId={editLoanId}
            onBack={backActions.AddLoan!}
            onSaved={id => {
              setEditLoanId(null);
              setLoanId(id);
              setLoanBackTab('Wealth');
              setActiveTab('LoanDetails');
            }}
          />
        );
      case 'AccountLedger':
        return selectedLedgerAccountId ? (
          <AccountLedgerScreen
            accountId={selectedLedgerAccountId}
            onBack={backActions.AccountLedger!}
            onNavigate={handleNavigate}
          />
        ) : (
          <DashboardScreen onNavigate={handleNavigate} />
        );
      case 'TrendView':
        return (
          <TrendViewScreen
            initialParams={trendViewParams}
            onBack={backActions.TrendView!}
            onNavigate={handleNavigate}
          />
        );
      case 'CategoryView':
        return (
          <CategoryViewScreen
            initialState={categoryViewState}
            onStateChange={setCategoryViewState}
            onBack={backActions.CategoryView!}
            onNavigate={handleNavigate}
          />
        );
      case 'TransactionDetails':
        return selectedTransactionId ? (
          <TransactionDetailsScreen
            transactionId={selectedTransactionId}
            onBack={backActions.TransactionDetails!}
          />
        ) : (
          <TransactionsScreen onNavigate={handleNavigate} />
        );
      default:
        return <DashboardScreen onNavigate={handleNavigate} />;
    }
  };

  // Detail / form pages have their own back + action buttons, so hide the tab bar there
  const showTabBar = !NO_TAB_BAR.includes(activeTab);
  const highlighted =
    activeTab === 'CategoryView' ? categoryBackTab : PARENT_TAB[activeTab] ?? activeTab;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >

      <View style={[styles.screenContent, !showTabBar && { paddingBottom: insets.bottom }]}>{renderScreen()}</View>

      {showTabBar && (
        <View style={[styles.tabBarWrap, { paddingBottom: 10 + insets.bottom }]}>
          <View style={styles.tabBar}>
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = highlighted === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={styles.tabItem}
                  activeOpacity={0.7}
                  onPress={() => {
                    if (key === 'Transactions') setLedgerFilters(null);
                    setActiveTab(key);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={label}
                >
                  {active ? (
                    <GradientView
                      colors={theme.dark ? theme.gradients.accent : [theme.colors.accentSoft, theme.colors.accentSoft]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.tabIconPill}
                    >
                      <Icon size={20} color={theme.dark ? '#FFFFFF' : theme.colors.accent} />
                    </GradientView>
                  ) : (
                    <View style={styles.tabIconPill}>
                      <Icon size={20} color={theme.colors.textFaint} />
                    </View>
                  )}
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.colors.bg,
    },
    screenContent: {
      flex: 1,
      backgroundColor: t.colors.bg,
    },
    tabBarWrap: {
      paddingHorizontal: 14,
      paddingTop: 6,
      paddingBottom: 12,
      backgroundColor: t.colors.bg,
    },
    tabBar: {
      flexDirection: 'row',
      height: 66,
      borderRadius: 24,
      backgroundColor: t.colors.tabBar,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'space-around',
      shadowColor: t.colors.shadow,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: t.dark ? 0.4 : 0.1,
      shadowRadius: 18,
      elevation: 10,
    },
    tabItem: {
      flex: 1,
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabIconPill: {
      width: 44,
      height: 30,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabLabel: {
      fontSize: 10.5,
      fontWeight: '600',
      color: t.colors.textFaint,
      marginTop: 3,
    },
    tabLabelActive: {
      color: t.dark ? t.colors.text : t.colors.accent,
      fontWeight: '700',
    },
  });
