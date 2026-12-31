import {chipseaWeightKg, fromHex, isUuid16, round, u16be, uuid16, xorOf} from './bytes';

// OKOK / Chipsea scales. Most only broadcast: the reading is inside the advertisement.
const V20 = 0x20ca;
const V11 = 0x11ca;
const VF0 = 0xf0ff;

const ohms = (bytes, at) => {
  const value = u16be(bytes, at) / 10;
  return value > 0 ? value : undefined;
};

const decodeV20 = bytes => {
  if (bytes.length !== 19 || xorOf(bytes, 0, 12, 0x20) !== bytes[12]) return null;
  return {
    weightKg: u16be(bytes, 8) / (bytes[6] & 4 ? 100 : 10),
    impedance: ohms(bytes, 10),
    stable: Boolean(bytes[6] & 1),
  };
};

// These two never say that the weight settled; the session waits for repeated equal values.
const decodeV11 = bytes => {
  if (bytes.length !== 23 || xorOf(bytes, 0, 16, 0xca ^ 0x11) !== bytes[16]) return null;
  return {weightKg: chipseaWeightKg(bytes[3], bytes[4], bytes[9]), stable: null};
};
const decodeVF0 = bytes => (bytes.length < 4 ? null : {weightKg: ((bytes[3] << 8) | bytes[2]) / 10, stable: null});

const decodeC0 = (bytes, advert) => {
  if (bytes.length < 13) return null;
  // The frame repeats the scale's own address; without it any device using this id would match.
  const own = bytes.slice(7, 13).map(byte => byte.toString(16).padStart(2, '0')).join(':');
  const known = /^(adv|bb-am|okok)/i.test(advert.name || '');
  if (own !== String(advert.address || '').toLowerCase() && !known) return null;
  return {
    weightKg: chipseaWeightKg(bytes[0], bytes[1], bytes[6]),
    impedance: ohms(bytes, 2),
    stable: Boolean(bytes[6] & 1),
  };
};

export const okokBroadcast = {
  id: 'okok',
  brand: 'OKOK',
  decodeAdvert(advert) {
    for (const {id, hex} of advert.manufacturer || []) {
      const bytes = fromHex(hex);
      const reading =
        id === V20 ? decodeV20(bytes)
        : id === V11 ? decodeV11(bytes)
        : id === VF0 ? decodeVF0(bytes)
        : (id & 0xff) === 0xc0 ? decodeC0(bytes, advert)
        : null;
      if (reading) return {...reading, weightKg: round(reading.weightKg)};
    }
    return null;
  },
};

const composition = (bytes, at) => ({
  bodyFatPercent: u16be(bytes, at) / 10,
  waterPercent: u16be(bytes, at + 2) / 10,
  musclePercent: u16be(bytes, at + 4) / 10,
  basalKcal: u16be(bytes, at + 6),
  visceralFat: u16be(bytes, at + 8) / 10,
  boneKg: bytes[at + 10] / 10,
});

const measured = (weightKg, stable, extra = {}) => ({weightKg: round(weightKg), stable, ...(stable ? extra : {})});

/** Frames start with 0xCA; long measurements arrive split in numbered pieces. */
export const createChipseaParser = () => {
  let pieces = {};
  return hex => {
    const bytes = fromHex(hex);
    if (bytes.length < 7 || bytes[0] !== 0xca) return null;
    if (bytes[1] === 0x10) {
      const stable = Boolean(bytes[4] & 1);
      return measured(chipseaWeightKg(bytes[5], bytes[6], bytes[4]), stable, bytes.length >= 18 ? composition(bytes, 7) : {});
    }
    if (bytes[1] !== 0x11) return null;
    if (bytes[3] <= 1) {
      return bytes.length < 12 ? null : measured(chipseaWeightKg(bytes[5], bytes[6], bytes[11]), bytes[3] === 1);
    }
    if (bytes[3] !== 18) return null; // 19 = old readings kept by the scale: not today's weight.
    const length = bytes[2] - 2;
    const index = bytes[4] >> 4;
    const total = bytes[4] & 15;
    if (length < 0 || bytes.length < 5 + length || !index || index > total) return null;
    if (index === 1) pieces = {};
    pieces[index] = bytes.slice(5, 5 + length);
    if (index !== total) return null;
    const ordered = Array.from({length: total}, (_, position) => pieces[position + 1]);
    pieces = {};
    if (ordered.some(piece => !piece)) return null;
    const payload = ordered.flat();
    if (payload.length < 23) return null;
    return measured(chipseaWeightKg(payload[10], payload[11], payload[4]), Boolean(payload[4] & 1), composition(payload, 12));
  };
};

/** Date sent on connection; profile bytes stay neutral, so the scale's composition is not used from it. */
export const chipseaHello = (now = new Date()) => {
  const frame = [
    0xca, 0x10, 14, 1,
    now.getFullYear() % 100, now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(),
    0, 0, 0, 1, 1, 30, 170,
  ];
  return [...frame, xorOf(frame, 1, 17), 0, 0].map(byte => byte.toString(16).padStart(2, '0')).join('');
};

export const chipseaGatt = {
  id: 'chipsea',
  brand: 'Chipsea',
  services: [uuid16('fff0')],
  matches: advert => /^chipsea-ble$/i.test((advert.name || '').trim()),
  // The neutral profile would make the scale compute someone else's body fat: keep only the weight.
  createParser() {
    const parse = createChipseaParser();
    return ({characteristic, hex}) => {
      if (!isUuid16(characteristic, 'fff1')) return null;
      const reading = parse(hex);
      return reading && {weightKg: reading.weightKg, stable: reading.stable};
    };
  },
  hello: () => ({service: uuid16('fff0'), characteristic: uuid16('fff2'), hex: chipseaHello()}),
};
