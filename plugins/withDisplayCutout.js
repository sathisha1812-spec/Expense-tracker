/**
 * Expo config plugin: let the app draw into the camera cutout / status-bar area on
 * phones with punch-hole cameras (Galaxy S23 etc.). The JS layout then pads content by the
 * real safe-area insets, so nothing is hidden and there are no black bars.
 * "shortEdges" = use the cutout area in portrait (top) and landscape (sides).
 */
const { withAndroidStyles } = require('expo/config-plugins');

module.exports = function withDisplayCutout(config) {
  return withAndroidStyles(config, async cfg => {
    const next = cfg.modRequest.nextMod;
    let result = cfg;
    if (typeof next === 'function') result = await next(cfg);
    const styles = result.modResults.resources.style ?? [];
    const appTheme = styles.find(s => s.$?.name === 'AppTheme');
    if (appTheme) {
      appTheme.item = (appTheme.item ?? []).filter(i => i.$.name !== 'android:windowLayoutInDisplayCutoutMode');
      appTheme.item.push({ $: { name: 'android:windowLayoutInDisplayCutoutMode', 'tools:targetApi': '28' }, _: 'shortEdges' });
    }
    return result;
  });
};
