/*
 * Colors of the widget configuration page (app-community#2253), taken only from the company theme
 * (`useStore('theme').getters.colors`), so the page follows the tenant theme and dark mode like the rest
 * of the app. Each role lists the semantic theme keys in order of preference; there is no fixed color.
 * On web the values are `var(--co-theme-*)`, so nothing here mixes or changes opacity of a color.
 * CommonJS so node:test can check it without a bundler.
 */
const ROLES = {
  page: ['pageBackground', 'background'],
  card: ['cardBackground', 'cardBg', 'surface'],
  text: ['textPrimary', 'text'],
  muted: ['textSecondary', 'textMuted', 'muted'],
  border: ['cardBorder', 'containerBorder', 'inputBorder'],
  control: ['inputBorder', 'cardBorder'],
  accent: ['primary', 'buttonBackground'],
  // Text over an accent fill (selected chip, badge, primary button): the card color, like ui-ppc,
  // because some tenants set buttonText to the accent itself (teal on teal, app-community#2253).
  onAccent: ['cardBackground', 'cardBg', 'surface'],
  selected: ['selectOptionSelectedBackground', 'navigationActiveBackground', 'cardBackground'],
  danger: ['error', 'negative', 'danger'],
};

const pick = (colors, keys) => {
  for (const key of keys) {
    const value = colors?.[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return undefined;
};

const widgetPalette = colors => {
  const palette = {};
  for (const [role, keys] of Object.entries(ROLES)) palette[role] = pick(colors, keys);
  return palette;
};

/** Hex accent handed to the native widget (Android needs #RRGGBB; web CSS vars are left out). */
const nativeAccent = colors => {
  const value = pick(colors, ROLES.accent);
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '';
};

module.exports = {ROLES, widgetPalette, nativeAccent};
