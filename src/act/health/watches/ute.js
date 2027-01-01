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

const TIME = 'a3';
const OXYGEN_EVERY_MIN = 30;

export const versionFrame = () => 'a1';
export const batteryFrame = () => 'a2';
/** Kilometres and a 24-hour clock. */
export const unitsFrame = () => 'a00101';
export const autoHeartRateFrame = () => 'f701';
export const autoOxygenFrame = () => `340301${OXYGEN_EVERY_MIN.toString(16).padStart(4, '0')}`;

// Known limits of the family; a goal outside them is not sent rather than changed.
export const stepsGoalFrame = steps =>
  Number.isInteger(steps) && steps >= 1000 && steps <= 30000 ? `3f0401${steps.toString(16).padStart(8, '0')}` : null;

export const HISTORY = Object.freeze({steps: 'b2fa', heartRate: 'f7fa', oxygen: '34fa', sleep: '3101'});

// Whole frames, not only first bytes: nothing else ever leaves the phone. The same family has reset
// (ad), power and firmware commands, and the profile one (a9) would also overwrite screen time,
// wrist gesture and alerts, which cannot be read back.
const ALLOWED = [
  /^a[12]$/,
  /^a3[0-9a-f]{14}$/,
  /^a00101$/,
  /^f701$/,
  /^34030100[0-9a-f]{2}$/,
  /^3f04010000[0-9a-f]{4}$/,
  ...Object.values(HISTORY).map(frame => new RegExp(`^${frame}$`)),
];

export const assertAllowed = frame => {
  if (!ALLOWED.some(pattern => pattern.test(frame))) throw new Error('Command not allowed');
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

// These first bytes serve several commands: the second one tells them apart.
const SHARED = ['34', '3f', 'f7'];

export const isAnswerTo = (frame, answer) => {
  const length = SHARED.includes(frame.slice(0, 2)) ? 4 : 2;
  return String(answer).slice(0, length).toLowerCase() === frame.slice(0, length);
};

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
