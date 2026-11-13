import React, { useState, useMemo } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  TextInput, 
  ScrollView,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { 
  ArrowLeft, 
  CreditCard, 
  Calendar, 
  Tag, 
  Building,
  Info,
  Save,
  CheckCircle,
  FileText,
  Clock,
  ArrowDownCircle,
  ArrowUpCircle
} from 'lucide-react-native';
import { useExpenses } from '../context/ExpenseContext';

interface TransactionDetailsScreenProps {
  transactionId: string;
  onBack: () => void;
}

export default function TransactionDetailsScreen({ transactionId, onBack }: TransactionDetailsScreenProps) {
  const { transactions, accounts, updateTransaction } = useExpenses();

  // Find active transaction
  const transaction = useMemo(() => {
    return transactions.find(t => t.id === transactionId);
  }, [transactions, transactionId]);

  // Form editable states
  const [merchant, setMerchant] = useState(() => transaction?.merchant || '');
  const [notes, setNotes] = useState(() => transaction?.notes || '');
  const [showSavedBanner, setShowSavedBanner] = useState(false);

  // Find linked account
  const linkedAccount = useMemo(() => {
    if (!transaction?.accountId) return null;
    return accounts.find(a => a.id === transaction.accountId);
  }, [accounts, transaction]);

  const handleSave = async () => {
    if (!transaction) return;
    if (!merchant.trim()) {
      alert('Merchant name cannot be empty');
      return;
    }

    try {
      await updateTransaction(transaction.id, {
        merchant: merchant.trim(),
        notes: notes.trim()
      });
      
      setShowSavedBanner(true);
      setTimeout(() => {
        setShowSavedBanner(false);
        onBack(); // Return to previous screen
      }, 800);
    } catch (e) {
      alert('Failed to update transaction');
    }
  };

  if (!transaction) {
    return (
      <View style={styles.errorContainer}>
        <Info size={40} color="#EF4444" />
        <Text style={styles.errorText}>Transaction not found</Text>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isDebit = transaction.type === 'debit';

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.headerBackBtn} onPress={onBack}>
            <ArrowLeft size={20} color="#1f2328" />
            <Text style={styles.headerBackText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Transaction Details</Text>
          <View style={{ width: 60 }} /> {/* Spacer */}
        </View>

        {showSavedBanner && (
          <View style={styles.savedBanner}>
            <CheckCircle size={18} color="#248a3e" />
            <Text style={styles.savedBannerText}>Changes saved successfully!</Text>
          </View>
        )}

        <ScrollView style={styles.mainScroll} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          
          {/* Main Amount Card (READ-ONLY) */}
          <View style={styles.amountCard}>
            <View style={styles.amountIconCircle}>
              {isDebit ? (
                <ArrowDownCircle size={28} color="#EF4444" />
              ) : (
                <ArrowUpCircle size={28} color="#2ECC71" />
              )}
            </View>
            <Text style={[styles.amountText, isDebit ? styles.debitText : styles.creditText]}>
              {isDebit ? '-' : '+'}₹{transaction.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </Text>
            <Text style={styles.amountMeta}>
              {isDebit ? 'Expense Outflow' : 'Income Inflow'} • {transaction.category}
            </Text>
          </View>

          {/* EDITABLE SECTION */}
          <View style={styles.formSection}>
            <Text style={styles.sectionHeading}>Editable Fields</Text>
            
            {/* Merchant Name */}
            <Text style={styles.label}>Merchant / Payee Name</Text>
            <View style={styles.inputContainer}>
              <TextInput
                placeholder="Enter merchant name..."
                placeholderTextColor="#8E8E93"
                value={merchant}
                onChangeText={setMerchant}
                style={styles.editableInput}
              />
            </View>

            {/* Notes */}
            <Text style={styles.label}>Custom Notes</Text>
            <View style={[styles.inputContainer, styles.notesContainer]}>
              <TextInput
                placeholder="Add shopping details, invoice numbers, or personal notes..."
                placeholderTextColor="#8E8E93"
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={4}
                style={[styles.editableInput, styles.notesInput]}
                textAlignVertical="top"
              />
            </View>
          </View>

          {/* READ-ONLY METADATA SECTION */}
          <View style={styles.formSection}>
            <Text style={styles.sectionHeading}>Read-Only Details</Text>

            {/* Date & Time */}
            <View style={styles.readonlyRow}>
              <View style={styles.readonlyLabelRow}>
                <Calendar size={14} color="#57606a" style={{ marginRight: 8 }} />
                <Text style={styles.readonlyLabel}>Date & Time</Text>
              </View>
              <Text style={styles.readonlyValue}>
                {new Date(transaction.date).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric'
                })} at {new Date(transaction.date).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </Text>
            </View>

            {/* Account / Card Linked */}
            <View style={styles.readonlyRow}>
              <View style={styles.readonlyLabelRow}>
                <CreditCard size={14} color="#57606a" style={{ marginRight: 8 }} />
                <Text style={styles.readonlyLabel}>Account / Card</Text>
              </View>
              {linkedAccount ? (
                <View style={[styles.linkedAcctBadge, { backgroundColor: linkedAccount.color + '1A' }]}>
                  <Text style={[styles.linkedAcctBadgeText, { color: linkedAccount.color }]}>
                    {linkedAccount.name} (*{linkedAccount.number})
                  </Text>
                </View>
              ) : (
                <Text style={styles.readonlyValue}>Unlinked / Cash Spend</Text>
              )}
            </View>

            {/* Import Channel Status */}
            <View style={styles.readonlyRow}>
              <View style={styles.readonlyLabelRow}>
                <FileText size={14} color="#57606a" style={{ marginRight: 8 }} />
                <Text style={styles.readonlyLabel}>Import Status</Text>
              </View>
              <Text style={styles.readonlyValue}>
                {transaction.isManual ? 'Manually Added Transaction' : 'Automatically Parsed via SMS'}
              </Text>
            </View>

            {/* Original raw SMS details */}
            {transaction.smsBody && (
              <View style={styles.smsDetailsBox}>
                <View style={styles.smsDetailsHeader}>
                  <Clock size={12} color="#7c5427" style={{ marginRight: 4 }} />
                  <Text style={styles.smsDetailsHeaderTitle}>Original SMS Reference</Text>
                </View>
                <Text style={styles.smsDetailsBody}>
                  "{transaction.smsBody}"
                </Text>
              </View>
            )}
          </View>

          {/* Giant Save CTA */}
          <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
            <Save size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.saveBtnText}>Save Changes</Text>
          </TouchableOpacity>

        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  mainScroll: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1f2328',
    marginTop: 10,
    marginBottom: 16,
  },
  backBtn: {
    backgroundColor: '#3b82d4',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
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
    width: 60,
  },
  headerBackText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2328',
    marginLeft: 4,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF9EE',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#C6F2D4',
    columnGap: 6,
  },
  savedBannerText: {
    fontSize: 12.5,
    color: '#248a3e',
    fontWeight: '700',
  },
  amountCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    alignItems: 'center',
    margin: 16,
  },
  amountIconCircle: {
    marginBottom: 8,
  },
  amountText: {
    fontSize: 26,
    fontWeight: '800',
  },
  debitText: {
    color: '#EF4444',
  },
  creditText: {
    color: '#2ECC71',
  },
  amountMeta: {
    fontSize: 11,
    color: '#57606a',
    marginTop: 4,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  formSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#57606a',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    paddingBottom: 6,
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
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    height: 42,
    paddingHorizontal: 12,
    marginBottom: 16,
    backgroundColor: '#FAF8FA',
    justifyContent: 'center',
  },
  notesContainer: {
    height: 100,
    paddingVertical: 10,
  },
  editableInput: {
    fontSize: 13.5,
    color: '#1f2328',
    padding: 0,
    fontWeight: '600',
    flex: 1,
  },
  notesInput: {
    height: '100%',
  },
  readonlyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  readonlyLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  readonlyLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#57606a',
  },
  readonlyValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1f2328',
  },
  linkedAcctBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  linkedAcctBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  smsDetailsBox: {
    marginTop: 14,
    backgroundColor: '#FAF8F5',
    borderWidth: 1,
    borderColor: '#F3E8DB',
    padding: 10,
    borderRadius: 8,
  },
  smsDetailsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  smsDetailsHeaderTitle: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#7c5427',
    textTransform: 'uppercase',
  },
  smsDetailsBody: {
    fontSize: 11,
    color: '#7c5427',
    fontStyle: 'italic',
    lineHeight: 15,
  },
  saveBtn: {
    backgroundColor: '#1f2328',
    height: 46,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 8,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
