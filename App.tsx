import React, { useState } from 'react';
import { StyleSheet, View, Text, SafeAreaView, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ExpenseProvider } from './src/context/ExpenseContext';
import DashboardScreen from './src/screens/DashboardScreen';
import TransactionsScreen from './src/screens/TransactionsScreen';
import SmsSimulatorScreen from './src/screens/SmsSimulatorScreen';
import AnalyticsScreen from './src/screens/AnalyticsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import AccountLedgerScreen from './src/screens/AccountLedgerScreen';
import TrendViewScreen from './src/screens/TrendViewScreen';
import TransactionDetailsScreen from './src/screens/TransactionDetailsScreen';
import {
  LayoutDashboard,
  History,
  MessageSquare,
  BarChart2,
  Settings
} from 'lucide-react-native';

type Tab = 'Dashboard' | 'Transactions' | 'Simulator' | 'Analytics' | 'Settings' | 'AccountLedger' | 'TrendView' | 'TransactionDetails';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('Dashboard');
  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState<string | null>(null);
  const [trendViewParams, setTrendViewParams] = useState<any>(null);
  const [selectedTransactionId, setSelectedTransactionId] = useState<string | null>(null);
  const [transactionDetailsBackTab, setTransactionDetailsBackTab] = useState<Tab>('Transactions');

  // Navigation controller for deep-links/buttons from screens
  const handleNavigate = (tab: string, params?: any) => {
    setActiveTab(tab as Tab);
    if (tab === 'AccountLedger' && params) {
      setSelectedLedgerAccountId(params);
    } else if (tab === 'TrendView') {
      setTrendViewParams(params || null);
    } else if (tab === 'TransactionDetails' && params) {
      setSelectedTransactionId(params.id);
      if (params.backTab) {
        setTransactionDetailsBackTab(params.backTab);
      } else {
        setTransactionDetailsBackTab(activeTab);
      }
    }
  };

  // Render current screen
  const renderScreen = () => {
    switch (activeTab) {
      case 'Dashboard':
        return <DashboardScreen onNavigate={handleNavigate} />;
      case 'Transactions':
        return <TransactionsScreen onNavigate={handleNavigate} />;
      case 'Simulator':
        return <SmsSimulatorScreen />;
      case 'Analytics':
        return <AnalyticsScreen />;
      case 'Settings':
        return <SettingsScreen />;
      case 'AccountLedger':
        return selectedLedgerAccountId ? (
          <AccountLedgerScreen
            accountId={selectedLedgerAccountId}
            onBack={() => {
              setActiveTab('Dashboard');
              setSelectedLedgerAccountId(null);
            }}
            onNavigate={handleNavigate}
          />
        ) : (
          <DashboardScreen onNavigate={handleNavigate} />
        );
      case 'TrendView':
        return (
          <TrendViewScreen
            initialParams={trendViewParams}
            onBack={() => {
              if (selectedLedgerAccountId) {
                setActiveTab('AccountLedger');
              } else {
                setActiveTab('Transactions');
              }
              setTrendViewParams(null);
            }}
          />
        );
      case 'TransactionDetails':
        return selectedTransactionId ? (
          <TransactionDetailsScreen
            transactionId={selectedTransactionId}
            onBack={() => {
              setActiveTab(transactionDetailsBackTab);
              setSelectedTransactionId(null);
            }}
          />
        ) : (
          <TransactionsScreen onNavigate={handleNavigate} />
        );
      default:
        return <DashboardScreen onNavigate={handleNavigate} />;
    }
  };

  const getHeaderTitle = () => {
    switch (activeTab) {
      case 'Dashboard':
        return 'Overview';
      case 'Transactions':
        return 'Transactions Ledger';
      case 'Simulator':
        return 'SMS Sandbox';
      case 'Analytics':
        return 'Spending Reports';
      case 'Settings':
        return 'Control Panel';
      default:
        return 'Smart Expense Tracker';
    }
  };

  return (
    <ExpenseProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        
        {/* Universal Sub-Header Banner */}
        {activeTab !== 'AccountLedger' && activeTab !== 'TrendView' && activeTab !== 'TransactionDetails' && (
          <View style={styles.appHeader}>
            <Text style={styles.appHeaderTitle}>{getHeaderTitle()}</Text>
          </View>
        )}

        {/* Screen Content Wrapper */}
        <View style={styles.screenContent}>
          {renderScreen()}
        </View>

        {/* Dynamic Bottom Navigation Bar */}
        <View style={styles.tabBar}>
          
          <TouchableOpacity 
            style={styles.tabItem} 
            onPress={() => setActiveTab('Dashboard')}
          >
            <LayoutDashboard 
              size={20} 
              color={activeTab === 'Dashboard' ? '#3b82d4' : '#57606a'} 
            />
            <Text style={[styles.tabLabel, activeTab === 'Dashboard' && styles.tabLabelActive]}>
              Dashboard
            </Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.tabItem} 
            onPress={() => setActiveTab('Transactions')}
          >
            <History 
              size={20} 
              color={activeTab === 'Transactions' ? '#3b82d4' : '#57606a'} 
            />
            <Text style={[styles.tabLabel, activeTab === 'Transactions' && styles.tabLabelActive]}>
              Ledger
            </Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.tabItem} 
            onPress={() => setActiveTab('Simulator')}
          >
            <MessageSquare 
              size={20} 
              color={activeTab === 'Simulator' ? '#3b82d4' : '#57606a'} 
            />
            <Text style={[styles.tabLabel, activeTab === 'Simulator' && styles.tabLabelActive]}>
              SMS Sandbox
            </Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.tabItem} 
            onPress={() => setActiveTab('Analytics')}
          >
            <BarChart2 
              size={20} 
              color={activeTab === 'Analytics' ? '#3b82d4' : '#57606a'} 
            />
            <Text style={[styles.tabLabel, activeTab === 'Analytics' && styles.tabLabelActive]}>
              Reports
            </Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.tabItem} 
            onPress={() => setActiveTab('Settings')}
          >
            <Settings 
              size={20} 
              color={activeTab === 'Settings' ? '#3b82d4' : '#57606a'} 
            />
            <Text style={[styles.tabLabel, activeTab === 'Settings' && styles.tabLabelActive]}>
              Settings
            </Text>
          </TouchableOpacity>

        </View>
      </SafeAreaView>
    </ExpenseProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  appHeader: {
    height: 50,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  appHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
    letterSpacing: 0.5,
  },
  screenContent: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  tabBar: {
    flexDirection: 'row',
    height: 60,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#E5E7EB',
    paddingBottom: 4,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    height: '100%',
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#57606a',
    marginTop: 4,
  },
  tabLabelActive: {
    color: '#3b82d4',
    fontWeight: '700',
  },
});
