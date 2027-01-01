import {ACT_I18N, tAct, tActWith} from './i18n';
import {formatNumber} from './actFormat';
import {chartMeasure, formatMeasure} from './measures';
import {showDay} from '../../act/health/log/agenda';

const SUBJECT_LABELS = {
  measures: ACT_I18N.subjectMeasures, food: ACT_I18N.subjectFood, training: ACT_I18N.subjectTraining, medication: ACT_I18N.subjectMedication,
  symptoms: ACT_I18N.subjectSymptoms, notes: ACT_I18N.subjectNotes, sources: ACT_I18N.subjectSources,
};
export const SUBJECT_ICONS = {
  measures: 'tape-measure', food: 'food-apple-outline', training: 'dumbbell', medication: 'pill', symptoms: 'emoticon-outline',
  notes: 'note-text-outline', sources: 'link-variant',
};
export const subjectLabel = subject => tAct(SUBJECT_LABELS[subject]);

/** A section in words; the texts of the person go as they were written. */
export const sectionText = ({text, measures, glucose}) => {
  if (text) return text;
  const lines = Object.entries(measures).map(([type, measured]) => {
    const value = measured?.value ?? measured;
    const measure = chartMeasure(type);
    return measure.type === type ? `${tAct(measure.label)}: ${formatMeasure(measure, value)}` : `${type}: ${formatNumber(value, 1)} ${measured?.unit || ''}`.trim();
  });
  if (glucose !== null) lines.push(`${tAct(ACT_I18N.glucose)}: ${typeof glucose === 'number' ? `${formatNumber(glucose)} mg/dL` : glucose}`);
  return lines.join('\n');
};

const PLANS = {
  meal_plan: {label: ACT_I18N.planMeal, icon: 'silverware-fork-knife'},
  foods: {label: ACT_I18N.planFoods, icon: 'basket-outline'},
  training: {label: ACT_I18N.planTraining, icon: 'dumbbell'},
  protocol: {label: ACT_I18N.planProtocol, icon: 'clipboard-text-outline'},
};
export const planLabel = type => tAct(PLANS[type]?.label) || type;
export const planIcon = type => PLANS[type]?.icon || 'clipboard-text-outline';
export const planPeriod = ({validFrom, validTo}) =>
  validTo ? tActWith(ACT_I18N.planUntil, {from: showDay(validFrom), to: showDay(validTo)})
    : validFrom ? tActWith(ACT_I18N.planSince, {date: showDay(validFrom)}) : '';

const DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const number = value => formatNumber(value, Number.isInteger(value) ? 0 : 1);
const nutrients = ({kcal, protein, carbs, fat}) =>
  [
    [kcal, value => `${value} kcal`], [protein, value => `proteína ${value} g`], [carbs, value => `carboidrato ${value} g`], [fat, value => `gordura ${value} g`],
  ].filter(([value]) => Number.isFinite(value)).map(([value, write]) => write(number(value))).join(' · ');

/** An item of a plan: {group, title, details}. Only what was written; nothing is added up or suggested. */
export const planItemTexts = (type, item) => {
  const quantity = [Number.isFinite(item.quantity) ? number(item.quantity) : '', item.unit].filter(Boolean).join(' ');
  const texts = {
    meal_plan: () => ({group: item.meal, title: item.product, details: [quantity, nutrients(item)]}),
    foods: () => ({group: '', title: item.product, details: [item.base, nutrients(item)]}),
    training: () => ({group: DAYS[item.weekday - 1], title: item.muscleGroup, details: [item.exercises]}),
    protocol: () => ({group: '', title: item.product, details: [item.weeklyAmount, item.concentration, (item.days || []).map(day => DAYS[day - 1]).join(', ')]}),
  }[type]?.() || {group: '', title: item.product, details: []};
  return {...texts, details: [...texts.details, item.note].filter(Boolean)};
};
