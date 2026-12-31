import {useCallback, useRef, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {currentPersonId, fetchSummary} from './healthApi';
import {hasHealthConnect} from './native';
import {pendingFor} from './outbox';
import {cacheSummary, loadCachedSummary, withPendingWeight} from './summary';
import {sendPending, syncWatchIfDue} from './watchSync';

/** Home data: uploads what was waiting, syncs the watch when an hour passed and reads the API. */
export function useHealthSummary() {
  const [state, setState] = useState({summary: null, pending: 0, loading: true, failed: false});
  const run = useRef(0);

  const reload = useCallback(async () => {
    const current = ++run.current;
    const show = patch => current === run.current && setState(previous => ({...previous, ...patch}));
    const personId = currentPersonId();
    if (!personId) return show({loading: false, failed: true});

    show({loading: true});
    const combine = async summary => {
      const waiting = await pendingFor(personId);
      return {summary: withPendingWeight(summary, waiting), pending: waiting.length};
    };
    const cached = await loadCachedSummary(personId);
    show(await combine(cached));

    await sendPending().catch(() => {});
    if (hasHealthConnect) await syncWatchIfDue().catch(() => {});
    try {
      const fresh = await fetchSummary();
      if (!fresh || typeof fresh !== 'object') throw new Error('Unexpected summary');
      await cacheSummary(personId, fresh);
      show({...(await combine(fresh)), loading: false, failed: false});
    } catch {
      show({...(await combine(cached)), loading: false, failed: true});
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      return () => {
        run.current++;
      };
    }, [reload]),
  );

  return {...state, reload};
}
