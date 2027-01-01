import {fetchDailyTotals, fetchMetrics, fetchOldest} from './healthApi';
import {PERIODS, averageByDay, byOrigin, periodStart, toSeries} from './history';
import {CONDITION_LABELS, conditionReader} from './log/conditions';
import {fetchLog} from './log/logApi';
import {toIsoLocal} from './time';

// A watch may send a reading every few minutes: beyond this the phone would wait too long.
export const MAX_ROWS = 20000;
// Limit of /health_daily_totals in one request.
const DAYS_PER_REQUEST = 31;

// Calculated by each maker in its own way: values of two origins are never compared.
export const CALCULATED = new Set([
  'body_fat', 'muscle_mass', 'body_water_mass', 'lean_body_mass', 'bone_mass', 'visceral_fat', 'basal_metabolic_rate',
]);

const startOfDay = (at, shift = 0) => {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + shift);
  return date.getTime();
};
const dayText = at => toIsoLocal(at).slice(0, 10);

/** First day of the period, at its start; what is counted per day needs whole days. Null means everything. */
const firstDay = (period, now) => {
  const days = PERIODS.find(({id}) => id === period)?.days;
  return days ? startOfDay(now, 1 - days) : null;
};

/** Days from the first to the last, in pieces the server accepts. */
export const dayRanges = (first, last) => {
  const ranges = [];
  for (let from = startOfDay(first); from <= last; from = startOfDay(from, DAYS_PER_REQUEST)) {
    ranges.push({from: dayText(from), to: dayText(Math.min(startOfDay(from, DAYS_PER_REQUEST - 1), last))});
  }
  return ranges;
};

/** The server adds up each day without counting two devices twice; days without data are left out. */
const loadTotals = async (type, first, now) => {
  const start = first ?? (await fetchOldest(type));
  if (!start) return [];
  const answers = await Promise.all(dayRanges(start, now).map(range => fetchDailyTotals({type, ...range})));
  return answers
    .flatMap(({days}) => days)
    .filter(({value}) => value !== null && value !== undefined)
    // Local noon: the day stays the same whatever the time zone does.
    .map(({date, value}) => ({at: new Date(`${date}T12:00:00`).getTime(), value: Number(value)}));
};

/** For a tape measure the origin that matters is how it was taken, as written in the record. */
const withConditions = async (type, rows) => {
  if (!(type in CONDITION_LABELS) || !rows.length) return rows;
  const conditionOf = conditionReader(await fetchLog());
  return rows.map(row => ({...row, source: conditionOf({...row, type}) || 'no_condition'}));
};

/**
 * Everything the chart of a measure needs: {series, lines, from, to, cutAt}. `lines` has one line per
 * origin for what each maker calculates; `cutAt` is the first day shown when there were too many
 * readings to load.
 */
export const loadChart = async ({type, perDay}, period, now = Date.now()) => {
  const first = perDay ? firstDay(period, now) : null;
  let series;
  let cutAt = null;
  if (perDay === 'total') series = await loadTotals(type, first, now);
  else {
    const after = perDay ? first && new Date(first).toISOString() : periodStart(period, now);
    const rows = await withConditions(type, await fetchMetrics({type, after, limit: MAX_ROWS}));
    series = toSeries(rows);
    if (perDay) series = averageByDay(series);
    if (rows.length >= MAX_ROWS) {
      // The oldest day came in part.
      if (perDay) series = series.slice(1);
      cutAt = series[0]?.at ?? null;
    }
  }
  return {
    series,
    lines: CALCULATED.has(type) || type in CONDITION_LABELS ? byOrigin(series) : [{source: null, points: series}],
    from: first ?? series[0]?.at ?? now,
    to: now,
    cutAt,
  };
};
