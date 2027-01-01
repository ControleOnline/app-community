import React, {useState} from 'react';
import {Text, TextInput, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from './ActButton';
import ActSheetRecords from './ActSheetRecords';
import {useActTheme} from './actStyles';
import {planLabel} from './agendaTexts';
import {ACT_I18N, tAct, tActWith} from './i18n';
import {rejectedTexts} from './importTexts';
import {parseDay, showDay} from '../../act/health/log/agenda';

const diaryTexts = ({fresh, known, rejected}) => {
  const days = fresh.map(({date}) => date).sort();
  return [
    tActWith(ACT_I18N.sheetCount, {count: fresh.length}),
    days.length && tActWith(ACT_I18N.sheetRange, {from: showDay(days[0]), to: showDay(days[days.length - 1])}),
    known && tActWith(ACT_I18N.sheetKnown, {count: known}),
    rejected.length && tActWith(ACT_I18N.importRejected, {count: rejected.length}),
    ...rejectedTexts(rejected),
  ].filter(Boolean);
};

const planTexts = ({items, left, type}, planIds, since) => [
  planLabel(type),
  tActWith(ACT_I18N.sheetItems, {count: items.length}),
  ...(left ? [tActWith(ACT_I18N.sheetLeft, {count: left})] : []),
  ...(since && planIds.has(`sheet:${type}:${since}`) ? [tAct(ACT_I18N.sheetPlanKnown)] : []),
];

/** One card per sheet of the file: what it has, what stays out and the choice of bringing it. */
export default function ActSheetTabs({tabs, planIds, onToggle, onChoose, onConfirm, onCancel}) {
  const {colors, styles} = useActTheme();
  const [written, setWritten] = useState('');
  const [invalid, setInvalid] = useState(false);
  const since = parseDay(written);
  const needsDate = tabs.some(({kind, chosen}) => kind === 'plan' && chosen);
  const anything = tabs.some(({kind, chosen, fresh}) => chosen && (kind === 'plan' || fresh.length));

  return (
    <>
      {tabs.map(tab => (
        <View key={tab.id} style={[styles.card, styles.wide]}>
          <Text style={styles.sectionTitle}>{tab.name || planLabel(tab.type)}</Text>
          {(tab.kind === 'diary' ? diaryTexts(tab) : tab.kind === 'plan' ? planTexts(tab, planIds, since) : [tAct(ACT_I18N.sheetOther)]).map(text => (
            <Text key={text} style={styles.cardDetail}>{text}</Text>
          ))}
          {tab.kind === 'other' ? null : (
            <TouchableOpacity
              style={[styles.cardHeader, {minHeight: 44}]}
              onPress={() => onToggle(tab.id)}
              accessibilityRole="checkbox"
              accessibilityState={{checked: tab.chosen}}>
              <MaterialCommunityIcons name={tab.chosen ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={colors.primary} />
              <Text style={styles.listTitle}>{tAct(ACT_I18N.sheetInclude)}</Text>
            </TouchableOpacity>
          )}
          {tab.kind === 'diary' && tab.chosen && tab.fresh.length ? (
            <ActSheetRecords entries={tab.fresh} choices={tab.choices || {}} onChoose={(entry, change) => onChoose(tab.id, entry, change)} />
          ) : null}
        </View>
      ))}
      {needsDate ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.listTitle}>{tAct(ACT_I18N.sheetSince)}</Text>
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.sheetSinceHint)}</Text>
          <TextInput
            style={styles.input}
            value={written}
            onChangeText={value => {
              setWritten(value);
              setInvalid(false);
            }}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            placeholder="DD/MM/AAAA"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={tAct(ACT_I18N.sheetSince)}
          />
          {invalid ? <Text style={styles.listTitle}>{tAct(ACT_I18N.sheetSinceInvalid)}</Text> : null}
        </View>
      ) : null}
      {anything ? (
        <ActButton icon="check" label={tAct(ACT_I18N.sheetConfirm)} onPress={() => (needsDate && !since ? setInvalid(true) : onConfirm(since))} />
      ) : (
        <Text style={styles.listTitle}>{tAct(ACT_I18N.importNothing)}</Text>
      )}
      <ActButton quiet label={tAct(ACT_I18N.importCancel)} onPress={onCancel} />
    </>
  );
}
