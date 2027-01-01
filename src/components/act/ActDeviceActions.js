import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {homeWatchText} from './watchTexts';
import {formatDateTime} from './actFormat';
import ActScaleStatus from './ActScaleStatus';
import {isSearching} from '../../act/health/scaleSync';

export default function ActDeviceActions({navigation, lastWatchSync, hasScale, lastWeighing, scale, watch}) {
  const {styles} = useActTheme();
  const when = iso => (iso ? formatDateTime(iso) : tAct(ACT_I18N.never));

  return (
    <View style={{gap: 8}}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.devices)}</Text>
      <View style={styles.row}>
        <ActButton
          icon="scale-bathroom"
          busy={scale.view.phase === 'saving'}
          label={tAct(isSearching(scale.view.phase) ? ACT_I18N.scaleCancel : hasScale ? ACT_I18N.readScale : ACT_I18N.connectScale)}
          onPress={scale.onPress}
        />
        <ActButton
          icon="watch-variant"
          busy={watch.phase === 'reading'}
          label={tAct(watch.registered ? ACT_I18N.syncWatch : ACT_I18N.connectWatch)}
          onPress={watch.onPress}
        />
      </View>
      {scale.view.phase === 'idle' ? null : (
        <ActScaleStatus
          view={scale.view}
          onRetry={scale.retry}
          onHelp={() => navigation.navigate('ActScalePage')}
          onProfile={() => navigation.navigate('ActScalePage')}
        />
      )}
      {homeWatchText(watch) ? <Text style={styles.listTitle}>{homeWatchText(watch)}</Text> : null}
      {watch.registered ? (
        <TouchableOpacity onPress={() => navigation.navigate('ActWatchPage')} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>{tAct(ACT_I18N.seeWatches)}</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={styles.cardDetail}>{`${tAct(ACT_I18N.lastScale)}: ${when(lastWeighing)}`}</Text>
      <Text style={styles.cardDetail}>{`${tAct(ACT_I18N.lastSync)}: ${when(lastWatchSync)}`}</Text>
    </View>
  );
}
