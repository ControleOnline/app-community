import AsyncStorage from '@react-native-async-storage/async-storage';

// The watches of each person on this phone. The address is the identity: two equal models never mix.
const keyOf = personId => `act-health-watches:${personId}`;
const DEFAULT_NAME = 'LIGE BW0408';

export const listWatches = async personId => {
  try {
    return JSON.parse((await AsyncStorage.getItem(keyOf(personId))) || '[]');
  } catch {
    return [];
  }
};

// Two watches answer at the same time: changes are applied one after the other, over the latest list.
let queue = Promise.resolve();
const change = (personId, update) => {
  const next = queue.then(async () => {
    const watches = update(await listWatches(personId));
    await AsyncStorage.setItem(keyOf(personId), JSON.stringify(watches));
    return watches;
  });
  queue = next.catch(() => {});
  return next;
};

/** "BW0408(ID-1234)" -> "LIGE BW0408"; the second equal one becomes "LIGE BW0408 2". */
export const nameFor = (advertised, taken) => {
  const clean = String(advertised || '').replace(/\s*\(ID-[^)]*\)\s*$/i, '').trim();
  const base = !clean || /bw0408/i.test(clean) ? DEFAULT_NAME : clean;
  let name = base;
  for (let number = 2; taken.includes(name); number++) name = `${base} ${number}`;
  return name;
};

export const addWatch = (personId, {address, name}) =>
  change(personId, watches =>
    watches.some(watch => watch.address === address)
      ? watches
      : [...watches, {address, name: nameFor(name, watches.map(watch => watch.name))}],
  );

export const updateWatch = (personId, address, patch) =>
  change(personId, watches => watches.map(watch => (watch.address === address ? {...watch, ...patch} : watch)));

export const removeWatch = (personId, address) => change(personId, watches => watches.filter(watch => watch.address !== address));
