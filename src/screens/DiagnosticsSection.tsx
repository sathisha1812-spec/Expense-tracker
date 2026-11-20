import React, { useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Activity, BatteryCharging, Bell, FileText, Share2, Stethoscope, Trash2, X } from 'lucide-react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { GradientButton, IconButton } from '../theme/components';
import { Warn } from '../theme/SectionCard';
import { useExpenses } from '../context/ExpenseContext';
import { confirmAsync } from '../utils/confirm';
import { clearLog, getLogText } from '../utils/debugLog';
import { getNativeReceiverLog, openBatterySettings, runDiagnostics } from '../utils/diagnostics';
import { sendTestNotification } from '../utils/txNotifications';

type View_ = { title: string; text: string } | null;

/**
 * Settings → Diagnostics. For troubleshooting without a USB cable: run a check of the SMS setup,
 * read the app's event log, and share either one as text (WhatsApp, e-mail, Drive…).
 * The log holds counts and statuses only: no SMS text, merchants or amounts.
 */
export default function DiagnosticsSection() {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { transactions, accounts, budget, liveAlertsEnabled, autoScanEnabled, ignorePersonalSenders, lastScanTime } = useExpenses();
  const [busy, setBusy] = useState<'check' | 'log' | null>(null);
  const [view, setView] = useState<View_>(null);

  const runCheck = async () => {
    if (busy) return;
    setBusy('check');
    try {
      const text = await runDiagnostics({ transactions, accounts, liveAlertsEnabled, autoScanEnabled, ignorePersonalSenders, lastScanTime });
      setView({ title: 'SMS check', text });
    } catch (e: any) {
      Alert.alert('Check failed', e?.message ?? 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const openLog = async () => {
    if (busy) return;
    setBusy('log');
    try {
      // Newest first: if the text gets cut off when shared, the oldest entries are what is lost
      const app = await getLogText(true);
      const native = await getNativeReceiverLog(60);
      setView({
        title: 'App log',
        text: native
          ? `NEW-SMS RECEIVER (Android side)
${native}

APP (JavaScript side, newest first)
${app}`
          : app,
      });
    } finally {
      setBusy(null);
    }
  };

  const testNotification = async () => {
    if (busy) return;
    const msg = await sendTestNotification({ all: transactions, accounts, categoryLimits: budget.categoryLimits });
    Alert.alert('Test notification', msg);
  };

  const share = async () => {
    if (!view) return;
    try {
      await Share.share({ title: view.title, message: `Smart Expense Tracker · ${view.title}\n\n${view.text}` });
    } catch {
      /* cancelled */
    }
  };

  const clear = async () => {
    const ok = await confirmAsync('Clear the log?', 'This only deletes the diagnostic log, not your transactions.', 'Clear');
    if (!ok) return;
    await clearLog();
    setView({ title: 'App log', text: await getLogText() });
  };

  return (
    <>
      <View>
        <TouchableOpacity activeOpacity={0.8} style={styles.row} onPress={runCheck} disabled={!!busy}>
          <View style={styles.tile}>
            <Stethoscope size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Run SMS check</Text>
            <Text style={styles.rowSub}>Checks permissions and settings, and looks for bank SMS that are not in your ledger. Saves nothing.</Text>
          </View>
          {busy === 'check' ? <ActivityIndicator color={t.colors.accent} /> : null}
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.8} style={[styles.row, styles.rowBorder]} onPress={openLog} disabled={!!busy}>
          <View style={styles.tile}>
            <FileText size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>View app log</Text>
            <Text style={styles.rowSub}>What the app did recently, including new SMS received while it was closed. Share it to get help.</Text>
          </View>
          {busy === 'log' ? <ActivityIndicator color={t.colors.accent} /> : null}
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.8} style={[styles.row, styles.rowBorder]} onPress={testNotification}>
          <View style={styles.tile}>
            <Bell size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Send test notification</Text>
            <Text style={styles.rowSub}>Shows one alert right now, no SMS needed. Tells you if the phone is hiding the app's alerts.</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.8} style={[styles.row, styles.rowBorder]} onPress={openBatterySettings}>
          <View style={styles.tile}>
            <BatteryCharging size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Allow background activity</Text>
            <Text style={styles.rowSub}>Opens the battery settings. Set this app to "Unrestricted" so live SMS alerts work while it sleeps.</Text>
          </View>
        </TouchableOpacity>
        <Warn style={styles.note}>The log has counts and statuses only. It never contains your SMS text, merchants or amounts. Phone numbers show only their last 4 digits.</Warn>
      </View>

      <Modal animationType="slide" transparent visible={view !== null} onRequestClose={() => setView(null)}>
        <View style={styles.bg}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.head}>
              <View style={styles.headTitle}>
                <Activity size={17} color={t.colors.accent} />
                <Text style={styles.title}>{view?.title}</Text>
              </View>
              <IconButton size={36} onPress={() => setView(null)}>
                <X size={18} color={t.colors.text} />
              </IconButton>
            </View>
            <ScrollView style={styles.logBox} contentContainerStyle={styles.logBody}>
              <Text selectable style={styles.logText}>{view?.text}</Text>
            </ScrollView>
            <View style={styles.actions}>
              <GradientButton title="Share" icon={<Share2 size={17} color="#FFFFFF" />} onPress={share} style={styles.flex1} />
              {view?.title === 'App log' ? (
                <TouchableOpacity activeOpacity={0.8} style={styles.clearBtn} onPress={clear} accessibilityLabel="Clear log">
                  <Trash2 size={18} color={t.colors.debit} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    note: { marginBottom: 10 },
    flex1: { flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center', columnGap: 12, paddingVertical: 12 },
    rowBorder: { borderTopWidth: 1, borderTopColor: t.colors.border },
    tile: { width: 38, height: 38, borderRadius: 13, backgroundColor: t.colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
    rowTitle: { fontSize: 14.5, fontWeight: '600', color: t.colors.text },
    rowSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 2, lineHeight: 16 },
    foot: { fontSize: 11.5, lineHeight: 16, color: t.colors.textFaint, marginTop: 8 },
    bg: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: t.colors.surface,
      borderTopLeftRadius: t.radius.xxl,
      borderTopRightRadius: t.radius.xxl,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: t.colors.border,
      maxHeight: '88%',
      paddingBottom: 24,
    },
    handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginTop: 10 },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 8 },
    headTitle: { flexDirection: 'row', alignItems: 'center', columnGap: 8 },
    title: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    logBox: { marginHorizontal: 18, backgroundColor: t.colors.surface2, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.colors.border },
    logBody: { padding: 12 },
    logText: { fontSize: 11.5, lineHeight: 17, color: t.colors.text, fontFamily: 'monospace' },
    actions: { flexDirection: 'row', alignItems: 'center', columnGap: 10, paddingHorizontal: 18, marginTop: 14 },
    clearBtn: {
      width: 52,
      height: 52,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
