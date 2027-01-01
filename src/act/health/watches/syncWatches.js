import AsyncStorage from '@react-native-async-storage/async-storage';
import {version as appVersion} from '../../../../package.json';
import {currentPersonId, fetchGoals, renameDevice, sendDeviceReport, syncMetrics} from '../healthApi';
import {hasBluetooth, watchRadio} from '../native';
import {enqueue, flush} from '../outbox';
import {loadCachedSummary} from '../summary';
import {listWatches, updateWatch} from './registry';
import {keepReport, sendReports} from './reports';
import {UTE} from './ute';
import {visitWatch} from './watchSession';

const MAX_FIELD = 80; // the API refuses longer model and firmware texts
const REREAD_MS = 2 * 24 * 60 * 60 * 1000;
const PAUSE_MS = 10 * 60 * 1000;
const triedKey = personId => `act-health-watches-tried:${personId}`;

export const watchDevice = ({address, name, recognized, model}) => ({
  provider: 'ble',
  identifier: address,
  kind: 'watch',
  name,
  ...(model ? {model} : {}),
  handler: recognized ? UTE.id : 'unknown',
});

/** The goal the person set in On Act; without connection, the last one received. */
const goalOf = async personId => {
  const goals = await fetchGoals().catch(async () => (await loadCachedSummary(personId))?.goals);
  return goals?.steps ? Math.round(Number(goals.steps)) : undefined;
};

/** What the watch keeps is sent whole once; after that only the last days, which may still change. */
const keepFor = (personId, watch) => async ({metrics}) => {
  const from = watch.readAt ? watch.readAt - REREAD_MS : 0;
  const recent = metrics.filter(metric => new Date(metric.endAt || metric.measuredAt).getTime() >= from);
  if (recent.length) await enqueue(personId, watchDevice({...watch, recognized: true}), recent);
};

const store = async (personId, watch, {report, ...result}) => {
  const answered = result.state === 'connected';
  // An absent watch keeps its battery, readings and last contact.
  const patch = {last: {state: result.state, reason: result.reason, time: result.time, timeAt: result.timeAt, at: result.at}};
  if (answered) {
    Object.assign(patch, {contactAt: result.at, recognized: result.recognized});
    if (result.battery !== undefined) Object.assign(patch, {battery: result.battery, charging: Boolean(result.charging)});
    if (result.version) patch.version = result.version;
    if (result.info?.model) patch.model = result.info.model;
    if (result.settings) patch.settings = result.settings;
    if (result.nights) patch.nights = result.nights;
    if (result.history) {
      patch.history = result.history;
      // A history cut in the middle is read whole again in the next visit.
      if (Object.values(result.history).every(({state}) => state === 'read' || state === 'silent')) patch.readAt = result.at;
    }
  }
  // The report of an absent watch would hide the useful one of its last contact.
  if (answered || !watch.report) patch.report = report;
  const updated = (await updateWatch(personId, watch.address, patch)).find(({address}) => address === watch.address);
  if (!updated) return; // removed meanwhile

  const firmware = updated.version || result.info?.firmware || result.info?.software;
  await keepReport(personId, {
    identifier: watch.address,
    name: updated.name,
    ...(updated.model ? {model: updated.model.slice(0, MAX_FIELD)} : {}),
    ...(firmware ? {firmware: firmware.slice(0, MAX_FIELD)} : {}),
    handler: updated.recognized ? UTE.id : 'unknown',
    appVersion,
    report,
  });
  if (!answered) return;
  // The server learns about the contact even without new readings. It takes the name only when it
  // creates the device, so a name changed without connection is corrected here.
  try {
    const {device} = (await syncMetrics({device: watchDevice(updated), metrics: []})) || {};
    if (device?.id && device.name !== undefined && device.name !== updated.name) await renameDevice(device.id, updated.name);
  } catch {
    // Tried again in the next visit.
  }
};

let running = null;

/**
 * Visits every registered watch at the same time; a silent one never stops the others. Those that
 * did not answer get one more chance alone, since simultaneous connections may fail on some phones.
 */
export const syncWatches = ({radio = watchRadio, onChange = () => {}, only, timing} = {}) => {
  // A watch just registered still gets its own visit after the one in progress.
  if (running) return only ? running.catch(() => {}).then(() => syncWatches({radio, onChange, only, timing})) : running;
  const personId = currentPersonId();
  const run = async () => {
    const watches = (await listWatches(personId)).filter(({address}) => !only || only === address);
    if (!watches.length) return {registered: 0, found: 0, readings: 0, results: []};
    await AsyncStorage.setItem(triedKey(personId), String(Date.now()));
    const stepsGoal = await goalOf(personId);
    const visit = async watch => {
      const result = await visitWatch({
        radio, address: watch.address, stepsGoal, applied: watch.settings, nights: watch.nights, keep: keepFor(personId, watch), ...timing,
      });
      await store(personId, watch, result);
      onChange();
      return {address: watch.address, ...result};
    };
    const results = await Promise.all(watches.map(visit));
    if (watches.length > 1) {
      for (const [index, result] of results.entries()) {
        if (result.reason === 'unreachable') results[index] = await visit(watches[index]);
      }
    }
    const sent = await flush(personId, syncMetrics);
    await sendReports(personId, sendDeviceReport);
    onChange();
    return {
      registered: watches.length,
      found: results.filter(({state}) => state === 'connected').length,
      readings: results.flatMap(({history}) => Object.values(history || {})).reduce((total, {count}) => total + count, 0),
      waiting: sent.pending,
      results,
    };
  };
  running = run().finally(() => {
    running = null;
  });
  return running;
};

/** Without anyone asking: when the app opens and every hour, never twice within a few minutes. */
export const syncWatchesIfDue = async (options = {}) => {
  const personId = currentPersonId();
  if (!personId || !(await listWatches(personId)).length || !(await hasBluetooth())) return null;
  const tried = Number(await AsyncStorage.getItem(triedKey(personId)));
  if (tried && Date.now() - tried < PAUSE_MS && Date.now() >= tried) return null;
  return syncWatches(options);
};
