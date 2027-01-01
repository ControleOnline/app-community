import AsyncStorage from '@react-native-async-storage/async-storage';
import {healthConnect} from './native';

// Readings of the watch and of the scale also go to Health Connect when the person turns it on.
// They wait here until it accepts them.
const enabledKey = personId => `act-health-share:${personId}`;
const queueKey = personId => `act-health-share-queue:${personId}`;
const MAX_WAITING = 5000;
const TYPES = ['weight', 'body_fat', 'steps', 'heart_rate', 'oxygen_saturation'];

export const isSharing = async personId => (await AsyncStorage.getItem(enabledKey(personId))) === '1';

/** Turning it on asks for the write permissions; without all of them it stays off. */
export const setSharing = async (personId, wanted) => {
  const allowed = wanted && ((await healthConnect.status()).writeGranted || (await healthConnect.requestWritePermissions()).writeGranted);
  await AsyncStorage.setItem(enabledKey(personId), allowed ? '1' : '0');
  return Boolean(allowed);
};

const time = iso => new Date(iso).getTime();

/** The stable id of the API is also the one of Health Connect; the newest version wins there. */
export const toShared = (metrics, {device, sessions = [], now = Date.now()}) => [
  ...metrics
    .filter(({type}) => TYPES.includes(type))
    .map(({type, value, measuredAt, endAt, externalId}) => ({
      // A scale reading uses one id for all its measures.
      id: `${externalId}:${type}`,
      version: now,
      device,
      type,
      value: type === 'steps' || type === 'heart_rate' ? Math.round(value) : value,
      start: time(measuredAt),
      ...(endAt ? {end: time(endAt)} : {}),
    })),
  ...sessions.map(({start, end, stages, externalId}) => ({id: externalId, version: now, device, type: 'sleep', start, end, stages})),
];

let queue = Promise.resolve();

/** Never fails the caller: the account already has the readings, this is a copy. */
export const share = (personId, records) => {
  queue = queue
    .then(async () => {
      if (!(await isSharing(personId))) return;
      const waiting = JSON.parse((await AsyncStorage.getItem(queueKey(personId))) || '[]');
      const all = [...new Map([...waiting, ...records].map(record => [record.id, record])).values()].slice(-MAX_WAITING);
      if (!all.length) return;
      await AsyncStorage.setItem(queueKey(personId), JSON.stringify(all));
      await healthConnect.write(all);
      await AsyncStorage.removeItem(queueKey(personId));
    })
    .catch(() => {});
  return queue;
};
