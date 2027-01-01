import {CALCULATED, MAX_ROWS} from './chartData';
import {fetchMetrics} from './healthApi';
import {SAME_MOMENT_MS} from './import/plan';
import {CONDITION_LABELS, conditionReader} from './log/conditions';
import {fetchLog} from './log/logApi';

// An evaluation is what was measured together: the same origin at the same moment. Nothing is stored
// for it; it is put together from the measurements of the account.
export const SECTIONS = [
  {id: 'weight', types: ['weight', 'bmi']},
  {id: 'composition', types: ['body_fat', 'muscle_mass', 'lean_body_mass', 'body_water_mass', 'bone_mass', 'visceral_fat', 'basal_metabolic_rate']},
  {id: 'tape', types: ['waist', 'biceps', 'thigh']},
];
const TYPES = SECTIONS.flatMap(({types}) => types);
const SAME_WEIGHT_KG = 0.11;

export const isEstimate = type => CALCULATED.has(type);

const deviceOf = ({healthDevice, source}) => healthDevice?.['@id'] || healthDevice?.id || healthDevice || source || '';
const weightOf = ({values}) => values.weight;

/** The copy another app made of the same weighing adds nothing to the one that has more. */
const isCopy = (item, other) =>
  Math.abs(item.at - other.at) < SAME_MOMENT_MS &&
  weightOf(item) !== undefined && weightOf(other) !== undefined && Math.abs(weightOf(item) - weightOf(other)) <= SAME_WEIGHT_KG &&
  Object.keys(item.values).every(type => type in other.values);

/** Rows of the API (each with its `type`) -> evaluations, newest first. */
export const toEvaluations = rows => {
  const open = new Map();
  const evaluations = [];
  rows
    .map(row => ({...row, at: new Date(row.measuredAt).getTime(), value: Number(row.value)}))
    .filter(({at, value}) => Number.isFinite(at) && Number.isFinite(value))
    .sort((a, b) => a.at - b.at)
    .forEach(({type, at, value, source, condition, ...row}) => {
      const device = deviceOf({...row, source});
      let current = open.get(device);
      // A second value of the same measure is another weighing.
      if (!current || at - current.at >= SAME_MOMENT_MS || type in current.values) {
        current = {key: `${device}|${at}`, at, source, values: {}, conditions: {}};
        open.set(device, current);
        evaluations.push(current);
      }
      current.values[type] = value;
      if (condition) current.conditions[type] = condition;
    });
  return evaluations
    .filter((item, index) => !evaluations.some((other, place) => {
      if (place === index || !isCopy(item, other)) return false;
      return Object.keys(other.values).length > Object.keys(item.values).length || place < index;
    }))
    .sort((a, b) => b.at - a.at);
};

/**
 * Lines of an evaluation by section, each with the last value before it: {type, value, previous, change}.
 * What each maker calculates is only compared inside the same origin, and a tape measure only with one
 * taken in the same way.
 */
export const describeEvaluation = (evaluations, key) => {
  const index = evaluations.findIndex(item => item.key === key);
  if (index < 0) return null;
  const evaluation = evaluations[index];
  const older = evaluations.slice(index + 1);
  const line = type => {
    const value = evaluation.values[type];
    const before = older.find(item => type in item.values && (!isEstimate(type) || item.source === evaluation.source)
      && item.conditions[type] === evaluation.conditions[type]);
    return {
      type, value, estimate: isEstimate(type), condition: evaluation.conditions[type] || null,
      previous: before ? {value: before.values[type], at: before.at} : null,
      change: before ? value - before.values[type] : null,
    };
  };
  return {
    ...evaluation,
    sections: SECTIONS.map(({id, types}) => ({id, lines: types.filter(type => type in evaluation.values).map(line)})).filter(({lines}) => lines.length),
  };
};

export const loadEvaluations = async () => {
  const rows = await Promise.all(TYPES.map(async type => (await fetchMetrics({type, limit: MAX_ROWS})).map(row => ({...row, type}))));
  const all = rows.flat();
  if (!all.some(({type}) => type in CONDITION_LABELS)) return toEvaluations(all);
  const conditionOf = conditionReader(await fetchLog());
  return toEvaluations(all.map(row => ({...row, condition: conditionOf(row)})));
};
