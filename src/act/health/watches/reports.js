import AsyncStorage from '@react-native-async-storage/async-storage';

// Only the newest report of each watch waits: it replaces the one that could not be sent.
const keyOf = personId => `act-health-watch-reports:${personId}`;

const read = async personId => {
  try {
    return JSON.parse((await AsyncStorage.getItem(keyOf(personId))) || '{}');
  } catch {
    return {};
  }
};

// An API without this address answers 404: it is asked again only the next day.
const PAUSE_MS = 24 * 60 * 60 * 1000;
const pausedKey = personId => `act-health-watch-reports-paused:${personId}`;

const isRefused = error => [400, 413, 422].includes(Number(error?.status || error?.code));

let queue = Promise.resolve();
const exclusive = task => {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
};

export const keepReport = (personId, body) =>
  exclusive(async () => AsyncStorage.setItem(keyOf(personId), JSON.stringify({...(await read(personId)), [body.identifier]: body})));

/** Returns the watches whose report reached the account. Anything but a refusal waits on the phone. */
export const sendReports = (personId, send) =>
  exclusive(async () => {
    const paused = Number(await AsyncStorage.getItem(pausedKey(personId)));
    if (paused && Math.abs(Date.now() - paused) < PAUSE_MS) return [];
    const waiting = await read(personId);
    const sent = [];
    for (const [identifier, body] of Object.entries(waiting)) {
      try {
        await send(body);
        sent.push(identifier);
        delete waiting[identifier];
      } catch (error) {
        if (isRefused(error)) delete waiting[identifier];
        if (Number(error?.status || error?.code) === 404) {
          await AsyncStorage.setItem(pausedKey(personId), String(Date.now()));
          break;
        }
      }
    }
    await AsyncStorage.setItem(keyOf(personId), JSON.stringify(waiting));
    return sent;
  });
