import React, {useCallback, useEffect, useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {formatDateTime, formatDay, formatNumber, weighings} from './actFormat';
import {ACT_I18N, tAct, tActWith} from './i18n';
import {countWeighings, listImports, readImport, undoImport} from '../../act/health/import/imports';

/** What the undo will delete, read from the account right before asking. */
const describe = rows => {
  if (!rows.length) return tAct(ACT_I18N.undoEmpty);
  const times = rows.map(({measuredAt}) => new Date(measuredAt).getTime());
  return tActWith(ACT_I18N.undoAsk, {
    count: weighings(countWeighings(rows)),
    measurements: formatNumber(rows.length),
    from: formatDay(times.reduce((a, b) => Math.min(a, b))),
    to: formatDay(times.reduce((a, b) => Math.max(a, b))),
  });
};

/** The imports of the account, each with its undo. `refresh` changes when a new one is made. */
export default function ActImportList({refresh, disabled}) {
  const {styles} = useActTheme();
  const [imports, setImports] = useState([]);
  const [message, setMessage] = useState('');
  // {id, question} while asking, {id, percent} while deleting.
  const [current, setCurrent] = useState(null);

  const load = useCallback(
    () => listImports().then(setImports).catch(() => setMessage(tAct(ACT_I18N.importsFailed))),
    [],
  );
  useEffect(() => {
    load();
  }, [load, refresh]);

  const ask = async device => {
    setMessage('');
    setCurrent({id: device.id});
    try {
      setCurrent({id: device.id, question: describe(await readImport(device))});
    } catch {
      setCurrent(null);
      setMessage(tAct(ACT_I18N.importsFailed));
    }
  };

  const undo = async device => {
    setCurrent({id: device.id, percent: 0});
    try {
      const result = await undoImport(device, done => setCurrent({id: device.id, percent: Math.floor(done * 100)}));
      setMessage(tActWith(ACT_I18N.undone, {count: weighings(result.weighings), measurements: formatNumber(result.measurements)}));
    } catch {
      setMessage(tAct(ACT_I18N.undoFailed));
    }
    setCurrent(null);
    await load();
  };

  if (!imports.length && !message) return null;
  return (
    <View style={[styles.card, styles.wide]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importsTitle)}</Text>
      {message ? <Text style={styles.listTitle}>{message}</Text> : null}
      {imports.map(device => {
        const active = current?.id === device.id ? current : null;
        return (
          <View key={device.id} style={[styles.listItem, {flexWrap: 'wrap'}]}>
            <View style={{flex: 1}}>
              <Text style={styles.listTitle}>{device.name}</Text>
              <Text style={styles.listMeta}>{tActWith(ACT_I18N.importedAt, {date: formatDateTime(device.creationDate)})}</Text>
            </View>
            {!current && !disabled ? (
              <TouchableOpacity onPress={() => ask(device)} accessibilityRole="button" hitSlop={12}>
                <Text style={styles.link}>{tAct(ACT_I18N.undo)}</Text>
              </TouchableOpacity>
            ) : null}
            {active?.question ? (
              <View style={{width: '100%', gap: 10}}>
                <Text style={styles.cardDetail}>{active.question}</Text>
                <View style={styles.row}>
                  <ActButton icon="delete" label={tAct(ACT_I18N.undoConfirm)} onPress={() => undo(device)} />
                  <ActButton quiet label={tAct(ACT_I18N.undoKeep)} onPress={() => setCurrent(null)} />
                </View>
              </View>
            ) : null}
            {active?.percent >= 0 ? <Text style={[styles.cardDetail, {width: '100%'}]}>{tActWith(ACT_I18N.undoing, {percent: active.percent})}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}
