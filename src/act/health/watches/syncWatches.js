import {version as appVersion} from '../../../../package.json';
import {currentPersonId, renameDevice, sendDeviceReport, syncMetrics} from '../healthApi';
import {watchRadio} from '../native';
import {listWatches, updateWatch} from './registry';
import {keepReport, sendReports} from './reports';
import {UTE} from './ute';
import {visitWatch} from './watchSession';

export const watchDevice = ({address, name, recognized, model}) => ({
  provider: 'ble',
  identifier: address,
  kind: 'watch',
  name,
  ...(model ? {model} : {}),
  handler: recognized ? UTE.id : 'unknown',
});

const store = async (personId, watch, {report, ...result}) => {
  const answered = result.state === 'connected';
  // An absent watch keeps its battery, version and last contact.
  const patch = {last: {state: result.state, reason: result.reason, time: result.time, timeAt: result.timeAt, at: result.at}};
  if (answered) {
    Object.assign(patch, {contactAt: result.at, recognized: result.recognized, reportAt: result.at});
    if (result.battery !== undefined) Object.assign(patch, {battery: result.battery, charging: Boolean(result.charging)});
    if (result.version) patch.version = result.version;
    if (result.info?.model) patch.model = result.info.model;
  }
  // The report of an absent watch would hide the useful one of its last contact.
  if (answered || !watch.report) patch.report = report;
  const updated = (await updateWatch(personId, watch.address, patch)).find(({address}) => address === watch.address);
  if (!updated) return; // removed meanwhile

  const firmware = updated.version || result.info?.firmware || result.info?.software;
  await keepReport(personId, {
    identifier: watch.address,
    name: updated.name,
    ...(updated.model ? {model: updated.model} : {}),
    ...(firmware ? {firmware} : {}),
    handler: updated.recognized ? UTE.id : 'unknown',
    appVersion,
    report,
  });
  if (!answered) return;
  // The server learns about the contact even before there are readings to send. It takes the name
  // only when it creates the device, so a name changed without connection is corrected here.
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
export const syncWatches = ({radio = watchRadio, onChange = () => {}, only} = {}) => {
  if (running) return running;
  const personId = currentPersonId();
  const run = async () => {
    const watches = (await listWatches(personId)).filter(({address}) => !only || only === address);
    const visit = async watch => {
      const result = await visitWatch({radio, address: watch.address});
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
    await sendReports(personId, sendDeviceReport);
    onChange();
    return {found: results.filter(({state}) => state === 'connected').length, results};
  };
  running = run().finally(() => {
    running = null;
  });
  return running;
};
