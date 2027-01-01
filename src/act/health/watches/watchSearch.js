import {looksLikeUte} from './ute';

const SEARCH_MS = 20000;

/** Likely watches first, then the nearest. Devices without a name are left out. */
export const sortFound = found =>
  found
    .filter(({name}) => name)
    .sort((a, b) => Number(b.likely) - Number(a.likely) || Number(b.connected) - Number(a.connected) || b.rssi - a.rssi);

/** Lists what is near, plus what is already paired or connected to the phone and so never advertises. */
export const createWatchSearch = ({radio, onChange}) => {
  let found = new Map();
  let stopListening = null;
  let timer = null;

  const merge = device => {
    const previous = found.get(device.address) || {connected: false, rssi: -127, services: [], name: ''};
    const next = {
      ...previous,
      ...device,
      name: device.name || previous.name,
      services: [...new Set([...previous.services, ...(device.services || [])])],
    };
    next.likely = looksLikeUte(next);
    found.set(device.address, next);
  };
  const publish = phase => onChange({phase, found: sortFound([...found.values()])});

  const stop = (phase = 'idle') => {
    if (!stopListening) return;
    clearTimeout(timer);
    stopListening();
    stopListening = null;
    Promise.resolve(radio.stopScan()).catch(() => {});
    publish(phase);
  };

  return {
    async start() {
      stop();
      found = new Map();
      stopListening = radio.listen({
        ActWatchAdvert: advert => {
          const known = found.get(advert.address);
          merge(advert);
          // Adverts arrive many times per second: only what changes the list redraws it.
          if (!known || known.name !== found.get(advert.address).name || known.likely !== found.get(advert.address).likely) publish('searching');
        },
        ActWatchState: ({state}) => state === 'scan_failed' && stop('failed'),
      });
      timer = setTimeout(() => stop('done'), SEARCH_MS);
      publish('searching');
      try {
        (await radio.known()).forEach(merge);
        if (!stopListening) return;
        publish('searching');
        await radio.startScan();
        if (!stopListening) await radio.stopScan();
      } catch (error) {
        stop(error?.code === 'bluetooth_off' || error?.code === 'permission' ? error.code : 'failed');
      }
    },
    stop,
  };
};
