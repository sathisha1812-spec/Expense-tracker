import { useCallback, useState } from 'react';

/** Open sections per screen, kept while the app runs (screens unmount when you open a sub-page) */
const memory = new Map<string, Record<string, boolean>>();

/**
 * Open / closed state of a screen's collapsible sections. Every section starts closed and opens
 * only when tapped. The choice survives visiting another page and coming back; a fresh app start
 * shows everything closed again.
 *
 *   const sections = useOpenSections('settings');
 *   sections.isOpen('budget'); sections.toggle('budget');
 */
export function useOpenSections(screen: string) {
  const [state, setState] = useState<Record<string, boolean>>(() => memory.get(screen) ?? {});

  const toggle = useCallback(
    (key: string) => {
      setState(prev => {
        const next = { ...prev, [key]: !prev[key] };
        memory.set(screen, next);
        return next;
      });
    },
    [screen]
  );

  const isOpen = useCallback((key: string) => !!state[key], [state]);

  return { isOpen, toggle };
}
