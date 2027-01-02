import {useCallback, useRef, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {currentPersonId} from '../healthApi';
import {hasWatches, requestBluetooth} from '../native';
import {listWatches} from './registry';
import {syncWatches, syncWatchesIfDue} from './syncWatches';

/** The watches from the home: by themselves when it opens and when the person taps the button. */
export function useWatchSync({onRead}) {
  const [state, setState] = useState({registered: 0, phase: 'idle', result: null});
  const read = useRef(onRead);
  read.current = onRead;
  const mounted = useRef(false);

  const run = useCallback(async start => {
    const show = patch => mounted.current && setState(previous => ({...previous, ...patch}));
    try {
      const result = await start();
      if (!result) return show({phase: 'idle'});
      show({phase: 'done', result});
      if (result.found && mounted.current) read.current();
    } catch {
      show({phase: 'failed', result: null});
    }
    return undefined;
  }, []);

  useFocusEffect(
    useCallback(() => {
      mounted.current = true;
      if (hasWatches) {
        listWatches(currentPersonId()).then(watches => {
          if (!mounted.current) return;
          setState(previous => ({...previous, registered: watches.length}));
          if (watches.length) run(syncWatchesIfDue);
        });
      }
      return () => {
        mounted.current = false;
      };
    }, [run]),
  );

  return {
    ...state,
    sync: async () => {
      if (!(await requestBluetooth())) {
        setState(previous => ({...previous, phase: 'permission', result: null}));
        return;
      }
      setState(previous => ({...previous, phase: 'reading', result: null}));
      await run(syncWatches);
    },
  };
}
