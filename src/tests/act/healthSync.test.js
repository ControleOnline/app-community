const store = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async key => store[key] ?? null),
  setItem: jest.fn(async (key, value) => { store[key] = value; }),
  removeItem: jest.fn(async key => { delete store[key]; }),
}));
jest.mock('../../act/health/healthApi', () => ({currentPersonId: jest.fn(() => '7'), syncMetrics: jest.fn()}));
jest.mock('../../act/health/native', () => ({healthConnect: {status: jest.fn(), read: jest.fn()}}));

const {currentPersonId, syncMetrics} = require('../../act/health/healthApi');
const {healthConnect} = require('../../act/health/native');
const {fromHealthConnect, fromScale} = require('../../act/health/metrics');
const {enqueue, flush, pendingFor} = require('../../act/health/outbox');
const {syncWatch} = require('../../act/health/watchSync');
const {buildDiagnostic} = require('../../act/health/scaleReading');

const at = Date.UTC(2026, 11, 31, 12);
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/;
const DEVICE = {provider: 'ble', identifier: 'AA'};
const weight = id => ({type: 'weight', value: 70, measuredAt: 'x', externalId: id});

beforeEach(() => {
  Object.keys(store).forEach(key => delete store[key]);
  currentPersonId.mockReturnValue('7');
  syncMetrics.mockReset().mockResolvedValue({created: 1, updated: 0, errors: []});
  healthConnect.status.mockResolvedValue({sdk: 'available', granted: 9});
});

describe('Health Connect conversion', () => {
  test('day totals keep one id per day', () => {
    const [steps] = fromHealthConnect([{type: 'steps', day: '2026-12-31', start: at, end: at + 1000, value: 8123.4}]);
    expect(steps).toMatchObject({type: 'steps', value: 8123, externalId: 'hc:steps:2026-12-31'});
    expect(steps.measuredAt).toMatch(ISO);
    expect(new Date(steps.measuredAt).getTime()).toBe(at);
  });
  test('sleep counts only the stages asleep', () => {
    const minute = 60000;
    const [sleep] = fromHealthConnect([{
      type: 'sleep', id: 's', start: at, end: at + 480 * minute,
      stages: [{stage: 4, start: at, end: at + 400 * minute}, {stage: 1, start: at + 400 * minute, end: at + 480 * minute}],
    }]);
    expect(sleep).toMatchObject({type: 'sleep_duration', value: 400, externalId: 'hc:s'});
    expect(fromHealthConnect([{type: 'sleep', id: 's', start: at, end: at + 60 * minute, stages: []}])[0].value).toBe(60);
  });
  test('drops empty values', () => {
    expect(fromHealthConnect([{type: 'weight', id: 'w', start: at, value: 0}])).toEqual([]);
  });
});

test('a scale reading sends only what the scale informed', () => {
  expect(fromScale({weightKg: 72.5, impedance: 500}, {address: 'E9:CA:E7:DF:23:15', at})).toEqual([
    expect.objectContaining({type: 'weight', value: 72.5, externalId: `ble:E9CAE7DF2315:${at / 1000}`}),
    expect.objectContaining({type: 'impedance', value: 500}),
  ]);
});

describe('outbox', () => {
  test('keeps the data when offline and uploads later', async () => {
    await enqueue('7', DEVICE, [weight('a')]);
    const offline = await flush('7', async () => { throw new Error('Network request failed'); });
    expect(offline).toMatchObject({sent: 0, pending: 1});
    expect(await flush('7', syncMetrics)).toMatchObject({sent: 1, pending: 0});
    expect(await pendingFor('7')).toEqual([]);
  });
  test('sends at most 500 per request', async () => {
    await enqueue('7', DEVICE, Array.from({length: 501}, (_, index) => weight(`w${index}`)));
    await flush('7', syncMetrics);
    expect(syncMetrics.mock.calls.map(([body]) => body.metrics.length)).toEqual([500, 1]);
  });
  test('the same reading never waits twice and people never mix', async () => {
    await enqueue('7', DEVICE, [weight('a')]);
    await enqueue('7', DEVICE, [{...weight('a'), value: 71}]);
    expect((await pendingFor('7')).map(({metric}) => metric.value)).toEqual([71]);
    expect(await pendingFor('8')).toEqual([]);
  });
});

describe('watch sync', () => {
  test('explains what is missing', async () => {
    healthConnect.status.mockResolvedValueOnce({sdk: 'install'});
    expect(await syncWatch()).toEqual({state: 'install'});
    healthConnect.status.mockResolvedValueOnce({sdk: 'available', granted: 0});
    expect(await syncWatch()).toEqual({state: 'permission'});
    healthConnect.read.mockResolvedValueOnce({records: []});
    expect(await syncWatch()).toMatchObject({state: 'empty'});
    expect(syncMetrics).not.toHaveBeenCalled();
  });
  test('reads 30 days first and then only the recent ones', async () => {
    healthConnect.read.mockResolvedValue({records: [{type: 'weight', id: 'w', start: at, value: 70}]});
    expect(await syncWatch(at)).toMatchObject({state: 'done', found: 1});
    await syncWatch(at);
    const days = healthConnect.read.mock.calls.slice(-2).map(([since]) => (at - since) / 86400000);
    expect(days).toEqual([30, 3]);
  });
});

test('diagnostic hides names and full addresses', () => {
  const text = buildDiagnostic([{address: 'E9:CA:E7:DF:23:15', name: 'Fone da Maria', rssi: -60, manufacturer: [{id: 0x0ac0, hex: '07'}]}]);
  expect(text).toContain('0x0ac0 07');
  expect(text).not.toMatch(/Maria|E9:CA/);
});
