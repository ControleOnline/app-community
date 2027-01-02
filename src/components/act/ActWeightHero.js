import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {formatDateTime, formatNumber} from './actFormat';

export default function ActWeightHero({weight, goal, onConnect, onPress}) {
  const {colors, styles} = useActTheme();

  if (!weight) {
    return (
      <View style={styles.hero}>
        <Text style={styles.heroLabel}>{tAct(ACT_I18N.weight)}</Text>
        <Text style={[styles.heroValue, {fontSize: 26}]}>{tAct(ACT_I18N.noWeight)}</Text>
        <Text style={styles.heroDetail}>{tAct(ACT_I18N.noWeightDetail)}</Text>
        <TouchableOpacity style={[styles.button, {flexBasis: 'auto'}]} onPress={onConnect} accessibilityRole="button">
          <MaterialCommunityIcons name="scale-bathroom" size={20} color={colors.textInverse} />
          <Text style={styles.buttonText}>{tAct(ACT_I18N.connectScale)}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const {value, change, measuredAt, waiting} = weight;
  const distance = goal ? Math.abs(value - goal) : null;

  return (
    <TouchableOpacity style={styles.hero} onPress={onPress} accessibilityRole="button">
      <Text style={styles.heroLabel}>{tAct(ACT_I18N.weight)}</Text>
      <Text style={styles.heroValue}>
        {formatNumber(value, 1)} <Text style={styles.heroUnit}>kg</Text>
      </Text>
      {Number.isFinite(change) ? (
        <Text style={styles.heroDetail}>
          {`${change > 0 ? '+' : ''}${formatNumber(change, 1)} kg ${tAct(ACT_I18N.sinceLast)}`}
        </Text>
      ) : null}
      <Text style={styles.heroDetail}>
        {goal
          ? `${tAct(ACT_I18N.weightGoal)} ${formatNumber(goal, 1)} kg · ${distance < 0.1 ? tAct(ACT_I18N.goalReached) : `${formatNumber(distance, 1)} kg ${tAct(ACT_I18N.toGoal)}`}`
          : tAct(ACT_I18N.noGoal)}
      </Text>
      <Text style={styles.heroDetail}>{`${tAct(ACT_I18N.measuredAt)} ${formatDateTime(measuredAt)}`}</Text>
      {waiting ? <Text style={styles.heroDetail}>{tAct(ACT_I18N.waitingUpload)}</Text> : null}
      <Text style={[styles.heroDetail, {fontWeight: '700'}]}>{`${tAct(ACT_I18N.historyOpen)} ›`}</Text>
    </TouchableOpacity>
  );
}
