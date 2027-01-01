// Fictional data only, in the layout of a follow-up spreadsheet.
jest.mock('react-native', () => {
  const React = require('react');
  const box = name => ({children, ...props}) => React.createElement(name, props, children);
  return {
    ...Object.fromEntries(['View', 'Text', 'TextInput', 'ScrollView', 'TouchableOpacity', 'ActivityIndicator'].map(name => [name, box(name)])),
    FlatList: ({data, renderItem, ListHeaderComponent: header, ListEmptyComponent: empty}) =>
      React.createElement('FlatList', null, header, data.length ? data.map((item, index) => React.createElement(React.Fragment, {key: index}, renderItem({item}))) : empty),
    StyleSheet: {create: styles => styles}, Platform: {OS: 'android'},
  };
});
jest.mock('@expo/vector-icons', () => ({MaterialCommunityIcons: () => null}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: effect => require('react').useEffect(effect, [effect])}));
jest.mock('@store', () => ({useStore: () => ({getters: {colors: {primary: '#ff5600'}, user: null}})}), {virtual: true});
jest.mock('@env', () => ({env: {}}), {virtual: true});
jest.mock('@controleonline/ui-common/src/api', () => ({api: {fetch: jest.fn()}}));
jest.mock('@controleonline/ui-common/src/react/utils/userAvatar', () => ({getAvatarDisplayName: () => ''}), {virtual: true});
jest.mock('../../session/sessionScope', () => ({readSession: () => ({people: 7})}), {virtual: true});
jest.mock('../../act/health/import/loadXlsx', () => ({loadXlsx: async () => require('@e965/xlsx')}));
jest.mock('../../act/health/loadPdfLib', () => ({loadPdfLib: async () => require('pdf-lib')}));
jest.mock('../../act/health/import/pickFile', () => ({pickFile: jest.fn()}));
jest.mock('expo-file-system', () => ({Directory: class {}, File: class {}, Paths: {}}));
jest.mock('expo-sharing', () => ({shareAsync: jest.fn()}));

const React = require('react');
const {act, create} = require('react-test-renderer');
const XLSX = require('@e965/xlsx');
const {PDFDocument} = require('pdf-lib');
const {api} = require('@controleonline/ui-common/src/api');
const {pickFile} = require('../../act/health/import/pickFile');
const {readSheets} = require('../../act/health/import/spreadsheet');
const {applyChoice, readTabs, toPayload} = require('../../act/health/log/workbook');
const {daysOf, monthGrid, parseDay, splitKnown} = require('../../act/health/log/agenda');
const {fetchLog, toChunks} = require('../../act/health/log/logApi');
const {describeEvaluation, toEvaluations} = require('../../act/health/evaluations');
const {buildPdf, printable} = require('../../act/health/evaluationPdf');
const {evaluationReport} = require('../../components/act/evaluationTexts');
const {loadChart} = require('../../act/health/chartData');
const {conditionsIn} = require('../../act/health/log/conditions');
const ActAgendaPage = require('../../pages/act/ActAgendaPage').default;
const ActAgendaImportPage = require('../../pages/act/ActAgendaImportPage').default;
const ActPlanPage = require('../../pages/act/ActPlanPage').default;

const DIARY = ['Data', 'Peso (kg)', 'Cintura (cm)', 'Bíceps (cm)', 'Coxa (cm)', 'Medicamentos/protocolo', 'Alimentação do dia', 'Treino', 'Sintomas/efeitos', 'Glicemia', 'Observações', 'Fontes'];
const SHEETS = {
  Resumo: [['Dados pessoais'], ['Gasto', 2000]],
  Treino: [['Dia', 'Tipo', 'Peito', 'Costas', 'Total', 'Duração', 'Intensidade'], ['Segunda', 'A', 'Supino 3x10', '', '3 séries', '40 min', 'Média'], ['Terça-feira', 'B', '', 'Remada', '', '', ''], ['Domingo', 'Descanso', '', '', '', '', '']],
  'Plano alimentar': [
    ['Refeição', 'Produto', 'Quantidade', 'Unidade', 'kcal', 'Proteína', 'Carboidrato', 'Gordura', 'Observação'],
    ['Café', 'Pão', 2, 'fatias', 150, 5, 28, 2, ''], ['', 'Ovo', 'a gosto', '', 70, 6, 0, 5, 'mexido'], ['Total', '', '', '', 220, 11, 28, 7, ''],
  ],
  Produtos: [['Produto', 'Base', 'kcal', 'Proteína', 'Carboidrato', 'Gordura', 'Observação'], ['Arroz', '100 g', 128, 2.5, 28, 0.2, ''], ['Suco', '1 copo', 90, 0, 22, 0, '']],
  Protocolo: [['Produto', 'Quantidade semanal', 'Concentração', 'Dias de aplicação', 'Observações'], ['Vitamina exemplo', '2 cápsulas', '500 mg', 'Segunda e quinta', ''], ['Outro exemplo', '1', '', 'quando lembrar', '']],
  Diário: [
    DIARY,
    ['28/12/2026', 80.5, '90', '', '', 'vitamina às 8h', 'arroz\nfeijão', 'musculação', 'sono', 95, '', 'aplicativo'],
    ['28/12/2026', '', '', '', '', '', 'lanche', '', '', 'em jejum 92', '', ''],
    ['29/12/2026', '80 com roupa', '', 35.5, 55, '', '', '', '', '', 'dia leve; retorno em 15/03/2027', ''],
    ['30/12/2026', '', '', '', '', '', '', '', '', '', '', ''],
    ['31/02/2026', 80, '', '', '', '', '', '', '', '', '', ''],
    ['05/01/2027', 79, '', '', '', '', '', '', '', '', '', ''],
  ],
};
const workbook = (sheets = SHEETS) => {
  const book = XLSX.utils.book_new();
  Object.entries(sheets).forEach(([name, rows]) => XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name));
  return new Uint8Array(XLSX.write(book, {type: 'array', bookType: 'xlsx'}));
};
const TODAY = '2027-01-01';
const tabsOf = async sheets => readTabs(await readSheets(workbook(sheets)), TODAY);

describe('spreadsheet of follow-up', () => {
  test('the diary keeps two records a day, every text and what is not a number', async () => {
    const diary = (await tabsOf()).find(({kind}) => kind === 'diary');
    expect(diary.entries).toEqual([
      {
        externalId: 'sheet:2026-12-28:1', date: '2026-12-28', measures: {weight: 80.5, waist: 90}, medication: 'vitamina às 8h', food: 'arroz\nfeijão',
        training: 'musculação', symptoms: 'sono', glucose: 95, sources: 'aplicativo',
      },
      {externalId: 'sheet:2026-12-28:2', date: '2026-12-28', food: 'lanche', glucose: 'em jejum 92'},
      {externalId: 'sheet:2026-12-29:1', date: '2026-12-29', measures: {biceps: 35.5, thigh: 55}, notes: 'dia leve; retorno em 15/03/2027\nPeso: 80 com roupa'},
    ]);
    expect(diary.rejected).toEqual([{line: 6, reason: 'date'}, {line: 7, reason: 'future'}]);
  });

  test('a date cell and an unknown column are kept as the person sees them', async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['Data', 'Peso (kg)', 'Observações', 'Humor'], [new Date(Date.UTC(2026, 11, 30)), 80, '', 'bom']], {UTC: true});
    XLSX.utils.book_append_sheet(book, sheet, 'Diário');
    const [diary] = readTabs(await readSheets(new Uint8Array(XLSX.write(book, {type: 'array', bookType: 'xlsx'}))), TODAY);
    expect(diary.entries).toEqual([{externalId: 'sheet:2026-12-30:1', date: '2026-12-30', measures: {weight: 80}, notes: 'Humor: bom'}]);
  });

  test('plans are plans, totals and calculations stay out', async () => {
    const tabs = await tabsOf();
    expect(tabs.map(({name, kind, type}) => [name, type || kind])).toEqual([
      ['Resumo', 'other'], ['Treino', 'training'], ['Plano alimentar', 'meal_plan'], ['Produtos', 'foods'], ['Protocolo', 'protocol'], ['Diário', 'diary'],
    ]);
    const items = type => tabs.find(tab => tab.type === type).items;
    expect(items('meal_plan')).toEqual([
      {meal: 'Café', product: 'Pão', unit: 'fatias', quantity: 2, kcal: 150, protein: 5, carbs: 28, fat: 2},
      {meal: 'Café', product: 'Ovo', kcal: 70, protein: 6, carbs: 0, fat: 5, note: 'mexido\nQuantidade: a gosto'},
    ]);
    expect(items('foods')[0]).toMatchObject({product: 'Arroz', base: '100g', protein: 2.5});
    expect(items('foods')[1]).toMatchObject({product: 'Suco', note: 'Base: 1 copo'});
    expect(items('protocol')).toEqual([
      {product: 'Vitamina exemplo', weeklyAmount: '2 cápsulas', concentration: '500 mg', days: [1, 4]},
      {product: 'Outro exemplo', weeklyAmount: '1', note: 'Dias de aplicação: quando lembrar'},
    ]);
    expect(items('training')).toEqual([
      {weekday: 1, muscleGroup: 'Peito', exercises: 'Supino 3x10', note: 'Tipo: A\nTotal: 3 séries\nDuração: 40 min\nIntensidade: Média'},
      {weekday: 2, muscleGroup: 'Costas', exercises: 'Remada', note: 'Tipo: B'},
      {weekday: 7, note: 'Tipo: Descanso'},
    ]);
    const {entries, plans} = toPayload(tabs, '2026-12-01');
    expect(entries).toHaveLength(3);
    expect(plans.map(({externalId, validTo}) => [externalId, validTo])).toContainEqual(['sheet:protocol:2026-12-01', null]);
  });
});

describe('choices of each record', () => {
  test('a measure left out stays as text; the condition goes to the notes and comes back', async () => {
    const entry = {externalId: 'x', date: '2026-12-28', measures: {weight: 80.5, biceps: 36}, notes: 'dia leve'};
    expect(applyChoice(entry)).toEqual(entry);
    const changed = applyChoice(entry, {off: {weight: true}, conditions: {biceps: 'contraído'}});
    expect(changed).toEqual({externalId: 'x', date: '2026-12-28', measures: {biceps: 36}, notes: 'dia leve\nBíceps: medido contraído\nPeso: 80,5 kg'});
    expect(conditionsIn(changed.notes)).toEqual({biceps: 'contraído'});
    expect(applyChoice(changed, {conditions: {biceps: null}}).notes).toBe('dia leve\nPeso: 80,5 kg');
    expect(applyChoice({...entry, notes: undefined}, {off: {weight: true, biceps: true}}).measures).toBeUndefined();
  });

  test('a condition written in the cell is read; anything else is not guessed', async () => {
    const [diary] = await tabsOf({Diário: [['Data', 'Peso (kg)', 'Bíceps (cm)', 'Coxa (cm)'], ['28/12/2026', '', '36,5 contraído', '55 de manhã']]});
    expect(diary.entries[0]).toMatchObject({measures: {biceps: 36.5}, notes: 'Bíceps: medido contraído\nCoxa: 55 de manhã'});
  });

  test('the chart and the evaluation never compare relaxed with flexed', async () => {
    const day = number => new Date(2026, 11, number).toISOString();
    api.fetch.mockImplementation(async uri => (uri === 'health_log'
      ? {total: 2, entries: [{id: 1, notes: 'Bíceps: medido relaxado'}, {id: 2, notes: 'Bíceps: medido contraído'}]}
      : {member: [{value: 38, source: 'manual', externalId: 'log:2', measuredAt: day(20)}, {value: 35, source: 'manual', externalId: 'log:1', measuredAt: day(10)}]}));
    const {lines} = await loadChart({type: 'biceps'}, 'all', Date.UTC(2027, 0, 1));
    expect(lines.map(({source, points}) => [source, points.length])).toEqual([['relaxado', 1], ['contraído', 1]]);
    const list = toEvaluations([['relaxado', 35, 10], ['contraído', 38, 20]].map(([condition, value, number]) => ({type: 'biceps', value, condition, source: 'manual', measuredAt: day(number)})));
    expect(describeEvaluation(list, list[0].key).sections[0].lines[0]).toMatchObject({condition: 'contraído', previous: null});
  });
});

describe('agenda', () => {
  const entries = [
    {id: 1, date: '2026-12-28', measures: {weight: {value: 80, unit: 'kg'}}, food: 'almoço', glucose: null},
    {id: 2, date: '2026-12-28', symptoms: 'dor'}, {id: 3, date: '2026-12-30', notes: 'nota'},
  ];

  test('days newest first, filtered by subject', () => {
    expect(daysOf(entries).map(({day, records}) => [day, records.length])).toEqual([['2026-12-30', 1], ['2026-12-28', 2]]);
    expect(daysOf(entries, ['food']).map(({records}) => records.map(({sections}) => sections.map(({subject}) => subject)))).toEqual([[['food']]]);
  });

  test('month, dates and records already there', () => {
    const grid = monthGrid(2027, 0);
    expect(grid[0]).toEqual([null, null, null, null, 1, 2, 3]);
    expect(grid.flat().filter(Boolean)).toHaveLength(31);
    expect([parseDay('1/12/2026', TODAY), parseDay('31/02/2026', TODAY), parseDay('02/01/2027', TODAY)]).toEqual(['2026-12-01', null, null]);
    expect(splitKnown([{externalId: 'a'}, {externalId: 'b'}], [{externalId: 'a'}])).toEqual({fresh: [{externalId: 'b'}], known: 1});
  });

  test('pages and parts respect the limits of the server', async () => {
    api.fetch.mockImplementation(async (_, {params}) => ({total: 3, entries: params.page === 1 ? [1, 2] : [3]}));
    expect(await fetchLog()).toEqual([1, 2, 3]);
    expect(toChunks(Array(450).fill({a: 1}), 200).map(({length}) => length)).toEqual([200, 200, 50]);
    expect(toChunks([{a: 'x'.repeat(500)}, {a: 'x'.repeat(500)}], 200, 2000)).toHaveLength(2);
  });
});

describe('evaluations', () => {
  const row = (type, value, day, source = 'ble', minute = 0) => ({type, value, source, healthDevice: `/d/${source}`, measuredAt: new Date(2026, 11, day, 8, minute).toISOString()});
  const rows = [
    row('weight', 81, 1, 'csv'), row('body_fat', 25, 1, 'csv'), row('weight', 80, 10), row('body_fat', 22, 10), row('weight', 79, 20), row('body_fat', 21, 20),
    row('weight', 79, 20, 'health_connect', 1),
  ];

  test('each weighing is one, and its copy in another app is not another', () => {
    expect(toEvaluations(rows).map(({source, values}) => [source, values.weight])).toEqual([['ble', 79], ['ble', 80], ['csv', 81]]);
  });

  test('estimates are only compared inside the same origin', () => {
    const list = toEvaluations(rows);
    const line = (evaluation, type) => describeEvaluation(list, evaluation.key).sections.flatMap(({lines}) => lines).find(item => item.type === type);
    expect(line(list[0], 'body_fat')).toMatchObject({change: -1, estimate: true});
    expect(line(list[1], 'body_fat').previous).toBeNull();
    expect(line(list[1], 'weight')).toMatchObject({change: -1, estimate: false});
  });

  test('the PDF is made on the phone, with any name', async () => {
    const list = toEvaluations(rows);
    const report = evaluationReport(describeEvaluation(list, list[0].key), 'Pessoa Exemplo 😀 Ação');
    expect(report.notes.join(' ')).toContain('Valor estimado');
    expect(JSON.stringify(report.sections)).toContain('Gordura *');
    expect(printable('−1,0 kg 😀')).toBe('-1,0 kg');
    const bytes = await buildPdf(report, '#ff5600');
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});

describe('screens', () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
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
    const all = () => tree.root.findAllByType('Text').map(textOf).join(' | ');
    return {
      tree, navigation, all,
      tap: async (label, index = 0) => {
        const button = tree.root.findAll(node => node.type === 'TouchableOpacity' && textOf(node) === label)[index];
        if (!button) throw new Error(`"${label}" is not on screen: ${all()}`);
        await act(async () => {
          button.props.onPress();
        });
        await settle();
      },
    };
  };
  let server;
  beforeEach(() => {
    server = {log: [], plans: [], imports: [], posts: []};
    api.fetch.mockImplementation(async (uri, {method = 'GET', body} = {}) => {
      if (method === 'POST') {
        server.posts.push([uri, body]);
        const items = body.entries || body.plans;
        (body.entries ? server.log : server.plans).push(...items.map((item, index) => ({...item, id: index + 1, importId: body.importId})));
        if (!server.imports.length) server.imports.push({importId: body.importId, createdAt: '2027-01-01T12:00:00+00:00', entries: 3, plans: 1});
        return {created: items.length, existing: 0, errors: []};
      }
      if (method === 'DELETE') {
        Object.assign(server, {log: [], plans: [], imports: []});
        return {entries: 3, plans: 1, measures: 4};
      }
      return {health_log: {total: server.log.length, entries: server.log}, health_plans: {plans: server.plans}, health_imports: {imports: server.imports}}[uri];
    });
  });

  test('preview by tab, choice, date of the plans, import, again and undo', async () => {
    pickFile.mockResolvedValue(workbook());
    const screen = await open(ActAgendaImportPage);
    await screen.tap('Escolher arquivo');
    expect(screen.all()).toMatch(/Registros novos: 3.*De 28\/12\/2026 a 29\/12\/2026/);
    expect(screen.all()).toMatch(/data inválida: linha 6/);
    expect(server.posts).toHaveLength(0);
    await screen.tap('Importar esta aba', 0);
    await screen.tap('Conferir registro por registro');
    await screen.tap('Cintura: 90,0 cm');
    await screen.tap('Contraído', 0);
    await screen.tap('Importar o que escolhi');
    expect(screen.all()).toContain('Informe uma data válida');
    await act(async () => screen.tree.root.findByType('TextInput').props.onChangeText('01/12/2026'));
    await screen.tap('Importar o que escolhi');
    expect(screen.all()).toContain('Pronto. Entraram: 6');
    expect(server.posts[1][1].plans.map(({type}) => type)).toEqual(['meal_plan', 'foods', 'protocol']);
    expect(server.posts[0][1].entries[0]).toMatchObject({measures: {weight: 80.5}, notes: 'Cintura: 90 cm'});
    expect(server.posts[0][1].entries[2].notes).toContain('Bíceps: medido contraído');
    expect(server.posts[0][1].importId).toBe(server.posts[1][1].importId);

    const again = await open(ActAgendaImportPage);
    await again.tap('Escolher arquivo');
    expect(again.all()).toMatch(/Registros novos: 0.*nem são alterados: 3/);
    await again.tap('Cancelar');
    await again.tap('Desfazer');
    await again.tap('Apagar');
    expect(again.all()).toContain('Registros apagados: 3. Planos: 1. Medidas: 4.');
  });

  test('the agenda shows the texts by subject and the plans since when; without the server it says so', async () => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    server.log = [{id: 1, date: day, food: 'arroz e feijão', medication: 'vitamina', measures: {waist: {value: 90, unit: 'cm'}}, glucose: 'em jejum'}];
    server.plans = [{id: 4, type: 'protocol', validFrom: '2026-12-01', validTo: null, items: [{product: 'Exemplo', weeklyAmount: '2 cápsulas', days: [1]}]}];
    const screen = await open(ActAgendaPage);
    expect(screen.all()).toMatch(/Cintura: 90,0 cm\nGlicemia: em jejum/);
    expect(screen.all()).toContain('Em vigor desde 01/12/2026');
    await screen.tap('Medicamentos');
    expect(screen.all()).toContain('vitamina');
    expect(screen.all()).not.toContain('arroz e feijão');
    const plan = await open(ActPlanPage, {id: 4});
    expect(plan.all()).toMatch(/não sugere dose.*2 cápsulas.*Segunda/);

    api.fetch.mockRejectedValue({status: 404});
    expect((await open(ActAgendaPage)).all()).toContain('ainda não está disponível');
  });
});
