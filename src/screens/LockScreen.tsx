import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Fingerprint, ScanFace, Lock, Wallet, ShieldCheck } from 'lucide-react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { Theme } from '../theme/palette';
import GradientView from '../theme/GradientView';
import { useAppLock } from '../security/AppLockContext';

/** Full-screen lock shown on launch (and after the re-lock timeout) when app lock is on. */
export default function LockScreen() {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { unlock, method, lastError } = useAppLock();
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();

  const tryUnlock = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await unlock();
    } finally {
      setBusy(false);
    }
  };

  // Show the phone's prompt straight away
  useEffect(() => {
    const id = setTimeout(tryUnlock, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const MethodIcon = method === 'face' ? ScanFace : method === 'fingerprint' ? Fingerprint : Lock;
  const hint =
    method === 'face'
      ? 'Use face unlock, or your PIN / pattern'
      : method === 'fingerprint'
        ? 'Use your fingerprint, or your PIN / pattern'
        : 'Use your phone PIN, pattern or password';

  return (
    <GradientView colors={t.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.container, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 28 }]}>
      <View pointerEvents="none" style={styles.circle1} />
      <View pointerEvents="none" style={styles.circle2} />

      <View style={styles.top}>
        <View style={styles.logo}>
          <Wallet size={34} color="#FFFFFF" />
        </View>
        <Text style={styles.appName}>Smart Expense Tracker</Text>
        <Text style={styles.tagline}>Your money, privately on your phone</Text>
      </View>

      <View style={styles.bottom}>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.unlockCircle}
          onPress={tryUnlock}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Unlock"
        >
          {busy ? <ActivityIndicator color="#FFFFFF" size="large" /> : <MethodIcon size={44} color="#FFFFFF" />}
        </TouchableOpacity>

        <Text style={styles.title}>App locked</Text>
        <Text style={styles.hint}>{hint}</Text>
        {!!lastError && <Text style={styles.error}>{lastError}</Text>}

        <TouchableOpacity activeOpacity={0.85} style={styles.unlockBtn} onPress={tryUnlock} disabled={busy}>
          <Text style={styles.unlockBtnText}>Unlock</Text>
        </TouchableOpacity>

        <View style={styles.footer}>
          <ShieldCheck size={13} color="rgba(255,255,255,0.7)" />
          <Text style={styles.footerText}>Secured by your phone's screen lock</Text>
        </View>
      </View>
    </GradientView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 28 },
    circle1: {
      position: 'absolute',
      width: 380,
      height: 380,
      borderRadius: 190,
      backgroundColor: 'rgba(255,255,255,0.08)',
      right: -150,
      top: -120,
    },
    circle2: {
      position: 'absolute',
      width: 260,
      height: 260,
      borderRadius: 130,
      backgroundColor: 'rgba(255,255,255,0.06)',
      left: -110,
      bottom: 120,
    },
    top: { alignItems: 'center' },
    logo: {
      width: 76,
      height: 76,
      borderRadius: 26,
      backgroundColor: t.colors.heroGlass,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.25)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    appName: { marginTop: 18, fontSize: 24, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.4 },
    tagline: { marginTop: 6, fontSize: 13.5, color: t.colors.heroMuted, fontWeight: '500' },
    bottom: { alignItems: 'center' },
    unlockCircle: {
      width: 108,
      height: 108,
      borderRadius: 54,
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1.5,
      borderColor: 'rgba(255,255,255,0.35)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { marginTop: 22, fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
    hint: { marginTop: 6, fontSize: 13.5, color: t.colors.heroMuted, textAlign: 'center' },
    error: {
      marginTop: 12,
      fontSize: 13,
      color: '#FFFFFF',
      textAlign: 'center',
      backgroundColor: 'rgba(225,29,72,0.35)',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
      overflow: 'hidden',
    },
    unlockBtn: {
      marginTop: 26,
      alignSelf: 'stretch',
      height: 54,
      borderRadius: t.radius.lg,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    unlockBtnText: { fontSize: 16, fontWeight: '800', color: '#4F46E5' },
    footer: { flexDirection: 'row', alignItems: 'center', marginTop: 18 },
    footerText: { marginLeft: 6, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  });
