import {Platform, StyleSheet} from 'react-native';
import {colors as webThemeColors} from '../styles/ThemeColors';

// Fallbacks only for the first frames before the tenant theme loads (ControleOnline defaults).
const FALLBACK = {
  primary: '#00BAB1',
  info: '#2E90FA',
  error: '#D92D20',
  success: '#12B76A',
  textPrimary: '#1F2933',
  textSecondary: '#52606D',
  cardBackground: '#FFFFFF',
  cardBorder: '#D0D5DD',
  screenBackground: '#F4F7FA',
  white: '#FFFFFF',
};

/**
 * Theme tokens only (prototype acceptance 5): notice = info, error = error (the theme has no
 * "danger"; it is the error token), success = success, text = textPrimary/textSecondary.
 * Web reads the CSS variables of the tenant theme; native reads the theme store.
 */
export const resolveUpdateColors = storeColors => {
  const pick = name =>
    (Platform.OS === 'web' ? webThemeColors?.[name] : null) || storeColors?.[name] || FALLBACK[name];
  return {
    primary: pick('primary'),
    onPrimary: storeColors?.onPrimary || FALLBACK.white,
    info: pick('info'),
    error: pick('error'),
    success: pick('success'),
    textPrimary: pick('textPrimary'),
    textSecondary: pick('textSecondary'),
    card: pick('cardBackground'),
    border: pick('cardBorder'),
    screen: pick('screenBackground'),
  };
};

/** Soft background of a token: color-mix for CSS variables, #RRGGBBAA for hex colors. */
export const tint = (color, percent = 12) => {
  const value = String(color || '');
  if (value.startsWith('var(')) return `color-mix(in srgb, ${value} ${percent}%, transparent)`;
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    const alpha = Math.round((percent / 100) * 255).toString(16).padStart(2, '0');
    return `${value}${alpha}`;
  }
  return value;
};

/** Opaque version of tint(): the token mixed over a solid base (never transparent, so text under it can't show through). */
export const solidTint = (color, base, percent = 10) => {
  const a = String(color || '');
  const b = String(base || '');
  const hex = /^#[0-9a-f]{6}$/i;
  if (hex.test(a) && hex.test(b)) {
    const mix = i => {
      const ca = parseInt(a.slice(1 + i * 2, 3 + i * 2), 16);
      const cb = parseInt(b.slice(1 + i * 2, 3 + i * 2), 16);
      return Math.round((ca * percent + cb * (100 - percent)) / 100).toString(16).padStart(2, '0');
    };
    return `#${mix(0)}${mix(1)}${mix(2)}`;
  }
  if (a.startsWith('var(') || b.startsWith('var(')) return `color-mix(in srgb, ${a} ${percent}%, ${b})`;
  return b || a;
};

export const createStyles = palette =>
  StyleSheet.create({
    root: {flex: 1},
    content: {flex: 1},
    // In the layout flow (not an overlay): it pushes the content down instead of covering it.
    bannerLayer: {alignItems: 'center', backgroundColor: palette.card, paddingBottom: 8},
    banner: {
      marginTop: 8,
      marginHorizontal: 12,
      width: '100%',
      maxWidth: 960,
      borderRadius: 12,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: palette.card,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 8,
      shadowOffset: {width: 0, height: 2},
      elevation: 3,
    },
    bannerRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},
    bannerIcon: {marginTop: 2},
    bannerTexts: {flex: 1},
    bannerTitle: {fontSize: 14, fontWeight: '700', color: palette.textPrimary},
    bannerMessage: {fontSize: 12, color: palette.textSecondary, marginTop: 2},
    bannerActions: {flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap'},
    progressTrack: {height: 4, borderRadius: 2, backgroundColor: tint(palette.info, 20), marginTop: 8, overflow: 'hidden'},
    progressFill: {height: 4, borderRadius: 2, backgroundColor: palette.info},
    primaryButton: {borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: palette.primary},
    primaryButtonText: {color: palette.onPrimary, fontWeight: '700', fontSize: 13},
    linkButton: {paddingHorizontal: 6, paddingVertical: 8},
    linkButtonText: {color: palette.primary, fontWeight: '600', fontSize: 13},
    helpButton: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.card,
    },
    helpButtonText: {color: palette.textSecondary, fontSize: 12, fontWeight: '700'},
    disabled: {opacity: 0.6},
    blockScreen: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: palette.screen},
    blockCard: {
      width: '100%',
      maxWidth: 420,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.card,
      padding: 24,
      alignItems: 'center',
    },
    blockHelp: {position: 'absolute', top: 12, right: 12},
    blockIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: tint(palette.primary, 14),
      marginBottom: 16,
    },
    blockTitle: {fontSize: 20, fontWeight: '700', color: palette.textPrimary, textAlign: 'center'},
    blockMessage: {fontSize: 14, color: palette.textSecondary, textAlign: 'center', marginTop: 8},
    versionsRow: {flexDirection: 'row', gap: 8, marginTop: 16, width: '100%'},
    versionBox: {flex: 1, borderRadius: 10, borderWidth: 1, borderColor: palette.border, padding: 10},
    versionBoxAvailable: {borderColor: palette.primary},
    versionLabel: {fontSize: 11, color: palette.textSecondary},
    versionValue: {fontSize: 16, fontWeight: '700', color: palette.textPrimary, marginTop: 2},
    blockPrimary: {marginTop: 16, width: '100%', alignItems: 'center', paddingVertical: 12},
    blockSupport: {marginTop: 8},
    sheetBackdrop: {flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.4)'},
    sheet: {
      width: '100%',
      maxWidth: 520,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      backgroundColor: palette.card,
      padding: 20,
    },
    sheetTitle: {fontSize: 16, fontWeight: '700', color: palette.textPrimary, marginBottom: 12},
    sheetStep: {flexDirection: 'row', gap: 8, marginBottom: 8},
    sheetStepNumber: {fontSize: 14, color: palette.textPrimary, minWidth: 18},
    sheetStepText: {flex: 1, fontSize: 14, color: palette.textPrimary},
    sheetClose: {
      alignSelf: 'flex-end',
      marginTop: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    sheetCloseText: {color: palette.textPrimary, fontWeight: '600'},
  });
