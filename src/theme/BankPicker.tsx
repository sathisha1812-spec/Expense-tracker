import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Building, Check, ChevronDown, PenLine, Search, X } from 'lucide-react-native';
import { useStyles, useTheme } from './ThemeContext';
import { Theme } from './palette';

/** Major Indian banks, most widely used first. */
export const MAJOR_BANKS: string[] = [
  'State Bank of India',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Bank of Baroda',
  'Punjab National Bank',
  'Canara Bank',
  'Union Bank of India',
  'Indian Bank',
  'Indian Overseas Bank',
  'Bank of India',
  'Central Bank of India',
  'IDBI Bank',
  'IDFC FIRST Bank',
  'IndusInd Bank',
  'Yes Bank',
  'Federal Bank',
  'AU Small Finance Bank',
  'RBL Bank',
  'Bandhan Bank',
  'South Indian Bank',
  'Karur Vysya Bank',
  'City Union Bank',
  'Tamilnad Mercantile Bank',
  'Karnataka Bank',
  'UCO Bank',
  'Bank of Maharashtra',
  'Punjab & Sind Bank',
  'Standard Chartered',
  'HSBC',
  'DBS Bank',
  'Equitas Small Finance Bank',
  'Ujjivan Small Finance Bank',
  'Airtel Payments Bank',
  'India Post Payments Bank',
  'Paytm Payments Bank',
];

/** Card issuers that are not (only) banks — shown for credit cards. */
const CARD_ISSUERS: string[] = ['SBI Card', 'American Express', 'OneCard'];

export const bankOptions = (type: 'bank' | 'credit_card') =>
  type === 'credit_card' ? [...MAJOR_BANKS.slice(0, 1), ...CARD_ISSUERS, ...MAJOR_BANKS.slice(1)] : MAJOR_BANKS;

interface BankPickerProps {
  value: string;
  onChange: (name: string) => void;
  accountType: 'bank' | 'credit_card';
  /** Parent form's input box style, so the dropdown and text box match the other fields */
  fieldStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

/**
 * Dropdown of major banks. "Other bank" (or a search with no match) switches to a text box
 * for typing any name.
 */
export default function BankPicker({ value, onChange, accountType, fieldStyle, inputStyle }: BankPickerProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const options = useMemo(() => bankOptions(accountType), [accountType]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [otherMode, setOtherMode] = useState(false);

  const inList = options.some(b => b.toLowerCase() === value.trim().toLowerCase());
  const isOther = otherMode || (!!value.trim() && !inList);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(b => b.toLowerCase().includes(q));
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const pick = (bank: string) => {
    setOtherMode(false);
    onChange(bank);
    close();
  };

  const chooseOther = () => {
    setOtherMode(true);
    // Carry over what was searched for, so it doesn't need typing twice
    onChange(query.trim() || (inList ? '' : value));
    close();
  };

  return (
    <>
      <TouchableOpacity activeOpacity={0.8} style={fieldStyle} onPress={() => setOpen(true)} accessibilityRole="button">
        <Building size={18} color={t.colors.textMuted} style={styles.leadIcon} />
        <Text
          style={[inputStyle, styles.fieldText, !value.trim() && !isOther && { color: t.colors.placeholder }]}
          numberOfLines={1}
        >
          {isOther ? 'Other bank' : value.trim() || 'Select your bank'}
        </Text>
        <ChevronDown size={18} color={t.colors.textMuted} />
      </TouchableOpacity>

      {isOther && (
        <View style={fieldStyle}>
          <PenLine size={18} color={t.colors.textMuted} style={styles.leadIcon} />
          <TextInput
            placeholder={accountType === 'bank' ? 'Type bank / wallet name' : 'Type card issuer name'}
            placeholderTextColor={t.colors.placeholder}
            value={value}
            onChangeText={onChange}
            autoFocus={otherMode && !value}
            autoCapitalize="words"
            style={inputStyle}
          />
        </View>
      )}

      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <View style={styles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={close} />
          <View style={styles.sheet}>
            <View style={styles.header}>
              <Text style={styles.title}>{accountType === 'bank' ? 'Select bank' : 'Select card issuer'}</Text>
              <TouchableOpacity onPress={close} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <X size={18} color={t.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.searchBox}>
              <Search size={16} color={t.colors.textMuted} />
              <TextInput
                placeholder="Search banks"
                placeholderTextColor={t.colors.placeholder}
                value={query}
                onChangeText={setQuery}
                style={styles.searchInput}
                autoCorrect={false}
              />
            </View>

            <FlatList
              data={filtered}
              keyExtractor={b => b}
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              renderItem={({ item }) => {
                const selected = !isOther && item.toLowerCase() === value.trim().toLowerCase();
                return (
                  <TouchableOpacity activeOpacity={0.7} style={styles.row} onPress={() => pick(item)}>
                    <Text style={[styles.rowText, selected && styles.rowTextSelected]}>{item}</Text>
                    {selected && <Check size={18} color={t.colors.accent} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={<Text style={styles.empty}>No bank matches "{query.trim()}"</Text>}
              ListFooterComponent={
                <TouchableOpacity activeOpacity={0.7} style={[styles.row, styles.otherRow]} onPress={chooseOther}>
                  <PenLine size={16} color={t.colors.link} />
                  <Text style={styles.otherText} numberOfLines={1}>
                    {query.trim() && !filtered.length ? `Use "${query.trim()}"` : 'Other bank — type the name'}
                  </Text>
                </TouchableOpacity>
              }
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    leadIcon: { marginRight: 8 },
    fieldText: { flex: 1 },
    backdrop: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
    sheet: {
      maxHeight: '80%',
      backgroundColor: t.colors.surface,
      borderTopLeftRadius: t.radius.xxl,
      borderTopRightRadius: t.radius.xxl,
      borderWidth: 1,
      borderColor: t.colors.border,
      paddingHorizontal: 18,
      paddingTop: 18,
      paddingBottom: 24,
    },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    title: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: t.colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      columnGap: 8,
      height: 44,
      paddingHorizontal: 12,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
      marginBottom: 8,
    },
    searchInput: { flex: 1, fontSize: 14.5, color: t.colors.text, padding: 0 },
    list: { flexGrow: 0 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 13,
      paddingHorizontal: 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.colors.border,
    },
    rowText: { fontSize: 15, color: t.colors.text, fontWeight: '500' },
    rowTextSelected: { color: t.colors.accent, fontWeight: '700' },
    otherRow: { justifyContent: 'flex-start', columnGap: 8, borderBottomWidth: 0 },
    otherText: { fontSize: 15, color: t.colors.link, fontWeight: '700', flex: 1 },
    empty: { fontSize: 13.5, color: t.colors.textMuted, paddingVertical: 14, paddingHorizontal: 4 },
  });
