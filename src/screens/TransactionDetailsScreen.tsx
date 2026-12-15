import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Modal
} from 'react-native';
import {
  ChevronLeft,
  CreditCard,
  Info,
  Check,
  CheckCircle,
  FileText,
  Clock,
  Pencil,
  ChevronDown,
  X,
  Calculator,
  Trash2,
  Plus
} from 'lucide-react-native';
import { useExpenses } from '../context/ExpenseContext';
import { confirmAsync } from '../utils/confirm';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { getCategoryColor, withAlpha } from '../theme/categories';
import { CategoryIcon, Card, GradientButton, IconButton } from '../theme/components';
import { cardNumberInfo } from '../utils/accounts';

interface TransactionDetailsScreenProps {
  transactionId: string;
  onBack: () => void;
}

export default function TransactionDetailsScreen({ transactionId, onBack }: TransactionDetailsScreenProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const {
    transactions,
    accounts,
    categoriesFor,
    updateTransaction,
    changeTransactionCategory,
    countSameMerchant,
    setTransactionExcluded,
    deleteTransaction,
    addCategory,
    linkTransactionAccount,
  } = useExpenses();

  // Find active transaction
  const transaction = useMemo(() => {
    return transactions.find(t => t.id === transactionId);
  }, [transactions, transactionId]);

  // Form editable states
  const [merchant, setMerchant] = useState(() => transaction?.merchant || '');
  const [notes, setNotes] = useState(() => transaction?.notes || '');
  const [category, setCategory] = useState(() => transaction?.category || '');
  const [categoryPickerVisible, setCategoryPickerVisible] = useState(false);
  const [showSavedBanner, setShowSavedBanner] = useState(false);
  const [accountPickerVisible, setAccountPickerVisible] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState('');

  // Find linked account
  const linkedAccount = useMemo(() => {
    if (!transaction?.accountId) return null;
    return accounts.find(a => a.id === transaction.accountId);
  }, [accounts, transaction]);
  // Card number this transaction was made on (may be an expired one)
  const cardInfo = linkedAccount && transaction && linkedAccount.type === 'credit_card'
    ? cardNumberInfo(linkedAccount, transaction)
    : null;

  // Create a category right from the picker (same list Settings edits) and pick it
  const handleAddCategory = async () => {
    if (!transaction) return;
    const name = newCategory.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const list = categoriesFor(transaction.type);
    const existing = list.find(c => c.toLowerCase() === name.toLowerCase());
    const formatted = existing ?? name.charAt(0).toUpperCase() + name.slice(1);
    if (!existing) await addCategory(formatted, transaction.type);
    setCategory(formatted);
    setNewCategory('');
    setAddingCategory(false);
    setCategoryPickerVisible(false);
  };

  const handleSave = async () => {
    if (!transaction) return;
    if (!merchant.trim()) {
      alert('Merchant name cannot be empty');
      return;
    }

    try {
      const newName = merchant.trim();
      const renamed = newName !== transaction.merchant;

      // A rename is always remembered for future SMS from this merchant. Only ask
      // whether to also rename older transactions; Cancel = just this one.
      let applyToPast = false;
      if (renamed) {
        const others = countSameMerchant(transaction.id);
        if (others > 0) {
          applyToPast = await confirmAsync(
            'Rename past transactions?',
            `Also rename ${others} earlier transaction${others === 1 ? '' : 's'} from "${transaction.merchant}" to "${newName}"?\n\n` +
              `Future transactions from this merchant will be named "${newName}" either way.`,
            'Rename all',
            'Only this one'
          );
        }
      }

      await updateTransaction(
        transaction.id,
        { merchant: newName, notes: notes.trim() },
        { applyToPast, remember: renamed }
      );

      if (category && category !== transaction.category) {
        const others = countSameMerchant(transaction.id);
        let catToPast = false;
        if (others > 0) {
          catToPast = await confirmAsync(
            'Apply to past transactions?',
            `Also change ${others} earlier transaction${others === 1 ? '' : 's'} from "${newName}" to ${category}?\n\n` +
              `Future transactions from this merchant will use ${category} either way.`,
            'Apply to all',
            'Only this one'
          );
        }
        await changeTransactionCategory(transaction.id, category, { applyToPast: catToPast, remember: true });
      }

      setShowSavedBanner(true);
      setTimeout(() => {
        setShowSavedBanner(false);
        onBack(); // Return to previous screen
      }, 800);
    } catch (e) {
      alert('Failed to update transaction');
    }
  };

  // Same confirmation as the Ledger's trash icon; afterwards go back, because this page has nothing left to show
  const handleDelete = async () => {
    if (!transaction) return;
    const ok = await confirmAsync(
      'Delete transaction?',
      `Delete transaction at ${transaction.merchant}? This cannot be undone.`,
      'Delete',
      'Cancel',
      true
    );
    if (!ok) return;
    // Leave first: once the entry is gone this page would flash "Transaction not found"
    const id = transaction.id;
    onBack();
    await deleteTransaction(id);
  };

  if (!transaction) {
    return (
      <View style={styles.errorContainer}>
        <View style={styles.errorIconTile}>
          <Info size={30} color={t.colors.debit} />
        </View>
        <Text style={styles.errorText}>Transaction not found</Text>
        <GradientButton title="Go Back" onPress={onBack} style={styles.errorBtn} height={48} />
      </View>
    );
  }

  const isDebit = transaction.type === 'debit';
  const catColor = getCategoryColor(transaction.category);
  const counted = !transaction.excluded;
  const typeColor = isDebit ? t.colors.debit : t.colors.credit;
  // Expense and income have separate category lists
  const categoryOptions = categoriesFor(transaction.type);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ChevronLeft size={20} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Transaction</Text>
          <IconButton onPress={handleDelete}>
            <Trash2 size={18} color={t.colors.debit} />
          </IconButton>
        </View>

        {showSavedBanner && (
          <View style={styles.savedBanner}>
            <CheckCircle size={18} color={t.colors.credit} />
            <Text style={styles.savedBannerText}>Changes saved successfully!</Text>
          </View>
        )}

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Summary (READ-ONLY) */}
          <View style={styles.summary}>
            <CategoryIcon category={transaction.category} size={54} />
            <Text style={styles.summaryMerchant} numberOfLines={2}>{transaction.merchant}</Text>
            <Text style={[styles.amountText, { color: counted ? typeColor : t.colors.textFaint }, !counted && styles.amountExcluded]}>
              {isDebit ? '−' : '+'}₹{transaction.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: withAlpha(catColor, 0.15) }]}>
                <Text style={[styles.badgeText, { color: catColor }]}>{transaction.category}</Text>
              </View>
              {transaction.isManual ? (
                <View style={[styles.badge, { backgroundColor: t.colors.warningSoft }]}>
                  <Text style={[styles.badgeText, { color: t.colors.warning }]}>Manual</Text>
                </View>
              ) : (
                <View style={[styles.badge, { backgroundColor: t.colors.accentSoft }]}>
                  <Text style={[styles.badgeText, { color: t.colors.accent }]}>Auto · SMS</Text>
                </View>
              )}
            </View>
          </View>

          {/* Count as expense (debit) / income (credit) — saved immediately */}
          <Card style={styles.countCard}>
            <View style={styles.countRow}>
              <View style={[styles.countIcon, { backgroundColor: withAlpha(typeColor, 0.14) }]}>
                <Calculator size={18} color={typeColor} />
              </View>
              <View style={styles.countTextBox}>
                <Text style={styles.countTitle}>{isDebit ? 'Count as expense' : 'Count as income'}</Text>
                <Text style={styles.countSub}>
                  {counted
                    ? `Included in ${isDebit ? 'spend' : 'income'} totals, charts${isDebit ? ' and budget' : ''}`
                    : transaction.transfer ? 'Transfer between your own accounts. Not counted as spend or income; balances still update.' : `Not counted as ${isDebit ? 'an expense' : 'income'} (e.g. a self-transfer). Account balance still updates.`}
                </Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityLabel={isDebit ? 'Count as expense' : 'Count as income'}
                accessibilityState={{ checked: counted }}
                style={[styles.switchTrack, counted && { backgroundColor: typeColor, borderColor: typeColor }]}
                onPress={() => setTransactionExcluded(transaction.id, counted)}
              >
                <View style={[styles.switchKnob, counted && styles.switchKnobOn]} />
              </TouchableOpacity>
            </View>
          </Card>

          {/* EDITABLE SECTION */}
          <Card style={styles.editCard}>
            <Text style={styles.label}>Merchant name</Text>
            <View style={styles.field}>
              <TextInput
                placeholder="Enter merchant name..."
                placeholderTextColor={t.colors.placeholder}
                value={merchant}
                onChangeText={setMerchant}
                style={styles.fieldInput}
              />
              <Pencil size={16} color={t.colors.textMuted} />
            </View>

            <Text style={styles.label}>Category</Text>
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.field}
              onPress={() => setCategoryPickerVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Change category"
            >
              <View style={styles.categoryValue}>
                <CategoryIcon category={category} size={28} />
                <Text style={styles.categoryValueText} numberOfLines={1}>{category}</Text>
              </View>
              <ChevronDown size={18} color={t.colors.textMuted} />
            </TouchableOpacity>

            <Text style={styles.label}>Notes</Text>
            <View style={[styles.field, styles.notesField]}>
              <TextInput
                placeholder="Add shopping details, invoice numbers, or personal notes..."
                placeholderTextColor={t.colors.placeholder}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={4}
                style={[styles.fieldInput, styles.notesInput]}
                textAlignVertical="top"
              />
            </View>
          </Card>

          {/* READ-ONLY METADATA SECTION */}
          <Card style={styles.infoCard}>
            {/* Date & Time */}
            <View style={styles.infoRow}>
              <Clock size={18} color={t.colors.textMuted} />
              <Text style={styles.infoLabel}>Date & time</Text>
              <Text style={styles.infoValue}>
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
            <TouchableOpacity
              activeOpacity={0.7}
              style={[styles.infoRow, styles.infoRowDivider]}
              onPress={() => setAccountPickerVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Change linked account"
            >
              <CreditCard size={18} color={t.colors.textMuted} />
              <Text style={styles.infoLabel}>Account</Text>
              {linkedAccount ? (
                <View style={[styles.linkedAcctBadge, { backgroundColor: linkedAccount.color + '1A' }]}>
                  <View style={[styles.linkedAcctDot, { backgroundColor: linkedAccount.color }]} />
                  <Text style={[styles.linkedAcctBadgeText, { color: linkedAccount.color }]} numberOfLines={1}>
                    {linkedAccount.name} •{cardInfo?.number ?? linkedAccount.number}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.infoValue, { color: t.colors.accent }]}>Unlinked · Tap to link</Text>
              )}
              <ChevronDown size={16} color={t.colors.textMuted} />
            </TouchableOpacity>
            {/* Made on a card that has since expired / been replaced */}
            {cardInfo?.expired && (
              <View style={styles.expiredRow}>
                <Text style={styles.expiredText}>
                  •{cardInfo.number} expired
                  {cardInfo.replacedAt
                    ? ` (replaced ${new Date(cardInfo.replacedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})`
                    : ''}
                  {' '}· new card is •{cardInfo.current}
                </Text>
              </View>
            )}

            {/* Import Channel Status */}
            <View style={[styles.infoRow, styles.infoRowDivider]}>
              <FileText size={18} color={t.colors.textMuted} />
              <Text style={styles.infoLabel}>Import status</Text>
              <Text style={styles.infoValue}>
                {transaction.isManual ? 'Manually Added Transaction' : 'Automatically Parsed via SMS'}
              </Text>
            </View>
          </Card>

          {/* Original raw SMS details */}
          {!!transaction.smsBody && (
            <View>
              <Text style={[styles.label, styles.smsLabel]}>Original SMS</Text>
              <View style={styles.smsBubble}>
                <Text style={styles.smsBody}>{transaction.smsBody}</Text>
              </View>
            </View>
          )}

          {/* Save CTA */}
          <GradientButton
            title="Save changes"
            onPress={handleSave}
            icon={<Check size={18} color="#FFFFFF" />}
            style={styles.saveBtn}
          />
        </ScrollView>
      </View>
      <Modal
        visible={accountPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAccountPickerVisible(false)}
      >
        <TouchableOpacity activeOpacity={1} style={styles.sheetBackdrop} onPress={() => setAccountPickerVisible(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Link to account</Text>
              <TouchableOpacity onPress={() => setAccountPickerVisible(false)} style={styles.sheetClose}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {accounts.map(acc => {
                const active = acc.id === transaction.accountId;
                return (
                  <TouchableOpacity
                    key={acc.id}
                    activeOpacity={0.8}
                    style={[styles.acctOption, active && styles.catItemActive]}
                    onPress={async () => {
                      setAccountPickerVisible(false);
                      await linkTransactionAccount(transaction.id, acc.id);
                    }}
                  >
                    <View style={[styles.linkedAcctDot, { backgroundColor: acc.color }]} />
                    <Text style={styles.acctOptionText} numberOfLines={1}>
                      {acc.name}{acc.number ? ` •${acc.number}` : ''}
                    </Text>
                    {active && <Check size={16} color={t.colors.accent} />}
                  </TouchableOpacity>
                );
              })}
              {!!transaction.accountId && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.acctOption}
                  onPress={async () => {
                    setAccountPickerVisible(false);
                    await linkTransactionAccount(transaction.id, undefined);
                  }}
                >
                  <Text style={[styles.acctOptionText, { color: t.colors.debit }]}>Unlink account</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
      <Modal
        visible={categoryPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCategoryPickerVisible(false)}
      >
        <TouchableOpacity activeOpacity={1} style={styles.sheetBackdrop} onPress={() => setCategoryPickerVisible(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{isDebit ? 'Expense category' : 'Income category'}</Text>
              <TouchableOpacity onPress={() => setCategoryPickerVisible(false)} style={styles.sheetClose}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.catGrid}>
              {categoryOptions.map(cat => {
                const active = cat === category;
                return (
                  <TouchableOpacity
                    key={cat}
                    activeOpacity={0.8}
                    style={[styles.catItem, active && styles.catItemActive]}
                    onPress={() => {
                      setCategory(cat);
                      setCategoryPickerVisible(false);
                    }}
                  >
                    <CategoryIcon category={cat} size={38} />
                    <Text style={[styles.catItemText, active && styles.catItemTextActive]} numberOfLines={1}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {/* + tile at the end of the grid: add a new category without leaving this page */}
              <TouchableOpacity
                activeOpacity={0.8}
                style={[styles.catItem, styles.catAddItem]}
                onPress={() => setAddingCategory(v => !v)}
              >
                <View style={styles.catAddIcon}>
                  <Plus size={20} color={t.colors.accent} />
                </View>
                <Text style={[styles.catItemText, { color: t.colors.accent }]} numberOfLines={1}>New</Text>
              </TouchableOpacity>
              {addingCategory && (
                <View style={styles.catAddRow}>
                  <TextInput
                    value={newCategory}
                    onChangeText={setNewCategory}
                    placeholder={isDebit ? 'New expense category' : 'New income category'}
                    placeholderTextColor={t.colors.textMuted}
                    style={styles.catAddInput}
                    autoFocus
                    maxLength={30}
                    returnKeyType="done"
                    onSubmitEditing={handleAddCategory}
                  />
                  <TouchableOpacity activeOpacity={0.8} style={styles.catAddBtn} onPress={handleAddCategory}>
                    <Text style={styles.catAddBtnText}>Add</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    container: {
      flex: 1,
      backgroundColor: t.colors.bg,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingBottom: 32,
    },
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
      backgroundColor: t.colors.bg,
    },
    errorIconTile: {
      width: 64,
      height: 64,
      borderRadius: 22,
      backgroundColor: t.colors.debitSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorText: {
      fontSize: 16,
      fontWeight: '700',
      color: t.colors.text,
      marginTop: 14,
      marginBottom: 18,
    },
    errorBtn: {
      width: 200,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 6,
    },
    headerTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: t.colors.text,
    },
    headerSpacer: {
      width: 42,
    },
    savedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.colors.creditSoft,
      marginHorizontal: 18,
      marginTop: 6,
      marginBottom: 4,
      paddingVertical: 11,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.credit,
      columnGap: 8,
    },
    savedBannerText: {
      fontSize: 13,
      color: t.colors.credit,
      fontWeight: '700',
    },
    summary: {
      alignItems: 'center',
      marginTop: 8,
    },
    summaryMerchant: {
      fontSize: 15,
      fontWeight: '600',
      color: t.colors.text,
      marginTop: 10,
      textAlign: 'center',
    },
    amountText: {
      fontSize: 36,
      fontWeight: '700',
      letterSpacing: -0.5,
      marginTop: 2,
    },
    badgeRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      flexWrap: 'wrap',
      columnGap: 6,
      rowGap: 6,
      marginTop: 10,
    },
    badge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: t.radius.pill,
    },
    badgeText: {
      fontSize: 11.5,
      fontWeight: '700',
    },
    categoryValue: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    categoryValueText: { marginLeft: 10, fontSize: 14.5, fontWeight: '600', color: t.colors.text, flexShrink: 1 },
    sheetBackdrop: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: t.colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 18,
      paddingBottom: 28,
      maxHeight: '75%',
    },
    sheetHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginTop: 10, marginBottom: 6 },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
    sheetTitle: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    sheetClose: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: t.colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    acctOption: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 14,
      marginBottom: 8,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
    },
    acctOptionText: { flex: 1, fontSize: 14.5, fontWeight: '600', color: t.colors.text },
    catGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, paddingTop: 4 },
    catItem: {
      width: '30%',
      marginHorizontal: '1.66%',
      marginBottom: 10,
      alignItems: 'center',
      paddingVertical: 12,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
    },
    catItemActive: { borderColor: t.colors.accent, backgroundColor: t.colors.accentSoft },
    catItemText: { marginTop: 6, fontSize: 12.5, fontWeight: '600', color: t.colors.text },
    catItemTextActive: { color: t.colors.accent, fontWeight: '700' },
    catAddItem: { borderStyle: 'dashed', borderColor: t.colors.accent },
    catAddIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.colors.accentSoft,
    },
    catAddRow: { width: '100%', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5, marginTop: 2, marginBottom: 12 },
    catAddInput: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
      color: t.colors.text,
      fontSize: 14,
    },
    catAddBtn: { marginLeft: 8, paddingVertical: 11, paddingHorizontal: 18, borderRadius: t.radius.md, backgroundColor: t.colors.accent },
    catAddBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
    amountExcluded: {
      textDecorationLine: 'line-through',
    },
    countCard: {
      marginTop: 16,
      paddingVertical: 14,
    },
    countRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    countIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    countTextBox: {
      flex: 1,
      marginHorizontal: 12,
    },
    countTitle: {
      fontSize: 14.5,
      fontWeight: '700',
      color: t.colors.text,
    },
    countSub: {
      fontSize: 12,
      color: t.colors.textMuted,
      marginTop: 2,
      lineHeight: 16,
    },
    switchTrack: {
      width: 46,
      height: 28,
      borderRadius: 14,
      padding: 3,
      justifyContent: 'center',
      backgroundColor: t.colors.bg2,
      borderWidth: 1,
      borderColor: t.colors.border,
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
    editCard: {
      marginTop: 12,
      paddingTop: 0,
      paddingBottom: 16,
    },
    label: {
      fontSize: 11.5,
      fontWeight: '700',
      color: t.colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginTop: 14,
      marginBottom: 7,
      marginHorizontal: 2,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      paddingHorizontal: 14,
      minHeight: 48,
    },
    fieldInput: {
      flex: 1,
      fontSize: 14.5,
      fontWeight: '600',
      color: t.colors.text,
      paddingVertical: 10,
      paddingHorizontal: 0,
      marginRight: 8,
    },
    notesField: {
      height: 104,
      alignItems: 'stretch',
    },
    notesInput: {
      height: '100%',
      marginRight: 0,
    },
    infoCard: {
      marginTop: 12,
      paddingVertical: 2,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 13,
      columnGap: 12,
    },
    infoRowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.border,
    },
    infoLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: t.colors.textMuted,
    },
    infoValue: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: t.colors.text,
      textAlign: 'right',
    },
    expiredRow: {
      backgroundColor: t.colors.warningSoft,
      borderRadius: t.radius.md,
      paddingVertical: 8,
      paddingHorizontal: 12,
      marginBottom: 10,
    },
    expiredText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: t.colors.warning,
    },
    linkedAcctBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      marginLeft: 'auto',
      flexShrink: 1,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: t.radius.pill,
    },
    linkedAcctDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 6,
    },
    linkedAcctBadgeText: {
      fontSize: 12.5,
      fontWeight: '700',
      flexShrink: 1,
    },
    smsLabel: {
      marginTop: 18,
    },
    smsBubble: {
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      borderBottomRightRadius: 18,
      borderBottomLeftRadius: 6,
      paddingVertical: 13,
      paddingHorizontal: 14,
    },
    smsBody: {
      fontSize: 13,
      lineHeight: 19.5,
      color: t.colors.text,
    },
    saveBtn: {
      marginTop: 22,
    },
  });
