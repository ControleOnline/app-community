import React, {useCallback, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from '../../components/act/ActButton';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {formatDateTime} from '../../components/act/actFormat';
import {currentPersonId, fetchDevices, removeDevice} from '../../act/health/healthApi';
import {isImport} from '../../act/health/import/imports';
import {scheduleHourly, setHourly} from '../../act/health/hourlySync';
import {hasHealthConnect} from '../../act/health/native';
import {removeWatch} from '../../act/health/watches/registry';

const ICONS = {scale: 'scale-bathroom', watch: 'watch-variant', band: 'watch-variant', phone: 'cellphone'};

export default function ActDevicesPage({navigation}) {
  const {colors, styles} = useActTheme();
  const [devices, setDevices] = useState(null);
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(null);

  const load = useCallback(async () => {
    try {
      // Imports have their own list, where they can be undone; removing them here would leave their data behind.
      setDevices((await fetchDevices()).filter(device => !isImport(device)));
      setMessage('');
    } catch {
      setMessage(tAct(ACT_I18N.devicesFailed));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const remove = async device => {
    if (asking !== device.id) {
      setAsking(device.id);
      return;
    }
    setAsking(null);
    try {
      // Otherwise the next hourly sync would connect the watch again.
      if (device.provider === 'health_connect' && hasHealthConnect) await setHourly(false);
      await removeDevice(device.id);
      if (device.provider === 'ble' && device.kind === 'watch') {
        await removeWatch(currentPersonId(), device.identifier);
        await scheduleHourly().catch(() => {});
      }
      await load();
    } catch {
      setMessage(tAct(ACT_I18N.saveFailed));
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.row}>
        <ActButton icon="scale-bathroom" label={tAct(ACT_I18N.connectScale)} onPress={() => navigation.navigate('ActScalePage')} />
        <ActButton icon="watch-variant" label={tAct(ACT_I18N.connectWatch)} onPress={() => navigation.navigate('ActWatchPage')} />
      </View>
      <ActButton quiet icon="history" label={tAct(ACT_I18N.importOpen)} onPress={() => navigation.navigate('ActImportPage')} />
      {message ? <Text style={styles.listTitle}>{message}</Text> : null}
      {!devices && !message ? <ActivityIndicator color={colors.primary} /> : null}
      {devices?.length === 0 ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.noDevices)}</Text> : null}
      {devices?.map(device => (
        <View key={device.id} style={[styles.card, styles.wide]}>
          <View style={styles.cardHeader}>
            <View style={styles.iconBubble}>
              <MaterialCommunityIcons name={ICONS[device.kind] || 'bluetooth'} size={18} color={colors.primary} />
            </View>
            <View style={{flex: 1}}>
              <Text style={styles.listTitle}>{device.name || device.brand || tAct(ACT_I18N.devices)}</Text>
              <Text style={styles.listMeta}>
                {`${tAct(ACT_I18N.lastReading)}: ${device.lastSyncAt ? formatDateTime(device.lastSyncAt) : tAct(ACT_I18N.never)}`}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => remove(device)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>{tAct(asking === device.id ? ACT_I18N.confirmRemove : ACT_I18N.remove)}</Text>
          </TouchableOpacity>
        </View>
      ))}
      {devices?.length ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.removeHint)}</Text> : null}
    </ScrollView>
  );
}
