import AsyncStorage from '@react-native-async-storage/async-storage';
import {currentPersonId, syncMetrics} from './healthApi';
import {share} from './healthShare';
import {fromHealthConnect} from './metrics';
import {healthConnect} from './native';
import {enqueue, flush} from './outbox';

export const WATCH_DEVICE = Object.freeze({
  provider: 'health_connect',
  identifier: 'health_connect',
  kind: 'watch',
  name: 'Health Connect',
  handler: 'health_connect',
});

const DAY = 24 * 60 * 60 * 1000;
const FIRST_READ_DAYS = 30;
// Watches deliver late: every sync rereads the last days. Repeated ids only update.
const REREAD_DAYS = 3;
const lastReadKey = personId => `act-health-last-read:${personId}`;
const HOUR = 60 * 60 * 1000;
let lastTry = 0;

/** Reads Health Connect and sends it. Returns what the screen needs to explain the result. */
export const syncWatch = async (now = Date.now()) => {
  const personId = currentPersonId();
  if (!personId) return {state: 'logged_out'};
  const status = await healthConnect.status();
  if (status.sdk !== 'available') return {state: status.sdk};
  if (!status.granted) return {state: 'permission'};

  const last = Number(await AsyncStorage.getItem(lastReadKey(personId)));
  const since = last ? last - REREAD_DAYS * DAY : now - FIRST_READ_DAYS * DAY;
  const metrics = fromHealthConnect((await healthConnect.read(since)).records);
  if (metrics.length) await enqueue(personId, WATCH_DEVICE, metrics);
  const result = await flush(personId, syncMetrics);
  if (result.error) return {state: 'offline', found: metrics.length, pending: result.pending, error: result.error};
  if (metrics.length) await AsyncStorage.setItem(lastReadKey(personId), String(now));
  return {state: metrics.length ? 'done' : 'empty', found: metrics.length, refused: result.refused, status};
};

/** Covers phones without background access: opening the app syncs when the last one is an hour old. */
export const syncWatchIfDue = async (now = Date.now()) => {
  if (now - lastTry < HOUR) return null;
  lastTry = now;
  return syncWatch(now);
};

/** Uploads readings that were waiting for a connection. */
export const sendPending = async () => {
  const personId = currentPersonId();
  if (!personId) return {sent: 0, refused: [], pending: 0};
  share(personId, []); // a copy that Health Connect refused before
  return flush(personId, syncMetrics);
};
