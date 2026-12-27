// app-community#2253: dashboard ↔ widget catalog rules and the Android widget config plugin.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('../src/components/dashboard-widget/dashboardWidgetModel');
const plugin = require('../withDashboardWidget');

const ROOT = path.join(__dirname, '..');
const catalog = [
  {id: 'clients', title: 'Clientes', format: 'integer', permission: 'ClientsIndex', route: 'ClientsIndex', widgetSizes: ['2x1'], position: 4},
  {id: 'closed-sales', title: 'Vendas', format: 'money', permission: 'OrderHistoryPage', route: 'OrderHistoryPage', widgetSizes: ['2x1', '4x2'], position: 1},
  {id: 'dashboard-only', title: 'Só no painel', format: 'integer', permission: 'OrderHistoryPage', route: 'OrderHistoryPage', widgetSizes: [], position: 2},
  {id: 'new-card', title: 'Card novo', format: 'integer', permission: 'OrderHistoryPage', route: 'OrderHistoryPage', widgetSizes: ['4x2'], position: 3},
];

test('the dashboard and the widget read the same catalog, filtered by the user menu', () => {
  assert.deepEqual(model.visibleCards(catalog, ['OrderHistoryPage']).map(card => card.id), ['closed-sales', 'dashboard-only', 'new-card']);
  assert.deepEqual(model.widgetCards(catalog, ['OrderHistoryPage', 'ClientsIndex']).map(card => card.id), ['closed-sales', 'new-card', 'clients']);
});

test('a card added to the API catalog becomes a widget option without code changes', () => {
  const options = model.widgetCards(catalog, ['OrderHistoryPage']).map(card => card.id);
  assert.ok(options.includes('new-card'));
});

test('widget configuration keeps only cards still offered, in the chosen order, up to four', () => {
  const config = model.buildWidgetConfig({
    cards: model.widgetCards(catalog, ['OrderHistoryPage', 'ClientsIndex']),
    selectedIds: ['clients', 'removed', 'closed-sales'],
    period: 'week',
    companyMode: 'current',
    periodLabel: 'Últimos 7 dias',
    accentColor: '#112233',
  });
  assert.deepEqual(config.cards.map(card => card.id), ['clients', 'closed-sales']);
  assert.deepEqual(config.cards[1], {id: 'closed-sales', title: 'Vendas', format: 'money', route: 'OrderHistoryPage'});
  assert.equal(config.companyMode, 'current');
  assert.equal(config.companyId, null);
  assert.equal(config.period, 'week');
  assert.throws(() => model.buildWidgetConfig({cards: catalog, selectedIds: []}), /ao menos uma/);
  assert.throws(() => model.buildWidgetConfig({cards: catalog, selectedIds: ['clients'], companyMode: 'fixed'}), /empresa/);
  const many = Array.from({length: 6}, (_, i) => ({id: `c${i}`, title: `C${i}`}));
  assert.equal(model.buildWidgetConfig({cards: many, selectedIds: many.map(card => card.id)}).cards.length, model.MAX_WIDGET_CARDS);
});

test('two widgets keep independent configurations', () => {
  const cards = model.widgetCards(catalog, ['OrderHistoryPage', 'ClientsIndex']);
  const first = model.buildWidgetConfig({cards, selectedIds: ['closed-sales'], period: 'today'});
  const second = model.buildWidgetConfig({cards, selectedIds: ['clients'], period: 'all', companyMode: 'fixed', company: {id: 7, alias: 'Filial'}});
  assert.notDeepEqual(first, second);
  assert.equal(second.companyId, 7);
  assert.equal(model.parseWidgetConfig(JSON.stringify(first)).cards[0].id, 'closed-sales');
  assert.equal(model.parseWidgetConfig('not json'), null);
});

test('batch summary query and values', () => {
  assert.deepEqual(
    model.summaryParams({companyId: '9', period: 'x', cardIds: ['a', '', 'b'], timezone: 'America/Sao_Paulo'}),
    {companyId: 9, period: 'today', cards: 'a,b', timezone: 'America/Sao_Paulo'},
  );
  assert.deepEqual(Object.keys(model.indexValues({member: [{id: 'a', value: 1}, {value: 2}]})), ['a']);
  assert.equal(model.formatValue(null, 'money'), '—');
  assert.match(model.formatValue(1234.5, 'money'), /^R\$ 1\.234,50$/);
});

test('the config plugin registers both widget sizes, the configure activity and the boot refresh', () => {
  const manifest = {manifest: {application: [{}]}};
  plugin.applyManifest(manifest);
  plugin.applyManifest(manifest); // idempotent
  const application = manifest.manifest.application[0];
  assert.deepEqual(application.receiver.map(item => item.$['android:name']), [
    '.dashboardwidget.DashboardWidgetProvider',
    '.dashboardwidget.DashboardWidgetLargeProvider',
  ]);
  assert.ok(application.receiver.every(item => item.$['android:exported'] === 'false'));
  const activity = application.activity[0];
  assert.equal(activity.$['android:name'], '.dashboardwidget.DashboardWidgetLaunchActivity');
  assert.equal(activity['intent-filter'][0].action[0].$['android:name'], 'android.appwidget.action.APPWIDGET_CONFIGURE');
  assert.equal(manifest.manifest['uses-permission'].filter(item => item.$['android:name'] === 'android.permission.RECEIVE_BOOT_COMPLETED').length, 1);
});

test('templates and provider XML exist, are resizable, reconfigurable and refresh every 30 minutes', () => {
  for (const name of plugin.TEMPLATES) {
    const file = path.join(ROOT, 'plugins/dashboard-widget/templates', `${name}.kt.template`);
    assert.ok(fs.existsSync(file), name);
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Log\.[dewiv]\(/, `${name} must not log`);
  }
  for (const [size, cells] of [['small', ['2', '1']], ['large', ['4', '2']]]) {
    const xml = fs.readFileSync(path.join(ROOT, `plugins/dashboard-widget/res/xml/co_dashboard_widget_${size}_info.xml`), 'utf8');
    assert.match(xml, new RegExp(`targetCellWidth="${cells[0]}"`));
    assert.match(xml, new RegExp(`targetCellHeight="${cells[1]}"`));
    assert.match(xml, /updatePeriodMillis="1800000"/);
    assert.match(xml, /widgetFeatures="reconfigurable"/);
    assert.match(xml, /resizeMode="horizontal\|vertical"/);
    assert.match(xml, /configure="__PACKAGE__\.dashboardwidget\.DashboardWidgetLaunchActivity"/);
  }
});

test('the widget code has no fixed list of dashboard cards', () => {
  const sources = [
    ...plugin.TEMPLATES.map(name => `plugins/dashboard-widget/templates/${name}.kt.template`),
    'src/components/dashboard-widget/dashboardWidgetModel.js',
    'src/components/dashboard-widget/DashboardWidgetConfigPage.js',
  ].map(file => fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
  for (const id of ['closed-sales', 'period-orders', 'open-orders']) assert.doesNotMatch(sources, new RegExp(`['"]${id}['"]`), id);
});

test('the widget tells "no network" apart from "API unavailable"', () => {
  const read = name => fs.readFileSync(path.join(ROOT, 'plugins/dashboard-widget/templates', `${name}.kt.template`), 'utf8');
  assert.match(read('DashboardWidgetFetcher'), /IOException\) \{\s*Result\.Failure\("offline"\)/);
  assert.match(read('DashboardWidgetFetcher'), /else -> Result\.Failure\("unavailable"\)/);
  const renderer = read('DashboardWidgetRenderer');
  assert.match(renderer, /Sem conexão/);
  assert.match(renderer, /Indisponível no momento/);
});
