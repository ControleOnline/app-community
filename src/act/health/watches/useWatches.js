import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {currentPersonId, fetchDevices, removeDevice, renameDevice} from '../healthApi';
import {scheduleHourly} from '../hourlySync';
import {requestBluetooth, watchRadio} from '../native';
import {addWatch, listWatches, removeWatch, updateWatch} from './registry';
import {syncWatches} from './syncWatches';
import {createWatchSearch} from './watchSearch';

const onServer = async address =>
  (await fetchDevices()).find(device => device.provider === 'ble' && String(device.identifier).toUpperCase() === address.toUpperCase());

/** The watches of the person, for the screen. */
export function useWatches() {
  const [watches, setWatches] = useState(null);
  const [search, setSearch] = useState({phase: 'idle', found: []});
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const personId = currentPersonId();

  const reload = useCallback(async () => setWatches(await listWatches(personId)), [personId]);
  const finder = useRef(null);
  finder.current = finder.current || createWatchSearch({radio: watchRadio, onChange: setSearch});

  // The search shares the radio with printers and scales: it ends with the screen.
  useFocusEffect(
    useCallback(() => {
      reload();
      return () => finder.current.stop();
    }, [reload]),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => next === 'background' && finder.current.stop());
    return () => subscription.remove();
  }, []);

  const allowed = async () => {
    setProblem('');
    if (await requestBluetooth()) return true;
    setProblem('permission');
    return false;
  };

  const read = async only => {
    if (!(await allowed())) return;
    finder.current.stop();
    setReading(true);
    try {
      await syncWatches({onChange: reload, only});
    } catch {
      setProblem('failed');
    } finally {
      setReading(false);
      await reload();
    }
  };

  return {
    watches,
    search,
    reading,
    problem,
    read: () => read(),
    find: async () => {
      if (await allowed()) await finder.current.start();
    },
    cancel: () => finder.current.stop(),
    add: async device => {
      finder.current.stop();
      await addWatch(personId, device);
      await scheduleHourly().catch(() => {});
      await reload();
      await read(device.address);
    },
    rename: async (address, name) => {
      const clean = name.trim();
      if (!clean) return;
      await updateWatch(personId, address, {name: clean});
      await reload();
      // The next visit corrects the name on the server if this does not get through.
      try {
        const device = await onServer(address);
        if (device) await renameDevice(device.id, clean);
      } catch {
        // Kept on the phone.
      }
    },
    remove: async address => {
      setProblem('');
      try {
        const device = await onServer(address);
        if (device) await removeDevice(device.id);
        await removeWatch(personId, address);
        await scheduleHourly().catch(() => {});
      } catch {
        setProblem('remove');
      }
      await reload();
    },
  };
}
