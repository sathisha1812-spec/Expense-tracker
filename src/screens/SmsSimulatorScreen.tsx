import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  TextInput, 
  Keyboard
} from 'react-native';
import { useExpenses } from '../context/ExpenseContext';
import { parseSMS } from '../utils/smsParser';
import { 
  MessageSquare, 
  Send, 
  RefreshCw, 
  CheckCircle, 
  AlertTriangle,
  Building,
  ArrowDownCircle,
  ArrowUpCircle,
  Copy,
  Info
} from 'lucide-react-native';

interface Template {
  id: string;
  bank: string;
  description: string;
  text: string;
}

const SMS_TEMPLATES: Template[] = [
  {
    id: 'hdfc-upi',
    bank: 'HDFC Bank (UPI Debit)',
    description: 'UPI Payment to Delhivery',
    text: 'Sent Rs.117.00\nFrom HDFC Bank A/C *8504\nTo Delhivery\nOn 13/11/26\nRef 668326936374\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808'
  },
  {
    id: 'sbi-debit',
    bank: 'State Bank of India (Debit)',
    description: 'Debit purchase at Starbucks',
    text: 'SBI Alert: Your A/C x4321 has been debited by INR 350.00 on 13-Nov-2026 at STARBUCKS COFFEE. Ref No: SBI88921.'
  },
  {
    id: 'hdfc-retail',
    bank: 'HDFC Bank (Credit)',
    description: 'Shopping expense at Flipkart',
    text: 'Txn of Rs. 4,500.00 spent on HDFC Bank Credit Card xx0912 at Flipkart India on 12-Nov-2026.'
  },
  {
    id: 'icici-sub',
    bank: 'ICICI Bank (Credit)',
    description: 'Online subscription payment',
    text: 'ICICI Bank Card xx4432 charged INR 649.00 on 11-Nov-26 for subscription at Netflix India.'
  },
  {
    id: 'axis-travel',
    bank: 'Axis Bank (Debit)',
    description: 'Transport expense to Uber',
    text: 'Axis Bank: Paid Rs 650.00 to Uber Rides on 13-Nov-26 using Card ending x4321.'
  },
  {
    id: 'paytm-refund',
    bank: 'Paytm Wallet (Refund)',
    description: 'Refund credit from Myntra',
    text: 'Paytm Wallet Alert: Refund of Rs 850.00 from Myntra credited back to your account x4321.'
  },
  {
    id: 'salary-credit',
    bank: 'Salary (SBI Direct Deposit)',
    description: 'Salary direct credit',
    text: 'SBI A/C x0912 has been credited with INR 75,000.00 from ACME Corp Payroll on 10-Nov-2026.'
  },
  {
    id: 'chat-noise',
    bank: 'Standard Chat (Noise)',
    description: 'No transaction text (test fallback)',
    text: 'Hey Rahul, do you want to meet for some coffee at Starbucks? I am already waiting inside.'
  }
];

export default function SmsSimulatorScreen() {
  const { processSmsReceived } = useExpenses();
  const [smsBody, setSmsBody] = useState('');
  const [simulationResult, setSimulationResult] = useState<{
    status: 'success' | 'failed' | null;
    message: string;
    parsedData?: any;
  }>({ status: null, message: '' });

  const handleSelectTemplate = (text: string) => {
    setSmsBody(text);
    setSimulationResult({ status: null, message: '' });
  };

  const handleSimulate = async () => {
    Keyboard.dismiss();
    if (!smsBody.trim()) {
      setSimulationResult({
        status: 'failed',
        message: 'Please enter or select an SMS message to parse.'
      });
      return;
    }

    // Run custom parse first to show visual feedback
    const parsed = parseSMS(smsBody);

    if (!parsed) {
      setSimulationResult({
        status: 'failed',
        message: 'Parsing failed: The message does not appear to contain a valid, recognizable financial transaction.'
      });
      return;
    }

    // If parsed successfully, dispatch it to the global store!
    try {
      const newTx = await processSmsReceived(smsBody, 'SIM-Receiver');

      if (newTx) {
        setSimulationResult({
          status: 'success',
          message: 'Transaction successfully captured and logged to your wallet!',
          parsedData: newTx
        });
      } else {
        setSimulationResult({
          status: 'failed',
          message: 'Internal error: Message parsed but couldn\'t be saved to the database.'
        });
      }
    } catch (error: any) {
      setSimulationResult({
        status: 'failed',
        message: error.message || 'Parsing failed: Transaction could not be saved.'
      });
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      
      {/* Overview Card */}
      <View style={styles.introCard}>
        <View style={styles.introHeader}>
          <MessageSquare size={20} color="#3b82d4" />
          <Text style={styles.introTitle}>SMS Receiver Console</Text>
        </View>
        <Text style={styles.introBody}>
          This simulator mimics the native Android SMS BroadcastReceiver. Select a bank template below or type a custom notification message, then run the simulation to see it parse in real-time.
        </Text>
      </View>

      {/* Simulator Interface */}
      <View style={styles.consoleCard}>
        <Text style={styles.sectionLabel}>Live SMS Feed Payload</Text>
        
        <TextInput
          multiline
          numberOfLines={4}
          placeholder="Paste SMS notification text here..."
          placeholderTextColor="#8E8E93"
          value={smsBody}
          onChangeText={setSmsBody}
          style={styles.textArea}
        />

        <View style={styles.consoleActions}>
          <TouchableOpacity 
            style={styles.clearBtn} 
            onPress={() => {
              setSmsBody('');
              setSimulationResult({ status: null, message: '' });
            }}
          >
            <RefreshCw size={14} color="#57606a" />
            <Text style={styles.clearBtnText}>Reset Console</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.simBtn} onPress={handleSimulate}>
            <Send size={14} color="#FFFFFF" />
            <Text style={styles.simBtnText}>Process SMS</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Result Output Panel */}
      {simulationResult.status && (
        <View style={[
          styles.resultCard,
          simulationResult.status === 'success' ? styles.resultSuccess : styles.resultFailed
        ]}>
          <View style={styles.resultHeader}>
            {simulationResult.status === 'success' ? (
              <>
                <CheckCircle size={20} color="#34C759" />
                <Text style={[styles.resultTitle, { color: '#34C759' }]}>Transaction Parsed!</Text>
              </>
            ) : (
              <>
                <AlertTriangle size={20} color="#FF2D55" />
                <Text style={[styles.resultTitle, { color: '#FF2D55' }]}>Parsing Skipped</Text>
              </>
            )}
          </View>
          
          <Text style={styles.resultMsg}>{simulationResult.message}</Text>

          {/* Parsed Fields Grid */}
          {simulationResult.status === 'success' && simulationResult.parsedData && (
            <View style={styles.parsedDataBox}>
              <Text style={styles.dataBoxTitle}>Extracted Transaction Fields</Text>
              
              <View style={styles.dataGrid}>
                
                <View style={styles.gridRow}>
                  <Text style={styles.gridKey}>Merchant Name:</Text>
                  <Text style={styles.gridValBold}>{simulationResult.parsedData.merchant}</Text>
                </View>

                <View style={styles.gridRow}>
                  <Text style={styles.gridKey}>Captured Amount:</Text>
                  <Text style={[
                    styles.gridValBold,
                    simulationResult.parsedData.type === 'credit' ? styles.greenVal : styles.redVal
                  ]}>
                    {simulationResult.parsedData.type === 'credit' ? '+' : '-'}₹{simulationResult.parsedData.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </View>

                <View style={styles.gridRow}>
                  <Text style={styles.gridKey}>Category Mapped:</Text>
                  <View style={styles.categoryBadge}>
                    <Text style={styles.categoryBadgeText}>{simulationResult.parsedData.category}</Text>
                  </View>
                </View>

                <View style={styles.gridRow}>
                  <Text style={styles.gridKey}>Transaction Type:</Text>
                  <Text style={[styles.gridVal, { textTransform: 'capitalize' }]}>
                    {simulationResult.parsedData.type === 'credit' ? 'Income / Refund' : 'Expense'}
                  </Text>
                </View>

                {simulationResult.parsedData.account && (
                  <View style={styles.gridRow}>
                    <Text style={styles.gridKey}>Card / Account:</Text>
                    <Text style={styles.gridVal}>{simulationResult.parsedData.account}</Text>
                  </View>
                )}

              </View>
            </View>
          )}
        </View>
      )}

      {/* Templates List */}
      <Text style={styles.sectionHeader}>Quick Templates Sandbox</Text>
      
      {SMS_TEMPLATES.map(tmpl => (
        <TouchableOpacity 
          key={tmpl.id} 
          style={styles.templateItem}
          onPress={() => handleSelectTemplate(tmpl.text)}
        >
          <View style={styles.templateLeft}>
            <View style={[
              styles.iconCircle,
              tmpl.id.includes('credit') || tmpl.id.includes('payroll') ? styles.greenCircle : styles.blueCircle
            ]}>
              {tmpl.id.includes('credit') || tmpl.id.includes('payroll') ? (
                <ArrowUpCircle size={18} color="#34C759" />
              ) : (
                <ArrowDownCircle size={18} color="#3b82d4" />
              )}
            </View>
            <View style={styles.templateInfo}>
              <Text style={styles.templateBank}>{tmpl.bank}</Text>
              <Text style={styles.templateDesc}>{tmpl.description}</Text>
              <Text style={styles.templatePreview} numberOfLines={1}>{tmpl.text}</Text>
            </View>
          </View>
          <Copy size={16} color="#8E8E93" style={styles.copyIcon} />
        </TouchableOpacity>
      ))}

      <View style={styles.infoFooter}>
        <Info size={14} color="#8E8E93" style={{ marginRight: 6 }} />
        <Text style={styles.infoFooterText}>
          Real-time parser supports multi-currency codes ($, USD, INR, Rs., €, EUR, £, GBP) and classifies into Food, Shopping, Travel, Utilities, Income, and Others.
        </Text>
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
  introCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  introHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  introTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2328',
    marginLeft: 8,
  },
  introBody: {
    fontSize: 13,
    color: '#57606a',
    lineHeight: 18,
  },
  consoleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#57606a',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  textArea: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: '#1f2328',
    backgroundColor: '#FAF8FA',
    textAlignVertical: 'top',
    height: 80,
    fontFamily: 'monospace',
  },
  consoleActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  clearBtnText: {
    fontSize: 12,
    color: '#57606a',
    fontWeight: '600',
    marginLeft: 6,
  },
  simBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#1f2328',
  },
  simBtnText: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '700',
    marginLeft: 6,
  },
  resultCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
  },
  resultSuccess: {
    backgroundColor: '#F2FCF5',
    borderColor: '#C6F2D4',
  },
  resultFailed: {
    backgroundColor: '#FFF2F4',
    borderColor: '#FFD1D7',
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },
  resultMsg: {
    fontSize: 13,
    color: '#57606a',
    lineHeight: 18,
    marginBottom: 12,
  },
  parsedDataBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  dataBoxTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1f2328',
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    paddingBottom: 6,
  },
  dataGrid: {
    rowGap: 8,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gridKey: {
    fontSize: 12.5,
    color: '#57606a',
  },
  gridVal: {
    fontSize: 12.5,
    color: '#1f2328',
    fontWeight: '500',
  },
  gridValBold: {
    fontSize: 12.5,
    color: '#1f2328',
    fontWeight: '700',
  },
  greenVal: {
    color: '#34C759',
  },
  redVal: {
    color: '#FF2D55',
  },
  categoryBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1f2328',
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
    marginTop: 12,
    marginBottom: 12,
  },
  templateItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  templateLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 0.92,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  blueCircle: {
    backgroundColor: '#EAF4FC',
  },
  greenCircle: {
    backgroundColor: '#EAF9EE',
  },
  templateInfo: {
    flex: 1,
  },
  templateBank: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1f2328',
    marginBottom: 2,
  },
  templateDesc: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '500',
    marginBottom: 4,
  },
  templatePreview: {
    fontSize: 11,
    color: '#8E8E93',
    fontStyle: 'italic',
  },
  copyIcon: {
    marginLeft: 8,
  },
  infoFooter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    padding: 10,
    marginTop: 12,
  },
  infoFooterText: {
    fontSize: 11.5,
    color: '#57606a',
    flex: 1,
    lineHeight: 16,
  },
});
