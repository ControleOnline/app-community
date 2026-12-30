import React from 'react';
import {Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';

export default function ActMetricCard({icon, label, value, detail, progress, locked = false}) {
  const {colors, styles} = useActTheme();

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name={icon} size={18} color={colors.primary} />
        </View>
        <Text style={styles.cardLabel} numberOfLines={1}>{label}</Text>
        {locked ? (
          <View style={styles.badge}>
            <MaterialCommunityIcons name="lock" size={11} color={colors.textInverse} />
            <Text style={styles.badgeText}>{tAct(ACT_I18N.premium)}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.cardValue}>{locked ? '—' : value}</Text>
      <Text style={styles.cardDetail}>{locked ? tAct(ACT_I18N.premiumHint) : detail}</Text>
      {!locked && typeof progress === 'number' ? (
        <View style={styles.track}>
          <View style={[styles.fill, {width: `${Math.round(progress * 100)}%`}]} />
        </View>
      ) : null}
    </View>
  );
}
