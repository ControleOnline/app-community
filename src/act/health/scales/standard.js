import {fromHex, isUuid16, LB_TO_KG, round, u16le, uuid16} from './bytes';

// Bluetooth SIG Weight Scale (0x181D) and Body Composition (0x181B) services, used by many brands.
const weightOf = (raw, imperial) => (imperial ? raw * 0.01 * LB_TO_KG : raw * 0.005);
const massOf = (bytes, at, imperial) => round(weightOf(u16le(bytes, at), imperial));

/** Weight Measurement (0x2A9D). A scale only indicates it when the weighing is finished. */
export const decodeWeightMeasurement = hex => {
  const bytes = fromHex(hex);
  if (bytes.length < 3 || u16le(bytes, 1) === 0xffff) return null;
  return {weightKg: massOf(bytes, 1, Boolean(bytes[0] & 1)), stable: true};
};

/** Body Composition Measurement (0x2A9C): optional fields appear in the order of the flag bits. */
export const decodeBodyComposition = hex => {
  const bytes = fromHex(hex);
  if (bytes.length < 4) return null;
  const flags = u16le(bytes, 0);
  const imperial = Boolean(flags & 1);
  let at = 4;
  const reading = {stable: true};
  if (u16le(bytes, 2) !== 0xffff) reading.bodyFatPercent = u16le(bytes, 2) / 10;
  const field = (bit, size, read) => {
    if (!(flags & (1 << bit))) return;
    if (at + size <= bytes.length) read(at);
    at += size;
  };
  const skip = () => {};
  field(1, 7, skip);
  field(2, 1, skip);
  field(3, 2, position => (reading.basalKcal = Math.round(u16le(bytes, position) / 4.184)));
  field(4, 2, position => (reading.musclePercent = u16le(bytes, position) / 10));
  field(5, 2, position => (reading.muscleKg = massOf(bytes, position, imperial)));
  field(6, 2, position => (reading.leanKg = massOf(bytes, position, imperial)));
  field(7, 2, skip);
  field(8, 2, position => (reading.waterKg = massOf(bytes, position, imperial)));
  field(9, 2, position => (reading.impedance = u16le(bytes, position) / 10));
  field(10, 2, position => (reading.weightKg = massOf(bytes, position, imperial)));
  return reading;
};

export const standardGatt = {
  id: 'bluetooth-sig',
  brand: '',
  services: [uuid16('181d'), uuid16('181b')],
  matches: advert => (advert.services || []).some(uuid => isUuid16(uuid, '181d') || isUuid16(uuid, '181b')),
  // Weight and composition arrive in separate messages: the composition completes the weight.
  createParser() {
    let last = {};
    return ({characteristic, hex}) => {
      const reading = isUuid16(characteristic, '2a9d') ? decodeWeightMeasurement(hex)
        : isUuid16(characteristic, '2a9c') ? decodeBodyComposition(hex)
        : null;
      if (!reading) return null;
      last = {...last, ...reading};
      return last.weightKg ? {...last} : null;
    };
  },
};
