import React from 'react';
import {Text, View} from 'react-native';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {formatDateTime} from './actFormat';
import ActScaleStatus from './ActScaleStatus';
import {isSearching} from '../../act/health/scaleSync';

export default function ActDeviceActions({navigation, lastWatchSync, hasScale, lastWeighing, scale}) {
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
          label={tAct(lastWatchSync ? ACT_I18N.syncWatch : ACT_I18N.connectWatch)}
          onPress={() => navigation.navigate('ActWatchPage')}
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
      <Text style={styles.cardDetail}>{`${tAct(ACT_I18N.lastScale)}: ${when(lastWeighing)}`}</Text>
      <Text style={styles.cardDetail}>{`${tAct(ACT_I18N.lastSync)}: ${when(lastWatchSync)}`}</Text>
    </View>
  );
}
