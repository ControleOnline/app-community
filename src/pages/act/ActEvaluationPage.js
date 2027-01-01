import React, {useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, View} from 'react-native';
import {useStore} from '@store';
import {getAvatarDisplayName} from '@controleonline/ui-common/src/react/utils/userAvatar';
import ActButton from '../../components/act/ActButton';
import {useActTheme} from '../../components/act/actStyles';
import {formatDay} from '../../components/act/actFormat';
import {originLabel} from '../../components/act/chartTexts';
import {evaluationMoment, evaluationNotes, evaluationReport, lineTexts, sectionLabel} from '../../components/act/evaluationTexts';
import {ACT_I18N, tAct, tActWith} from '../../components/act/i18n';
import {buildPdf, sharePdf} from '../../act/health/evaluationPdf';
import {describeEvaluation, loadEvaluations} from '../../act/health/evaluations';

export default function ActEvaluationPage({route}) {
  const {colors, styles} = useActTheme();
  const {user} = useStore('auth')?.getters || {};
  const key = route?.params?.key;
  const [evaluations, setEvaluations] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadEvaluations().then(setEvaluations).catch(() => setMessage(tAct(ACT_I18N.historyFailed)));
  }, []);

  const evaluation = useMemo(() => (evaluations ? describeEvaluation(evaluations, key) : null), [evaluations, key]);

  const share = async () => {
    setBusy(true);
    setMessage('');
    try {
      const report = evaluationReport(evaluation, user ? getAvatarDisplayName(user) : '');
      await sharePdf(await buildPdf(report, colors.primary), `avaliacao-${formatDay(evaluation.at).split('/').reverse().join('-')}.pdf`);
    } catch {
      setMessage(tAct(ACT_I18N.evaluationPdfFailed));
    }
    setBusy(false);
  };

  if (!evaluation) {
    return (
      <View style={[styles.screen, styles.content]}>
        {message || evaluations ? <Text style={styles.listTitle}>{message || tAct(ACT_I18N.evaluationGone)}</Text> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.heroLabel}>{tAct(ACT_I18N.evaluationTitle)}</Text>
        <Text style={[styles.heroValue, {fontSize: 24}]}>{evaluationMoment(evaluation)}</Text>
        <Text style={styles.heroDetail}>{`${tAct(ACT_I18N.evaluationOrigin)}: ${tAct(originLabel(evaluation.source))}`}</Text>
      </View>
      {evaluation.sections.map(({id, lines}) => (
        <View key={id} style={[styles.card, styles.wide]}>
          <Text style={styles.sectionTitle}>{sectionLabel(id)}</Text>
          {lines.map(line => {
            const texts = lineTexts(line);
            return (
              <View key={line.type} style={styles.listItem}>
                <View style={{flex: 1}}>
                  <Text style={styles.listTitle}>{texts.label}</Text>
                  <Text style={styles.listMeta}>
                    {texts.previous
                      ? tActWith(ACT_I18N.evaluationPrevious, {value: texts.previous, date: texts.previousDay, change: texts.change})
                      : tAct(ACT_I18N.evaluationFirst)}
                  </Text>
                </View>
                <Text style={styles.sectionTitle}>{texts.value}</Text>
              </View>
            );
          })}
        </View>
      ))}
      {evaluationNotes(evaluation).map(note => <Text key={note} style={styles.cardDetail}>{note}</Text>)}
      {message ? <Text style={styles.listTitle}>{message}</Text> : null}
      <ActButton icon="file-pdf-box" label={tAct(ACT_I18N.evaluationShare)} onPress={share} busy={busy} />
    </ScrollView>
  );
}
