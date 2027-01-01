import React, {useCallback, useEffect, useState} from 'react';
import {ScrollView, Text, TouchableOpacity, View} from 'react-native';
import ActButton from '../../components/act/ActButton';
import ActProgress from '../../components/act/ActProgress';
import ActSheetTabs from '../../components/act/ActSheetTabs';
import {useActTheme} from '../../components/act/actStyles';
import {formatDateTime} from '../../components/act/actFormat';
import {ACT_I18N, tAct, tActWith} from '../../components/act/i18n';
import {pickFile} from '../../act/health/import/pickFile';
import {fetchLogImports, undoLogImport} from '../../act/health/log/logApi';
import {useLogImport} from '../../act/health/log/useLogImport';

const ERRORS = {
  too_big: ACT_I18N.importTooBig,
  unreadable: ACT_I18N.importUnreadable,
  empty: ACT_I18N.importUnreadable,
  sheet_unknown: ACT_I18N.sheetUnknown,
  missing: ACT_I18N.agendaMissing,
  offline: ACT_I18N.importOffline,
};

function Imports({refresh}) {
  const {styles} = useActTheme();
  const [imports, setImports] = useState([]);
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(() => fetchLogImports().then(setImports).catch(() => {}), []);
  useEffect(() => {
    load();
  }, [load, refresh]);

  const undo = async importId => {
    setBusy(true);
    try {
      const {entries = 0, plans = 0, measures = 0} = (await undoLogImport(importId)) || {};
      setMessage(tActWith(ACT_I18N.sheetUndone, {entries, plans, measures}));
    } catch {
      setMessage(tAct(ACT_I18N.undoFailed));
    }
    setBusy(false);
    setAsking(null);
    await load();
  };

  if (!imports.length && !message) return null;
  return (
    <View style={[styles.card, styles.wide]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importsTitle)}</Text>
      {message ? <Text style={styles.listTitle}>{message}</Text> : null}
      {imports.map(({importId, createdAt, entries, plans}) => (
        <View key={importId} style={[styles.listItem, {flexWrap: 'wrap'}]}>
          <View style={{flex: 1}}>
            <Text style={styles.listTitle}>{formatDateTime(createdAt)}</Text>
            <Text style={styles.listMeta}>{tActWith(ACT_I18N.sheetImport, {entries, plans})}</Text>
          </View>
          {asking === importId ? (
            <View style={{width: '100%', gap: 10}}>
              <Text style={styles.cardDetail}>{tAct(ACT_I18N.sheetUndoAsk)}</Text>
              <View style={styles.row}>
                <ActButton icon="delete" label={tAct(ACT_I18N.undoConfirm)} onPress={() => undo(importId)} busy={busy} />
                <ActButton quiet label={tAct(ACT_I18N.undoKeep)} onPress={() => setAsking(null)} busy={busy} />
              </View>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setAsking(importId)} accessibilityRole="button" hitSlop={12}>
              <Text style={styles.link}>{tAct(ACT_I18N.undo)}</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
    </View>
  );
}

export default function ActAgendaImportPage({navigation}) {
  const {styles} = useActTheme();
  const {view, openFile, toggle, choose, confirm, cancel} = useLogImport();
  const {step, error, result} = view;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <Text style={styles.listTitle}>{tAct(ERRORS[error])}</Text> : null}
      {step === 'idle' ? (
        <View style={[styles.card, styles.wide, {gap: 10}]}>
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.sheetIntro)}</Text>
          <ActButton icon="file-upload-outline" label={tAct(ACT_I18N.importChoose)} onPress={() => openFile(pickFile)} />
        </View>
      ) : null}
      {step === 'reading' ? <ActProgress text={tAct(ACT_I18N.importReading)} /> : null}
      {step === 'sending' ? <ActProgress text={tActWith(ACT_I18N.importSending, {percent: Math.floor(view.progress * 100)})} /> : null}
      {step === 'preview' ? <ActSheetTabs tabs={view.tabs} planIds={view.planIds} onToggle={toggle} onChoose={choose} onConfirm={confirm} onCancel={cancel} /> : null}
      {step === 'stopped' ? (
        <View style={[styles.card, styles.wide, {gap: 10}]}>
          <Text style={styles.listTitle}>{tAct(ACT_I18N.importStopped)}</Text>
          <ActButton icon="reload" label={tAct(ACT_I18N.importContinue)} onPress={() => confirm()} />
        </View>
      ) : null}
      {step === 'done' ? (
        <View style={[styles.card, styles.wide, {gap: 10}]}>
          <Text style={styles.sectionTitle}>{tActWith(ACT_I18N.sheetDone, {created: result.created, existing: result.existing})}</Text>
          {result.errors.length ? <Text style={styles.cardDetail}>{[tActWith(ACT_I18N.importRejected, {count: result.errors.length}), ...new Set(result.errors)].join('\n')}</Text> : null}
          <ActButton icon="calendar-month" label={tAct(ACT_I18N.agendaOpen)} onPress={() => navigation.navigate('ActAgendaPage', undefined, {pop: true})} />
        </View>
      ) : null}
      <Imports refresh={step} />
    </ScrollView>
  );
}
