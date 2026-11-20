import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Check, Download, FileDown, FileSpreadsheet, FileText, Share2, X } from 'lucide-react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { Chip, GradientButton, IconButton } from '../theme/components';
import { useExpenses } from '../context/ExpenseContext';
import { useLoans } from '../context/LoanContext';
import { useInvestments } from '../context/InvestmentContext';
import { useProfile } from '../context/ProfileContext';
import {
  RANGE_PRESET_LABEL,
  RangePreset,
  ReportError,
  ReportFormat,
  ReportSection,
  ReportDelivery,
  exportReport,
  resolveRange,
} from '../utils/reports';

const PRESETS: RangePreset[] = ['thisMonth', 'lastMonth', 'last3', 'thisFy', 'lastFy', 'all', 'custom'];

/** Small "export" icon button. Opens a sheet: pick sections + date range + PDF / Excel, then share the file. */
export default function ExportButton({ defaultSections = ['summary', 'transactions'] }: { defaultSections?: ReportSection[] }) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { transactions, accounts, budget } = useExpenses();
  const loans = useLoans();
  const invest = useInvestments();
  const { name: profileName } = useProfile() as { name?: string };

  const [open, setOpen] = useState(false);
  const [sections, setSections] = useState<ReportSection[]>(defaultSections);
  const [preset, setPreset] = useState<RangePreset>('thisMonth');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<ReportFormat | null>(null);
  // Format waiting for the Download / Share choice
  const [pending, setPending] = useState<ReportFormat | null>(null);
  const [error, setError] = useState('');

  const options = useMemo(
    () => [
      { key: 'summary' as const, label: 'Summary', sub: 'Income, spending, categories, budgets', enabled: true },
      { key: 'transactions' as const, label: 'All transactions', sub: 'Every ledger entry in the date range', enabled: true },
      {
        key: 'investments' as const,
        label: 'Investments',
        sub: invest.enabled ? `${invest.investments.length} holdings · values as of today` : 'Turn on Investments in Settings first',
        enabled: invest.enabled && invest.investments.length > 0,
      },
      {
        key: 'loans' as const,
        label: 'Loans',
        sub: loans.enabled ? `${loans.loans.length} loans · payments in the date range` : 'Turn on Loan Tracker in Settings first',
        enabled: loans.enabled && loans.loans.length > 0,
      },
    ],
    [invest.enabled, invest.investments.length, loans.enabled, loans.loans.length]
  );

  const toggle = (k: ReportSection) => {
    setError('');
    setSections(prev => (prev.includes(k) ? prev.filter(x => x !== k) : [...prev, k]));
  };

  const openSheet = () => {
    // Start from the sections that make sense here, dropping any that are unavailable
    setSections(defaultSections.filter(k => options.find(o => o.key === k)?.enabled));
    setError('');
    setPending(null);
    setOpen(true);
  };

  /** PDF / Excel tapped: validate, then ask Download or Share (web has only one way, so go straight on). */
  const choose = (format: ReportFormat) => {
    const chosen = options.filter(o => o.enabled && sections.includes(o.key));
    if (!chosen.length) return setError('Pick at least one section.');
    const range = resolveRange(preset, from, to);
    if (typeof range === 'string') return setError(range);
    setError('');
    if (Platform.OS === 'web') return run(format, 'share');
    setPending(format);
  };

  const run = async (format: ReportFormat, delivery: ReportDelivery) => {
    setPending(null);
    const chosen = options.filter(o => o.enabled && sections.includes(o.key)).map(o => o.key);
    if (!chosen.length) return setError('Pick at least one section.');
    const range = resolveRange(preset, from, to);
    if (typeof range === 'string') return setError(range);
    setError('');
    setBusy(format);
    try {
      const done = await exportReport(
        {
          sections: chosen,
          range,
          transactions,
          accounts,
          budgetLimits: budget.categoryLimits,
          loans: loans.loans,
          loanPayments: loans.payments,
          investments: invest.investments,
          profileName,
        },
        format,
        delivery
      );
      if (!done) return; // cancelled the folder picker: keep the sheet open
      setOpen(false);
      if (delivery === 'download' && Platform.OS === 'android') {
        Alert.alert('Report saved', `Your ${format === 'pdf' ? 'PDF' : 'Excel'} file was saved to the folder you chose.`);
      }
    } catch (e: any) {
      if (e instanceof ReportError) setError(e.message);
      else Alert.alert('Could not create the report', e?.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const needsRange = sections.some(s => s !== 'investments');

  return (
    <>
      <TouchableOpacity activeOpacity={0.85} style={styles.btn} onPress={openSheet} accessibilityLabel="Export report">
        <FileDown size={19} color={t.colors.text} />
      </TouchableOpacity>

      <Modal animationType="slide" transparent visible={open} onRequestClose={() => !busy && setOpen(false)}>
        <View style={styles.bg}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.head}>
              <Text style={styles.title}>Export report</Text>
              <IconButton size={36} onPress={() => !busy && setOpen(false)}>
                <X size={18} color={t.colors.text} />
              </IconButton>
            </View>

            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>What to include</Text>
              {options.map(o => {
                const on = o.enabled && sections.includes(o.key);
                return (
                  <TouchableOpacity
                    key={o.key}
                    activeOpacity={0.8}
                    disabled={!o.enabled}
                    onPress={() => toggle(o.key)}
                    style={[styles.opt, on && styles.optOn, !o.enabled && styles.optOff]}
                  >
                    <View style={[styles.check, on && styles.checkOn]}>{on ? <Check size={14} color="#FFFFFF" /> : null}</View>
                    <View style={styles.flex1}>
                      <Text style={styles.optTitle}>{o.label}</Text>
                      <Text style={styles.optSub}>{o.sub}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}

              <Text style={[styles.label, styles.labelGap]}>Date range</Text>
              <View style={styles.chips}>
                {PRESETS.map(p => (
                  <Chip key={p} label={RANGE_PRESET_LABEL[p]} active={preset === p} onPress={() => { setPreset(p); setError(''); }} style={styles.chip} />
                ))}
              </View>
              {preset === 'custom' ? (
                <View style={styles.dates}>
                  <TextInput
                    style={[styles.input, styles.dateInput]}
                    value={from}
                    onChangeText={v => { setFrom(v); setError(''); }}
                    placeholder="From  2026-04-01"
                    placeholderTextColor={t.colors.placeholder}
                    keyboardType="numbers-and-punctuation"
                  />
                  <TextInput
                    style={[styles.input, styles.dateInput]}
                    value={to}
                    onChangeText={v => { setTo(v); setError(''); }}
                    placeholder="To  2026-11-30"
                    placeholderTextColor={t.colors.placeholder}
                    keyboardType="numbers-and-punctuation"
                  />
                </View>
              ) : null}
              {!needsRange ? <Text style={styles.note}>Investments show today's values, so the date range is not used for them.</Text> : null}

              {error ? <Text style={styles.error}>{error}</Text> : null}

              {busy ? (
                <View style={styles.busy}>
                  <ActivityIndicator color={t.colors.accent} />
                  <Text style={styles.busyText}>Creating {busy === 'pdf' ? 'PDF' : 'Excel'} file…</Text>
                </View>
              ) : pending ? (
                <View style={styles.pendingBox}>
                  <Text style={styles.pendingTitle}>{pending === 'pdf' ? 'PDF report' : 'Excel report'}: what next?</Text>
                  <View style={styles.actions}>
                    <GradientButton
                      title="Download"
                      icon={<Download size={17} color="#FFFFFF" />}
                      onPress={() => run(pending, 'download')}
                      style={styles.flex1}
                    />
                    <View style={styles.gap} />
                    <TouchableOpacity activeOpacity={0.8} style={[styles.xlsxBtn, styles.flex1]} onPress={() => run(pending, 'share')}>
                      <Share2 size={17} color={t.colors.accent} />
                      <Text style={styles.xlsxText}>Share</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity activeOpacity={0.7} style={styles.backLink} onPress={() => setPending(null)}>
                    <Text style={styles.backText}>Back</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.actions}>
                  <GradientButton title="PDF" icon={<FileText size={17} color="#FFFFFF" />} onPress={() => choose('pdf')} style={styles.flex1} />
                  <View style={styles.gap} />
                  <TouchableOpacity activeOpacity={0.8} style={[styles.xlsxBtn, styles.flex1]} onPress={() => choose('xlsx')}>
                    <FileSpreadsheet size={17} color={t.colors.accent} />
                    <Text style={styles.xlsxText}>Excel</Text>
                  </TouchableOpacity>
                </View>
              )}
              <Text style={styles.foot}>
                ⚠️ {Platform.OS === 'web'
                  ? 'Excel downloads as a file. For PDF the print window opens: choose "Save as PDF" as the printer.'
                  : 'Download saves the file to a folder you pick on this phone. Share opens your share sheet (Google Drive, WhatsApp, e-mail). Nothing is uploaded by the app.'}
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    btn: {
      width: 42,
      height: 42,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    flex1: { flex: 1 },
    bg: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: t.colors.surface,
      borderTopLeftRadius: t.radius.xxl,
      borderTopRightRadius: t.radius.xxl,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: t.colors.border,
      maxHeight: '90%',
      paddingBottom: 24,
    },
    handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginTop: 10 },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 4 },
    title: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 8 },
    label: { fontSize: 12.5, fontWeight: '700', color: t.colors.textMuted, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
    labelGap: { marginTop: 18 },
    opt: {
      flexDirection: 'row',
      alignItems: 'center',
      columnGap: 12,
      padding: 12,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
      marginBottom: 8,
    },
    optOn: { borderColor: t.colors.accent, backgroundColor: t.colors.accentSoft },
    optOff: { opacity: 0.45 },
    check: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: t.colors.border, alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: t.colors.accent, borderColor: t.colors.accent },
    optTitle: { fontSize: 14.5, fontWeight: '600', color: t.colors.text },
    optSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 1 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
    chip: { marginRight: 8 },
    dates: { flexDirection: 'row', columnGap: 10, marginTop: 12 },
    input: {
      backgroundColor: t.colors.surface2,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      paddingHorizontal: 14,
      height: 46,
      fontSize: 14.5,
      color: t.colors.text,
    },
    dateInput: { flex: 1 },
    note: { fontSize: 12, color: t.colors.textMuted, marginTop: 10 },
    error: { color: t.colors.debit, fontSize: 13, fontWeight: '600', marginTop: 12 },
    actions: { flexDirection: 'row', marginTop: 20 },
    gap: { width: 10 },
    pendingBox: { marginTop: 20 },
    pendingTitle: { fontSize: 14, fontWeight: '700', color: t.colors.text, textAlign: 'center', marginBottom: -8 },
    backLink: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20, marginTop: 4 },
    backText: { fontSize: 13.5, fontWeight: '600', color: t.colors.textMuted },
    xlsxBtn: {
      height: 52,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.accent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      columnGap: 8,
    },
    xlsxText: { fontSize: 15, fontWeight: '700', color: t.colors.accent },
    busy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', columnGap: 10, height: 52, marginTop: 20 },
    busyText: { fontSize: 14, color: t.colors.textMuted },
    foot: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 14, lineHeight: 17 },
  });
