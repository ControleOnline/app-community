// Pure parts of the history chart.
const DAY = 24 * 60 * 60 * 1000;
const SAME_WEIGHING_MS = 10 * 60 * 1000;

export const PERIODS = [
  {id: '7d', days: 7},
  {id: '30d', days: 30},
  {id: '90d', days: 90},
  {id: '1y', days: 365},
  {id: 'all', days: null},
];
export const DEFAULT_PERIOD = '30d';

/** Start of the period in UTC, as the API filter expects; null means everything. */
export const periodStart = (id, now = Date.now()) => {
  const days = PERIODS.find(period => period.id === id)?.days;
  return days ? new Date(now - days * DAY).toISOString() : null;
};

/** API rows -> oldest first. The same weighing from the scale and from Health Connect counts once. */
export const toSeries = rows => {
  const series = [];
  (rows || [])
    .map(row => ({at: new Date(row.measuredAt).getTime(), value: Number(row.value), ...(row.source ? {source: row.source} : {})}))
    .filter(point => Number.isFinite(point.at) && Number.isFinite(point.value))
    .sort((a, b) => a.at - b.at)
    .forEach(point => {
      const previous = series[series.length - 1];
      if (previous && point.at - previous.at < SAME_WEIGHING_MS && Math.abs(point.value - previous.value) < 0.05) return;
      series.push(point);
    });
  return series;
};

/**
 * Positions inside a width x height box: time on x, value on y (higher value, higher on screen).
 * `include` are other values the scale must show, such as a goal.
 */
export const chartGeometry = (series, width, height, padding = 8, include = []) => {
  if (!series.length) return {points: [], min: null, max: null};
  const values = [...series.map(point => point.value), ...include];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const first = series[0].at;
  const span = series[series.length - 1].at - first;
  const place = (ratio, size) => padding + ratio * (size - 2 * padding);
  const x = at => place(span ? (at - first) / span : 0.5, width);
  const y = value => place(max > min ? (max - value) / (max - min) : 0.5, height);
  return {min, max, x, y, points: series.map(point => ({x: x(point.at), y: y(point.value)}))};
};

const noon = at => new Date(at).setHours(12, 0, 0, 0);

/** One point per day: the average of what was read in it. */
export const averageByDay = series => {
  const days = new Map();
  series.forEach(({at, value}) => {
    const day = noon(at);
    const found = days.get(day);
    if (found) {
      found.total += value;
      found.count++;
    } else days.set(day, {total: value, count: 1});
  });
  return [...days].map(([at, {total, count}]) => ({at, value: total / count, count})).sort((a, b) => a.at - b.at);
};

const MIN_DAYS_IN_WINDOW = 3;
const MIN_TREND_POINTS = 5;

/**
 * Average of the last days up to each date: 7 days, or 30 when the chart covers more than 4 months.
 * Only where the average has enough days behind it; null when that leaves too little to show.
 */
export const trendOf = series => {
  const days = averageByDay(series);
  if (!days.length) return null;
  const window = days[days.length - 1].at - days[0].at > 120 * DAY ? 30 : 7;
  const points = days
    .map(({at}) => {
      const inside = days.filter(other => other.at <= at && at - other.at < (window - 0.5) * DAY);
      return {at, value: inside.reduce((sum, {value}) => sum + value, 0) / inside.length, count: inside.length};
    })
    .filter(({count}) => count >= MIN_DAYS_IN_WINDOW);
  if (points.length < MIN_TREND_POINTS) return null;
  // A long time without measures is not joined by a line.
  const segments = [];
  points.forEach(point => {
    const last = segments[segments.length - 1];
    if (last && point.at - last[last.length - 1].at <= window * DAY) last.push(point);
    else segments.push([point]);
  });
  return {window, segments};
};

/** From the first to the last value of the period; null with a single moment. */
export const changeOf = series => {
  if (series.length < 2) return null;
  const first = series[0];
  const last = series[series.length - 1];
  return {first, last, value: last.value - first.value};
};

const MIN_DAYS_PER_HALF = 3;
const average = points => points.reduce((sum, {value}) => sum + value, 0) / points.length;

/** For what is counted per day: average and the second half of the period against the first. */
export const dailyStats = (series, {from, to}) => {
  if (!series.length) return null;
  const middle = (from + to) / 2;
  const before = series.filter(({at}) => at < middle);
  const after = series.filter(({at}) => at >= middle);
  const enough = Math.min(before.length, after.length) >= MIN_DAYS_PER_HALF;
  return {average: average(series), days: series.length, change: enough ? average(after) - average(before) : null};
};

/** One line per origin, the one of the newest point last: each maker calculates in its own way. */
export const byOrigin = series => {
  const origins = new Map();
  series.forEach(point => {
    if (!origins.has(point.source)) origins.set(point.source, []);
    origins.get(point.source).push(point);
  });
  const newest = points => points[points.length - 1].at;
  return [...origins].map(([source, points]) => ({source, points})).sort((a, b) => newest(a.points) - newest(b.points));
};
