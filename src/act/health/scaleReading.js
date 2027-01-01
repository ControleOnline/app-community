import AsyncStorage from '@react-native-async-storage/async-storage';
import {withComposition} from './bia';
import {readBodyProfile} from './bodyProfile';
import {currentPersonId, syncMetrics} from './healthApi';
import {share, toShared} from './healthShare';
import {fromScale} from './metrics';
import {enqueue, flush} from './outbox';

export const scaleDevice = ({address, name, protocol}) => ({
  provider: 'ble',
  identifier: address,
  kind: 'scale',
  name: name || protocol.brand || 'Balança',
  brand: protocol.brand,
  handler: protocol.id,
});

// A scale repeats the same weighing for a while: reading it again updates it instead of adding one.
const SAME_WEIGHING_MS = 120000;
const lastKey = personId => `act-health-last-weighing:${personId}`;

const readLast = async personId => {
  try {
    return JSON.parse((await AsyncStorage.getItem(lastKey(personId))) || 'null');
  } catch {
    return null;
  }
};

const store = async (personId, scale, reading, at) => {
  const complete = withComposition(reading, await readBodyProfile(personId), at);
  await enqueue(personId, scaleDevice(scale), fromScale(complete, {address: scale.address, at}));
  // Health Connect gets only what the scale measured, not the estimates.
  share(personId, toShared(fromScale(reading, {address: scale.address, at}), {device: 'scale'}));
  const {protocol, address, name} = scale;
  const kept = {address, name, protocol: {id: protocol.id, brand: protocol.brand}};
  await AsyncStorage.setItem(lastKey(personId), JSON.stringify({scale: kept, reading, at}));
  return {...(await flush(personId, syncMetrics)), reading: complete};
};

const loggedPerson = () => {
  const personId = currentPersonId();
  if (!personId) throw new Error('logged_out');
  return personId;
};

/** Stores first, sends after: a weighing is never lost for lack of signal. */
export const saveScaleReading = async (scale, reading, at = Date.now()) => {
  const personId = loggedPerson();
  const last = await readLast(personId);
  const again =
    last &&
    last.scale.address === scale.address &&
    last.reading.weightKg === reading.weightKg &&
    at - last.at < SAME_WEIGHING_MS;
  return store(personId, scale, again ? {...last.reading, ...reading} : reading, again ? last.at : at);
};

/** After height and sex are informed: completes the last weighing, under the same identifiers. */
export const completeLastWeighing = async () => {
  const personId = loggedPerson();
  const last = await readLast(personId);
  return last ? store(personId, last.scale, last.reading, last.at) : null;
};

/** Text for support. Bluetooth addresses are cut and names dropped: nothing identifies the person. */
export const buildDiagnostic = (adverts, frames = []) => {
  const lines = adverts.slice(0, 40).map(advert =>
    [
      `aparelho …${String(advert.address).slice(-5)} sinal ${advert.rssi}`,
      ...(advert.services || []).map(uuid => `  serviço ${uuid}`),
      ...(advert.manufacturer || []).map(({id, hex}) => `  fabricante 0x${id.toString(16).padStart(4, '0')} ${hex}`),
      ...(advert.serviceData || []).map(({uuid, hex}) => `  dados ${uuid} ${hex}`),
    ].join('\n'),
  );
  return [
    'On Act: diagnóstico de balança',
    ...lines,
    ...(frames.length ? ['mensagens:', ...frames.slice(-60).map(({characteristic, hex}) => `  ${characteristic} ${hex}`)] : []),
  ].join('\n');
};
