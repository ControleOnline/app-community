jest.mock('@controleonline/ui-common/src/api', () => ({api: {fetch: jest.fn()}}));
jest.mock('@env', () => ({env: {}}), {virtual: true});
jest.mock('../../session/sessionScope', () => ({readSession: () => ({people: 7})}), {virtual: true});

const {api} = require('@controleonline/ui-common/src/api');
const {bestTotal, totalsByDay} = require('../../act/health/dailyTotals');
const {averageByDay, byOrigin, changeOf, dailyStats, trendOf} = require('../../act/health/history');
const {loadChart} = require('../../act/health/chartData');
const {chartMeasure} = require('../../components/act/measures');
const {chartTexts, emptyHint} = require('../../components/act/chartTexts');
const {homeCards} = require('../../components/act/homeCards');

const at = (day, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const clock = text => at(30, ...text.split(':').map(Number));
const span = (value, start, end, device) => ({value, start: clock(start), end: clock(end || start), device});

describe('total of a day: the same cases as HealthTotalsTest of the API', () => {
  test.each([
    ['day totals of two devices are never added', 6000, [span(5000, '00:00', '23:00', 1), span(6000, '00:00', '23:00', 2)]],
    ['a day total ignores its own parts', 5000, [span(300, '08:00', '09:00', 1), span(5000, '00:00', '23:00', 1), span(200, '10:00', null, 1)]],
    ['intervals of one device are added', 500, [span(300, '08:00', '09:00', 1), span(200, '09:00', '10:00', 1)]],
    ['the same hour counts the highest', 700, [span(400, '08:00', '09:00', 1), span(200, '09:00', '10:00', 1), span(500, '08:00', '09:00', 2)]],
    ['watches at different times are added', 2900, [span(1000, '08:00', '09:00', 1), span(700, '14:00', '15:00', 2), span(300, '10:00', '11:00', 1), span(900, '15:00', '16:00', 2)]],
    ['the phone competes as a whole and loses', 1900, [span(1000, '08:00', '09:00', 1), span(900, '20:00', '21:00', 2), span(1500, '00:00', '18:00', 3)]],
    ['the phone competes as a whole and wins', 2500, [span(1000, '08:00', '09:00', 1), span(900, '20:00', '21:00', 2), span(2500, '00:00', '18:00', 3)]],
    ['crossing in part is not counted twice', 1100, [span(600, '08:00', '09:00', 1), span(700, '08:30', '09:30', 2), span(500, '09:00', '10:00', 1)]],
    ['the one in the middle may win', 1200, [span(600, '08:00', '09:00', 1), span(1200, '08:30', '09:30', 2), span(500, '09:00', '10:00', 1)]],
    ['an instant inside an hour of another is not added', 600, [span(600, '08:00', '09:00', 1), span(50, '08:20', null, 2)]],
  ])('%s', (_, expected, spans) => expect(bestTotal(spans)).toBe(expected));

  test('a night of two watches is never added', () => {
    const night = [span(180, '00:00', '03:00', 1), span(120, '03:30', '05:30', 1), span(240, '03:10', '07:10', 2)];
    expect(bestTotal(night, {isSleep: true})).toBe(300);
    expect(bestTotal([])).toBeNull();
  });

  test('never more than intervals without overlap allow', () => {
    let seed = 2497;
    const random = (min, max) => min + ((seed = (seed * 1103515245 + 12345) % 2147483648) % (max - min + 1));
    for (let round = 0; round < 60; round++) {
      const spans = [];
      [1, 2, 3].forEach(device => {
        for (let minute = random(0, 90); minute < 400 && spans.length < 10; minute += random(60, 150)) {
          spans.push({value: random(0, 900), start: minute * 60000, end: (minute + random(1, 59)) * 60000, device});
        }
      });
      let expected = 0;
      for (let set = 0; set < 1 << spans.length; set++) {
        const chosen = spans.filter((_, index) => (set >> index) & 1).sort((a, b) => a.start - b.start);
        if (chosen.every((item, index) => !index || chosen[index - 1].end <= item.start)) {
          expected = Math.max(expected, chosen.reduce((sum, {value}) => sum + value, 0));
        }
      }
      expect(bestTotal(spans)).toBe(expected);
    }
  });
});

describe('series per day', () => {
  const row = (value, start, end, device = 1) => ({value, measuredAt: new Date(start).toISOString(), endAt: end && new Date(end).toISOString(), healthDevice: `/health_devices/${device}`, source: 'ble'});

  test('hours become days; a night counts for the day it ends', () => {
    expect(totalsByDay([row(300, at(2, 9), at(2, 10)), row(200, at(1, 9), at(1, 10)), row(250, at(1, 9), at(1, 10), 2)], 'steps'))
      .toEqual([{at: at(1), value: 250}, {at: at(2), value: 300}]);
    expect(totalsByDay([row(400, at(1, 23), at(2, 6))], 'sleep_duration')).toEqual([{at: at(2), value: 400}]);
  });

  test('heart rate is the average of each day', () => {
    expect(averageByDay([{at: at(1, 8), value: 60}, {at: at(1, 20), value: 80}, {at: at(2), value: 90}]).map(({value}) => value)).toEqual([70, 90]);
  });

  test('steps load whole days and nights from 18:00 of the day before', async () => {
    api.fetch.mockResolvedValue({member: []});
    await loadChart({type: 'sleep_duration', perDay: 'total'}, '7d', at(10, 15));
    expect(new Date(api.fetch.mock.calls[0][1].params['measuredAt[after]']).getTime()).toBe(at(3, 18));
    await loadChart({type: 'steps', perDay: 'total'}, '7d', at(10, 15));
    expect(new Date(api.fetch.mock.calls[1][1].params['measuredAt[after]']).getTime()).toBe(at(4, 0));
  });

  test('two origins of a calculated measure are two lines, the current one last', () => {
    const lines = byOrigin([{at: 1, value: 22, source: 'csv'}, {at: 2, value: 25, source: 'ble'}, {at: 3, value: 21, source: 'csv'}, {at: 4, value: 26, source: 'ble'}]);
    expect(lines.map(({source, points}) => [source, points.length])).toEqual([['csv', 2], ['ble', 2]]);
  });
});

describe('trend, change and goal', () => {
  const daily = (count, value = index => 80 - index * 0.1, step = 1) => Array.from({length: count}, (_, index) => ({at: at(1 + index * step), value: value(index)}));

  test('the trend needs enough days and names its window', () => {
    expect(trendOf([])).toBeNull();
    expect(trendOf(daily(6))).toBeNull();
    expect(trendOf(daily(10, undefined, 7))).toBeNull();
    const trend = trendOf(daily(20));
    expect(trend.window).toBe(7);
    expect(trend.segments).toHaveLength(1);
    // Average of the 7 days up to the last one.
    expect(trend.segments[0][trend.segments[0].length - 1].value).toBeCloseTo(80 - 1.6, 5);
    expect(trendOf(daily(60, undefined, 5)).window).toBe(30);
  });

  test('a long time without weighing cuts the trend line', () => {
    const later = daily(10).map(point => ({...point, at: point.at + 40 * 86400000}));
    expect(trendOf([...daily(10), ...later]).segments).toHaveLength(2);
  });

  test('change needs two values; days are compared by halves', () => {
    expect(changeOf([{at: 1, value: 80}])).toBeNull();
    expect(changeOf([{at: 1, value: 80}, {at: 2, value: 78}]).value).toBe(-2);
    const days = daily(10, index => (index < 5 ? 1000 : 3000));
    expect(dailyStats(days, {from: at(1, 0), to: at(11, 0)})).toEqual({average: 2000, days: 10, change: 2000});
    expect(dailyStats(days.slice(0, 2), {from: at(1, 0), to: at(3, 0)}).change).toBeNull();
  });

  test('the sentences say the change and the distance to the goal', () => {
    const weight = chartMeasure('weight');
    const series = [{at: at(1), value: 82}, {at: at(20), value: 80}];
    const texts = chartTexts(weight, {lines: [{source: null, points: series}]}, 75);
    expect(texts[0]).toBe('−2,0 kg no período: de 82,0 kg em 01/12/2026 para 80,0 kg em 20/12/2026.');
    expect(texts[1]).toBe('Meta de 75,0 kg: faltam 5,0 kg para baixo.');
    expect(chartTexts(weight, {lines: [{points: series}]}, null)).toHaveLength(1);
    const steps = chartTexts(chartMeasure('steps'), {lines: [{points: daily(3, () => 8000)}], from: at(1, 0), to: at(3, 15)}, 10000);
    expect(steps).toEqual([
      'Média de 8.000 por dia, em 2 dia(s) com dados.', 'O dia de hoje ainda não entra na média.',
      'Meta de 10.000 por dia: alcançada em 0 de 2 dia(s). A média está 2.000 abaixo.',
    ]);
  });
});

describe('measures without data and cards', () => {
  test('each one says what is missing and where to solve it', () => {
    expect(emptyHint(chartMeasure('body_fat'), false)).toMatchObject({route: 'ActScalePage', action: {fallback: 'Informar altura e sexo'}});
    expect(emptyHint(chartMeasure('body_fat'), true).text).toContain('suba descalço');
    expect(emptyHint(chartMeasure('weight'), false).route).toBe('ActScalePage');
    expect(emptyHint(chartMeasure('steps'), false).route).toBe('ActWatchPage');
  });

  test('every card opens a measure that exists', () => {
    [null, {today: {activeCalories: 300}, restingHeartRate: {value: 60}}].forEach(summary =>
      homeCards(summary).forEach(({chart}) => expect(chartMeasure(chart).type).toBe(chart)));
  });
});
