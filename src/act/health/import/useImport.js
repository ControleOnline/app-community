import {useCallback, useEffect, useRef, useState} from 'react';
import {currentPersonId} from '../healthApi';
import {healthConnect} from '../native';
import {groupHistory} from './healthHistory';
import {HISTORY_IMPORT, OKOK_IMPORT, newImport, planImport, sendImport} from './imports';
import {parseOkok, toWeighings} from './okok';
import {readSpreadsheet} from './spreadsheet';
import {applyYears, chooseYear, needsYear, proposeYears} from './years';

const IDLE = {step: 'idle', error: null};

/**
 * Steps of an import: idle -> year -> years -> preview -> sending -> done. Nothing is saved before
 * `confirm`. `error` names why it went back to the start.
 */
export function useImport() {
  const [view, setView] = useState(IDLE);
  const job = useRef(null);
  // Another file, or leaving the screen, makes the answers of the previous one useless.
  const run = useRef(0);
  useEffect(() => () => {
    run.current++;
  }, []);

  const begin = step => {
    const current = ++run.current;
    setView({step, error: null});
    return next => current === run.current && setView(next);
  };
  const cancel = useCallback(() => {
    run.current++;
    job.current = null;
    setView(IDLE);
  }, []);

  const compare = async (show, {weighings, rejected, sources, retry}) => {
    try {
      const plan = await planImport(weighings);
      // The account on screen is the one that receives, even if the login changes meanwhile.
      job.current = {personId: currentPersonId(), plan, sources};
      const groups = sources.map(({origin, name}) => ({
        name, count: plan.entering.filter(item => item.origin === origin).length,
      }));
      show({step: 'preview', plan, rejected, groups, isFile: sources[0].source === OKOK_IMPORT});
    } catch {
      show({...retry, error: 'offline'});
    }
  };

  const showYears = (show, parsed, newestYear) => {
    const {blocks, error} = proposeYears(parsed, newestYear);
    show(error ? {...IDLE, error} : {step: 'years', parsed, blocks, error: null});
  };

  /** `read` gives the bytes of a file, or null when the person gave up. */
  const openFile = async read => {
    const show = begin('reading');
    try {
      const bytes = await read();
      if (!bytes) return show(IDLE);
      const parsed = parseOkok(await readSpreadsheet(bytes));
      if (!parsed) return show({...IDLE, error: 'unknown'});
      if (!parsed.entries.length) return show({...IDLE, error: 'no_rows'});
      return needsYear(parsed) ? show({step: 'year', parsed, error: null}) : showYears(show, parsed);
    } catch (error) {
      return show({...IDLE, error: error.code === 'too_big' ? 'too_big' : 'unreadable'});
    }
  };

  const setNewestYear = year => showYears(setView, view.parsed, year);
  const setYear = (index, year) => setView(current => ({...current, blocks: chooseYear(current.blocks, index, year)}));

  const confirmYears = () => {
    const {parsed, blocks} = view;
    const {weighings, rejected} = toWeighings(applyYears(blocks));
    const show = begin('checking');
    return compare(show, {
      weighings,
      rejected: [...parsed.rejected, ...rejected],
      sources: [{source: OKOK_IMPORT, name: OKOK_IMPORT.name}],
      retry: {step: 'years', parsed, blocks},
    });
  };

  const openHistory = async () => {
    const show = begin('reading');
    try {
      let status = await healthConnect.status();
      if (status.sdk !== 'available') return show({...IDLE, error: 'history_missing'});
      if (!status.historySupported) return show({...IDLE, error: 'history_unsupported'});
      if (!status.historyGranted) status = await healthConnect.requestHistory();
      if (!status.historyGranted) return show({...IDLE, error: 'history_denied'});
      const groups = groupHistory((await healthConnect.readWeighings()).records);
      if (!groups.length) return show({...IDLE, error: 'history_empty'});
      show({step: 'checking', error: null});
      return compare(show, {
        weighings: groups.flatMap(({origin, weighings}) => weighings.map(item => ({...item, origin}))),
        rejected: [],
        sources: groups.map(({origin, name}) => ({source: HISTORY_IMPORT, origin, name})),
        retry: IDLE,
      });
    } catch {
      return show({...IDLE, error: 'history_failed'});
    }
  };

  /** Also continues after a failure, from the first part that was not confirmed by the server. */
  const confirm = async () => {
    const current = job.current;
    if (!current || current.personId !== currentPersonId()) return cancel();
    const show = begin('sending');
    show({step: 'sending', progress: 0});
    // Each app is an import of its own, so each one can be undone.
    current.parts = current.parts || current.sources
      .map(({source, origin, name}) => ({
        device: newImport({...source, name}),
        weighings: current.plan.entering.filter(item => item.origin === origin),
        state: {sent: 0, refused: []},
      }))
      .filter(({weighings}) => weighings.length);
    try {
      for (const [index, part] of current.parts.entries()) {
        await sendImport(part.device, part.weighings, part.state, done =>
          show({step: 'sending', progress: (index + done) / current.parts.length}),
        );
      }
      job.current = null;
      return show({
        step: 'done', count: current.plan.entering.length, refused: current.parts.reduce((sum, {state}) => sum + state.refused.length, 0),
      });
    } catch {
      return show({step: 'stopped'});
    }
  };

  return {view, openFile, openHistory, setNewestYear, setYear, confirmYears, confirm, cancel};
}
