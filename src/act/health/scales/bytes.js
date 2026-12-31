export const LB_TO_KG = 0.45359237;
const JIN_TO_KG = 0.5;

export const fromHex = hex => (String(hex || '').match(/../g) || []).map(byte => parseInt(byte, 16));
export const u16be = (bytes, at) => (bytes[at] << 8) | bytes[at + 1];
export const u16le = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
export const xorOf = (bytes, from, to, seed = 0) => bytes.slice(from, to).reduce((total, byte) => total ^ byte, seed);
export const round = (value, digits = 2) => Number(Number(value).toFixed(digits));

/** 16-bit Bluetooth UUIDs in their full form ("181d" matches "0000181d-0000-1000-8000-00805f9b34fb"). */
export const isUuid16 = (uuid, short) =>
  String(uuid || '').toLowerCase() === `0000${short}-0000-1000-8000-00805f9b34fb`;
export const uuid16 = short => `0000${short}-0000-1000-8000-00805f9b34fb`;

/**
 * Weight field shared by the Chipsea/OKOK protocols: `flags` bits 1-2 give the decimals
 * (1 = none, 2 = two, otherwise one) and bits 3-4 the unit (0 kg, 1 jin, 2 lb, 3 stone + pounds).
 */
export const chipseaWeightKg = (high, low, flags) => {
  const decimals = {1: 0, 2: 2}[(flags >> 1) & 3] ?? 1;
  const divider = 10 ** decimals;
  const unit = (flags >> 3) & 3;
  if (unit === 3) return (high * 14 + low / divider) * LB_TO_KG;
  const value = ((high << 8) | low) / divider;
  if (unit === 1) return value * JIN_TO_KG;
  return unit === 2 ? value * LB_TO_KG : value;
};
