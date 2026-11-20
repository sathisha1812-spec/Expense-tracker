import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useStyles, useTheme } from './ThemeContext';
import { Theme } from './palette';
import GradientView from './GradientView';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
export const isSameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
export const formatMonthYear = (d: Date) =>
  d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

interface MonthPickerModalProps {
  visible: boolean;
  value: Date;
  onSelect: (month: Date) => void;
  onClose: () => void;
  /** Months after this one are disabled (default: current month) */
  maxDate?: Date;
  title?: string;
}

/** Calendar-style month picker: year arrows + 4×3 month grid. */
export default function MonthPickerModal({
  visible,
  value,
  onSelect,
  onClose,
  maxDate,
  title = 'Select month',
}: MonthPickerModalProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const [year, setYear] = useState(value.getFullYear());
  const max = startOfMonth(maxDate ?? new Date());
  const today = new Date();

  // Re-open on the selected month's year
  useEffect(() => {
    if (visible) setYear(value.getFullYear());
  }, [visible, value]);

  const canGoNextYear = year < max.getFullYear();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} style={styles.backdrop} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <X size={18} color={t.colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.yearRow}>
            <TouchableOpacity style={styles.yearBtn} onPress={() => setYear(y => y - 1)} accessibilityLabel="Previous year">
              <ChevronLeft size={18} color={t.colors.text} />
            </TouchableOpacity>
            <Text style={styles.yearText}>{year}</Text>
            <TouchableOpacity
              style={[styles.yearBtn, !canGoNextYear && styles.disabled]}
              onPress={() => canGoNextYear && setYear(y => y + 1)}
              disabled={!canGoNextYear}
              accessibilityLabel="Next year"
            >
              <ChevronRight size={18} color={t.colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.grid}>
            {MONTHS.map((label, m) => {
              const d = new Date(year, m, 1);
              const selected = isSameMonth(d, value);
              const isCurrent = isSameMonth(d, today);
              const disabled = d > max;
              return (
                <View key={label} style={styles.cell}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    disabled={disabled}
                    onPress={() => {
                      onSelect(d);
                      onClose();
                    }}
                    style={[styles.monthBtn, isCurrent && !selected && styles.monthBtnCurrent, disabled && styles.disabled]}
                    accessibilityState={{ selected, disabled }}
                  >
                    {selected ? (
                      <GradientView colors={t.gradients.hero} style={styles.monthSelected}>
                        <Text style={styles.monthTextSelected}>{label}</Text>
                      </GradientView>
                    ) : (
                      <Text style={[styles.monthText, isCurrent && styles.monthTextCurrent]}>{label}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          <TouchableOpacity
            style={styles.thisMonthBtn}
            onPress={() => {
              onSelect(startOfMonth(today));
              onClose();
            }}
          >
            <Text style={styles.thisMonthText}>Jump to this month</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'center', padding: 24 },
    sheet: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xxl,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 18,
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
    yearRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: t.colors.bg2,
      borderRadius: t.radius.md,
      padding: 4,
      marginBottom: 12,
    },
    yearBtn: { width: 40, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surface },
    yearText: { fontSize: 16, fontWeight: '800', color: t.colors.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
    cell: { width: '25%', padding: 4 },
    monthBtn: {
      height: 46,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    monthBtnCurrent: { borderColor: t.colors.accent },
    monthSelected: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    monthText: { fontSize: 14, fontWeight: '600', color: t.colors.text },
    monthTextCurrent: { color: t.colors.accent, fontWeight: '700' },
    monthTextSelected: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
    disabled: { opacity: 0.35 },
    thisMonthBtn: { marginTop: 12, alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14 },
    thisMonthText: { fontSize: 13.5, fontWeight: '700', color: t.colors.link },
  });
