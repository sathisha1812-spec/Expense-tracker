/**
 * "Aurora" design system — dark + light palettes.
 * Every screen reads colors from `useTheme()`; never hard-code hex values in screens
 * (except per-category / per-account colors, which are data).
 */

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemeColors {
  /** App background */
  bg: string;
  /** Slightly different background: progress-bar tracks, segmented-control tracks, chart tracks */
  bg2: string;
  /** Cards, sheets, list containers */
  surface: string;
  /** Inputs, nested boxes inside cards, key/value tiles */
  surface2: string;
  /** Hairline borders & dividers */
  border: string;

  text: string;
  textMuted: string;
  textFaint: string;
  placeholder: string;

  /** Primary brand color (buttons, active chips, active tab) */
  accent: string;
  /** Secondary brand color (cyan) */
  accent2: string;
  /** Tinted background for accent icons / badges / active tab pill */
  accentSoft: string;
  /** Text/icon color drawn on top of accent or gradient */
  onAccent: string;
  /** Inline text links ("See all", "+ Add", "Edit") */
  link: string;

  debit: string;
  debitSoft: string;
  credit: string;
  creditSoft: string;
  warning: string;
  warningSoft: string;

  /** Text on the gradient hero */
  heroText: string;
  heroMuted: string;
  /** Translucent white boxes/pills placed on the gradient hero */
  heroGlass: string;

  /** Modal backdrop */
  overlay: string;
  /** Floating tab bar background */
  tabBar: string;
  /** Shadow color (iOS / web) */
  shadow: string;
}

export interface Theme {
  dark: boolean;
  colors: ThemeColors;
  gradients: {
    /** Main hero card / primary button gradient */
    hero: string[];
    /** Smaller accents (active tab icon, FAB) */
    accent: string[];
  };
  radius: { sm: number; md: number; lg: number; xl: number; xxl: number; pill: number };
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number };
}

const radius = { sm: 10, md: 14, lg: 18, xl: 22, xxl: 28, pill: 999 };
const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20 };

const gradients = {
  hero: ['#7C3AED', '#4F46E5', '#0EA5E9'],
  accent: ['#7C3AED', '#0EA5E9'],
};

export const darkTheme: Theme = {
  dark: true,
  colors: {
    bg: '#0A0E1A',
    bg2: '#0F1424',
    surface: '#141B2E',
    surface2: '#1B2340',
    border: 'rgba(255,255,255,0.07)',

    text: '#F1F4FF',
    textMuted: '#8A93AD',
    textFaint: '#5A6380',
    placeholder: '#5A6380',

    accent: '#8B5CF6',
    accent2: '#22D3EE',
    accentSoft: 'rgba(139,92,246,0.18)',
    onAccent: '#FFFFFF',
    link: '#22D3EE',

    debit: '#FB7185',
    debitSoft: 'rgba(251,113,133,0.14)',
    credit: '#34D399',
    creditSoft: 'rgba(52,211,153,0.14)',
    warning: '#FBBF24',
    warningSoft: 'rgba(251,191,36,0.14)',

    heroText: '#FFFFFF',
    heroMuted: 'rgba(255,255,255,0.72)',
    heroGlass: 'rgba(255,255,255,0.15)',

    overlay: 'rgba(3,6,14,0.72)',
    tabBar: '#141B2E',
    shadow: '#000000',
  },
  gradients,
  radius,
  spacing,
};

export const lightTheme: Theme = {
  dark: false,
  colors: {
    bg: '#F4F5FB',
    bg2: '#ECEEF7',
    surface: '#FFFFFF',
    surface2: '#F6F7FC',
    border: '#E6E8F2',

    text: '#12142B',
    textMuted: '#646A88',
    textFaint: '#A0A5C0',
    placeholder: '#A0A5C0',

    accent: '#7C3AED',
    accent2: '#0891B2',
    accentSoft: '#EFE9FE',
    onAccent: '#FFFFFF',
    link: '#7C3AED',

    debit: '#E11D48',
    debitSoft: '#FFE8EE',
    credit: '#059669',
    creditSoft: '#DDF7EC',
    warning: '#D97706',
    warningSoft: '#FEF3C7',

    heroText: '#FFFFFF',
    heroMuted: 'rgba(255,255,255,0.75)',
    heroGlass: 'rgba(255,255,255,0.16)',

    overlay: 'rgba(18,20,43,0.45)',
    tabBar: '#FFFFFF',
    shadow: '#1E1B4B',
  },
  gradients,
  radius,
  spacing,
};

/** Soft card shadow that looks right in both modes. Spread into a style. */
export const cardShadow = (t: Theme, elevation = 3) => ({
  shadowColor: t.colors.shadow,
  shadowOffset: { width: 0, height: elevation * 2 },
  shadowOpacity: t.dark ? 0.35 : 0.08,
  shadowRadius: elevation * 4,
  elevation: t.dark ? 0 : elevation,
});

/** Colored glow under gradient hero cards / primary buttons. */
export const glowShadow = (t: Theme) => ({
  shadowColor: '#7C3AED',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: t.dark ? 0.5 : 0.35,
  shadowRadius: 20,
  elevation: 8,
});
