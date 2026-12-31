import {fromHex, isUuid16, LB_TO_KG, round, u16le} from './bytes';

// Xiaomi Mi Scale (service data 0x181D, 10 bytes) and Mi Body Composition Scale (0x181B, 13 bytes).
// Kilograms come doubled and jin (half a kilogram) with two decimals: both end up as raw / 200.
const toKg = (raw, pounds) => (pounds ? (raw / 100) * LB_TO_KG : raw / 200);

const decodeV1 = bytes => {
  if (bytes.length !== 10) return null;
  const status = bytes[0];
  return {
    weightKg: toKg(u16le(bytes, 1), status & 0x01),
    stable: Boolean(status & 0x20) && !(status & 0x80),
  };
};

const decodeV2 = bytes => {
  if (bytes.length !== 13) return null;
  const status = bytes[1];
  const impedance = u16le(bytes, 9);
  return {
    weightKg: toKg(u16le(bytes, 11), bytes[0] & 0x01),
    impedance: status & 0x02 && impedance > 0 && impedance < 3000 ? impedance : undefined,
    stable: Boolean(status & 0x20) && !(status & 0x80),
  };
};

export const xiaomiBroadcast = {
  id: 'xiaomi',
  brand: 'Xiaomi',
  decodeAdvert(advert) {
    for (const {uuid, hex} of advert.serviceData || []) {
      const bytes = fromHex(hex);
      const reading = isUuid16(uuid, '181d') ? decodeV1(bytes) : isUuid16(uuid, '181b') ? decodeV2(bytes) : null;
      if (reading) return {...reading, weightKg: round(reading.weightKg)};
    }
    return null;
  },
};
