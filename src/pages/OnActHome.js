import React from 'react';
import {RefreshControl, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {useStore} from '@store';
import {getAvatarDisplayName} from '@controleonline/ui-common/src/react/utils/userAvatar';
import {useHealthSummary} from '../act/health/useHealthSummary';
import ActWeightHero from '../components/act/ActWeightHero';
import ActMetricCard from '../components/act/ActMetricCard';
import ActDeviceActions from '../components/act/ActDeviceActions';
import {useActTheme} from '../components/act/actStyles';
import {ACT_I18N, tAct} from '../components/act/i18n';
import {homeCards} from '../components/act/homeCards';
import {isFeatureEnabled} from '../components/act/entitlements';

export default function OnActHome({navigation}) {
  const {colors, styles} = useActTheme();
  const {user} = useStore('auth')?.getters || {};
  const {summary, loading, failed, reload} = useHealthSummary();
  const firstName = (user ? getAvatarDisplayName(user) : '').split(' ')[0];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[colors.primary]} tintColor={colors.primary} />}>
      <View>
        <Text style={styles.sectionTitle}>{[tAct(ACT_I18N.greeting), firstName].filter(Boolean).join(', ')}</Text>
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.subtitle)}</Text>
      </View>
      {failed ? (
        <Text style={styles.cardDetail}>{tAct(summary ? ACT_I18N.summaryFailed : ACT_I18N.summaryFailedEmpty)}</Text>
      ) : null}

      <ActWeightHero weight={summary?.weight} goal={summary?.goals?.weight} onConnect={() => navigation.navigate('ActScalePage')} />
      <ActDeviceActions
        navigation={navigation}
        lastWatchSync={summary?.lastWatchSync}
        hasScale={Boolean(summary?.lastScaleReading)}
        lastWeighing={summary?.weight?.measuredAt}
      />

      <View style={[styles.cardHeader, {justifyContent: 'space-between'}]}>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.goals)}</Text>
        <TouchableOpacity onPress={() => navigation.navigate('ActGoalsPage')} accessibilityRole="button" hitSlop={12}>
          <Text style={styles.link}>{tAct(ACT_I18N.setGoals)}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.row}>
        {homeCards(summary).map(({id, feature, label, empty, ...card}) => (
          <ActMetricCard
            key={id}
            {...card}
            label={tAct(label)}
            empty={empty ? tAct(empty) : ''}
            locked={Boolean(feature) && !isFeatureEnabled(feature)}
          />
        ))}
      </View>
    </ScrollView>
  );
}
