import React, {useCallback, useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {HEALTH_ACTIONS, runHealthAction} from './healthActions';
import {formatTime} from './actFormat';

export default function ActDeviceActions({lastWatchSync}) {
  const {colors, styles} = useActTheme();
  const [message, setMessage] = useState('');

  const run = useCallback(async action => {
    await runHealthAction(action);
    setMessage(tAct(ACT_I18N.actionPending));
  }, []);

  const button = (action, icon, label) => (
    <TouchableOpacity key={action} style={styles.button} onPress={() => run(action)} accessibilityRole="button">
      <MaterialCommunityIcons name={icon} size={20} color={colors.textInverse} />
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={{gap: 8}}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.devices)}</Text>
      <View style={styles.row}>
        {button(HEALTH_ACTIONS.scale, 'scale-bathroom', tAct(ACT_I18N.readScale))}
        {button(HEALTH_ACTIONS.watch, 'watch-variant', tAct(ACT_I18N.syncWatch))}
      </View>
      <Text style={styles.cardDetail}>
        {message || `${tAct(ACT_I18N.lastSync)}: ${formatTime(lastWatchSync)}`}
      </Text>
    </View>
  );
}
