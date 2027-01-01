import {fromHex, isUuid16, uuid16} from '../scales/bytes';

// Watches of the UTE family (GloryFit app), such as the LIGE BW0408. Commands go to 33f1 and the
// answer comes on 33f2, starting with the same byte.
export const UTE = Object.freeze({
  id: 'ute',
  service: uuid16('55ff'),
  write: uuid16('33f1'),
  notify: uuid16('33f2'),
  dataService: uuid16('56ff'),
  dataWrite: uuid16('34f1'),
  dataNotify: uuid16('34f2'),
});

const VERSION = 'a1';
const BATTERY = 'a2';
const TIME = 'a3';
// Nothing else ever leaves the phone: the same family has reset and firmware commands.
const ALLOWED = [VERSION, BATTERY, TIME];

export const assertAllowed = frame => {
  if (!ALLOWED.includes(String(frame).slice(0, 2).toLowerCase())) throw new Error('Command not allowed');
  return frame;
};

const has = (services, service, characteristic) =>
  (services || []).some(
    item => item.uuid.toLowerCase() === service && item.characteristics.some(({uuid}) => uuid.toLowerCase() === characteristic),
  );

/** Decided by what the watch really offers after connecting, never by its name. */
export const isUte = services =>
  has(services, UTE.service, UTE.write) &&
  has(services, UTE.service, UTE.notify) &&
  has(services, UTE.dataService, UTE.dataWrite) &&
  has(services, UTE.dataService, UTE.dataNotify);

/** Only to show likely watches first in the search. */
export const looksLikeUte = ({name, services}) =>
  (services || []).some(uuid => isUuid16(uuid, '55ff') || isUuid16(uuid, '56ff')) || /lige|bw0408|gloryfit/i.test(name || '');

const byte = value => value.toString(16).padStart(2, '0');

/** The watch has no time zone: it shows exactly the local clock of the phone. */
export const timeFrame = date =>
  TIME +
  date.getFullYear().toString(16).padStart(4, '0') +
  [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()].map(byte).join('');

export const versionFrame = () => VERSION;
export const batteryFrame = () => BATTERY;

export const isAnswerTo = (frame, answer) => String(answer).slice(0, 2).toLowerCase() === frame.slice(0, 2);

export const decodeVersion = answer => {
  const bytes = fromHex(answer);
  if (bytes[0] !== 0xa1) return null;
  const text = String.fromCharCode(...bytes.slice(1).filter(code => code > 31 && code < 127)).trim();
  return text || null;
};

export const decodeBattery = answer => {
  const bytes = fromHex(answer);
  if (bytes[0] !== 0xa2 || bytes.length < 2 || bytes[1] > 100) return null;
  return {level: bytes[1], charging: bytes[2] === 1};
};
