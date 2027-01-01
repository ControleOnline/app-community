import {round} from './scales/bytes';

// Body composition from the scale's impedance, with published equations. Most scales only send
// weight and impedance; their makers' apps compute the rest with their own (closed) formulas, so
// these values are estimates and differ from those apps.
// - Fat-free mass and body water: Sun SS et al., Am J Clin Nutr 2003;77:331-40.
// - Skeletal muscle: Janssen I et al., J Appl Physiol 2000;89:465-71.
// - Basal metabolism: Katch-McArdle, 370 + 21.6 x fat-free mass.
// Bone mass and visceral fat have no published equation: only the scale can inform them.
const SEXES = ['male', 'female'];
const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

export const ageAt = (birthDate, at) => {
  const birth = new Date(birthDate || '');
  const today = new Date(at);
  if (Number.isNaN(birth.getTime())) return null;
  const before =
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate());
  const age = today.getUTCFullYear() - birth.getUTCFullYear() - (before ? 1 : 0);
  return within(age, 10, 110) ? age : null;
};

export const isValidProfile = profile => within(profile?.heightCm, 100, 230) && SEXES.includes(profile?.sex);

/** Only what the equations support: BMI needs height; the rest also needs sex and impedance. */
export const estimateComposition = ({weightKg, impedance}, profile, at = Date.now()) => {
  if (!within(weightKg, 20, 300) || !within(profile?.heightCm, 100, 230)) return {};
  const values = {bmi: round(weightKg / (profile.heightCm / 100) ** 2, 1)};
  if (!isValidProfile(profile) || !within(impedance, 200, 1500)) return values;

  const male = profile.sex === 'male';
  const index = profile.heightCm ** 2 / impedance;
  const leanKg = male
    ? -10.68 + 0.65 * index + 0.26 * weightKg + 0.02 * impedance
    : -9.53 + 0.69 * index + 0.17 * weightKg + 0.02 * impedance;
  if (!(leanKg > 0 && leanKg < weightKg)) return values;

  const waterKg = male ? 1.2 + 0.45 * index + 0.18 * weightKg : 3.75 + 0.45 * index + 0.11 * weightKg;
  const age = ageAt(profile.birthDate, at);
  return {
    ...values,
    bodyFatPercent: round(((weightKg - leanKg) / weightKg) * 100, 1),
    leanKg: round(leanKg),
    waterKg: round(Math.min(waterKg, leanKg)),
    basalKcal: Math.round(370 + 21.6 * leanKg),
    ...(age ? {muscleKg: round(0.401 * index + (male ? 3.825 : 0) - 0.071 * age + 5.102)} : {}),
  };
};

/** What the scale informed always wins over the estimate. */
export const withComposition = (reading, profile, at) => {
  const estimate = estimateComposition(reading, profile, at);
  if (reading.musclePercent !== undefined) delete estimate.muscleKg;
  if (reading.waterPercent !== undefined) delete estimate.waterKg;
  return {...estimate, ...reading};
};
