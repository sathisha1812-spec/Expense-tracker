import { Text, TextInput } from 'react-native';

/**
 * Phones with a large system "Font size" / "Display size" scale every text in the app. Past a
 * point labels no longer fit their tiles and buttons and spill outside the padding. Text still
 * follows the phone setting, but only up to this much bigger than the design size.
 */
export const MAX_FONT_SCALE = 1.2;

type WithDefaults = { defaultProps?: Record<string, unknown> };

for (const Component of [Text, TextInput] as unknown as WithDefaults[]) {
  Component.defaultProps = { ...(Component.defaultProps ?? {}), maxFontSizeMultiplier: MAX_FONT_SCALE };
}
