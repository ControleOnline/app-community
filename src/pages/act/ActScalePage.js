import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Linking, ScrollView, Share, Text, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from '../../components/act/ActButton';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {formatNumber} from '../../components/act/actFormat';
import {hasScales, requestBluetooth, scaleRadio} from '../../act/health/native';
import {createScaleSession} from '../../act/health/scaleSession';
import {buildDiagnostic, saveScaleReading} from '../../act/health/scaleReading';

const MESSAGES = {
  idle: ACT_I18N.scaleIntro,
  searching: ACT_I18N.scaleSearching,
  connecting: ACT_I18N.scaleConnecting,
  weighing: ACT_I18N.scaleWeighing,
  confirm: ACT_I18N.scaleConfirm,
  bluetooth_off: ACT_I18N.scaleBluetoothOff,
  not_found: ACT_I18N.scaleSlow,
  permission: ACT_I18N.scalePermission,
  failed: ACT_I18N.scaleFailed,
  saved: ACT_I18N.scaleSaved,
  offline: ACT_I18N.scaleSavedOffline,
  refused: ACT_I18N.scaleRefused,
  save_failed: ACT_I18N.saveFailed,
};
const ACTIVE = ['searching', 'connecting', 'weighing'];

export default function ActScalePage() {
  const {colors, styles} = useActTheme();
  const [view, setView] = useState({phase: 'idle'});
  const [saving, setSaving] = useState(false);
  const session = useRef(null);
  const visible = useRef(false);

  const start = useCallback(async () => {
    if (!(await requestBluetooth())) {
      setView({phase: 'permission'});
      return;
    }
    if (!visible.current) return;
    session.current = session.current || createScaleSession({radio: scaleRadio, onChange: setView});
    await session.current.start();
  }, []);

  // Leaving the screen or the app ends the search, so it never competes with a printer.
  useFocusEffect(
    useCallback(() => {
      visible.current = true;
      return () => {
        visible.current = false;
        session.current?.stop();
      };
    }, []),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => next === 'background' && session.current?.stop());
    return () => subscription.remove();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const result = await saveScaleReading(view.scale, view.reading);
      setView({...view, phase: result.error ? 'offline' : result.refused.length ? 'refused' : 'saved'});
    } catch {
      setView({...view, phase: 'save_failed'});
    } finally {
      setSaving(false);
    }
  };

  const sendDiagnostic = () => {
    const {adverts, frames} = session.current?.evidence() || {adverts: [], frames: []};
    return Share.share({message: buildDiagnostic(adverts, frames)}).catch(() => {});
  };

  if (!hasScales) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.listTitle}>{tAct(ACT_I18N.phoneOnly)}</Text>
      </View>
    );
  }

  const {phase, liveKg, scale, slow} = view;
  const active = ACTIVE.includes(phase);
  const confirming = phase === 'confirm' || phase === 'save_failed';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <MaterialCommunityIcons name="scale-bathroom" size={32} color={colors.textInverse} />
        {liveKg ? (
          <Text style={styles.heroValue}>
            {formatNumber(liveKg, 2)} <Text style={styles.heroUnit}>kg</Text>
          </Text>
        ) : null}
        <Text style={styles.heroLabel}>{tAct(MESSAGES[phase])}</Text>
        {scale?.name || scale?.protocol?.brand ? (
          <Text style={styles.heroDetail}>{scale.name || scale.protocol.brand}</Text>
        ) : null}
      </View>

      {confirming ? <ActButton icon="check" label={tAct(ACT_I18N.scaleSave)} onPress={save} busy={saving} /> : null}
      {active ? null : (
        <ActButton
          icon="bluetooth"
          quiet={confirming}
          label={tAct(view.reading ? ACT_I18N.scaleAgain : ACT_I18N.scaleSearch)}
          onPress={start}
        />
      )}
      {phase === 'permission' ? (
        <ActButton quiet icon="cog-outline" label={tAct(ACT_I18N.openSettings)} onPress={() => Linking.openSettings()} />
      ) : null}

      {phase === 'not_found' || (slow && active && phase !== 'weighing') ? (
        <View style={[styles.card, styles.wide]}>
          {active ? <Text style={styles.listTitle}>{tAct(ACT_I18N.scaleSlow)}</Text> : null}
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.diagnosticHint)}</Text>
          <ActButton quiet icon="share-variant" label={tAct(ACT_I18N.diagnostic)} onPress={sendDiagnostic} />
        </View>
      ) : null}
    </ScrollView>
  );
}
