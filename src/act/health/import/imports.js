import {currentPersonId, deleteMetric, fetchDevices, fetchMetrics, removeDevice, syncMetrics} from '../healthApi';
import {pendingFor} from '../outbox';
import {SAME_MOMENT_MS, alreadyWeighed, buildPlan} from './plan';

// Each import is a device of its own, so the account itself remembers what it brought: undoing works
// after closing the app and on another phone.
export const OKOK_IMPORT = Object.freeze({provider: 'csv', kind: 'scale', name: 'OKOK', handler: 'okok'});
export const HISTORY_IMPORT = Object.freeze({provider: 'health_connect', kind: 'scale', handler: 'health_connect_history'});
const HANDLERS = [OKOK_IMPORT.handler, HISTORY_IMPORT.handler];
const BATCH = 500;
const PARALLEL_DELETES = 5;

export const isImport = device => HANDLERS.includes(device?.handler);

export const newImport = (source, now = Date.now()) => ({
  ...source,
  identifier: `${source.handler}:${new Date(now).toISOString().replace(/\D/g, '').slice(0, 14)}:${Math.random().toString(36).slice(2, 8)}`,
});

/** Compares the weighings with the account; other measures are only read when a weighing is already there. */
export const planImport = async weighings => {
  if (!weighings.length) return buildPlan([], []);
  const after = new Date(Math.min(...weighings.map(({at}) => at)) - SAME_MOMENT_MS).toISOString();
  const read = async type => (await fetchMetrics({type, after})).map(row => ({...row, type}));
  const waiting = (await pendingFor(currentPersonId())).map(({metric}) => metric);
  const rows = [...(await read('weight')), ...waiting];
  const matched = alreadyWeighed(weighings, rows.filter(({type}) => type === 'weight'));
  const withoutWeight = weighings.filter(({metrics}) => !metrics.some(({type}) => type === 'weight'));
  const types = new Set([...matched, ...withoutWeight].flatMap(({metrics}) => metrics.map(({type}) => type)));
  types.delete('weight');
  for (const type of types) rows.push(...(await read(type)));
  return buildPlan(weighings, rows);
};

/** Batches never cut a weighing in half. */
export const toBatches = (weighings, size = BATCH) => {
  const batches = [];
  let current = null;
  weighings.forEach(({metrics}) => {
    if (!current || current.length + metrics.length > size) batches.push((current = []));
    current.push(...metrics);
  });
  return batches;
};

/** Sends everything. After a failure, calling again with the same device and `state` goes on from there. */
export const sendImport = async (device, weighings, state = {sent: 0, refused: []}, onProgress = () => {}) => {
  const batches = toBatches(weighings);
  while (state.sent < batches.length) {
    const response = await syncMetrics({device, metrics: batches[state.sent]});
    state.refused.push(...(response?.errors || []).map(({error}) => error));
    state.sent++;
    onProgress(state.sent / batches.length);
  }
  return state;
};

export const listImports = async () =>
  (await fetchDevices()).filter(isImport).sort((a, b) => new Date(b.creationDate) - new Date(a.creationDate));

/** Every measurement an import brought and that is still linked to it. */
export const readImport = device => fetchMetrics({device: device.id});

export const countWeighings = rows => new Set(rows.map(({measuredAt}) => measuredAt)).size;

const isGone = error => Number(error?.status || error?.code) === 404;

/** Deletes only what the import brought, then its entry. Interrupted, the next try deletes the rest. */
export const undoImport = async (device, onProgress = () => {}) => {
  const rows = await readImport(device);
  let next = 0;
  let deleted = 0;
  const work = async () => {
    while (next < rows.length) {
      const {id} = rows[next++];
      await deleteMetric(id).catch(error => {
        if (!isGone(error)) throw error;
      });
      onProgress(++deleted / rows.length);
    }
  };
  await Promise.all(Array.from({length: PARALLEL_DELETES}, work));
  if ((await readImport(device)).length) throw new Error('undo_incomplete');
  await removeDevice(device.id);
  return {measurements: deleted, weighings: countWeighings(rows)};
};
