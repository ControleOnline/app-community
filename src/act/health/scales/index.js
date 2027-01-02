import {chipseaGatt, okokBroadcast} from './chipsea';
import {standardGatt} from './standard';
import {xiaomiBroadcast} from './xiaomi';

const BROADCAST = [xiaomiBroadcast, okokBroadcast];
const GATT = [chipseaGatt, standardGatt];

/** What the app knows about an advertisement: a reading, a scale to connect to, or nothing. */
export const recognizeAdvert = advert => {
  for (const protocol of BROADCAST) {
    const reading = protocol.decodeAdvert(advert);
    if (reading) return {protocol, reading, mode: 'broadcast'};
  }
  const protocol = GATT.find(candidate => candidate.matches(advert));
  return protocol ? {protocol, reading: null, mode: 'connect'} : null;
};

const MIN_KG = 2;
const MAX_KG = 300;
const REPEATS = 3;
const SETTLE_MS = 1500;

export const isPlausibleWeight = weightKg => Number.isFinite(weightKg) && weightKg >= MIN_KG && weightKg <= MAX_KG;

/**
 * Accepts only a settled weight. Scales that report it are trusted; for the others the same
 * value must repeat for a while.
 */
export const createStabilizer = () => {
  let candidate = null;
  return (reading, at = Date.now()) => {
    if (!reading || !isPlausibleWeight(reading.weightKg)) {
      candidate = null;
      return null;
    }
    if (reading.stable === true) return reading;
    if (reading.stable === false) return null;
    if (candidate?.weightKg !== reading.weightKg) candidate = {weightKg: reading.weightKg, since: at, count: 0};
    candidate.count += 1;
    return candidate.count >= REPEATS && at - candidate.since >= SETTLE_MS ? {...reading, stable: true} : null;
  };
};
