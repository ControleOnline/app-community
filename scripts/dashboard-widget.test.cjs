// app-community#2253: dashboard ↔ widget catalog rules and the Android widget config plugin.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('../src/components/dashboard-widget/dashboardWidgetModel');
const plugin = require('../withDashboardWidget');
const texts = require('../src/components/dashboard-widget/dashboardWidgetTexts');
const palette = require('../src/components/dashboard-widget/dashboardWidgetPalette');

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
  const translated = model.buildWidgetConfig({cards: catalog, selectedIds: ['clients'], titleOf: card => `T:${card.title}`});
  assert.equal(translated.cards[0].title, 'T:Clientes', 'the widget shows the translated title');
  assert.equal(config.companyMode, 'current');
  assert.equal(config.companyId, null);
  assert.equal(config.period, 'week');
  assert.throws(() => model.buildWidgetConfig({cards: catalog, selectedIds: []}), error => error.code === 'pick_card');
  assert.throws(() => model.buildWidgetConfig({cards: catalog, selectedIds: ['clients'], companyMode: 'fixed'}), error => error.code === 'pick_company');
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
  assert.match(renderer, /if \(failedOffline\) "offline" else "unavailable"/);
  assert.match(renderer, /"offline_since"/);
  assert.match(renderer, /"unavailable_since"/);
});

const WIDGET = path.join(ROOT, 'plugins/dashboard-widget');
const readWidget = file => fs.readFileSync(path.join(WIDGET, file), 'utf8');

test('every widget text goes through the translator, with keys that fit the translate table', () => {
  for (const text of [...Object.values(texts.TEXTS), ...Object.values(texts.NATIVE_TEXTS)]) {
    assert.ok(text.length <= 64, `"${text}" is over 64 characters`);
  }
  const calls = [];
  const translator = {t: (store, type, key) => {
    calls.push([store, type, key]);
    return key === 'Salvar widget' ? 'Save widget' : key === 'Cancelar' ? 'CANCELAR' : undefined;
  }};
  assert.equal(texts.widgetText('save', undefined, translator), 'Save widget');
  assert.deepEqual(calls[0], ['configs', 'dashboard_widget', 'Salvar widget']);
  // A row auto-created from the key (only letter case changed) keeps the pt-BR source text.
  assert.equal(texts.widgetText('cancel', undefined, translator), 'Cancelar');
  assert.equal(texts.widgetText('cards_limit', {max: 4}, {t: () => undefined}), 'Até 4. A ordem do toque é a ordem no widget.');
  assert.equal(texts.widgetText('retry', undefined, null), 'Tentar de novo');
  assert.deepEqual(Object.keys(texts.nativeWidgetTexts(translator)), Object.keys(texts.NATIVE_TEXTS));
});

test('the configuration page and the route title have no fixed text or color', () => {
  const page = fs.readFileSync(path.join(ROOT, 'src/components/dashboard-widget/DashboardWidgetConfigPage.js'), 'utf8');
  assert.doesNotMatch(page, /['"`]#[0-9a-f]{3,8}\b/i, 'colors come from the theme');
  assert.doesNotMatch(page, /rgba?\(/i);
  // Every user-facing literal is a widgetText key: no quoted string with a space inside JSX text or props.
  for (const text of [...Object.values(texts.TEXTS), 'Widget do painel', 'Não foi possível']) {
    assert.ok(!page.includes(`'${text}`) && !page.includes(`>${text}`), `fixed text: ${text}`);
  }
  const router = fs.readFileSync(path.join(ROOT, 'src/routers/index.js'), 'utf8');
  assert.match(router, /title: \(\) => widgetText\('title'\)/);
  assert.doesNotMatch(router, /'Widget do painel'/);
});

test('the page palette only uses company theme tokens', () => {
  const colors = {pageBackground: 'var(--co-theme-pageBackground)', cardBackground: '#FFF000', textPrimary: '#111111',
    textSecondary: '#222222', cardBorder: '#333333', inputBorder: '#444444', primary: '#0A0B0C', buttonText: '#FFFFFF', error: '#990000'};
  const c = palette.widgetPalette(colors);
  assert.equal(c.page, 'var(--co-theme-pageBackground)');
  assert.equal(c.card, '#FFF000');
  assert.equal(c.accent, '#0A0B0C');
  assert.equal(c.danger, '#990000');
  assert.equal(palette.widgetPalette({}).accent, undefined, 'no fixed fallback color');
  assert.equal(palette.nativeAccent(colors), '#0A0B0C');
  assert.equal(palette.nativeAccent({primary: 'var(--co-theme-primary)'}), '', 'Android needs a hex accent');
});

test('catalog texts never fall back to the humanized English key (Design/UX #2253)', () => {
  const key = {store: 'configs', type: 'metric_hint', key: 'closed_sales_by_order_date'};
  const missing = (store, type, k) => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  const titleCase = (store, type, k) => k.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  assert.equal(model.catalogText(missing, key, 'Vendas fechadas pela data do pedido'), 'Vendas fechadas pela data do pedido');
  assert.equal(model.catalogText(titleCase, key, 'Vendas fechadas pela data do pedido'), 'Vendas fechadas pela data do pedido');
  assert.equal(model.catalogText(() => 'Fechadas no dia do pedido', key, 'Vendas fechadas'), 'Fechadas no dia do pedido');
  assert.equal(model.catalogText(undefined, key, 'Vendas fechadas'), 'Vendas fechadas');
  assert.equal(model.catalogText(missing, {store: 'configs', type: 'period', key: 'today'}, 'Hoje'), 'Hoje');
});

test('text over the accent fill uses the card color, not buttonText (chip contrast, Design/UX #2253)', () => {
  const c = palette.widgetPalette({cardBackground: '#FFFFFF', primary: '#1B9C9C', buttonText: '#1B9C9C'});
  assert.equal(c.onAccent, '#FFFFFF');
  assert.notEqual(c.onAccent, c.accent);
});

test('the native widget texts live in strings.xml and come translated from the app, never in Kotlin', () => {
  const strings = readWidget('res/values/co_dashboard_widget.xml');
  const kotlinTexts = readWidget('templates/DashboardWidgetTexts.kt.template');
  for (const [key, text] of Object.entries(texts.NATIVE_TEXTS)) {
    assert.ok(strings.includes(`<string name="co_widget_text_${key}">${text}</string>`), `strings.xml default for ${key}`);
    assert.match(kotlinTexts, new RegExp(`"${key}" to R\\.string\\.co_widget_text_${key}`), `Kotlin default for ${key}`);
  }
  const kotlin = plugin.TEMPLATES.map(name => readWidget(`templates/${name}.kt.template`)).join('\n');
  for (const text of Object.values(texts.NATIVE_TEXTS)) {
    assert.ok(!kotlin.includes(`"${text.split(' {')[0]}`), `fixed text in Kotlin: ${text}`);
  }
  assert.match(readWidget('templates/DashboardWidgetModule.kt.template'), /texts = text\(session, "texts"\)/);
  const sync = fs.readFileSync(path.join(ROOT, 'src/components/dashboard-widget/useDashboardWidgetSync.js'), 'utf8');
  assert.match(sync, /texts,/);
  for (const name of ['large', 'large_preview', 'small', 'small_preview']) {
    const layout = readWidget(`res/layout/co_dashboard_widget_${name}.xml`);
    assert.doesNotMatch(layout, /android:(text|contentDescription)="[^@"]/, `${name}: literal text`);
    assert.doesNotMatch(layout, /#[0-9a-f]{6}/i, `${name}: literal color`);
  }
  assert.match(readWidget('res/values-night/co_dashboard_widget.xml'), /co_widget_negative/);
});

test('the widget highlight reads series and variation from the same summary call', () => {
  const fetcher = readWidget('templates/DashboardWidgetFetcher.kt.template');
  assert.match(fetcher, /"series" to cardIds\.firstOrNull\(\)/);
  assert.match(fetcher, /"compare" to "1"/);
  const renderer = readWidget('templates/DashboardWidgetRenderer.kt.template');
  assert.match(renderer, /optJSONArray\("series"\)/);
  assert.match(renderer, /isNull\("previous"\)/);
  assert.match(renderer, /DashboardWidgetChart\.render/);
  for (const name of ['large', 'small']) {
    const layout = readWidget(`res/layout/co_dashboard_widget_${name}.xml`);
    assert.match(layout, /@\+id\/co_widget_chart/);
    assert.match(layout, /@\+id\/co_widget_metric_1_delta/);
  }
  assert.doesNotMatch(readWidget('res/layout/co_dashboard_widget_small.xml'), /co_widget_metric_2/);
});

test('the configure step hands the widget back to the launcher without opening the app', () => {
  // Design/UX rejection on #2253: starting the app task before finish() let Home drop the new widget.
  const source = readWidget('templates/DashboardWidgetLaunchActivity.kt.template');
  const configure = source.slice(source.indexOf('ACTION_APPWIDGET_CONFIGURE) {'), source.indexOf('if (ownWidget)'));
  assert.match(configure, /setResult\(RESULT_OK, Intent\(\)\.putExtra\(AppWidgetManager\.EXTRA_APPWIDGET_ID, appWidgetId\)\)/);
  assert.match(configure, /DashboardWidgetUpdater\.render\(/);
  assert.match(configure, /finish\(\)\s*return/);
  assert.doesNotMatch(configure, /startActivity|getLaunchIntentForPackage|setPending/);
});
