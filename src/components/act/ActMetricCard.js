import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';

export default function ActMetricCard({icon, label, value, detail, extra, progress, empty = '', locked = false, onPress}) {
  const {colors, styles} = useActTheme();

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} disabled={locked || !onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name={icon} size={18} color={colors.primary} />
        </View>
        <Text style={styles.cardLabel} numberOfLines={1}>{label}</Text>
        {locked ? (
          <View style={styles.lockBadge} accessibilityLabel={tAct(ACT_I18N.premium)}>
            <MaterialCommunityIcons name="lock" size={12} color={colors.textInverse} />
          </View>
        ) : null}
      </View>
      <Text style={styles.cardValue}>{locked || empty ? '—' : value}</Text>
      <Text style={styles.cardDetail}>{locked ? tAct(ACT_I18N.premiumHint) : empty || detail}</Text>
      {!locked && !empty && extra ? <Text style={styles.cardDetail}>{extra}</Text> : null}
      {!locked && !empty && typeof progress === 'number' ? (
        <View style={styles.track}>
          <View style={[styles.fill, {width: `${Math.round(progress * 100)}%`}]} />
        </View>
      ) : null}
    </TouchableOpacity>
  );
}
