import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';

/** One device of the search, with the button that registers it. */
export default function ActWatchFound({device, registered = false, onAdd}) {
  const {colors, styles} = useActTheme();
  const details = [`…${device.address.slice(-5)}`, device.connected ? tAct(ACT_I18N.watchAlreadyConnected) : ''].filter(Boolean);
  return (
    <View style={styles.listItem}>
      <MaterialCommunityIcons name={device.likely ? 'watch-variant' : 'bluetooth'} size={20} color={device.likely ? colors.primary : colors.textMuted} />
      <View style={{flex: 1}}>
        <Text style={styles.listTitle}>{device.name}</Text>
        <Text style={styles.listMeta}>{details.join(' · ')}</Text>
      </View>
      {registered ? (
        <Text style={styles.listMeta}>{tAct(ACT_I18N.watchRegistered)}</Text>
      ) : (
        <TouchableOpacity onPress={() => onAdd(device)} accessibilityRole="button" accessibilityLabel={`${tAct(ACT_I18N.watchAdd)} ${device.name}`} hitSlop={10}>
          <Text style={styles.link}>{tAct(ACT_I18N.watchAdd)}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
