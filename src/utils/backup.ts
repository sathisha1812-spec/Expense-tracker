/**
 * Backup & restore of everything the app stores on the phone.
 *
 * A backup is one JSON file: a snapshot of every secureStorage key the app owns (transactions,
 * accounts, categories, budget, merchant rules, loans, investments, settings…).
 * Optionally the snapshot is encrypted with a password (PBKDF2-SHA256 → AES-256-GCM).
 *
 * Not saved (they belong to the phone, not to the data): app-lock settings, the theme, and the
 * SMS scan bookmark. With no bookmark the new phone does a full inbox scan, and the scan skips any
 * SMS already in the restored ledger (same text, or same amount + merchant + day).
 */
import secureStorage from '../security/secureStorage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { getRandomBytes } from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes';
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { DeviceEventEmitter, Platform } from 'react-native';
import { STORAGE_KEYS } from './storageKeys';
import { fromBase64, toBase64, utf8Decode, utf8Encode } from './bytes';

const APP_ID = 'smart-expense-tracker-backup';
const FORMAT_VERSION = 1;
const KEY_PREFIX = '@smart_expense_tracker:';
// Older backups (100k) still open: the iteration count is stored in each file.
const PBKDF2_ITERATIONS = 310_000;
const MAX_ITERATIONS = 5_000_000; // refuse absurd values from a tampered file (would freeze the app)

/** Phone-specific keys: never written to a backup, never touched by a restore. */
const DEVICE_ONLY = /app_lock|theme_mode/;
/** Bookkeeping that must start fresh on the phone that restores (forces a full SMS scan). */
const NOT_BACKED_UP = /last_scan_at|scanned_sms_ids|last_sms_timestamp|last_scan_time/;

/** Emitted after a restore so the app reloads all its data from storage. */
export const RESTORE_DONE_EVENT = 'expense:restoreDone';

export class BackupError extends Error {}
export class WrongPasswordError extends BackupError {
  constructor() {
    super('Wrong password.');
  }
}

interface Envelope {
  app: typeof APP_ID;
  version: number;
  createdAt: string;
  encrypted: boolean;
  /** Plain backup: the stored values. */
  data?: Record<string, string>;
  /** Encrypted backup */
  kdf?: { name: 'pbkdf2-sha256'; iterations: number; salt: string };
  iv?: string;
  ciphertext?: string;
  /** Shown before the password is asked */
  summary?: BackupSummary;
}

export interface BackupSummary {
  transactions: number;
  accounts: number;
  loans: number;
  investments: number;
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number) {
  return pbkdf2Async(sha256, utf8Encode(password), salt, { c: iterations, dkLen: 32 });
}

// ───────────── snapshot ─────────────

const ownKeys = async () => (await secureStorage.getAllKeys()).filter(k => k.startsWith(KEY_PREFIX));

async function collectData(): Promise<Record<string, string>> {
  const keys = (await ownKeys()).filter(k => !DEVICE_ONLY.test(k) && !NOT_BACKED_UP.test(k));
  const pairs = await secureStorage.multiGet(keys);
  const data: Record<string, string> = {};
  for (const [k, v] of pairs) if (typeof v === 'string') data[k] = v;
  return data;
}

const countOf = (raw?: string): number => {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.length : 0;
  } catch {
    return 0;
  }
};

export function summarize(data: Record<string, string>): BackupSummary {
  const find = (re: RegExp) => data[Object.keys(data).find(k => re.test(k)) ?? ''];
  return {
    transactions: countOf(data[STORAGE_KEYS.TRANSACTIONS]),
    accounts: countOf(data[STORAGE_KEYS.ACCOUNTS]),
    loans: countOf(find(/:loans_v1$/)),
    investments: countOf(find(/:investments_v1$/)),
  };
}

/** Build the backup file text. `password` empty / undefined → not encrypted. */
export async function buildBackup(password?: string): Promise<string> {
  if (!password || password.length < 8) throw new BackupError('A password of at least 8 characters is required.');
  const data = await collectData();
  const env: Envelope = {
    app: APP_ID,
    version: FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    encrypted: false,
    summary: summarize(data),
  };
  if (password) {
    const salt = getRandomBytes(16);
    const iv = getRandomBytes(12);
    const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
    const ct = gcm(key, iv).encrypt(utf8Encode(JSON.stringify(data)));
    env.encrypted = true;
    env.kdf = { name: 'pbkdf2-sha256', iterations: PBKDF2_ITERATIONS, salt: toBase64(salt) };
    env.iv = toBase64(iv);
    env.ciphertext = toBase64(ct);
  } else {
    env.data = data;
  }
  return JSON.stringify(env);
}

const fileName = () => `expense-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;

/** Write the backup to the app cache and open the share sheet (Google Drive, WhatsApp, e-mail, Files…). */
export async function shareBackup(password?: string): Promise<void> {
  if (Platform.OS === 'web') throw new BackupError('Backup works on the Android app only.');
  const text = await buildBackup(password);
  const uri = FileSystem.cacheDirectory + fileName();
  await FileSystem.writeAsStringAsync(uri, text);
  if (!(await Sharing.isAvailableAsync())) throw new BackupError('Sharing is not available on this phone. Use "Save to a folder" instead.');
  await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Save your backup (e.g. to Google Drive)' });
}

/** Ask for a folder on the phone and save the backup there. Returns false if the user cancelled. */
export async function saveBackupToFolder(password?: string): Promise<boolean> {
  if (Platform.OS !== 'android') throw new BackupError('Saving to a folder works on Android only.');
  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!perm.granted) return false;
  const text = await buildBackup(password);
  const uri = await FileSystem.StorageAccessFramework.createFileAsync(
    perm.directoryUri,
    fileName().replace(/\.json$/, ''),
    'application/json'
  );
  await FileSystem.writeAsStringAsync(uri, text);
  return true;
}

// ───────────── restore ─────────────

export interface PickedBackup {
  envelope: Envelope;
  name: string;
}

/** Let the user pick a backup file and check it looks like one of ours. Null if cancelled. */
export async function pickBackupFile(): Promise<PickedBackup | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  let env: Envelope;
  try {
    env = JSON.parse(await FileSystem.readAsStringAsync(asset.uri));
  } catch {
    throw new BackupError('This file is not a backup from this app.');
  }
  if (env?.app !== APP_ID || typeof env.version !== 'number') throw new BackupError('This file is not a backup from this app.');
  if (env.version > FORMAT_VERSION) throw new BackupError('This backup was made by a newer version of the app. Update the app and try again.');
  if (env.encrypted ? !(env.ciphertext && env.iv && env.kdf?.salt) : !env.data) throw new BackupError('The backup file is damaged.');
  return { envelope: env, name: asset.name ?? 'backup.json' };
}

/** The stored values inside a backup (decrypting if needed). Throws WrongPasswordError. */
export async function openBackup(env: Envelope, password?: string): Promise<Record<string, string>> {
  let data: unknown;
  if (env.encrypted) {
    if (!password) throw new WrongPasswordError();
    const iters = env.kdf!.iterations;
    if (!Number.isInteger(iters) || iters < 1 || iters > MAX_ITERATIONS) throw new BackupError('The backup file is damaged.');
    try {
      const key = await deriveKey(password, fromBase64(env.kdf!.salt), iters);
      const plain = gcm(key, fromBase64(env.iv!)).decrypt(fromBase64(env.ciphertext!));
      data = JSON.parse(utf8Decode(plain));
    } catch {
      throw new WrongPasswordError();
    }
  } else {
    data = env.data;
  }
  if (!data || typeof data !== 'object') throw new BackupError('The backup file is damaged.');
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    // Only our own keys, never the phone-specific ones
    if (k.startsWith(KEY_PREFIX) && !DEVICE_ONLY.test(k) && typeof v === 'string') out[k] = v;
  }
  return out;
}

/**
 * Replace everything on this phone with the backup: all app data is cleared first, then the backup is
 * written. The app then reloads its data. Phone-specific settings (app lock, theme) are kept.
 */
export async function restoreData(data: Record<string, string>): Promise<BackupSummary> {
  if (!data[STORAGE_KEYS.TRANSACTIONS] && !data[STORAGE_KEYS.ACCOUNTS]) {
    throw new BackupError('This backup has no transactions or accounts in it.');
  }
  const existing = (await ownKeys()).filter(k => !DEVICE_ONLY.test(k));
  if (existing.length) await secureStorage.multiRemove(existing);
  await secureStorage.multiSet(Object.entries(data));
  DeviceEventEmitter.emit(RESTORE_DONE_EVENT);
  return summarize(data);
}
