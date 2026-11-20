import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import secureStorage from '../security/secureStorage';

const KEY = '@smart_expense_tracker:profile_name';
export const MAX_NAME_LENGTH = 24;

interface ProfileValue {
  /** User's display name ('' = not set yet) */
  name: string;
  /** False until the saved name has been read (avoid flashing the "add name" prompt) */
  loaded: boolean;
  setName: (name: string) => Promise<void>;
}

const ProfileContext = createContext<ProfileValue>({ name: '', loaded: false, setName: async () => {} });

/** Display name only — kept on this phone, separate from transaction data. */
export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [name, setNameState] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    secureStorage.getItem(KEY)
      .then(v => setNameState(v ?? ''))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const setName = useCallback(async (next: string) => {
    const clean = next.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
    setNameState(clean);
    try {
      if (clean) await secureStorage.setItem(KEY, clean);
      else await secureStorage.removeItem(KEY);
    } catch {}
  }, []);

  const value = useMemo(() => ({ name, loaded, setName }), [name, loaded, setName]);
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export const useProfile = () => useContext(ProfileContext);

/** "Sathish Kumar" → "Sathish" (for the greeting); initial for the avatar */
export const firstName = (name: string) => name.trim().split(' ')[0] || '';
export const initialOf = (name: string) => (name.trim()[0] || '').toUpperCase();
