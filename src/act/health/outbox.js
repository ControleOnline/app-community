import AsyncStorage from '@react-native-async-storage/async-storage';

// Readings wait on the phone until the API confirms them. The key carries the person, so another
// login on the same phone never uploads (or sees) someone else's data.
const keyOf = personId => `act-health-outbox:${personId}`;
export const BATCH = 500;

const read = async personId => {
  try {
    return JSON.parse((await AsyncStorage.getItem(keyOf(personId))) || '[]');
  } catch {
    return [];
  }
};
const write = (personId, items) =>
  items.length ? AsyncStorage.setItem(keyOf(personId), JSON.stringify(items)) : AsyncStorage.removeItem(keyOf(personId));

let queue = Promise.resolve();
const exclusive = task => {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
};

export const pendingFor = personId => read(personId);

export const enqueue = (personId, device, metrics) =>
  exclusive(async () => {
    const items = await read(personId);
    // The newest value of the same reading replaces the waiting one.
    const fresh = new Set(metrics.map(({type, externalId}) => `${type}|${externalId}`));
    const kept = items.filter(({metric}) => !fresh.has(`${metric.type}|${metric.externalId}`));
    await write(personId, [...kept, ...metrics.map(metric => ({device, metric}))]);
  });

const isRefused = error => Number(error?.status || error?.code) === 400 || Number(error?.status || error?.code) === 422;

/** Sends everything that waits, grouped by device. Network and login errors keep the data. */
export const flush = (personId, send) =>
  exclusive(async () => {
    const summary = {sent: 0, refused: [], pending: 0};
    let items = await read(personId);
    while (items.length) {
      const {device} = items[0];
      const same = items.filter(item => item.device.identifier === device.identifier && item.device.provider === device.provider);
      const batch = same.slice(0, BATCH);
      let failure;
      try {
        const response = await send({device, metrics: batch.map(({metric}) => metric)});
        const errors = response?.errors || [];
        summary.sent += batch.length - errors.length;
        summary.refused.push(...errors.map(({error}) => error));
      } catch (error) {
        if (!isRefused(error)) failure = error;
        else summary.refused.push(error.message);
      }
      if (failure) {
        summary.pending = items.length;
        summary.error = failure;
        return summary;
      }
      const done = new Set(batch);
      items = items.filter(item => !done.has(item));
      await write(personId, items);
    }
    return summary;
  });
