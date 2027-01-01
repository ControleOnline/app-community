jest.mock('@react-native-async-storage/async-storage', () => ({getItem: jest.fn(async () => null), setItem: jest.fn(async () => {})}));
jest.mock('@controleonline/ui-people/src/react/utils/profileFormUtils', () => ({formatPhoneValue: value => value}), {virtual: true});

const AsyncStorage = require('@react-native-async-storage/async-storage');
const {goalsToForm, parseGoals} = require('../../act/health/goals');
const {loadCachedSummary, withPendingWeight} = require('../../act/health/summary');
const {personRows} = require('../../components/act/personRows');
const {translateWithFallback} = require('../../components/act/profileLabels');

test('goals accept Brazilian numbers, blanks and refuse nonsense', () => {
  expect(parseGoals({weight: '72,5', steps: '10.000', calories: ''})).toEqual({weight: 72.5, steps: 10000, calories: null});
  expect(parseGoals({weight: 'abc'})).toBeNull();
  expect(parseGoals({weight: '7'})).toBeNull();
  expect(goalsToForm({weight: 72.5, steps: null})).toEqual({weight: '72,5', steps: '', calories: ''});
});

test('a weighing not sent yet shows on the home until the API has a newer one', () => {
  const pending = [{device: {name: 'OKOK'}, metric: {type: 'weight', value: 72, measuredAt: '2026-12-31T10:00:00-03:00'}}];
  expect(withPendingWeight(null, pending).weight).toMatchObject({value: 72, waiting: true, change: null});
  expect(withPendingWeight({weight: {value: 73, measuredAt: '2026-12-30T10:00:00-03:00'}}, pending).weight.change).toBe(-1);
  const newer = {weight: {value: 71, measuredAt: '2026-12-31T13:00:01+00:00'}};
  expect(withPendingWeight(newer, pending)).toBe(newer);
});

test('cached steps of another day are not shown as today', async () => {
  AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify({date: '2020-01-01', today: {steps: 9}, weight: {value: 70}}));
  expect(await loadCachedSummary('7')).toMatchObject({today: null, sleep: null, weight: {value: 70}});
});

test('personal rows use only the registered data', () => {
  const values = data => personRows(data).map(({value}) => value);
  expect(values({person: {name: 'Ana', foundationDate: '1990-05-20T00:00:00+00:00'}, phones: [{ddd: '11', phone: '900000000'}], emails: [{email: 'a@b.c'}]}))
    .toEqual(['Ana', '11900000000', 'a@b.c', '20/05/1990']);
  expect(values({person: {}})).toEqual(['', '', '', '']);
});

test('profile labels replace only missing translations', () => {
  expect(translateWithFallback(() => 'No phone registered', 'people', 'message', 'noPhoneRegistered')).toBe('Nenhum telefone cadastrado.');
  expect(translateWithFallback(() => 'Deslogar', 'people', 'label', 'logout')).toBe('Deslogar');
  expect(translateWithFallback(() => 'Other', 'people', 'label', 'other')).toBe('Other');
});
