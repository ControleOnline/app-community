import {round} from './scales/bytes';
import {toIsoLocal} from './time';

const AWAKE_STAGES = new Set([1, 3, 7]); // awake, out of bed, awake in bed
const MINUTE = 60 * 1000;

const sleepMinutes = record => {
  const asleep = (record.stages || [])
    .filter(({stage}) => !AWAKE_STAGES.has(stage))
    .reduce((total, {start, end}) => total + (end - start), 0);
  return Math.round((asleep > 0 ? asleep : record.end - record.start) / MINUTE);
};

/** Health Connect records -> API metrics. Day totals keep one id per day, so a later sync updates them. */
export const fromHealthConnect = records =>
  (records || [])
    .map(record => {
      if (record.day) {
        return {
          type: record.type,
          value: round(record.value, record.type === 'steps' ? 0 : 1),
          measuredAt: toIsoLocal(record.start),
          endAt: toIsoLocal(record.end),
          externalId: `hc:${record.type}:${record.day}`,
        };
      }
      if (record.type === 'sleep') {
        return {
          type: 'sleep_duration',
          value: sleepMinutes(record),
          measuredAt: toIsoLocal(record.start),
          endAt: toIsoLocal(record.end),
          externalId: `hc:${record.id}`,
        };
      }
      return {
        type: record.type,
        value: round(record.value),
        measuredAt: toIsoLocal(record.start),
        externalId: `hc:${record.id}`,
      };
    })
    .filter(metric => Number.isFinite(metric.value) && metric.value > 0);

const share = (weightKg, percent) => (percent > 0 ? round((weightKg * percent) / 100) : undefined);

/** A settled scale reading -> API metrics. Nothing is estimated here (see bia.js). */
export const fromScale = (reading, {address, at = Date.now()}) => {
  const externalId = `ble:${String(address).replace(/[^0-9a-f]/gi, '').toUpperCase()}:${Math.floor(at / 1000)}`;
  const values = {
    weight: reading.weightKg,
    impedance: reading.impedance,
    bmi: reading.bmi,
    body_fat: reading.bodyFatPercent,
    muscle_mass: reading.muscleKg ?? share(reading.weightKg, reading.musclePercent),
    lean_body_mass: reading.leanKg,
    body_water_mass: reading.waterKg ?? share(reading.weightKg, reading.waterPercent),
    bone_mass: reading.boneKg,
    visceral_fat: reading.visceralFat,
    basal_metabolic_rate: reading.basalKcal,
  };
  return Object.entries(values)
    .filter(([, value]) => Number.isFinite(value) && value > 0)
    .map(([type, value]) => ({type, value: round(value), measuredAt: toIsoLocal(at), externalId}));
};
