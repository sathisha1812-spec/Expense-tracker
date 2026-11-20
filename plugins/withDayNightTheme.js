/**
 * Expo config plugin: make the Android app theme follow the phone's dark mode
 * (native dialogs like Alert and the fingerprint prompt then match the app).
 *
 * Prebuild generates AppTheme with parent "Theme.AppCompat.Light.NoActionBar" and other
 * built-in plugins look AppTheme up by that exact parent, so we must not change it before
 * they run. This plugin registers a styles mod that first lets the rest of the chain run
 * (nextMod), then switches the parent to DayNight and merges any duplicate AppTheme.
 */
const { withAndroidStyles } = require('expo/config-plugins');

const DAY_NIGHT = 'Theme.AppCompat.DayNight.NoActionBar';

function fixStyles(styles) {
  const list = styles.resources.style ?? [];
  const appThemes = list.filter(s => s.$?.name === 'AppTheme');
  if (!appThemes.length) return styles;

  const [first, ...rest] = appThemes;
  // Merge items from duplicates into the first AppTheme (later values win)
  const items = new Map();
  for (const s of appThemes) for (const it of s.item ?? []) items.set(it.$.name, it);
  first.item = [...items.values()];
  first.$.parent = DAY_NIGHT;
  styles.resources.style = list.filter(s => !rest.includes(s));
  return styles;
}

module.exports = function withDayNightTheme(config) {
  return withAndroidStyles(config, async cfg => {
    // Run the other style mods first, then fix up the final result
    const next = cfg.modRequest.nextMod;
    let result = cfg;
    if (typeof next === 'function') result = await next(cfg);
    result.modResults = fixStyles(result.modResults);
    return result;
  });
};
