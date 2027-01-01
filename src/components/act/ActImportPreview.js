import React from 'react';
import {Text, View} from 'react-native';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {formatDay, weighings} from './actFormat';
import {ACT_I18N, tAct, tActWith} from './i18n';

const REASONS = {date: ACT_I18N.rejectDate, time: ACT_I18N.rejectTime, weight: ACT_I18N.rejectWeight, future: ACT_I18N.rejectFuture};
const LINES_SHOWN = 10;

/** "data inválida: linhas 7 e 12" for each reason. */
const rejectedTexts = rejected => {
  const byReason = new Map();
  rejected.forEach(({line, reason}) => byReason.set(reason, [...(byReason.get(reason) || []), line]));
  return [...byReason].map(([reason, lines]) => {
    const shown = lines.slice(0, LINES_SHOWN).join(', ');
    return `${tAct(REASONS[reason])}: ${tAct(lines.length === 1 ? ACT_I18N.lineOne : ACT_I18N.lineMany)} ${shown}${lines.length > LINES_SHOWN ? '…' : ''}`;
  });
};

/** What enters, what stays out and why. `groups` names the apps when there is more than the file. */
export default function ActImportPreview({plan, groups, rejected, isFile, onConfirm, onCancel}) {
  const {styles} = useActTheme();
  const {entering, fresh, completed, known, repeated, from, to, byYear} = plan;
  const named = groups.filter(({count}) => count);
  const notes = [
    completed.length && fresh.length && tActWith(ACT_I18N.importCompleted, {count: weighings(completed.length)}),
    known && tActWith(ACT_I18N.importKnown, {count: weighings(known)}),
    repeated && tActWith(ACT_I18N.importRepeated, {count: weighings(repeated)}),
  ].filter(Boolean);
  return (
    <View style={[styles.card, styles.wide, {gap: 10}]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importPreview)}</Text>
      {entering.length ? (
        <>
          <Text style={styles.cardValue}>{weighings(fresh.length || completed.length)}</Text>
          <Text style={styles.listTitle}>{`${formatDay(from)} – ${formatDay(to)}`}</Text>
          {byYear.map(([year, count]) => <Text key={year} style={styles.cardDetail}>{`${year}: ${weighings(count)}`}</Text>)}
          {isFile ? null : named.map(({name, count}) => <Text key={name} style={styles.listTitle}>{`${name}: ${weighings(count)}`}</Text>)}
          {isFile ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.importMuscleHint)}</Text> : null}
        </>
      ) : (
        <Text style={styles.listTitle}>{tAct(ACT_I18N.importNothing)}</Text>
      )}
      {notes.map(note => <Text key={note} style={styles.cardDetail}>{note}</Text>)}
      {rejected.length ? (
        <>
          <Text style={styles.listTitle}>{tActWith(ACT_I18N.importRejected, {count: rejected.length})}</Text>
          {rejectedTexts(rejected).map(text => <Text key={text} style={styles.cardDetail}>{text}</Text>)}
        </>
      ) : null}
      {entering.length ? (
        <ActButton icon="check" label={tActWith(ACT_I18N.importConfirm, {count: weighings(entering.length)})} onPress={onConfirm} />
      ) : null}
      <ActButton quiet label={tAct(ACT_I18N.importCancel)} onPress={onCancel} />
    </View>
  );
}
