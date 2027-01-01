import {useMemo} from 'react';
import {StyleSheet} from 'react-native';
import {useStore} from '@store';

// Every color comes from the domain theme (On Act orange); no literal colors in this module.
export const makeActStyles = c =>
  StyleSheet.create({
    screen: {flex: 1, backgroundColor: c.appBackground || c.background},
    content: {padding: 16, gap: 16, paddingBottom: 32},
    sectionTitle: {color: c.textPrimary, fontSize: 17, fontWeight: '700'},
    wide: {flexBasis: 'auto', flexGrow: 0},
    row: {flexDirection: 'row', gap: 12, flexWrap: 'wrap'},
    card: {
      flexGrow: 1,
      flexBasis: 150,
      backgroundColor: c.cardBackground,
      borderColor: c.cardBorder,
      borderWidth: 1,
      borderRadius: 16,
      padding: 14,
      gap: 6,
      shadowColor: c.cardShadow,
      shadowOpacity: 0.12,
      shadowRadius: 8,
      elevation: 2,
    },
    cardHeader: {flexDirection: 'row', alignItems: 'center', gap: 8},
    iconBubble: {width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.badgeBackground},
    cardLabel: {color: c.textSecondary, fontSize: 13, fontWeight: '600', flex: 1},
    cardValue: {color: c.cardText || c.textPrimary, fontSize: 24, fontWeight: '800'},
    cardDetail: {color: c.textMuted, fontSize: 12},
    track: {height: 8, borderRadius: 4, backgroundColor: c.badgeBackground, overflow: 'hidden'},
    fill: {height: 8, borderRadius: 4, backgroundColor: c.primary},
    badge: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: c.secondary},
    badgeText: {color: c.textInverse, fontSize: 11, fontWeight: '700'},
    chip: {minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.badgeBackground},
    chipText: {color: c.textPrimary, fontSize: 14, fontWeight: '700'},
    lockBadge: {width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondary},
    hero: {backgroundColor: c.primary, borderRadius: 20, padding: 20, gap: 8},
    heroLabel: {color: c.textInverse, fontSize: 14, fontWeight: '600', opacity: 0.9},
    heroValue: {color: c.textInverse, fontSize: 44, fontWeight: '900'},
    heroUnit: {fontSize: 20, fontWeight: '700'},
    heroDetail: {color: c.textInverse, fontSize: 13, opacity: 0.9},
    button: {
      flexGrow: 1,
      flexBasis: 150,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 14,
      borderRadius: 14,
      backgroundColor: c.secondary,
    },
    buttonText: {color: c.textInverse, fontSize: 15, fontWeight: '700'},
    buttonQuiet: {backgroundColor: c.badgeBackground},
    link: {color: c.primary, fontSize: 14, fontWeight: '700'},
    input: {color: c.textPrimary, fontSize: 17, borderWidth: 1, borderColor: c.cardBorder, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10},
    listItem: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.cardBorder},
    listTitle: {color: c.textPrimary, fontSize: 15, fontWeight: '600'},
    listMeta: {color: c.textMuted, fontSize: 12},
  });

export function useActTheme() {
  const colors = useStore('theme')?.getters?.colors || {};
  const styles = useMemo(() => makeActStyles(colors), [colors]);
  return {colors, styles};
}
