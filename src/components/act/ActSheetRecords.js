import React, {useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from './ActButton';
import ActChips from './ActChips';
import {useActTheme} from './actStyles';
import {sectionText, subjectLabel} from './agendaTexts';
import {originLabel} from './chartTexts';
import {ACT_I18N, tAct} from './i18n';
import {chartMeasure, formatMeasure} from './measures';
import {sectionsOf, showDay} from '../../act/health/log/agenda';
import {CONDITIONS, CONDITION_LABELS, conditionsIn} from '../../act/health/log/conditions';

const PAGE = 15;
const NONE = 'no_condition';

function Measure({entry, type, choice, onChoose}) {
  const {colors, styles} = useActTheme();
  const kept = !choice.off?.[type];
  const written = conditionsIn(entry.notes)[type];
  const condition = choice.conditions && type in choice.conditions ? choice.conditions[type] : written;
  return (
    <View style={{gap: 6}}>
      <TouchableOpacity
        style={[styles.cardHeader, {minHeight: 44}]}
        onPress={() => onChoose(entry.externalId, {off: {[type]: kept}})}
        accessibilityRole="checkbox"
        accessibilityState={{checked: kept}}>
        <MaterialCommunityIcons name={kept ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={colors.primary} />
        <Text style={styles.listTitle}>{`${tAct(chartMeasure(type).label)}: ${formatMeasure(chartMeasure(type), entry.measures[type])}`}</Text>
      </TouchableOpacity>
      {kept && type in CONDITION_LABELS ? (
        <ActChips
          options={[...CONDITIONS, NONE].map(id => ({id, label: tAct(originLabel(id))}))}
          selected={condition || NONE}
          onSelect={id => onChoose(entry.externalId, {conditions: {[type]: id === NONE ? null : id}})}
        />
      ) : null}
    </View>
  );
}

/** Record by record before importing: which measures count and how each tape measure was taken. */
export default function ActSheetRecords({entries, choices, onChoose}) {
  const {colors, styles} = useActTheme();
  const [shown, setShown] = useState(0);
  return (
    <View style={{gap: 10}}>
      <ActButton quiet icon={shown ? 'chevron-up' : 'chevron-down'} label={tAct(shown ? ACT_I18N.sheetReviewHide : ACT_I18N.sheetReview)} onPress={() => setShown(shown ? 0 : PAGE)} />
      {shown ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.sheetReviewHint)}</Text> : null}
      {entries.slice(0, shown).map(entry => (
        <View key={entry.externalId} style={{borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 10, gap: 4}}>
          <Text style={styles.sectionTitle}>{showDay(entry.date)}</Text>
          {Object.keys(entry.measures || {}).map(type => (
            <Measure key={type} entry={entry} type={type} choice={choices[entry.externalId] || {}} onChoose={onChoose} />
          ))}
          {sectionsOf({...entry, measures: {}}).map(section => (
            <Text key={section.subject} style={styles.cardDetail}>{`${subjectLabel(section.subject)}: ${sectionText(section)}`}</Text>
          ))}
        </View>
      ))}
      {shown && shown < entries.length ? <ActButton quiet label={tAct(ACT_I18N.sheetMore)} onPress={() => setShown(shown + PAGE)} /> : null}
    </View>
  );
}
