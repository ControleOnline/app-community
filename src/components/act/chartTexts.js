import {ACT_I18N, tAct, tActWith} from './i18n';
import {formatDay} from './actFormat';
import {formatMeasure} from './measures';
import {changeOf, dailyStats} from '../../act/health/history';

const ORIGINS = {
  ble: ACT_I18N.originScale, csv: ACT_I18N.originOkok, health_connect: ACT_I18N.originHealthConnect, manual: ACT_I18N.originManual,
  relaxado: ACT_I18N.conditionRelaxed, 'contraído': ACT_I18N.conditionFlexed, no_condition: ACT_I18N.conditionUnknown,
};
export const originLabel = source => ORIGINS[source] || ACT_I18N.originManual;

const signed = (measure, value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatMeasure(measure, Math.abs(value))}`;
const isZero = (measure, value) => formatMeasure(measure, Math.abs(value)) === formatMeasure(measure, 0);

const pointTexts = (measure, points, goal) => {
  const last = points[points.length - 1];
  const change = changeOf(points);
  const texts = [];
  if (!change) texts.push(tAct(ACT_I18N.chartSingle));
  else if (isZero(measure, change.value)) texts.push(tActWith(ACT_I18N.chartSame, {last: formatMeasure(measure, last.value)}));
  else {
    texts.push(tActWith(ACT_I18N.chartChange, {
      change: signed(measure, change.value),
      first: formatMeasure(measure, change.first.value),
      firstDate: formatDay(change.first.at),
      last: formatMeasure(measure, last.value),
      lastDate: formatDay(last.at),
    }));
  }
  if (goal) {
    const distance = goal - last.value;
    texts.push(tActWith(ACT_I18N.chartGoalWeight, {
      goal: formatMeasure(measure, goal),
      distance: isZero(measure, distance)
        ? tAct(ACT_I18N.chartGoalReached)
        : tActWith(distance < 0 ? ACT_I18N.chartGoalLose : ACT_I18N.chartGoalGain, {distance: formatMeasure(measure, Math.abs(distance))}),
    }));
  }
  return texts;
};

const dayTexts = (measure, points, goal, {from, to}) => {
  // What adds up all day is not complete yet today.
  const today = new Date(to).setHours(0, 0, 0, 0);
  const whole = measure.perDay === 'total' && measure.type !== 'sleep_duration' ? points.filter(({at}) => at < today) : points;
  const stats = dailyStats(whole, {from, to});
  const left = whole.length < points.length ? [tAct(ACT_I18N.chartTodayOpen)] : [];
  if (!stats) return left;
  const texts = [tActWith(ACT_I18N.chartAverage, {average: formatMeasure(measure, stats.average), days: stats.days}), ...left];
  if (stats.change !== null && !isZero(measure, stats.change)) {
    texts.push(tActWith(ACT_I18N.chartHalves, {change: signed(measure, stats.change)}));
  }
  if (goal) {
    const distance = stats.average - goal;
    texts.push(tActWith(ACT_I18N.chartGoalDaily, {
      goal: formatMeasure(measure, goal),
      reached: whole.filter(({value}) => value >= goal).length,
      days: stats.days,
      distance: tActWith(distance < 0 ? ACT_I18N.chartGoalBelow : ACT_I18N.chartGoalAbove, {distance: formatMeasure(measure, Math.abs(distance))}),
    }));
  }
  return texts;
};

/** Sentences under the title: change in the period and distance to the goal, of the current origin only. */
export const chartTexts = (measure, chart, goal) => {
  const points = chart.lines[chart.lines.length - 1].points;
  return measure.perDay ? dayTexts(measure, points, goal, chart) : pointTexts(measure, points, goal);
};

// Only the scale itself can inform these; no formula gives them.
const SCALE_ONLY = new Set(['bone_mass', 'visceral_fat', 'impedance']);

/** What is missing for a measure without data, and the screen that solves it. */
export const emptyHint = (measure, hasProfile) => {
  if (measure.kind === 'watch') return {text: tAct(ACT_I18N.emptyWatch), action: ACT_I18N.connectWatch, icon: 'watch-variant', route: 'ActWatchPage'};
  if (measure.kind === 'tape') return {text: tAct(ACT_I18N.emptyTape), action: ACT_I18N.agendaOpen, icon: 'calendar-month', route: 'ActAgendaPage'};
  const scale = {action: ACT_I18N.openScale, icon: 'scale-bathroom', route: 'ActScalePage'};
  if (measure.type === 'weight') return {...scale, text: tAct(ACT_I18N.emptyWeight)};
  if (SCALE_ONLY.has(measure.type)) return {...scale, text: tAct(ACT_I18N.emptyScaleOnly)};
  const values = {measure: tAct(measure.label).toLowerCase()};
  return hasProfile
    ? {...scale, text: tActWith(ACT_I18N.emptyCompositionReady, values)}
    : {...scale, action: ACT_I18N.openBodyProfile, icon: 'human-male-height', text: tActWith(ACT_I18N.emptyComposition, values)};
};
