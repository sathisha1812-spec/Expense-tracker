import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';

const KEYS = {
  ENABLED: '@smart_expense_tracker:app_lock_enabled',
  RELOCK_AFTER: '@smart_expense_tracker:app_lock_relock_ms',
  // Name contains "app_lock" so backups skip it and restores leave it alone (phone-specific)
  SCREEN_PROTECTION: '@smart_expense_tracker:app_lock_screen_protection',
};

/** How long the app may stay in the background before it locks again. */
export const RELOCK_OPTIONS = [
  { ms: 0, label: 'Immediately' },
  { ms: 30_000, label: '30 sec' },
  { ms: 60_000, label: '1 min' },
  { ms: 5 * 60_000, label: '5 min' },
];
const DEFAULT_RELOCK_MS = 30_000;

export type LockMethod = 'fingerprint' | 'face' | 'iris' | 'device' | 'none';

interface AppLockValue {
  /** Lock preference (default ON) */
  enabled: boolean;
  /** True while the lock screen must be shown */
  locked: boolean;
  /** Phone has a screen lock (PIN/pattern/password) and/or biometrics set up */
  deviceSecure: boolean;
  /** Best available method, for labels/icons */
  method: LockMethod;
  relockAfterMs: number;
  /** Shows the system prompt. Resolves true on success. */
  unlock: () => Promise<boolean>;
  /** Turning the lock on or off requires a successful authentication first. */
  setEnabled: (on: boolean) => Promise<boolean>;
  setRelockAfterMs: (ms: number) => void;
  /** Block screenshots, screen recording and the recent-apps preview (default ON). */
  screenProtection: boolean;
  /** Turning it off requires a successful authentication first. */
  setScreenProtection: (on: boolean) => Promise<boolean>;
  lastError: string | null;
}

const AppLockContext = createContext<AppLockValue | null>(null);

const describeError = (error?: string) => {
  switch (error) {
    case 'user_cancel':
    case 'system_cancel':
    case 'app_cancel':
      return null; // user dismissed: just show the Unlock button again
    case 'lockout':
      return 'Too many attempts. Try again in a moment or use your PIN/pattern.';
    case 'not_enrolled':
    case 'passcode_not_set':
      return 'No screen lock is set up on this phone.';
    default:
      return error ? 'Could not verify. Please try again.' : null;
  }
};

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [enabled, setEnabledState] = useState(true);
  const [relockAfterMs, setRelockState] = useState(DEFAULT_RELOCK_MS);
  const [deviceSecure, setDeviceSecure] = useState(false);
  const [method, setMethod] = useState<LockMethod>('none');
  const [locked, setLocked] = useState(true);
  const [screenProtection, setScreenProtectionState] = useState(true);
  const [lastError, setLastError] = useState<string | null>(null);

  const authInProgress = useRef(false);
  const backgroundedAt = useRef<number | null>(null);
  const settingsRef = useRef({ enabled: true, relockAfterMs: DEFAULT_RELOCK_MS, deviceSecure: false });

  /** Re-read what the phone supports (user may add/remove a screen lock at any time). */
  const refreshCapabilities = useCallback(async () => {
    if (Platform.OS === 'web') {
      setDeviceSecure(false);
      setMethod('none');
      return false;
    }
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      const secure = level !== LocalAuthentication.SecurityLevel.NONE;
      let m: LockMethod = secure ? 'device' : 'none';
      if (level === LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK || level === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG) {
        const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
        if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) m = 'fingerprint';
        else if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) m = 'face';
        else if (types.includes(LocalAuthentication.AuthenticationType.IRIS)) m = 'iris';
      }
      setDeviceSecure(secure);
      setMethod(m);
      return secure;
    } catch {
      setDeviceSecure(false);
      setMethod('none');
      return false;
    }
  }, []);

  // Load preferences + capabilities, decide initial lock state
  useEffect(() => {
    (async () => {
      let on = true;
      let relock = DEFAULT_RELOCK_MS;
      try {
        const [e, r, sp] = await Promise.all([
          AsyncStorage.getItem(KEYS.ENABLED),
          AsyncStorage.getItem(KEYS.RELOCK_AFTER),
          AsyncStorage.getItem(KEYS.SCREEN_PROTECTION),
        ]);
        if (sp === 'false') setScreenProtectionState(false);
        if (e === 'false') on = false;
        if (r !== null && !isNaN(Number(r))) relock = Number(r);
      } catch {}
      const secure = await refreshCapabilities();
      settingsRef.current = { enabled: on, relockAfterMs: relock, deviceSecure: secure };
      setEnabledState(on);
      setRelockState(relock);
      setLocked(on && secure);
      setReady(true);
    })();
  }, [refreshCapabilities]);

  useEffect(() => {
    settingsRef.current = { enabled, relockAfterMs, deviceSecure };
  }, [enabled, relockAfterMs, deviceSecure]);

  const authenticate = useCallback(async (promptMessage: string) => {
    if (authInProgress.current) return false;
    authInProgress.current = true;
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: 'Cancel',
        // Allow PIN / pattern / password as well as fingerprint & face
        disableDeviceFallback: false,
        requireConfirmation: false,
      });
      if (res.success) {
        setLastError(null);
        return true;
      }
      setLastError(describeError(res.error));
      return false;
    } catch {
      setLastError('Could not open the phone lock prompt.');
      return false;
    } finally {
      authInProgress.current = false;
      // The PIN/pattern screen is a separate activity: don't count that as "left the app"
      backgroundedAt.current = null;
    }
  }, []);

  const unlock = useCallback(async () => {
    const secure = await refreshCapabilities();
    if (!secure) {
      // Phone lock was removed: an app lock can't be enforced, so let the user in
      setLocked(false);
      return true;
    }
    const ok = await authenticate('Unlock Smart Expense Tracker');
    if (ok) setLocked(false);
    return ok;
  }, [authenticate, refreshCapabilities]);

  const setEnabled = useCallback(
    async (on: boolean) => {
      const secure = await refreshCapabilities();
      if (on && !secure) {
        setLastError('Set up a screen lock (PIN, pattern, fingerprint or face) in your phone settings first.');
        return false;
      }
      if (secure) {
        const ok = await authenticate(on ? 'Confirm to turn on app lock' : 'Confirm to turn off app lock');
        if (!ok) return false;
      }
      setEnabledState(on);
      AsyncStorage.setItem(KEYS.ENABLED, on ? 'true' : 'false').catch(() => {});
      return true;
    },
    [authenticate, refreshCapabilities]
  );

  const setRelockAfterMs = useCallback((ms: number) => {
    setRelockState(ms);
    AsyncStorage.setItem(KEYS.RELOCK_AFTER, String(ms)).catch(() => {});
  }, []);

  // Apply the screenshot / recents-preview block (Android FLAG_SECURE). Runs from the first render, so it
  // is on before any data is shown.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    (screenProtection ? ScreenCapture.preventScreenCaptureAsync() : ScreenCapture.allowScreenCaptureAsync()).catch(() => {});
  }, [screenProtection]);

  const setScreenProtection = useCallback(
    async (on: boolean) => {
      // Weakening protection needs the owner: confirm with the phone lock when there is one
      if (!on && (await refreshCapabilities())) {
        const ok = await authenticate('Confirm to allow screenshots');
        if (!ok) return false;
      }
      setScreenProtectionState(on);
      AsyncStorage.setItem(KEYS.SCREEN_PROTECTION, on ? 'true' : 'false').catch(() => {});
      return true;
    },
    [authenticate, refreshCapabilities]
  );

  // Re-lock after the app has been in the background for longer than the grace period
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (authInProgress.current) return;
      const { enabled: on, relockAfterMs: grace, deviceSecure: secure } = settingsRef.current;
      if (state === 'background') {
        backgroundedAt.current = Date.now();
      } else if (state === 'active') {
        const since = backgroundedAt.current;
        backgroundedAt.current = null;
        if (on && secure && since !== null && Date.now() - since >= grace) {
          setLocked(true);
        }
        refreshCapabilities();
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [refreshCapabilities]);

  const value = useMemo<AppLockValue>(
    () => ({
      enabled,
      locked: enabled && deviceSecure && locked,
      deviceSecure,
      method,
      relockAfterMs,
      unlock,
      setEnabled,
      setRelockAfterMs,
      screenProtection,
      setScreenProtection,
      lastError,
    }),
    [enabled, deviceSecure, locked, method, relockAfterMs, unlock, setEnabled, setRelockAfterMs, screenProtection, setScreenProtection, lastError]
  );

  // Render nothing until we know whether to lock (avoids flashing the app before the lock screen)
  if (!ready) return null;
  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}

export function useAppLock() {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock must be used inside AppLockProvider');
  return ctx;
}

export const methodLabel = (m: LockMethod) =>
  m === 'fingerprint'
    ? 'Fingerprint or screen lock'
    : m === 'face'
      ? 'Face unlock or screen lock'
      : m === 'iris'
        ? 'Iris or screen lock'
        : m === 'device'
          ? 'PIN, pattern or password'
          : 'Not available';
