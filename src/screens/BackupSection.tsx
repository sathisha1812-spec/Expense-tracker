import React, { useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { DatabaseBackup, FolderDown, Share2, Upload, X } from 'lucide-react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import { GradientButton, IconButton } from '../theme/components';
import { Warn } from '../theme/SectionCard';
import { confirmAsync } from '../utils/confirm';
import {
  BackupError,
  PickedBackup,
  WrongPasswordError,
  openBackup,
  pickBackupFile,
  restoreData,
  saveBackupToFolder,
  shareBackup,
} from '../utils/backup';

type Mode = 'backup' | 'password' | null;

/** Settings → "Backup & restore": save everything to a file (optionally password-protected) and load it on a new phone. */
export default function BackupSection() {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [picked, setPicked] = useState<PickedBackup | null>(null);
  const [error, setError] = useState('');

  const close = () => {
    if (busy) return;
    setMode(null);
    setPw('');
    setPw2('');
    setPicked(null);
    setError('');
  };

  const makeBackup = async (how: 'share' | 'folder') => {
    if (pw.length < 8) return setError('Choose a password of at least 8 characters. Backups are always encrypted.');
    if (pw !== pw2) return setError('The two passwords do not match.');
    setError('');
    setBusy(true);
    try {
      if (how === 'share') {
        await shareBackup(pw || undefined);
        setBusy(false);
        close();
      } else {
        const ok = await saveBackupToFolder(pw || undefined);
        setBusy(false);
        if (ok) {
          close();
          Alert.alert('Backup saved', 'The backup file is in the folder you chose.');
        }
      }
    } catch (e: any) {
      setBusy(false);
      setError(e instanceof BackupError ? e.message : 'Could not create the backup. ' + (e?.message ?? ''));
    }
  };

  const startRestore = async () => {
    try {
      const file = await pickBackupFile();
      if (!file) return;
      if (file.envelope.encrypted) {
        setPicked(file);
        setMode('password');
      } else {
        await finishRestore(file, undefined);
      }
    } catch (e: any) {
      Alert.alert('Cannot restore', e instanceof BackupError ? e.message : 'Could not read that file.');
    }
  };

  const finishRestore = async (file: PickedBackup, password?: string) => {
    setBusy(true);
    try {
      const data = await openBackup(file.envelope, password);
      const s = file.envelope.summary;
      const made = file.envelope.createdAt ? new Date(file.envelope.createdAt).toLocaleDateString() : 'unknown date';
      setBusy(false);
      const ok = await confirmAsync(
        'Replace all data?',
        `This clears everything on this phone first, then loads the backup from ${made}` +
          (s ? ` (${s.transactions} transactions, ${s.accounts} accounts, ${s.loans} loans, ${s.investments} investments).` : '.') +
          '\n\nSMS that are already in the backup will not be added twice when you scan your inbox.',
        'Clear & restore',
        'Cancel',
        true
      );
      if (!ok) return;
      setBusy(true);
      await restoreData(data);
      setBusy(false);
      close();
      Alert.alert('Restore complete', 'Your data is back. Allow SMS and notification access if asked, then scan your inbox to pick up newer messages.');
    } catch (e: any) {
      setBusy(false);
      if (e instanceof WrongPasswordError) setError('Wrong password. Try again.');
      else Alert.alert('Cannot restore', e instanceof BackupError ? e.message : 'Restore failed: ' + (e?.message ?? ''));
    }
  };

  return (
    <>
      <View>
        <TouchableOpacity activeOpacity={0.8} style={styles.row} onPress={() => setMode('backup')}>
          <View style={[styles.tile, { backgroundColor: t.colors.accentSoft }]}>
            <DatabaseBackup size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Back up my data</Text>
            <Text style={styles.rowSub}>Save to Google Drive, share, or keep a file on this phone. Always password-encrypted.</Text>
          </View>
        </TouchableOpacity>
        <Warn style={styles.warn}>If you forget the backup password, the backup cannot be opened.</Warn>
        <TouchableOpacity activeOpacity={0.8} style={[styles.row, styles.rowBorder]} onPress={startRestore} disabled={busy}>
          <View style={[styles.tile, { backgroundColor: t.colors.accentSoft }]}>
            <Upload size={18} color={t.colors.accent} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.rowTitle}>Restore from a backup file</Text>
            <Text style={styles.rowSub}>Loads the file. Duplicates are skipped.</Text>
          </View>
        </TouchableOpacity>
        <Warn style={styles.warn}>Restore clears this phone's app data first, then loads the backup file.</Warn>
      </View>

      <Modal animationType="slide" transparent visible={mode !== null} onRequestClose={close}>
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.handle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{mode === 'password' ? 'Backup password' : 'Back up my data'}</Text>
              <IconButton size={36} onPress={close}>
                <X size={18} color={t.colors.text} />
              </IconButton>
            </View>
            <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
              {mode === 'password' ? (
                <>
                  <Text style={styles.hint}>This backup is password-protected. Enter the password you set when you made it.</Text>
                  <TextInput
                    style={styles.input}
                    value={pw}
                    onChangeText={v => { setPw(v); setError(''); }}
                    placeholder="Password"
                    placeholderTextColor={t.colors.placeholder}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <GradientButton
                    title={busy ? 'Opening…' : 'Unlock backup'}
                    disabled={busy || !pw}
                    onPress={() => picked && finishRestore(picked, pw)}
                    style={styles.gap}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.hint}>
                    Saves your transactions, accounts, categories, budgets, merchant rules, loans and investments. The file is encrypted with
                    the password you choose (min 8 characters). If you forget it, the backup cannot be opened.
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={pw}
                    onChangeText={v => { setPw(v); setError(''); }}
                    placeholder="Password (min 8 characters)"
                    placeholderTextColor={t.colors.placeholder}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {pw ? (
                    <TextInput
                      style={[styles.input, styles.gapSm]}
                      value={pw2}
                      onChangeText={v => { setPw2(v); setError(''); }}
                      placeholder="Repeat password"
                      placeholderTextColor={t.colors.placeholder}
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  ) : null}
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  {busy ? (
                    <ActivityIndicator style={styles.gap} color={t.colors.accent} />
                  ) : (
                    <>
                      <GradientButton
                        title="Save to Google Drive / Share"
                        icon={<Share2 size={17} color="#FFFFFF" />}
                        onPress={() => makeBackup('share')}
                        style={styles.gap}
                      />
                      <TouchableOpacity activeOpacity={0.8} style={styles.altBtn} onPress={() => makeBackup('folder')}>
                        <FolderDown size={17} color={t.colors.accent} />
                        <Text style={styles.altText}>Save to a folder on this phone</Text>
                      </TouchableOpacity>
                      <Text style={styles.foot}>
                        In the share list choose "Drive" (Save to Drive). Not there? Pick another app, or use a folder on the phone.
                      </Text>
                    </>
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    warn: { marginBottom: 10 },
    row: { flexDirection: 'row', alignItems: 'center', columnGap: 12, paddingVertical: 12 },
    rowBorder: { borderTopWidth: 1, borderTopColor: t.colors.border },
    flex1: { flex: 1 },
    tile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    rowTitle: { fontSize: 14.5, fontWeight: '600', color: t.colors.text },
    rowSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 1 },
    modalBg: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'flex-end' },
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
    handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginTop: 10 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 8 },
    modalTitle: { fontSize: 17, fontWeight: '700', color: t.colors.text },
    form: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 8 },
    hint: { fontSize: 13, lineHeight: 19, color: t.colors.textMuted, marginBottom: 14 },
    input: {
      backgroundColor: t.colors.surface2,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      paddingHorizontal: 14,
      height: 48,
      fontSize: 15,
      color: t.colors.text,
    },
    gapSm: { marginTop: 10 },
    gap: { marginTop: 18 },
    error: { color: t.colors.debit, fontSize: 13, fontWeight: '600', marginTop: 10 },
    altBtn: {
      marginTop: 12,
      height: 48,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      columnGap: 8,
    },
    altText: { fontSize: 14.5, fontWeight: '700', color: t.colors.accent },
    foot: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 12, lineHeight: 17 },
  });
