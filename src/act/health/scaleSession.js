import {createStabilizer, recognizeAdvert} from './scales';

const HINT_MS = 20000;
// The search shares the radio with a printer: it never runs unattended.
const LIMIT_MS = 120000;
// Some scales send the weight first and the body composition right after.
const COMPLETE_MS = 2500;
// Scales keep broadcasting the last weighing for a while; "weigh again" must not accept it.
const STALE_MS = 15000;
const MAX_ADVERTS = 200;

/** Search, connection and settled weight, without any screen. `radio` is native.scaleRadio. */
export const createScaleSession = ({radio, onChange, now = Date.now}) => {
  const adverts = new Map();
  const frames = [];
  const timers = {};
  let state = {phase: 'idle', scale: null, liveKg: null, reading: null, slow: false};
  let stopListening = null;
  let accept = createStabilizer();
  let parse = null;
  let settled = null;
  let ignored = null;
  let connecting = false;

  const update = patch => {
    state = {...state, ...patch};
    onChange(state);
  };
  const clearTimers = () => Object.keys(timers).forEach(name => clearTimeout(timers[name]));
  const quiet = promise => Promise.resolve(promise).catch(() => {});

  const close = () => {
    clearTimers();
    stopListening?.();
    stopListening = null;
    connecting = false;
    parse = null;
    quiet(radio.stopScan());
    quiet(radio.disconnect());
  };

  const finish = () => {
    const {scale, reading} = settled;
    close();
    update({phase: 'done', scale, reading, liveKg: reading.weightKg});
  };

  const take = (scale, reading) => {
    if (settled && settled.scale.address !== scale.address) return;
    if (ignored && ignored.address === scale.address && ignored.weightKg === reading.weightKg && now() - ignored.at < STALE_MS) return;
    ignored = null;
    if (state.phase !== 'done') update({phase: 'weighing', scale, liveKg: reading.weightKg});
    const stable = accept(reading, now());
    if (!stable) return;
    const first = !settled;
    // A later frame without impedance must not erase the one already received.
    const informed = Object.fromEntries(Object.entries(stable).filter(([, value]) => value !== undefined));
    settled = {scale, reading: {...settled?.reading, ...informed}};
    if (first) timers.complete = setTimeout(finish, COMPLETE_MS);
  };

  const connect = async (advert, protocol) => {
    connecting = true;
    parse = protocol.createParser();
    const scale = {address: advert.address, name: advert.name, protocol};
    update({phase: 'connecting', scale});
    await quiet(radio.stopScan());
    try {
      await radio.connect(advert.address, protocol.services);
    } catch {
      connecting = false;
      await quiet(radio.startScan());
    }
  };

  const onAdvert = advert => {
    if (adverts.size < MAX_ADVERTS || adverts.has(advert.address)) adverts.set(advert.address, advert);
    if (connecting) return;
    const known = recognizeAdvert(advert);
    if (!known) return;
    if (known.reading) take({address: advert.address, name: advert.name, protocol: known.protocol}, known.reading);
    else if (!settled) connect(advert, known.protocol);
  };

  const onData = data => {
    frames.push(data);
    if (frames.length > 200) frames.shift();
    const reading = parse?.(data);
    if (reading && state.scale) take(state.scale, reading);
  };

  const onState = event => {
    if (event.state === 'ready') {
      const hello = state.scale?.protocol.hello?.();
      if (hello) quiet(radio.write(hello));
      update({phase: 'weighing'});
    } else if (event.state === 'disconnected' && connecting && !settled) {
      // Scales sleep quickly: keep searching until the person steps on it again.
      connecting = false;
      update({phase: 'searching', scale: null, liveKg: null});
      quiet(radio.startScan());
    } else if (event.state === 'scan_failed') {
      close();
      update({phase: 'failed'});
    }
  };

  return {
    async start() {
      close();
      accept = createStabilizer();
      settled = null;
      ignored = state.reading ? {address: state.scale.address, weightKg: state.reading.weightKg, at: now()} : null;
      update({phase: 'searching', scale: null, liveKg: null, reading: null, slow: false});
      stopListening = radio.listen({ActScaleAdvert: onAdvert, ActScaleData: onData, ActScaleState: onState});
      timers.hint = setTimeout(() => update({slow: true}), HINT_MS);
      timers.limit = setTimeout(() => {
        close();
        update({phase: 'not_found', scale: null, liveKg: null, slow: true});
      }, LIMIT_MS);
      try {
        await radio.startScan();
      } catch (error) {
        close();
        update({phase: error?.code === 'bluetooth_off' ? 'bluetooth_off' : 'failed'});
      }
    },
    stop() {
      const searching = Boolean(stopListening);
      close();
      if (searching) update({phase: 'idle', scale: null, liveKg: null, slow: false});
    },
    evidence: () => ({adverts: [...adverts.values()].sort((a, b) => b.rssi - a.rssi), frames: [...frames]}),
  };
};
