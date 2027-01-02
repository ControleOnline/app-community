import React from 'react';
import {Linking, Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useWatches} from '../../act/health/watches/useWatches';
import ActButton from './ActButton';
import ActWatchCard from './ActWatchCard';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';

const PROBLEMS = {
  permission: ACT_I18N.watchNoPermission,
  bluetooth_off: ACT_I18N.scaleBluetoothOff,
  failed: ACT_I18N.scaleFailed,
  remove: ACT_I18N.saveFailed,
};

/** Watches connected straight to the phone by Bluetooth, each one with its own card. */
export default function ActWatches() {
  const {colors, styles} = useActTheme();
  const {watches, search, reading, problem, read, find, cancel, add, rename, remove} = useWatches();
  const searching = search.phase === 'searching';
  const registered = new Set((watches || []).map(({address}) => address));
  const found = search.found.filter(({address}) => !registered.has(address));
  const warning = problem || (PROBLEMS[search.phase] ? search.phase : '');
  const showFound = searching || search.phase === 'done';

  return (
    <View style={{gap: 12}}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.myWatches)}</Text>
      {watches?.length === 0 ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.noWatches)}</Text> : null}
      {watches?.map(watch => (
        <ActWatchCard key={watch.address} watch={watch} onRename={rename} onRemove={remove} />
      ))}
      {warning ? <Text style={styles.listTitle}>{tAct(PROBLEMS[warning])}</Text> : null}
      {warning === 'permission' ? (
        <ActButton quiet icon="cog-outline" label={tAct(ACT_I18N.openSettings)} onPress={() => Linking.openSettings()} />
      ) : null}

      <View style={styles.row}>
        {watches?.length ? (
          <ActButton icon="bluetooth-connect" label={tAct(reading ? ACT_I18N.watchesConnecting : ACT_I18N.watchesConnect)} onPress={read} busy={reading} />
        ) : null}
        {reading ? null : (
          <ActButton
            quiet={Boolean(watches?.length)}
            icon={searching ? 'close' : 'magnify'}
            label={tAct(searching ? ACT_I18N.watchSearchStop : ACT_I18N.watchSearch)}
            onPress={searching ? cancel : find}
          />
        )}
      </View>
      <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchReportNotice)}</Text>

      {showFound && !reading ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.listTitle}>{tAct(searching ? ACT_I18N.watchSearching : found.length ? ACT_I18N.watchChoose : ACT_I18N.watchNoneFound)}</Text>
          {found.map(device => (
            <TouchableOpacity key={device.address} style={styles.listItem} onPress={() => add(device)} accessibilityRole="button">
              <MaterialCommunityIcons name={device.likely ? 'watch-variant' : 'bluetooth'} size={20} color={device.likely ? colors.primary : colors.textMuted} />
              <View style={{flex: 1}}>
                <Text style={styles.listTitle}>{device.name}</Text>
                <Text style={styles.listMeta}>
                  {[
                    `…${device.address.slice(-5)}`,
                    tAct(device.likely ? ACT_I18N.watchLikely : ACT_I18N.watchUnlikely),
                    device.connected ? tAct(ACT_I18N.watchAlreadyConnected) : '',
                  ].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <MaterialCommunityIcons name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
}
