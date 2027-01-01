import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, Text, TouchableOpacity} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from '../../components/act/ActButton';
import {useActTheme} from '../../components/act/actStyles';
import {formatDateTime} from '../../components/act/actFormat';
import {originLabel} from '../../components/act/chartTexts';
import {evaluationSummary} from '../../components/act/evaluationTexts';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {loadEvaluations} from '../../act/health/evaluations';

export default function ActEvaluationsPage({navigation}) {
  const {colors, styles} = useActTheme();
  const [state, setState] = useState({evaluations: null, failed: false});

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadEvaluations()
        .then(evaluations => active && setState({evaluations, failed: false}))
        .catch(() => active && setState(previous => ({...previous, failed: true})));
      return () => {
        active = false;
      };
    }, []),
  );

  const {evaluations, failed} = state;
  const empty = failed ? (
    <Text style={styles.listTitle}>{tAct(ACT_I18N.historyFailed)}</Text>
  ) : !evaluations ? (
    <ActivityIndicator color={colors.primary} />
  ) : (
    <>
      <Text style={styles.listTitle}>{tAct(ACT_I18N.evaluationsEmpty)}</Text>
      <ActButton icon="scale-bathroom" label={tAct(ACT_I18N.openScale)} onPress={() => navigation.navigate('ActScalePage')} />
      <ActButton quiet icon="history" label={tAct(ACT_I18N.importOpen)} onPress={() => navigation.navigate('ActImportPage')} />
    </>
  );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, {gap: 10}]}
      data={evaluations || []}
      keyExtractor={({key}) => key}
      ListHeaderComponent={<Text style={styles.cardDetail}>{tAct(ACT_I18N.evaluationsHint)}</Text>}
      ListEmptyComponent={empty}
      renderItem={({item}) => (
        <TouchableOpacity
          style={[styles.card, styles.wide, styles.cardHeader]}
          onPress={() => navigation.navigate('ActEvaluationPage', {key: item.key})}
          accessibilityRole="button">
          <Text style={{flex: 1}}>
            <Text style={styles.listTitle}>{`${formatDateTime(item.at)}\n`}</Text>
            <Text style={styles.cardDetail}>{`${evaluationSummary(item)}\n${tAct(originLabel(item.source))}`}</Text>
          </Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </TouchableOpacity>
      )}
    />
  );
}
