/**
 * Storage for the app's data. Same method names as AsyncStorage.
 *
 * Data is stored as PLAIN text again (at-rest encryption was removed: it made the app slow and
 * got in the way of the background SMS import).
 *
 * Phones that already ran the encrypted version have values stored as "enc1:" + base64(iv || ciphertext).
 * This file keeps just enough code to read those: on first use every such value is decrypted
 * once and written back as plain text, and any "enc1:" value met later is still readable.
 * After that, reads and writes go straight to AsyncStorage.
 *
 * Device-only settings (app lock, theme) were never encrypted and still use AsyncStorage directly.
 * Backups are a separate feature and stay password-encrypted (see utils/backup.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { gcm } from '@noble/ciphers/aes';
import { fromBase64, utf8Decode } from '../utils/bytes';

const PREFIX = 'enc1:';
const KEY_NAME = 'expense_tracker_data_key_v1';
/** Set once every old encrypted value has been turned back into plain text */
const DECRYPTED_FLAG = '@enc_removed_v1';
const OWN_PREFIX = '@smart_expense_tracker:';
const DEVICE_ONLY = /app_lock|theme_mode/;

let keyPromise: Promise<Uint8Array | null> | null = null;

/** The old encryption key, or null when this phone never had one. Never creates a key. */
function loadKey(): Promise<Uint8Array | null> {
  if (!keyPromise) {
    keyPromise = (async () => {
      const stored = await SecureStore.getItemAsync(KEY_NAME);
      return stored ? fromBase64(stored) : null;
    })().catch(e => {
      keyPromise = null; // allow a retry next call
      throw e;
    });
  }
  return keyPromise;
}

/** Plain text of an old "enc1:" value, or null when it can't be decrypted (key lost / corrupted). */
async function decryptLegacy(stored: string): Promise<string | null> {
  try {
    const key = await loadKey();
    if (!key) return null;
    const raw = fromBase64(stored.slice(PREFIX.length));
    return utf8Decode(gcm(key, raw.subarray(0, 12)).decrypt(raw.subarray(12)));
  } catch {
    return null;
  }
}

/** Plain values pass through; old encrypted values are decrypted. */
async function toPlain(stored: string | null): Promise<string | null> {
  if (stored === null) return null;
  return stored.startsWith(PREFIX) ? decryptLegacy(stored) : stored;
}

let initPromise: Promise<void> | null = null;

/** One-time: turn every old encrypted value back into plain text. Cheap (a single flag read) afterwards. */
function init(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      if ((await AsyncStorage.getItem(DECRYPTED_FLAG)) === 'true') return;
      const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(OWN_PREFIX) && !DEVICE_ONLY.test(k));
      const pairs = await AsyncStorage.multiGet(keys);
      const restored: [string, string][] = [];
      let undecryptable = 0;
      for (const [k, v] of pairs) {
        if (typeof v !== 'string' || !v.startsWith(PREFIX)) continue;
        const plain = await decryptLegacy(v);
        if (plain === null) undecryptable++; // leave it untouched rather than lose it
        else restored.push([k, plain]);
      }
      if (restored.length) await AsyncStorage.multiSet(restored);
      // Only mark done when nothing was left behind, so a later launch can try again
      if (undecryptable === 0) await AsyncStorage.setItem(DECRYPTED_FLAG, 'true');
    })().catch(e => {
      initPromise = null;
      throw e;
    });
  }
  return initPromise;
}

/** Never block the app on the one-time conversion failing: fall through to plain storage. */
const ready = () => init().catch(() => {});

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    await ready();
    return toPlain(await AsyncStorage.getItem(key));
  },
  async setItem(key: string, value: string): Promise<void> {
    await ready();
    await AsyncStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await ready();
    await AsyncStorage.removeItem(key);
  },
  async multiGet(keys: readonly string[]): Promise<[string, string | null][]> {
    await ready();
    const pairs = await AsyncStorage.multiGet(keys);
    return Promise.all(pairs.map(async ([k, v]) => [k, await toPlain(v)] as [string, string | null]));
  },
  async multiSet(pairs: [string, string][]): Promise<void> {
    await ready();
    await AsyncStorage.multiSet(pairs);
  },
  async multiRemove(keys: readonly string[]): Promise<void> {
    await ready();
    await AsyncStorage.multiRemove(keys);
  },
  async getAllKeys(): Promise<readonly string[]> {
    await ready();
    return AsyncStorage.getAllKeys();
  },
};

export default secureStorage;
