import {ACT_I18N, tAct} from './i18n';
import {formatNumber} from './actFormat';

// One entry per measurement type of the API: label, unit, decimals and the field of a scale reading.
export const MEASURES = [
  {type: 'weight', label: ACT_I18N.measureWeight, unit: 'kg', digits: 1, field: 'weightKg'},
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

export const formatMeasure = ({unit, digits}, value) =>
  `${formatNumber(value, digits)}${unit === '%' || !unit ? unit : ` ${unit}`}`;

/** "Água 45,2 kg" for each value of a reading besides the weight. */
export const readingLines = reading =>
  MEASURES.filter(({type, field}) => type !== 'weight' && reading?.[field] > 0).map(
    measure => `${tAct(measure.label)} ${formatMeasure(measure, reading[measure.field])}`,
  );
