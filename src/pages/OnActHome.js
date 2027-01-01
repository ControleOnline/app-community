import React from 'react';
import {RefreshControl, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {useStore} from '@store';
import {getAvatarDisplayName} from '@controleonline/ui-common/src/react/utils/userAvatar';
import {useHealthSummary} from '../act/health/useHealthSummary';
import {hasScales} from '../act/health/native';
import {isSearching} from '../act/health/scaleSync';
import {useScaleSync} from '../act/health/useScaleSync';
import {useWatchSync} from '../act/health/watches/useWatchSync';
import {useSharedFile} from '../act/health/import/useSharedFile';
import ActButton from '../components/act/ActButton';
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
  const scale = useScaleSync({onSaved: reload});
  useSharedFile(navigation);
  const watches = useWatchSync({onRead: reload});
  // The search runs right here; phones without the module get the screen that explains it.
  const syncScale = () => {
    if (!hasScales) return navigation.navigate('ActScalePage');
    return isSearching(scale.view.phase) ? scale.stop() : scale.start();
  };
  const openChart = type => navigation.navigate('ActHistoryPage', {type});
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

      <ActWeightHero
        weight={summary?.weight}
        goal={summary?.goals?.weight}
        onConnect={syncScale}
        onPress={() => openChart('weight')}
      />
      <ActButton quiet icon="chart-line" label={tAct(ACT_I18N.myCharts)} onPress={() => openChart('weight')} />
      <View style={styles.row}>
        <ActButton quiet icon="clipboard-text-outline" label={tAct(ACT_I18N.evaluationsTitle)} onPress={() => navigation.navigate('ActEvaluationsPage')} />
        <ActButton quiet icon="calendar-month" label={tAct(ACT_I18N.agendaTitle)} onPress={() => navigation.navigate('ActAgendaPage')} />
      </View>
      <ActDeviceActions
        navigation={navigation}
        lastWatchSync={summary?.lastWatchSync}
        hasScale={Boolean(summary?.lastScaleReading)}
        lastWeighing={summary?.weight?.measuredAt}
        watch={{...watches, onPress: () => (watches.registered ? watches.sync() : navigation.navigate('ActWatchPage'))}}
        scale={{view: scale.view, onPress: syncScale, retry: scale.retry}}
      />

      <View style={[styles.cardHeader, {justifyContent: 'space-between'}]}>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.goals)}</Text>
        <TouchableOpacity onPress={() => navigation.navigate('ActGoalsPage')} accessibilityRole="button" hitSlop={12}>
          <Text style={styles.link}>{tAct(ACT_I18N.setGoals)}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.row}>
        {homeCards(summary).map(({id, chart, feature, label, empty, ...card}) => (
          <ActMetricCard
            key={id}
            {...card}
            onPress={() => openChart(chart)}
            label={tAct(label)}
            empty={empty ? tAct(empty) : ''}
            locked={Boolean(feature) && !isFeatureEnabled(feature)}
          />
        ))}
      </View>
    </ScrollView>
  );
}
