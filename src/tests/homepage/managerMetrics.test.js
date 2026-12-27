import React from 'react';
import renderer, {act} from 'react-test-renderer';
import ManagerOverview from '../../components/manager-preview/ManagerOverview';
import {overviewTranslation} from './fixtures/overviewTranslations';
let mockCompany = {id: 9, alias: 'GYROS'};
let mockHistory;
const mockProducts = {getPurchasingSuggestion: jest.fn(async () => [{product_id: 1}])};
const mockPeople = {read: jest.fn(async () => ({totalItems: 648}))};
const mockStoreRead = jest.fn();
// Single dashboard catalog + batch values (api-platform-report, app-community#2253).
const mockCatalog = require('./fixtures/dashboardCatalog').dashboardCatalog;
let mockSummary;
const mockReport = {cards: jest.fn(async () => ({member: mockCatalog})), summary: jest.fn(async params => mockSummary(params))};
jest.mock('@controleonline/ui-common/src/api', () => ({api: {fetch: (uri, options) =>
  uri === 'orders' ? mockOrders.read({query: options.params})
    : uri === 'report/dashboard/cards' ? mockReport.cards(options.params)
      : uri === 'report/dashboard/summary' ? mockReport.summary(options.params)
        : mockPeople.read(options.params)}}));
const mockOrders = {read: jest.fn(async args => mockHistory(args))};
const mockMenus = [{label: 'Operação', menus: [
  {route: 'OrderHistoryPage', label: 'Pedidos', menuType: 'home'},
  {route: 'Inventory', label: 'Estoque', menuType: 'home'},
  {route: 'ClientsIndex', label: 'Clientes', menuType: 'home'},
  {route: 'IncomeStatement', label: 'Resultados', menuType: 'home'},
]}];
jest.mock('react-native', () => ({Platform: {OS: 'web'}, processColor: value => (/^#|^rgb/.test(String(value)) ? 1 : undefined), Pressable: 'Pressable', ScrollView: 'ScrollView',
  Text: 'Text', View: 'View', StyleSheet: {create: x => x}, useWindowDimensions: () => ({width: 1600})}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@appType', () => ({app_type: 'MANAGER'}));
jest.mock('../../components/HomeIcon', () => 'Icon');
jest.mock('../../components/manager-preview/ManagerOrdersTrend', () => 'TrendCard');
jest.mock('../../components/manager-preview/ManagerPreviewProvider', () => ({useManagerPreview: () => ({colors: {}})}));
jest.mock('@store', () => ({useStore: name => ({
  getters: name === 'people' ? {currentCompany: mockCompany, totalItems: 648} : name === 'theme' ? {menus: mockMenus} : {},
  actions: name === 'products' ? mockProducts : {getItems: mockStoreRead, fetchHistoryPage: mockStoreRead},
})}));
const navigation = {getState: () => ({routeNames: ['OrderHistoryPage', 'Inventory', 'ClientsIndex', 'IncomeStatement']}), navigate: jest.fn()};
const screen = () => <ManagerOverview navigation={navigation} />;
const choose = (tree, label) => tree.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === label).props.onPress();
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.t={t:overviewTranslation};
  mockCompany = {id: 9, alias: 'GYROS'};
  mockOrders.read.mockClear(); mockProducts.getPurchasingSuggestion.mockClear();
  mockReport.cards.mockClear(); mockReport.summary.mockClear(); mockPeople.read.mockClear();
  mockSummary = async () => ({member: [
    {id: 'closed-sales', status: 'ok', value: 3210}, {id: 'period-orders', status: 'ok', value: 1199},
    {id: 'open-orders', status: 'ok', value: 4}, {id: 'clients', status: 'ok', value: 648},
  ]});
  mockHistory = async ({query}) => ({totalItems: query['status.realStatus'] === 'open' ? 4 : query.orderType === 'sale' ? 1079 : 1199,
    summary: {sales: {totals: {revenue: 3210, orders: 123, averageTicket: 26.09}}}});
});

afterEach(()=>{delete global.t;});

it('reads the KPI cards from the single dashboard catalog in one company-scoped batch', async () => {
  let tree; await act(async () => {tree = renderer.create(screen());});
  const queries = mockOrders.read.mock.calls.map(([arg]) => arg.query);
  expect(queries).toHaveLength(1);
  expect(queries[0]).toMatchObject({summary: 'sales', itemsPerPage: 1, provider: '/people/9', orderType: 'sale'});
  expect(queries[0]['orderDate[after]']).toMatch(/00:00:00$/);
  expect(mockReport.summary).toHaveBeenCalledTimes(1);
  expect(mockReport.summary.mock.calls[0][0]).toMatchObject({companyId: 9, period: 'today', cards: 'closed-sales,period-orders,open-orders,clients'});
  expect(mockPeople.read).not.toHaveBeenCalled();
  expect(mockProducts.getPurchasingSuggestion).not.toHaveBeenCalled();
  expect(mockStoreRead).not.toHaveBeenCalled();
  const values = tree.root.findAllByType('Text').map(x => x.props.children);
  expect(values).toContain('1.199'); expect(values).toContain('4'); expect(values).toContain('648');
  expect(values).not.toContain('Alertas de estoque');
  await act(async () => tree.unmount());
});

it('hides catalog cards whose route is not in the user menu', async () => {
  const saved = mockMenus[0].menus;
  mockMenus[0].menus = saved.filter(menu => menu.route !== 'ClientsIndex');
  try {
    let tree; await act(async () => {tree = renderer.create(screen());});
    expect(mockReport.summary.mock.calls[0][0].cards).toBe('closed-sales,period-orders,open-orders');
    expect(tree.root.findAllByType('Text').map(x => x.props.children)).not.toContain('648');
    await act(async () => tree.unmount());
  } finally {
    mockMenus[0].menus = saved;
  }
});

it('refetches on period and company changes', async () => {
  let tree; await act(async () => {tree = renderer.create(screen());});
  await act(async () => choose(tree, 'Últimos 7 dias'));
  expect(mockReport.summary.mock.calls.at(-1)[0]).toMatchObject({companyId: 9, period: 'week'});
  await act(async () => choose(tree, 'Todo o período'));
  expect(mockReport.summary.mock.calls.at(-1)[0]).toMatchObject({companyId: 9, period: 'all'});
  const allQuery = mockOrders.read.mock.calls.at(-1)[0].query;
  expect(allQuery['orderDate[after]']).toBeUndefined();
  expect(allQuery['orderDate[before]']).toBeUndefined();
  mockCompany = {id: 12};
  await act(async () => {tree.update(screen());});
  expect(mockOrders.read.mock.calls.at(-1)[0].query.provider).toBe('/people/12');
  expect(mockReport.summary.mock.calls.at(-1)[0]).toMatchObject({companyId: 12, period: 'all'});
  await act(async () => tree.unmount());
});

it('ignores late responses from a previously selected company', async () => {
  const pending = [];
  mockSummary = () => new Promise(resolve => pending.push(resolve));
  let tree; await act(async () => {tree = renderer.create(screen());});
  mockCompany = {id: 12};
  await act(async () => {tree.update(screen());});
  await act(async () => {pending[0]({member: [{id: 'period-orders', status: 'ok', value: 999}]});});
  expect(tree.root.findAllByType('Text').map(x => x.props.children)).not.toContain('999');
  await act(async () => tree.unmount());
});

it('shows request errors instead of misleading zero values', async () => {
  mockSummary = async () => {throw new Error('network unavailable');};
  mockHistory = async () => {throw new Error('network unavailable');};
  let tree; await act(async () => {tree = renderer.create(screen());});
  const text = tree.root.findAllByType('Text').map(x => x.props.children);
  expect(text).toContain('Não foi possível carregar os pedidos.');
  expect(text).not.toContain('0');
  await act(async () => tree.unmount());
});

it('shows a card error from the batch without hiding the others', async () => {
  mockSummary = async () => ({member: [
    {id: 'closed-sales', status: 'ok', value: 3210}, {id: 'period-orders', status: 'error', value: null, error: 'load_failed'},
    {id: 'open-orders', status: 'ok', value: 4}, {id: 'clients', status: 'ok', value: 648},
  ]});
  let tree; await act(async () => {tree = renderer.create(screen());});
  const text = tree.root.findAllByType('Text').map(x => x.props.children);
  // The API sends an error code; the Home shows the translated text, never the code.
  expect(text).toContain('Não foi possível carregar os pedidos.');
  expect(text).not.toContain('load_failed');
  expect(text).toContain('648');
  await act(async () => tree.unmount());
});

it('uses the catalog destinations for clients, orders, sales and results', async () => {
  let tree; await act(async () => {tree = renderer.create(screen());});
  await act(async () => choose(tree, 'Abrir Pedidos hoje'));
  expect(navigation.navigate).toHaveBeenLastCalledWith('OrderHistoryPage', {});
  await act(async () => choose(tree, 'Abrir Vendas concluídas hoje'));
  expect(navigation.navigate).toHaveBeenLastCalledWith('OrderHistoryPage', {});
  await act(async () => choose(tree, 'Abrir Clientes'));
  expect(navigation.navigate).toHaveBeenLastCalledWith('ClientsIndex', {});
  await act(async () => choose(tree, 'Resultados'));
  expect(navigation.navigate).toHaveBeenLastCalledWith('IncomeStatement', {});
  expect(tree.root.findAllByType('Text').map(x => x.props.children)).toContain('648');
  await act(async () => tree.unmount());
});

it('renders the complete API series for the selected period, including all time', async () => {
  const daily = [{key: '2026-10-14', label: '14/10', orders: 3}];
  const monthly = Array.from({length: 14}, (_, i) => ({key: String(i), label: String(i), orders: i + 1}));
  mockHistory = async () => ({totalItems: 1199, summary: {sales: {sales: {
    totals: {revenue: 3210, orders: 123, averageTicket: 26.09}, daily, monthly,
  }}}});
  let tree; await act(async () => {tree = renderer.create(screen());});
  expect(tree.root.findByType('TrendCard').props.items).toEqual(daily);
  await act(async () => choose(tree, 'Todo o período'));
  const chart = tree.root.findByType('TrendCard');
  expect(chart.props.items).toEqual(monthly);
  expect(chart.props.items).toHaveLength(14);
  await act(async () => tree.unmount());
});

it('distinguishes an empty series from a missing API series', async () => {
  mockHistory = async () => ({totalItems: 0, summary: {sales: {totals: {revenue: 0, orders: 0, averageTicket: 0}, daily: []}}});
  let tree; await act(async () => {tree = renderer.create(screen());});
  expect(tree.root.findAllByType('Text').map(x => x.props.children)).toContain('Nenhuma venda concluída no período.');
  await act(async () => choose(tree, 'Todo o período'));
  expect(tree.root.findAllByType('Text').map(x => x.props.children)).toContain('A API não retornou a série do período.');
  await act(async () => tree.unmount());
});


it('keeps the production sales contract for every period without BI summaries', async () => {
  let tree; await act(async () => {tree = renderer.create(screen());});
  for (const label of ['Últimos 7 dias', 'Todo o período']) {
    await act(async () => choose(tree, label));
  }
  const queries = mockOrders.read.mock.calls.map(([arg]) => arg.query);
  expect(queries).toHaveLength(3);
  expect(queries.filter(query => query.summary).map(query => query.summary)).toEqual(['sales', 'sales', 'sales']);
  expect(queries.filter(query => query.summary).every(query => query.orderType === 'sale')).toBe(true);
  await act(async () => tree.unmount());
});

it('builds the chart from a complete order page when the summary omits the series', async () => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  const member = ['paid', 'unpaid'].map(realStatus => ({
    status: {realStatus},
    paymentDate: date.toISOString(),
  }));
  mockHistory = async ({query}) => query.itemsPerPage === 200
    ? {totalItems: 2, member}
    : {totalItems: 2, summary: {sales: {totals: {revenue: 10, orders: 1, averageTicket: 10}}}};
  let tree;
  await act(async () => {tree = renderer.create(screen());});
  try {
    expect(tree.root.findByType('TrendCard').props.items).toEqual([
      {key: date.toISOString().slice(0, 10), label: date.toISOString().slice(5, 10), orders: 1},
    ]);
    expect(mockOrders.read).toHaveBeenCalledWith({query: expect.objectContaining({
      itemsPerPage: 200, provider: '/people/9', orderType: 'sale',
    })});
  } finally {
    await act(async () => tree.unmount());
  }
});
