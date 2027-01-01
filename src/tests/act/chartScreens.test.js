// The two screens running for real over an account in memory: what the person sees and taps.
jest.mock('react-native', () => {
  const React = require('react');
  const box = name => ({children, ...props}) => React.createElement(name, props, children);
  return {
    ...Object.fromEntries(['View', 'Text', 'ScrollView', 'TouchableOpacity', 'Pressable', 'ActivityIndicator'].map(name => [name, box(name)])),
    StyleSheet: {create: styles => styles}, Platform: {OS: 'android', Version: 34}, NativeModules: {ActHealth: {}}, AppState: {},
  };
});
jest.mock('react-native-svg', () => {
  const React = require('react');
  const box = name => ({children, ...props}) => React.createElement(name, props, children);
  return {__esModule: true, default: box('Svg'), ...Object.fromEntries(['Circle', 'Line', 'Polyline', 'Rect'].map(name => [name, box(name)]))};
});
jest.mock('@expo/vector-icons', () => ({MaterialCommunityIcons: () => null}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: effect => require('react').useEffect(effect, [effect])}));
jest.mock('@store', () => ({useStore: () => ({getters: {colors: {}}})}), {virtual: true});
jest.mock('@env', () => ({env: {}}), {virtual: true});
jest.mock('@react-native-async-storage/async-storage', () => ({getItem: jest.fn(async () => null), setItem: jest.fn(), removeItem: jest.fn()}));
jest.mock('@controleonline/ui-common/src/react/services/ThermalPrinterService', () => ({}), {virtual: true});
jest.mock('../../act/health/import/loadXlsx', () => ({loadXlsx: async () => require('@e965/xlsx')}));
jest.mock('../../act/health/import/pickFile', () => ({pickFile: jest.fn(), readCopy: jest.fn()}));
jest.mock('../../act/health/native', () => ({
  hasHealthConnect: true,
  healthConnect: {status: jest.fn(), requestHistory: jest.fn(), readWeighings: jest.fn()},
}));
jest.mock('../../act/health/healthApi', () => ({
  currentPersonId: () => '7', fetchGoals: jest.fn(), fetchMetrics: jest.fn(), fetchDevices: jest.fn(), syncMetrics: jest.fn(),
  deleteMetric: jest.fn(), removeDevice: jest.fn(),
}));

jest.mock('../../act/health/log/logApi', () => ({fetchLog: jest.fn(async () => [])}));

const fs = require('fs');
const path = require('path');
const React = require('react');
const {act, create} = require('react-test-renderer');
const apiMock = require('../../act/health/healthApi');
const {healthConnect} = require('../../act/health/native');
const {pickFile} = require('../../act/health/import/pickFile');
const ActHistoryPage = require('../../pages/act/ActHistoryPage').default;
const ActImportPage = require('../../pages/act/ActImportPage').default;

global.IS_REACT_ACT_ENVIRONMENT = true;
const FIXTURE = new Uint8Array(fs.readFileSync(path.join(__dirname, '../../../scripts/android-emulator/fixtures/okok-exemplo.xls')));
const settle = () => act(async () => {
  for (let turn = 0; turn < 60; turn++) await new Promise(resolve => setImmediate(resolve));
});
const textOf = node => (typeof node === 'string' ? node : (node?.children || []).map(textOf).join(''));
const open = async (Page, params) => {
  const navigation = {navigate: jest.fn()};
  let tree;
  await act(async () => {
    tree = create(React.createElement(Page, {navigation, route: {params}}));
  });
  await settle();
  const texts = () => tree.root.findAllByType('Text').map(textOf);
  return {
    tree, navigation, texts,
    sees: pattern => texts().some(text => pattern.test(text)),
    tap: async label => {
      const button = tree.root.findAll(node => node.type === 'TouchableOpacity' && textOf(node) === label)[0];
      if (!button) throw new Error(`"${label}" is not on screen: ${texts().join(' | ')}`);
      await act(async () => {
        button.props.onPress();
      });
      await settle();
    },
  };
};

let metrics;
let devices;
beforeEach(() => {
  metrics = [];
  devices = [];
  apiMock.fetchGoals.mockResolvedValue({weight: 75});
  apiMock.fetchDevices.mockImplementation(async () => devices);
  apiMock.fetchMetrics.mockImplementation(async ({type, device}) =>
    metrics.filter(row => (!type || row.type === type) && (!device || row.device === device)).sort((a, b) => new Date(b.measuredAt) - new Date(a.measuredAt)));
  apiMock.syncMetrics.mockImplementation(async body => {
    let device = devices.find(({identifier}) => identifier === body.device.identifier);
    if (!device) devices.push((device = {...body.device, id: devices.length + 1, creationDate: '2027-01-01T12:00:00+00:00'}));
    body.metrics.forEach(metric => metrics.push({...metric, id: metrics.length + 1, device: device.id, source: device.provider}));
    return {errors: []};
  });
  apiMock.deleteMetric.mockImplementation(async id => {
    metrics = metrics.filter(row => row.id !== id);
  });
  apiMock.removeDevice.mockImplementation(async id => {
    devices = devices.filter(device => device.id !== id);
  });
});

const weighedDays = count => Array.from({length: count}, (_, index) => ({
  id: index + 1, type: 'weight', value: 80 - index / 10, source: 'ble', measuredAt: new Date(Date.now() - (count - index) * 86400000).toISOString(),
}));

test('weight: change, trend and goal; the choices come after the chart and the records after them', async () => {
  metrics = weighedDays(12);
  const screen = await open(ActHistoryPage);
  await act(async () => {
    screen.tree.root.findAll(node => node.type === 'View' && node.props.onLayout)[0].props.onLayout({nativeEvent: {layout: {width: 320}}});
  });
  expect(screen.sees(/−1,1 kg no período/)).toBe(true);
  expect(screen.sees(/Meta de 75,0 kg: faltam 3,9 kg para baixo/)).toBe(true);
  expect(screen.sees(/Tendência \(média de 7 dias\)/)).toBe(true);
  const order = JSON.stringify(screen.tree.toJSON());
  expect(order.indexOf('"Svg"')).toBeLessThan(order.indexOf('"Período"'));
  expect(order.indexOf('"Período"')).toBeLessThan(order.indexOf('"Medida"'));
  expect(order.indexOf('"Medida"')).toBeLessThan(order.indexOf('"Registros"'));
});

test('a measure without data says what is missing and goes straight there', async () => {
  const screen = await open(ActHistoryPage, {type: 'body_water_mass'});
  expect(screen.sees(/informe a sua altura e o seu sexo/)).toBe(true);
  await screen.tap('Informar altura e sexo');
  expect(screen.navigation.navigate).toHaveBeenCalledWith('ActScalePage');
});

test('without a goal there is an invitation, not a line', async () => {
  metrics = weighedDays(3);
  apiMock.fetchGoals.mockResolvedValue({weight: null});
  const screen = await open(ActHistoryPage);
  await screen.tap('Definir uma meta para acompanhar');
  expect(screen.navigation.navigate).toHaveBeenCalledWith('ActGoalsPage');
  expect(screen.sees(/Meta/)).toBe(false);
});

test('the file goes through years and preview; nothing is saved before confirming; the undo takes it all out', async () => {
  pickFile.mockResolvedValue(FIXTURE);
  const screen = await open(ActImportPage);
  await screen.tap('Escolher arquivo');
  expect(screen.sees(/Confira os anos/)).toBe(true);
  expect(screen.sees(/17\/08\/2023 a 28\/02\/2025/)).toBe(true);
  await screen.tap('Os anos estão certos');
  expect(screen.sees(/^35 pesagens$/)).toBe(true);
  expect(screen.sees(/sem peso válido: linha 16/)).toBe(true);
  expect(screen.sees(/Repetidas, contam uma vez só: 1 pesagem/)).toBe(true);
  expect(apiMock.syncMetrics).not.toHaveBeenCalled();

  await screen.tap('Importar 35 pesagens');
  expect(screen.sees(/Pronto: 35 pesagens/)).toBe(true);
  expect(devices).toHaveLength(1);
  expect(devices[0]).toMatchObject({provider: 'csv', kind: 'scale', name: 'OKOK', handler: 'okok'});

  // As if the app had been closed and opened again.
  const later = await open(ActImportPage);
  await later.tap('Desfazer');
  expect(later.sees(/Apagar 35 pesagens desta importação \(280 medidas, de 17\/08\/2023 a 28\/02\/2025\)/)).toBe(true);
  expect(metrics).toHaveLength(280);
  await later.tap('Apagar');
  expect(later.sees(/Desfeito\. Saíram da sua conta: 35 pesagens \(280 medidas\)/)).toBe(true);
  expect([metrics.length, devices.length]).toEqual([0, 0]);
});

test('giving up, another file and no connection leave everything as it was', async () => {
  const screen = await open(ActImportPage);
  pickFile.mockResolvedValue(null);
  await screen.tap('Escolher arquivo');
  pickFile.mockResolvedValue(new TextEncoder().encode('a;b\n1;2'));
  await screen.tap('Escolher arquivo');
  expect(screen.sees(/não parece ser do OKOK/)).toBe(true);
  pickFile.mockResolvedValue(FIXTURE);
  await screen.tap('Escolher arquivo');
  apiMock.fetchMetrics.mockRejectedValue({status: 503});
  await screen.tap('Os anos estão certos');
  expect(screen.sees(/Não foi possível comparar/)).toBe(true);
  expect(screen.sees(/Confira os anos/)).toBe(true);
  expect(metrics).toHaveLength(0);
});

test('Health Connect: the permission is asked only on the tap, and each app is an import', async () => {
  healthConnect.status.mockResolvedValue({sdk: 'available', historySupported: true, historyGranted: false});
  healthConnect.requestHistory.mockResolvedValueOnce({historyGranted: false}).mockResolvedValue({historyGranted: true});
  healthConnect.readWeighings.mockResolvedValue({records: [
    {type: 'weight', id: 'a', start: Date.UTC(2025, 1, 1), value: 80, origin: 'com.a', app: 'OKOK'},
    {type: 'weight', id: 'b', start: Date.UTC(2025, 2, 1), value: 79, origin: 'com.b', app: 'Outro'},
  ]});
  const screen = await open(ActImportPage);
  expect(healthConnect.requestHistory).not.toHaveBeenCalled();
  await screen.tap('Buscar pesagens antigas');
  expect(screen.sees(/últimos 30 dias/)).toBe(true);
  await screen.tap('Buscar pesagens antigas');
  expect(screen.sees(/^OKOK: 1 pesagem$/)).toBe(true);
  await screen.tap('Importar 2 pesagens');
  expect(devices.map(({name, provider}) => [name, provider])).toEqual([['OKOK', 'health_connect'], ['Outro', 'health_connect']]);
});
