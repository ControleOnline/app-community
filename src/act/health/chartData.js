import {totalsByDay} from './dailyTotals';
import {fetchMetrics} from './healthApi';
import {PERIODS, averageByDay, byOrigin, periodStart, toSeries} from './history';

// A watch may send a reading every few minutes: beyond this the phone would wait too long.
export const MAX_ROWS = 20000;

// Calculated by each maker in its own way: values of two origins are never compared.
export const CALCULATED = new Set([
  'body_fat', 'muscle_mass', 'body_water_mass', 'lean_body_mass', 'bone_mass', 'visceral_fat', 'basal_metabolic_rate',
]);

/** First day of the period, at its start; what is counted per day needs whole days. */
const firstDay = (period, now) => {
  const days = PERIODS.find(({id}) => id === period)?.days;
  if (!days) return null;
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days + 1);
  return date.getTime();
};

/**
 * Everything the chart of a measure needs: {series, lines, from, to, cutAt}. `lines` has one line per
 * origin for what each maker calculates; `cutAt` is the first day shown when there were too many readings to load.
 */
export const loadChart = async ({type, perDay}, period, now = Date.now()) => {
  const first = perDay ? firstDay(period, now) : null;
  const night = type === 'sleep_duration' ? 6 * 60 * 60 * 1000 : 0;
  const after = perDay ? first && new Date(first - night).toISOString() : periodStart(period, now);
  const rows = await fetchMetrics({type, after, limit: MAX_ROWS});
  let series = perDay === 'total' ? totalsByDay(rows, type) : toSeries(rows);
  if (perDay === 'average') series = averageByDay(series);
  let cutAt = null;
  if (rows.length >= MAX_ROWS) {
    // The oldest day came in part.
    if (perDay) series = series.slice(1);
    cutAt = series[0]?.at ?? null;
  }
  if (first) series = series.filter(({at}) => at >= first);
  return {
    series,
    lines: CALCULATED.has(type) ? byOrigin(series) : [{source: null, points: series}],
    from: first ?? series[0]?.at ?? now,
    to: now,
    cutAt,
  };
};
