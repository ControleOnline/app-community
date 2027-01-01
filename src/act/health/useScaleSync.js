import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {requestBluetooth, scaleRadio} from './native';
import {saveScaleReading} from './scaleReading';
import {createScaleSync} from './scaleSync';

/** The scale search of a screen. Leaving the screen or the app ends it, so it never competes with a printer. */
export function useScaleSync({onSaved} = {}) {
  const [view, setView] = useState({phase: 'idle'});
  const sync = useRef(null);
  const saved = useRef(onSaved);
  saved.current = onSaved;
  sync.current =
    sync.current ||
    createScaleSync({
      radio: scaleRadio,
      save: saveScaleReading,
      requestPermission: requestBluetooth,
      onChange: next => {
        setView(next);
        if (next.phase === 'saved' || next.phase === 'offline') saved.current?.();
      },
    });

  useFocusEffect(useCallback(() => () => sync.current.stop(), []));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => next === 'background' && sync.current.stop());
    return () => subscription.remove();
  }, []);

  return {view, start: sync.current.start, stop: sync.current.stop, retry: sync.current.retry, evidence: sync.current.evidence};
}
