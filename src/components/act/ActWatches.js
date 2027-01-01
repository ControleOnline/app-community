import React, {useState} from 'react';
import {Linking, Text, TouchableOpacity, View} from 'react-native';
import {useWatches} from '../../act/health/watches/useWatches';
import ActButton from './ActButton';
import ActWatchCard from './ActWatchCard';
import ActWatchFound from './ActWatchFound';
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
  const {styles} = useActTheme();
  const {watches, search, reading, problem, read, find, cancel, add, rename, remove} = useWatches();
  const [showOthers, setShowOthers] = useState(false);
  const searching = search.phase === 'searching';
  const registered = new Set((watches || []).map(({address}) => address));
  const recognized = search.found.filter(({address, likely}) => likely || registered.has(address));
  const others = search.found.filter(({address, likely}) => !likely && !registered.has(address));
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
            onPress={() => {
              setShowOthers(false);
              if (searching) cancel();
              else find();
            }}
          />
        )}
      </View>
      <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchReportNotice)}</Text>

      {showFound && !reading ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.listTitle}>
            {tAct(recognized.length ? ACT_I18N.watchChoose : searching ? ACT_I18N.watchSearching : ACT_I18N.watchNoneFound)}
          </Text>
          {recognized.map(device => (
            <ActWatchFound key={device.address} device={device} registered={registered.has(device.address)} onAdd={add} />
          ))}
          {others.length ? (
            <TouchableOpacity onPress={() => setShowOthers(!showOthers)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>{`${tAct(showOthers ? ACT_I18N.watchHideOthers : ACT_I18N.watchShowOthers)} (${others.length})`}</Text>
            </TouchableOpacity>
          ) : null}
          {showOthers && others.length ? (
            <>
              <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchOthersHint)}</Text>
              {others.map(device => (
                <ActWatchFound key={device.address} device={device} onAdd={add} />
              ))}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
