const {DEFAULT_PERIOD, chartGeometry, periodStart, toSeries} = require('../../act/health/history');
const {toSourceList} = require('../../act/health/sources');

const now = Date.UTC(2026, 11, 31, 12);

test('the default period is the last 30 days; "all" has no start', () => {
  expect(periodStart(DEFAULT_PERIOD, now)).toBe('2026-12-01T12:00:00.000Z');
  expect(periodStart('all', now)).toBeNull();
});

test('the series is oldest first and the same weighing counts once', () => {
  const series = toSeries([
    {value: 81, measuredAt: '2026-12-31T12:00:00+00:00'},
    {value: 80, measuredAt: '2026-12-30T12:01:00+00:00'},
    {value: 80, measuredAt: '2026-12-30T12:00:00+00:00'},
    {value: 'x', measuredAt: '2026-12-29T12:00:00+00:00'},
  ]);
  expect(series.map(point => point.value)).toEqual([80, 81]);
});

test('higher values are drawn higher; one point sits in the middle', () => {
  const {points, min, max} = chartGeometry([{at: 0, value: 80}, {at: 10, value: 90}], 116, 116);
  expect([min, max]).toEqual([80, 90]);
  expect(points).toEqual([{x: 8, y: 108}, {x: 108, y: 8}]);
  expect(chartGeometry([{at: 0, value: 80}], 116, 116).points).toEqual([{x: 58, y: 58}]);
});

test('each watch is listed with its name, watches first', () => {
  const list = toSourceList([
    {origin: 'com.google.android.apps.fitness', manufacturer: 'Google', model: 'Pixel 8', type: 2, lastAt: 9},
    {origin: 'com.example.a', app: 'FitPro', lastAt: 5},
    {origin: 'com.mi.health', manufacturer: 'Xiaomi', model: 'Watch S3', type: 1, lastAt: 1},
  ]);
  expect(list.map(({name, app, kind}) => [name, app, kind])).toEqual([
    ['Xiaomi Watch S3', 'Mi Fitness', 'watch'],
    ['FitPro', '', 'other'],
    ['Google Pixel 8', 'Google Fit', 'phone'],
  ]);
});
