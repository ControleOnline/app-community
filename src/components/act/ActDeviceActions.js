import React from 'react';
import {Text, View} from 'react-native';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {formatDateTime} from './actFormat';

export default function ActDeviceActions({navigation, lastWatchSync, lastScaleReading}) {
  const {styles} = useActTheme();
  const when = iso => (iso ? formatDateTime(iso) : tAct(ACT_I18N.never));

  return (
    <View style={{gap: 8}}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.devices)}</Text>
      <View style={styles.row}>
        <ActButton
          icon="scale-bathroom"
          label={tAct(lastScaleReading ? ACT_I18N.readScale : ACT_I18N.connectScale)}
          onPress={() => navigation.navigate('ActScalePage')}
        />
        <ActButton
          icon="watch-variant"
          label={tAct(lastWatchSync ? ACT_I18N.syncWatch : ACT_I18N.connectWatch)}
          onPress={() => navigation.navigate('ActWatchPage')}
        />
      </View>
      <Text style={styles.cardDetail}>{`${tAct(ACT_I18N.lastScale)}: ${when(lastScaleReading)}`}</Text>
      <Text style={styles.cardDetail}>{`${tAct(ACT_I18N.lastSync)}: ${when(lastWatchSync)}`}</Text>
    </View>
  );
}
