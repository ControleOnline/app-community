const store = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async key => store[key] ?? null),
  setItem: jest.fn(async (key, value) => { store[key] = value; }),
  removeItem: jest.fn(async key => { delete store[key]; }),
}));
jest.mock('../../act/health/healthApi', () => ({currentPersonId: jest.fn(() => '7'), syncMetrics: jest.fn(), fetchPerson: jest.fn()}));
jest.mock('../../act/health/native', () => ({healthConnect: {write: jest.fn(async () => 1)}}));

const {healthConnect} = require('../../act/health/native');
const {syncMetrics, fetchPerson} = require('../../act/health/healthApi');
const {saveBodyProfile, parseHeightCm} = require('../../act/health/bodyProfile');
const {saveScaleReading, completeLastWeighing} = require('../../act/health/scaleReading');
const {createScaleSync} = require('../../act/health/scaleSync');

const SCALE = {address: 'E9:CA:E7:DF:23:15', name: '', protocol: {id: 'okok', brand: 'OKOK'}};
const at = Date.UTC(2026, 11, 31, 12);
const sent = () => syncMetrics.mock.calls.flatMap(([body]) => body.metrics);
const byType = metrics => Object.fromEntries(metrics.map(metric => [metric.type, metric]));

beforeEach(() => {
  Object.keys(store).forEach(key => delete store[key]);
  syncMetrics.mockReset().mockResolvedValue({errors: []});
  fetchPerson.mockResolvedValue({person: {foundationDate: '1980-05-10'}});
});

test('the settled weight is saved without asking, once', async () => {
  jest.useFakeTimers();
  let handlers;
  const radio = {
    startScan: jest.fn(async () => true), stopScan: jest.fn(), disconnect: jest.fn(),
    listen: next => { handlers = next; return () => {}; },
  };
  const save = jest.fn(async () => ({refused: [], reading: {weightKg: 72.5}}));
  const phases = [];
  const sync = createScaleSync({radio, save, requestPermission: async () => true, onChange: view => phases.push(view.phase)});
  await sync.start();
  handlers.ActScaleAdvert({address: SCALE.address, name: '', manufacturer: [{id: 0x0ac0, hex: '1c520000000025E9CAE7DF2315'}]});
  await jest.advanceTimersByTimeAsync(3000);
  expect(save).toHaveBeenCalledTimes(1);
  expect(phases.slice(-2)).toEqual(['saving', 'saved']);
  jest.useRealTimers();
});

test('without the permission nothing is searched', async () => {
  const radio = {listen: jest.fn()};
  const phases = [];
  const sync = createScaleSync({radio, save: jest.fn(), requestPermission: async () => false, onChange: view => phases.push(view.phase)});
  await sync.start();
  expect(phases).toEqual(['starting', 'permission']);
  expect(radio.listen).not.toHaveBeenCalled();
});

test('reading the same weighing again updates it; a later one is new', async () => {
  await saveScaleReading(SCALE, {weightKg: 80}, at);
  await saveScaleReading(SCALE, {weightKg: 80}, at + 30000);
  await saveScaleReading(SCALE, {weightKg: 80}, at + 3600000);
  const ids = sent().map(metric => metric.externalId);
  expect(ids[0]).toBe(ids[1]);
  expect(ids[2]).not.toBe(ids[0]);
});

test('height and sex complete the last weighing under the same identifiers', async () => {
  await saveScaleReading(SCALE, {weightKg: 80, impedance: 500}, at);
  const [first] = sent();
  expect(sent().map(metric => metric.type)).toEqual(['weight', 'impedance']);
  syncMetrics.mockClear();

  await saveBodyProfile({heightCm: 175, sex: 'male'});
  await completeLastWeighing();
  const metrics = byType(sent());
  expect(Object.keys(metrics).sort()).toEqual(
    ['basal_metabolic_rate', 'bmi', 'body_fat', 'body_water_mass', 'impedance', 'lean_body_mass', 'muscle_mass', 'weight'],
  );
  expect(new Set(sent().map(metric => metric.externalId))).toEqual(new Set([first.externalId]));
});

test('height accepts centimetres or metres', () => {
  expect([parseHeightCm('175'), parseHeightCm('1,75'), parseHeightCm('abc'), parseHeightCm('30')]).toEqual([175, 175, null, null]);
});

test('Health Connect gets only what the scale measured, never the estimates', async () => {
  store['act-health-share:7'] = '1';
  fetchPerson.mockResolvedValue({person: {foundationDate: '1990-05-20'}});
  await saveBodyProfile({heightCm: 180, sex: 'male'});
  await saveScaleReading(SCALE, {weightKg: 80, impedance: 500, stable: true}, at);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(byType(sent()).body_fat).toBeDefined();
  expect(healthConnect.write.mock.calls[0][0].map(({type, value}) => [type, value])).toEqual([['weight', 80]]);
});
