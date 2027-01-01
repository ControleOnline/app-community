jest.mock('@controleonline/ui-common/src/api', () => ({api: {fetch: jest.fn()}}));
jest.mock('@env', () => ({env: {}}), {virtual: true});
jest.mock('../../session/sessionScope', () => ({readSession: () => ({people: 7})}), {virtual: true});

const {api} = require('@controleonline/ui-common/src/api');
const {averageByDay, byOrigin, changeOf, dailyStats, trendOf} = require('../../act/health/history');
const {dayRanges, loadChart} = require('../../act/health/chartData');
const {chartMeasure} = require('../../components/act/measures');
const {chartTexts, emptyHint} = require('../../components/act/chartTexts');
const {homeCards} = require('../../components/act/homeCards');

const at = (day, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

describe('series per day', () => {
  test('heart rate is the average of each day', () => {
    expect(averageByDay([{at: at(1, 8), value: 60}, {at: at(1, 20), value: 80}, {at: at(2), value: 90}]).map(({value}) => value)).toEqual([70, 90]);
  });

  test('totals per day come from the server, at most 31 days at a time, without days that have no data', async () => {
    expect(dayRanges(at(1), at(1))).toEqual([{from: '2026-12-01', to: '2026-12-01'}]);
    expect(dayRanges(new Date(2026, 9, 1).getTime(), at(5))).toEqual([
      {from: '2026-10-01', to: '2026-10-31'}, {from: '2026-11-01', to: '2026-12-01'}, {from: '2026-12-02', to: '2026-12-05'},
    ]);
    api.fetch.mockReset();
    api.fetch.mockResolvedValue({days: [{date: '2026-12-04', value: null}, {date: '2026-12-05', value: 8000}, {date: '2026-12-10', value: 0}]});
    const {series} = await loadChart({type: 'steps', perDay: 'total'}, '7d', at(10, 15));
    expect(api.fetch.mock.calls).toEqual([['health_daily_totals', {params: expect.objectContaining({type: 'steps', from: '2026-12-04', to: '2026-12-10', tz: expect.any(String)})}]]);
    expect(series).toEqual([{at: at(5), value: 8000}, {at: at(10), value: 0}]);
  });

  test('the whole history starts on the first measurement; without one nothing else is asked', async () => {
    api.fetch.mockReset();
    api.fetch.mockResolvedValueOnce({member: [{measuredAt: new Date(at(3)).toISOString()}]}).mockResolvedValue({days: []});
    await loadChart({type: 'sleep_duration', perDay: 'total'}, 'all', at(10, 15));
    expect(api.fetch.mock.calls[1][1].params).toMatchObject({from: '2026-12-03', to: '2026-12-10'});
    api.fetch.mockReset();
    api.fetch.mockResolvedValue({member: []});
    expect((await loadChart({type: 'steps', perDay: 'total'}, 'all', at(10))).series).toEqual([]);
    expect(api.fetch).toHaveBeenCalledTimes(1);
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
