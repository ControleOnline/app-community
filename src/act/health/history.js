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
    .map(row => ({at: new Date(row.measuredAt).getTime(), value: Number(row.value)}))
    .filter(point => Number.isFinite(point.at) && Number.isFinite(point.value))
    .sort((a, b) => a.at - b.at)
    .forEach(point => {
      const previous = series[series.length - 1];
      if (previous && point.at - previous.at < SAME_WEIGHING_MS && Math.abs(point.value - previous.value) < 0.05) return;
      series.push(point);
    });
  return series;
};

/** Positions inside a width x height box: time on x, value on y (higher value, higher on screen). */
export const chartGeometry = (series, width, height, padding = 8) => {
  if (!series.length) return {points: [], min: null, max: null};
  const values = series.map(point => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const first = series[0].at;
  const span = series[series.length - 1].at - first;
  const place = (ratio, size) => padding + ratio * (size - 2 * padding);
  return {
    min,
    max,
    points: series.map(point => ({
      x: place(span ? (point.at - first) / span : 0.5, width),
      y: place(max > min ? (max - point.value) / (max - min) : 0.5, height),
    })),
  };
};
