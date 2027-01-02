import React from 'react';
import {ScrollView, Share, Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActBodyProfile from '../../components/act/ActBodyProfile';
import ActButton from '../../components/act/ActButton';
import ActScaleStatus from '../../components/act/ActScaleStatus';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {hasScales} from '../../act/health/native';
import {buildDiagnostic} from '../../act/health/scaleReading';
import {isSearching} from '../../act/health/scaleSync';
import {useScaleSync} from '../../act/health/useScaleSync';

export default function ActScalePage() {
  const {colors, styles} = useActTheme();
  const {view, start, retry, evidence} = useScaleSync();

  const sendDiagnostic = () => {
    const {adverts, frames} = evidence();
    return Share.share({message: buildDiagnostic(adverts, frames)}).catch(() => {});
  };

  if (!hasScales) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.listTitle}>{tAct(ACT_I18N.phoneOnly)}</Text>
      </View>
    );
  }

  const {phase, slow, reading} = view;
  const active = isSearching(phase);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <MaterialCommunityIcons name="scale-bathroom" size={32} color={colors.textInverse} />
        <Text style={styles.heroLabel}>{tAct(ACT_I18N.scaleTitle)}</Text>
      </View>

      <ActScaleStatus view={view} onRetry={retry} />
      {active || phase === 'saving' ? null : (
        <ActButton icon="bluetooth" label={tAct(reading ? ACT_I18N.scaleAgain : ACT_I18N.scaleSearch)} onPress={start} />
      )}

      {phase === 'not_found' || (slow && active && phase !== 'weighing') ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.diagnosticHint)}</Text>
          <ActButton quiet icon="share-variant" label={tAct(ACT_I18N.diagnostic)} onPress={sendDiagnostic} />
        </View>
      ) : null}

      <ActBodyProfile />
    </ScrollView>
  );
}
