import React from 'react';
import {Text, View} from 'react-native';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {formatNumber, progressOf} from './actFormat';

export default function ActWeightHero({weight}) {
  const {styles} = useActTheme();
  const delta = weight.current - weight.previous;
  const remaining = Math.max(0, weight.current - weight.goal);
  const start = Math.max(weight.previous, weight.current);
  const progress = progressOf(start - weight.current, start - weight.goal);

  return (
    <View style={styles.hero}>
      <Text style={styles.heroLabel}>{tAct(ACT_I18N.weight)}</Text>
      <Text style={styles.heroValue}>
        {formatNumber(weight.current, 1)} <Text style={styles.heroUnit}>{weight.unit}</Text>
      </Text>
      <Text style={styles.heroDetail}>
        {`${delta > 0 ? '+' : ''}${formatNumber(delta, 1)} ${weight.unit} ${tAct(ACT_I18N.sinceLast)}`}
      </Text>
      <View style={styles.heroTrack}>
        <View style={[styles.heroFill, {width: `${Math.round(progress * 100)}%`}]} />
      </View>
      <Text style={styles.heroDetail}>
        {`${tAct(ACT_I18N.weightGoal)} ${formatNumber(weight.goal, 1)} ${weight.unit} · ${formatNumber(remaining, 1)} ${weight.unit} ${tAct(ACT_I18N.toGoal)}`}
      </Text>
    </View>
  );
}
