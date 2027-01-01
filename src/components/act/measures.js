import {ACT_I18N, tAct} from './i18n';
import {formatNumber, formatSleep} from './actFormat';

// One entry per measurement type of the API: label, unit, decimals and the field of a scale reading.
export const MEASURES = [
  {type: 'weight', label: ACT_I18N.measureWeight, unit: 'kg', digits: 1, field: 'weightKg', goal: 'weight'},
  {type: 'bmi', label: ACT_I18N.measureBmi, unit: '', digits: 1, field: 'bmi'},
  {type: 'body_fat', label: ACT_I18N.measureBodyFat, unit: '%', digits: 1, field: 'bodyFatPercent'},
  {type: 'muscle_mass', label: ACT_I18N.measureMuscle, unit: 'kg', digits: 1, field: 'muscleKg'},
  {type: 'body_water_mass', label: ACT_I18N.measureWater, unit: 'kg', digits: 1, field: 'waterKg'},
  {type: 'lean_body_mass', label: ACT_I18N.measureLean, unit: 'kg', digits: 1, field: 'leanKg'},
  {type: 'bone_mass', label: ACT_I18N.measureBone, unit: 'kg', digits: 1, field: 'boneKg'},
  {type: 'visceral_fat', label: ACT_I18N.measureVisceral, unit: '', digits: 1, field: 'visceralFat'},
  {type: 'basal_metabolic_rate', label: ACT_I18N.measureBasal, unit: 'kcal', digits: 0, field: 'basalKcal'},
  {type: 'impedance', label: ACT_I18N.measureImpedance, unit: 'Ω', digits: 0, field: 'impedance'},
];

// What a watch or the phone counts all day: the chart has one point per day, the total or the average.
const ACTIVITY = [
  {type: 'steps', label: ACT_I18N.steps, unit: '', digits: 0, perDay: 'total', goal: 'steps'},
  {type: 'total_calories', label: ACT_I18N.calories, unit: 'kcal', digits: 0, perDay: 'total', goal: 'calories'},
  {type: 'active_calories', label: ACT_I18N.measureActiveCalories, unit: 'kcal', digits: 0, perDay: 'total'},
  {type: 'heart_rate', label: ACT_I18N.heartRateNow, unit: 'bpm', digits: 0, perDay: 'average'},
  {type: 'resting_heart_rate', label: ACT_I18N.heartRate, unit: 'bpm', digits: 0, perDay: 'average'},
  {type: 'sleep_duration', label: ACT_I18N.sleep, perDay: 'total', format: minutes => formatSleep(Math.round(minutes))},
  {type: 'oxygen_saturation', label: ACT_I18N.oxygen, unit: '%', digits: 0, perDay: 'average'},
];
// Measured with a tape and written in the health log.
const TAPE = [
  {type: 'waist', label: ACT_I18N.measureWaist, unit: 'cm', digits: 1},
  {type: 'biceps', label: ACT_I18N.measureBiceps, unit: 'cm', digits: 1},
  {type: 'thigh', label: ACT_I18N.measureThigh, unit: 'cm', digits: 1},
];
const kindOf = measure => (measure.perDay ? 'watch' : TAPE.includes(measure) ? 'tape' : 'scale');
const MAIN = ['weight', 'body_fat', 'muscle_mass', 'body_water_mass', 'steps', 'total_calories', 'heart_rate', 'sleep_duration'];
const ALL = [...MEASURES, ...TAPE, ...ACTIVITY].map(measure => ({...measure, kind: kindOf(measure)}));

export const chartMeasure = type => ALL.find(measure => measure.type === type) || ALL[0];
export const MAIN_MEASURES = MAIN.map(chartMeasure);
export const OTHER_MEASURES = ALL.filter(({type}) => !MAIN.includes(type));

export const formatMeasure = ({unit, digits, format}, value) =>
  format ? format(value) : `${formatNumber(value, digits)}${unit === '%' || !unit ? unit : ` ${unit}`}`;

/** "Água 45,2 kg" for each value of a reading besides the weight. */
export const readingLines = reading =>
  MEASURES.filter(({type, field}) => type !== 'weight' && reading?.[field] > 0).map(
    measure => `${tAct(measure.label)} ${formatMeasure(measure, reading[measure.field])}`,
  );
