import React, {useCallback, useEffect, useState} from 'react';
import {AppState, ScrollView, Switch, Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from '../../components/act/ActButton';
import {useActTheme} from '../../components/act/actStyles';
import ActWatches from '../../components/act/ActWatches';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {formatDateTime} from '../../components/act/actFormat';
import {toSourceList} from '../../act/health/sources';
import {hasHealthConnect, hasWatches, healthConnect} from '../../act/health/native';
import {currentPersonId} from '../../act/health/healthApi';
import {isSharing, setSharing} from '../../act/health/healthShare';
import {readHourly, setHourly} from '../../act/health/hourlySync';
import {syncWatch} from '../../act/health/watchSync';

const RESULTS = {
  done: ACT_I18N.watchDone,
  empty: ACT_I18N.watchEmpty,
  offline: ACT_I18N.watchOffline,
  failed: ACT_I18N.watchFailed,
  permission: ACT_I18N.watchPermissionHint,
};

const SOURCE_ICONS = {watch: 'watch-variant', band: 'watch-variant', ring: 'ring', phone: 'cellphone', scale: 'scale-bathroom'};
const SOURCE_KINDS = {
  watch: ACT_I18N.kindWatch,
  band: ACT_I18N.kindBand,
  ring: ACT_I18N.kindRing,
  phone: ACT_I18N.kindPhone,
  scale: ACT_I18N.kindScale,
  other: ACT_I18N.kindOther,
};

export default function ActWatchPage() {
  const {colors, styles} = useActTheme();
  const [status, setStatus] = useState(null);
  const [hourly, setHourlyState] = useState(false);
  const [sharing, setSharingState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [sources, setSources] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const next = await healthConnect.status();
      setStatus(next);
      setHourlyState(await readHourly());
      setSharingState(await isSharing(currentPersonId()));
      if (next.sdk === 'available' && next.granted) setSources(toSourceList((await healthConnect.sources()).sources));
    } catch {
      setResult('failed');
    }
  }, []);

  useEffect(() => {
    if (!hasHealthConnect) return undefined;
    refresh();
    // The person may come back from the store or from the Health Connect settings.
    const subscription = AppState.addEventListener('change', next => next === 'active' && refresh());
    return () => subscription.remove();
  }, [refresh]);

  const sync = async () => {
    setBusy(true);
    setResult('');
    try {
      setResult((await syncWatch()).state);
      await refresh();
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  const allow = async () => {
    try {
      const next = await healthConnect.requestPermissions(false);
      setStatus(next);
      if (next.granted) await sync();
      else setResult('permission');
    } catch {
      setResult('failed');
    }
  };

  const toggleHourly = async wanted => {
    try {
      setHourlyState(await setHourly(wanted));
      setStatus(await healthConnect.status());
    } catch {
      setResult('failed');
    }
  };

  const toggleSharing = async wanted => {
    try {
      setSharingState(await setSharing(currentPersonId(), wanted));
      setStatus(await healthConnect.status());
    } catch {
      setResult('failed');
    }
  };

  if (!hasHealthConnect) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.listTitle}>{tAct(ACT_I18N.phoneOnly)}</Text>
      </View>
    );
  }

  const sdk = status?.sdk;
  const ready = sdk === 'available';
  const granted = ready && status.granted > 0;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <MaterialCommunityIcons name="watch-variant" size={32} color={colors.textInverse} />
        <Text style={styles.heroLabel}>{tAct(ACT_I18N.watchDirectIntro)}</Text>
      </View>

      {hasWatches ? <ActWatches /> : null}

      <View>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.fitTitle)}</Text>
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchIntro)}</Text>
      </View>

      {sdk === 'unsupported' ? <Text style={styles.listTitle}>{tAct(ACT_I18N.watchUnsupported)}</Text> : null}
      {sdk === 'install' ? (
        <>
          <Text style={styles.listTitle}>{tAct(ACT_I18N.watchInstallHint)}</Text>
          <ActButton icon="download" label={tAct(ACT_I18N.watchInstall)} onPress={() => healthConnect.openSettings()} />
        </>
      ) : null}
      {ready && !granted ? <ActButton icon="shield-check-outline" label={tAct(ACT_I18N.watchAllow)} onPress={allow} /> : null}
      {granted ? <ActButton icon="sync" label={tAct(ACT_I18N.fitSync)} onPress={sync} busy={busy} /> : null}

      {busy || RESULTS[result] ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.listTitle}>{tAct(busy ? ACT_I18N.watchSyncing : RESULTS[result])}</Text>
          {!busy && result === 'empty' ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchGuide)}</Text> : null}
        </View>
      ) : null}

      {granted && sources ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.sectionTitle}>{tAct(ACT_I18N.watchSources)}</Text>
          {sources.length === 0 ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchSourcesEmpty)}</Text> : null}
          {sources.map(source => (
            <View key={source.key} style={styles.listItem}>
              <MaterialCommunityIcons name={SOURCE_ICONS[source.kind] || 'application-outline'} size={20} color={colors.primary} />
              <View style={{flex: 1}}>
                <Text style={styles.listTitle}>{source.name}</Text>
                <Text style={styles.listMeta}>
                  {[tAct(SOURCE_KINDS[source.kind]), source.app, `${tAct(ACT_I18N.lastData)}: ${formatDateTime(source.lastAt)}`]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>
          ))}
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.watchSourcesHint)}</Text>
        </View>
      ) : null}

      {granted ? (
        <View style={[styles.card, styles.wide]}>
          <View style={[styles.cardHeader, {justifyContent: 'space-between'}]}>
            <Text style={[styles.listTitle, {flex: 1}]}>{tAct(ACT_I18N.watchHourly)}</Text>
            {status.backgroundSupported ? (
              <Switch
                value={hourly && status.backgroundGranted}
                onValueChange={toggleHourly}
                trackColor={{true: colors.primary}}
                accessibilityLabel={tAct(ACT_I18N.watchHourly)}
              />
            ) : null}
          </View>
          <Text style={styles.cardDetail}>
            {tAct(status.backgroundSupported ? ACT_I18N.watchHourlyHint : ACT_I18N.watchHourlyUnsupported)}
          </Text>
        </View>
      ) : null}
      {ready ? (
        <View style={[styles.card, styles.wide]}>
          <View style={[styles.cardHeader, {justifyContent: 'space-between'}]}>
            <Text style={[styles.listTitle, {flex: 1}]}>{tAct(ACT_I18N.shareTitle)}</Text>
            <Switch
              value={sharing && Boolean(status.writeGranted)}
              onValueChange={toggleSharing}
              trackColor={{true: colors.primary}}
              accessibilityLabel={tAct(ACT_I18N.shareTitle)}
            />
          </View>
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.shareHint)}</Text>
        </View>
      ) : null}
      {ready ? <ActButton quiet icon="cog-outline" label={tAct(ACT_I18N.healthSettings)} onPress={() => healthConnect.openSettings()} /> : null}
    </ScrollView>
  );
}
