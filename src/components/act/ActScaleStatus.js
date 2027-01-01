import React from 'react';
import {Linking, Text, TouchableOpacity, View} from 'react-native';
import {useActTheme} from './actStyles';
import ActButton from './ActButton';
import {ACT_I18N, tAct} from './i18n';
import {formatNumber} from './actFormat';
import {readingLines} from './measures';

export const SCALE_MESSAGES = {
  idle: ACT_I18N.scaleIntro,
  starting: ACT_I18N.scaleSearching,
  searching: ACT_I18N.scaleSearching,
  connecting: ACT_I18N.scaleConnecting,
  weighing: ACT_I18N.scaleWeighing,
  saving: ACT_I18N.scaleSaving,
  saved: ACT_I18N.scaleSaved,
  offline: ACT_I18N.scaleSavedOffline,
  refused: ACT_I18N.scaleRefused,
  save_failed: ACT_I18N.saveFailed,
  bluetooth_off: ACT_I18N.scaleBluetoothOff,
  not_found: ACT_I18N.scaleSlow,
  permission: ACT_I18N.scalePermission,
  failed: ACT_I18N.scaleFailed,
};
const DONE = ['saving', 'saved', 'offline', 'refused', 'save_failed'];

/** What the scale search is doing, in a card. */
export default function ActScaleStatus({view, onRetry, onHelp, onProfile}) {
  const {styles} = useActTheme();
  const {phase, liveKg, reading} = view;
  const done = DONE.includes(phase);
  const lines = done ? readingLines(reading) : [];

  return (
    <View style={[styles.card, styles.wide]}>
      {liveKg ? <Text style={styles.cardValue}>{`${formatNumber(liveKg, 2)} kg`}</Text> : null}
      <Text style={styles.listTitle}>{tAct(SCALE_MESSAGES[phase])}</Text>
      {lines.length ? <Text style={styles.cardDetail}>{lines.join(' · ')}</Text> : null}
      {done && reading && !reading.impedance && !reading.bodyFatPercent ? (
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.noImpedance)}</Text>
      ) : null}
      {done && onProfile && reading?.impedance && !reading.bodyFatPercent ? (
        <TouchableOpacity onPress={onProfile} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>{tAct(ACT_I18N.bodyProfileMissing)}</Text>
        </TouchableOpacity>
      ) : null}
      {phase === 'save_failed' ? <ActButton icon="refresh" label={tAct(ACT_I18N.scaleRetrySave)} onPress={onRetry} /> : null}
      {phase === 'permission' ? (
        <ActButton quiet icon="cog-outline" label={tAct(ACT_I18N.openSettings)} onPress={() => Linking.openSettings()} />
      ) : null}
      {onHelp && (phase === 'not_found' || view.slow) ? (
        <TouchableOpacity onPress={onHelp} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>{tAct(ACT_I18N.scaleHelp)}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
