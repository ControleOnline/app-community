import React, {useEffect} from 'react';
import {ActivityIndicator, ScrollView, Text, View} from 'react-native';
import ActButton from '../../components/act/ActButton';
import ActImportList from '../../components/act/ActImportList';
import ActImportPreview from '../../components/act/ActImportPreview';
import ActImportYears, {ActImportYear} from '../../components/act/ActImportYears';
import {useActTheme} from '../../components/act/actStyles';
import {weighings} from '../../components/act/actFormat';
import {ACT_I18N, tAct, tActWith} from '../../components/act/i18n';
import {pickFile, readCopy} from '../../act/health/import/pickFile';
import {useImport} from '../../act/health/import/useImport';
import {hasHealthConnect} from '../../act/health/native';

const ERRORS = {
  too_big: ACT_I18N.importTooBig,
  unreadable: ACT_I18N.importUnreadable,
  unknown: ACT_I18N.importUnknown,
  no_rows: ACT_I18N.importNoRows,
  order: ACT_I18N.importOrder,
  offline: ACT_I18N.importOffline,
  history_missing: ACT_I18N.importHistoryMissing,
  history_unsupported: ACT_I18N.importHistoryUnsupported,
  history_denied: ACT_I18N.importHistoryDenied,
  history_empty: ACT_I18N.importHistoryEmpty,
  history_failed: ACT_I18N.importHistoryFailed,
};

function Progress({text}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.card, styles.wide, styles.cardHeader]}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[styles.listTitle, {flex: 1}]}>{text}</Text>
    </View>
  );
}

function Sources({onFile, onHistory}) {
  const {styles} = useActTheme();
  return (
    <>
      <View style={[styles.card, styles.wide, {gap: 10}]}>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importOkok)}</Text>
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.importOkokHint)}</Text>
        <ActButton icon="file-upload-outline" label={tAct(ACT_I18N.importChoose)} onPress={onFile} />
      </View>
      {hasHealthConnect ? (
        <View style={[styles.card, styles.wide, {gap: 10}]}>
          <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importHistory)}</Text>
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.importHistoryHint)}</Text>
          <ActButton icon="history" label={tAct(ACT_I18N.importHistoryRead)} onPress={onHistory} />
        </View>
      ) : null}
    </>
  );
}

export default function ActImportPage({route, navigation}) {
  const {styles} = useActTheme();
  const {view, openFile, openHistory, setNewestYear, setYear, confirmYears, confirm, cancel} = useImport();
  const {step, error} = view;
  const shared = route?.params?.shared;

  useEffect(() => {
    if (shared) openFile(() => readCopy(shared));
    // Each shared file is opened once, when it arrives.
  }, [shared]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {error ? <Text style={styles.listTitle}>{tAct(ERRORS[error])}</Text> : null}
      {step === 'reading' ? <Progress text={tAct(ACT_I18N.importReading)} /> : null}
      {step === 'checking' ? <Progress text={tAct(ACT_I18N.importChecking)} /> : null}
      {step === 'sending' ? <Progress text={tActWith(ACT_I18N.importSending, {percent: Math.floor(view.progress * 100)})} /> : null}
      {step === 'year' ? <ActImportYear parsed={view.parsed} onYear={setNewestYear} onCancel={cancel} /> : null}
      {step === 'years' ? (
        <ActImportYears parsed={view.parsed} blocks={view.blocks} onYear={setYear} onConfirm={confirmYears} onCancel={cancel} />
      ) : null}
      {step === 'preview' ? (
        <ActImportPreview plan={view.plan} groups={view.groups} rejected={view.rejected} isFile={view.isFile} onConfirm={confirm} onCancel={cancel} />
      ) : null}
      {step === 'stopped' ? (
        <View style={[styles.card, styles.wide, {gap: 10}]}>
          <Text style={styles.listTitle}>{tAct(ACT_I18N.importStopped)}</Text>
          <ActButton icon="reload" label={tAct(ACT_I18N.importContinue)} onPress={confirm} />
        </View>
      ) : null}
      {step === 'done' ? (
        <View style={[styles.card, styles.wide, {gap: 10}]}>
          <Text style={styles.sectionTitle}>{tActWith(ACT_I18N.importDone, {count: weighings(view.count)})}</Text>
          {view.refused ? <Text style={styles.cardDetail}>{tActWith(ACT_I18N.importRefused, {count: view.refused})}</Text> : null}
          <ActButton icon="chart-line" label={tAct(ACT_I18N.importSeeChart)} onPress={() => navigation.navigate('ActHistoryPage', {type: 'weight', period: 'all'}, {pop: true})} />
        </View>
      ) : null}
      {step === 'idle' || step === 'done' ? <Sources onFile={() => openFile(pickFile)} onHistory={openHistory} /> : null}
      <ActImportList refresh={step} disabled={step === 'sending'} />
    </ScrollView>
  );
}
