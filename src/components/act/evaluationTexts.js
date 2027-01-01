import {ACT_I18N, tAct, tActWith} from './i18n';
import {formatDateTime, formatDay} from './actFormat';
import {originLabel} from './chartTexts';
import {chartMeasure, formatMeasure} from './measures';

const SECTION_LABELS = {weight: ACT_I18N.evaluationWeight, composition: ACT_I18N.bodyComposition, tape: ACT_I18N.evaluationTape};
export const sectionLabel = id => tAct(SECTION_LABELS[id]);

const change = (measure, value) => {
  const size = formatMeasure(measure, Math.abs(value));
  if (size === formatMeasure(measure, 0)) return tAct(ACT_I18N.evaluationSame);
  return `${value > 0 ? '+' : '−'}${size}`;
};

/** A record of the agenda without a time has only its day. */
export const evaluationMoment = ({at, source}) => {
  const date = new Date(at);
  return source === 'manual' && !date.getHours() && !date.getMinutes() ? formatDay(at) : formatDateTime(at);
};

/** A line in words: label, value, last one, difference. Estimates carry a mark explained below. */
export const lineTexts = ({type, value, estimate, condition, previous, change: difference}) => {
  const measure = chartMeasure(type);
  return {
    label: `${tAct(measure.label)}${condition ? ` (${condition})` : ''}${estimate ? ' *' : ''}`,
    value: formatMeasure(measure, value),
    previous: previous ? formatMeasure(measure, previous.value) : '',
    previousDay: previous ? formatDay(previous.at) : '',
    change: previous ? change(measure, difference) : '',
  };
};

export const evaluationNotes = ({source, sections}) => [
  ...(sections.some(({lines}) => lines.some(({estimate}) => estimate))
    ? [tActWith(ACT_I18N.evaluationEstimate, {origin: tAct(originLabel(source))})]
    : []),
  tAct(ACT_I18N.evaluationNotDiagnosis),
];

/** "Peso 80,1 kg · Gordura 22,0%" for the list. */
export const evaluationSummary = ({values}) =>
  ['weight', 'body_fat', 'muscle_mass', 'waist', 'biceps', 'thigh']
    .filter(type => type in values)
    .slice(0, 3)
    .map(type => `${tAct(chartMeasure(type).label)} ${formatMeasure(chartMeasure(type), values[type])}`)
    .join(' · ');

/** The evaluation as buildPdf expects it. */
export const evaluationReport = (evaluation, name) => ({
  title: tAct(ACT_I18N.evaluationTitle),
  lines: [
    ...(name ? [name] : []),
    `${tAct(ACT_I18N.measuredAt)} ${evaluationMoment(evaluation)}`,
    `${tAct(ACT_I18N.evaluationOrigin)}: ${tAct(originLabel(evaluation.source))}`,
  ],
  columns: [ACT_I18N.evaluationNow, ACT_I18N.evaluationBefore, ACT_I18N.evaluationChange].map(tAct),
  sections: evaluation.sections.map(({id, lines}) => ({
    title: sectionLabel(id),
    rows: lines.map(lineTexts).map(line => [line.label, line.value, line.previous && `${line.previous} (${line.previousDay})`, line.change]),
  })),
  notes: evaluationNotes(evaluation),
});
