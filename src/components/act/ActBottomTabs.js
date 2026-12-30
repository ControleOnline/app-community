import React, {useMemo} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useActTheme} from './actStyles';
import {ACT_TABS} from './actTabs';
import {tAct} from './i18n';

const makeStyles = c =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      backgroundColor: c.toolbarBackground || c.cardBackground,
      borderTopWidth: 1,
      borderTopColor: c.toolbarBorder || c.cardBorder,
      paddingTop: 6,
    },
    tab: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 4},
    pill: {paddingHorizontal: 14, paddingVertical: 3, borderRadius: 14},
    pillActive: {backgroundColor: c.badgeBackground},
    label: {fontSize: 11, fontWeight: '600', color: c.textMuted, textAlign: 'center'},
    labelActive: {color: c.primary},
  });

export default function ActBottomTabs({navigation, activeRoute}) {
  const {colors} = useActTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  return (
    <View accessibilityRole="tablist" style={[styles.bar, {paddingBottom: Math.max(insets.bottom, 6)}]}>
      {ACT_TABS.map(tab => {
        const active = tab.route === activeRoute;
        const label = tAct(tab.label);
        return (
          <Pressable
            key={tab.route}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{selected: active}}
            style={styles.tab}
            onPress={() => !active && navigation?.navigate?.(tab.route)}>
            <View style={[styles.pill, active && styles.pillActive]}>
              <MaterialCommunityIcons name={tab.icon} size={24} color={active ? colors.primary : colors.textMuted} />
            </View>
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={2}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
