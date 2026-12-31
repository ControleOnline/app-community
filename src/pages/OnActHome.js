import React from 'react';
import {ScrollView, Text, View} from 'react-native';
import {useStore} from '@store';
import {getAvatarDisplayName} from '@controleonline/ui-common/src/react/utils/userAvatar';
import ActWeightHero from '../components/act/ActWeightHero';
import ActMetricCard from '../components/act/ActMetricCard';
import ActDeviceActions from '../components/act/ActDeviceActions';
import ActAppointments from '../components/act/ActAppointments';
import {useActTheme} from '../components/act/actStyles';
import {ACT_I18N, tAct} from '../components/act/i18n';
import {formatNumber, formatSleep, progressOf} from '../components/act/actFormat';
import {isFeatureEnabled} from '../components/act/entitlements';
import {mockHealthData} from '../components/act/mockHealthData';

export default function OnActHome() {
  const {styles} = useActTheme();
  const {user} = useStore('auth')?.getters || {};
  const data = mockHealthData;
  const firstName = (user ? getAvatarDisplayName(user) : '').split(' ')[0];
  const goalDetail = goal => `${tAct(ACT_I18N.of)} ${formatNumber(goal)}`;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.sectionTitle}>{[tAct(ACT_I18N.greeting), firstName].filter(Boolean).join(', ')}</Text>
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.subtitle)}</Text>
      </View>

      <ActWeightHero weight={data.weight} />

      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.goals)}</Text>
      <View style={styles.row}>
        <ActMetricCard
          icon="shoe-print"
          label={tAct(ACT_I18N.steps)}
          value={formatNumber(data.steps.value)}
          detail={goalDetail(data.steps.goal)}
          progress={progressOf(data.steps.value, data.steps.goal)}
        />
        <ActMetricCard
          icon="fire"
          label={tAct(ACT_I18N.calories)}
          value={formatNumber(data.calories.value)}
          detail={`${goalDetail(data.calories.goal)} · ${formatNumber(data.calories.active)} ${tAct(ACT_I18N.activeCalories)}`}
          progress={progressOf(data.calories.value, data.calories.goal)}
        />
        <ActMetricCard
          icon="sleep"
          label={tAct(ACT_I18N.sleep)}
          value={formatSleep(data.sleepMinutes)}
          locked={!isFeatureEnabled('sleepInsights')}
        />
        <ActMetricCard
          icon="heart-pulse"
          label={tAct(ACT_I18N.heartRate)}
          value={`${formatNumber(data.restingHeartRate)} ${tAct(ACT_I18N.bpm)}`}
        />
        <ActMetricCard
          icon="human"
          label={tAct(ACT_I18N.bodyComposition)}
          value={`${formatNumber(data.bodyFat, 1)}%`}
          detail={tAct(ACT_I18N.bodyFat)}
          locked={!isFeatureEnabled('bodyComposition')}
        />
      </View>

      <ActDeviceActions lastWatchSync={data.lastWatchSync} />
      <ActAppointments appointments={data.appointments} />
    </ScrollView>
  );
}
