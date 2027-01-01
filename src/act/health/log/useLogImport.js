import {useEffect, useRef, useState} from 'react';
import {currentPersonId} from '../healthApi';
import {readSheets} from '../import/spreadsheet';
import {splitKnown, today} from './agenda';
import {fetchLog, fetchPlans, isMissing, newImportId, sendLogImport} from './logApi';
import {applyChoice, readTabs, toPayload} from './workbook';

const IDLE = {step: 'idle', error: null};

/** Reading and comparing of every tab, without saving anything. */
export const prepareTabs = async bytes => {
  const tabs = readTabs(await readSheets(bytes), today());
  if (!tabs.some(({kind}) => kind !== 'other')) throw Object.assign(new Error('unknown'), {code: 'sheet_unknown'});
  const days = tabs.filter(({kind}) => kind === 'diary').flatMap(({entries}) => entries.map(({date}) => date)).sort();
  const existing = days.length ? await fetchLog({from: days[0], to: days[days.length - 1]}) : [];
  const plans = await fetchPlans();
  return {
    planIds: new Set(plans.map(({externalId}) => externalId)),
    tabs: tabs.map((tab, index) => ({
      ...tab, id: index, chosen: tab.kind !== 'other', ...(tab.kind === 'diary' ? splitKnown(tab.entries, existing) : {}),
    })),
  };
};

/** idle -> preview -> sending -> done; a failure while sending stops in "stopped" and goes on from there. */
export function useLogImport() {
  const [view, setView] = useState(IDLE);
  const job = useRef(null);
  const run = useRef(0);
  useEffect(() => () => {
    run.current++;
  }, []);

  const begin = next => {
    const current = ++run.current;
    setView(next);
    return state => current === run.current && setView(state);
  };

  const openFile = async read => {
    const show = begin({step: 'reading', error: null});
    try {
      const bytes = await read();
      if (!bytes) return show(IDLE);
      const prepared = await prepareTabs(bytes);
      job.current = null;
      return show({step: 'preview', error: null, personId: currentPersonId(), ...prepared});
    } catch (error) {
      const known = ['too_big', 'unreadable', 'empty', 'sheet_unknown'].includes(error?.code) ? error.code : isMissing(error) ? 'missing' : 'offline';
      return show({...IDLE, error: known});
    }
  };

  const toggle = id => setView(current => ({...current, tabs: current.tabs.map(tab => (tab.id === id ? {...tab, chosen: !tab.chosen} : tab))}));
  /** `change` is {off: {weight: true}} or {conditions: {biceps: 'contraído'}} of one record. */
  const choose = (id, externalId, change) => setView(current => ({
    ...current,
    tabs: current.tabs.map(tab => {
      if (tab.id !== id) return tab;
      const choice = tab.choices?.[externalId] || {};
      return {
        ...tab,
        choices: {
          ...tab.choices,
          [externalId]: {off: {...choice.off, ...change.off}, conditions: {...choice.conditions, ...change.conditions}},
        },
      };
    }),
  }));
  const cancel = () => begin(IDLE);

  const confirm = async validFrom => {
    if (!job.current) {
      if (view.personId !== currentPersonId()) return cancel();
      const chosen = view.tabs.filter(tab => tab.chosen).map(tab => (tab.kind === 'diary' ? {...tab, entries: tab.fresh.map(entry => applyChoice(entry, tab.choices?.[entry.externalId]))} : tab));
      job.current = {state: {importId: newImportId(), sent: 0, created: 0, existing: 0, errors: []}, payload: toPayload(chosen, validFrom)};
    }
    const {state, payload} = job.current;
    const show = begin({step: 'sending', progress: 0});
    try {
      await sendLogImport(state, payload, progress => show({step: 'sending', progress}));
      job.current = null;
      return show({step: 'done', result: state});
    } catch {
      return show({step: 'stopped'});
    }
  };

  return {view, openFile, toggle, choose, confirm, cancel};
}
