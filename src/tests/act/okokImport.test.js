// Fictional data only. The .xls was written by another program (Python's xlwt, BIFF8), not by our reader.
jest.mock('@controleonline/ui-common/src/api', () => ({api: {fetch: jest.fn()}}));
// Node's jest has no import() of its own.
jest.mock('../../act/health/import/loadXlsx', () => ({loadXlsx: async () => require('@e965/xlsx')}));
jest.mock('@env', () => ({env: {}}), {virtual: true});
jest.mock('../../session/sessionScope', () => ({readSession: () => ({people: 7})}), {virtual: true});
jest.mock('@react-native-async-storage/async-storage', () => ({getItem: jest.fn(async () => null), setItem: jest.fn(), removeItem: jest.fn()}));

const fs = require('fs');
const path = require('path');
const XLSX = require('@e965/xlsx');
const {api} = require('@controleonline/ui-common/src/api');
const {MAX_FILE_BYTES, parseCsv, readSpreadsheet} = require('../../act/health/import/spreadsheet');
const {parseOkok, toWeighings} = require('../../act/health/import/okok');
const {applyYears, chooseYear, isOrdered, needsYear, proposeYears} = require('../../act/health/import/years');
const {buildPlan} = require('../../act/health/import/plan');
const {groupHistory} = require('../../act/health/import/healthHistory');
const {OKOK_IMPORT, isImport, listImports, newImport, planImport, sendImport, toBatches, undoImport} = require('../../act/health/import/imports');

const FIXTURE = new Uint8Array(fs.readFileSync(path.join(__dirname, '../../../scripts/android-emulator/fixtures/okok-exemplo.xls')));
let FIXTURE_ROWS;
beforeAll(async () => {
  FIXTURE_ROWS = await readSpreadsheet(FIXTURE);
});
const NOW = new Date(2027, 0, 1, 12).getTime();
const HEADING = ['Data', 'Tempo', 'Peso(Kg)', 'IMC', 'Percentagem de Gordura', 'peso da água(Kg)', 'Idade'];
const table = (rows, period) => [['Pessoa Exemplo'], [], [period], HEADING, ...rows];
const line = (date, weight = '80.0', age = '40') => [date, '07:30', weight, '24.0', '20.0', '42.0', age];
const years = (rows, period, newest) => proposeYears(parseOkok(table(rows, period)), newest);
const proposed = (...args) => years(...args).blocks.map(({year, doubt, entries}) => [year, doubt, entries.length]);

describe('reading the file', () => {
  test('a real .xls: heading on line 4, values as OKOK shows them, bad line with its reason', () => {
    const {period, entries, rejected} = parseOkok(FIXTURE_ROWS);
    expect(period).toEqual({start: {year: 2023, month: 8, day: 17}, end: {year: 2025, month: 2, day: 28}});
    expect(entries).toHaveLength(36);
    expect(entries[0]).toMatchObject({
      line: 5, month: 2, day: 28, hour: 7, minute: 10, age: 40,
      values: {weight: 90, body_fat: 24, muscle_mass: 36, body_water_mass: 46.8, bone_mass: 3.2, basal_metabolic_rate: 1800, lean_body_mass: 68.4},
    });
    expect(rejected).toEqual([{line: 16, reason: 'weight'}]);
  });

  test('.xlsx gives the same as .xls', async () => {
    const copy = XLSX.write(XLSX.read(FIXTURE, {type: 'array'}), {type: 'array', bookType: 'xlsx'});
    expect(parseOkok(await readSpreadsheet(new Uint8Array(copy)))).toEqual(parseOkok(FIXTURE_ROWS));
  });

  test('.csv keeps "03-10" as text, with comma or semicolon, in UTF-8 or Windows-1252', async () => {
    const csv = `\uFEFF${HEADING.join(';')}\r\n03-10;07:30;"80,5";24;20;42;40\r\n`;
    const expected = {month: 3, day: 10, hour: 7, minute: 30, values: {weight: 80.5, body_water_mass: 42}};
    expect(parseOkok(await readSpreadsheet(new TextEncoder().encode(csv))).entries[0]).toMatchObject(expected);
    expect(parseOkok(await readSpreadsheet(new Uint8Array(Buffer.from(csv.slice(1), 'latin1')))).entries[0]).toMatchObject(expected);
    expect(parseCsv('a,"b ""x"", y"\nc,d')).toEqual([['a', 'b "x", y'], ['c', 'd']]);
  });

  test('another file, a huge one, a broken one and a bomb are refused', async () => {
    const code = async bytes => {
      try {
        await readSpreadsheet(bytes);
      } catch (error) {
        return error.code;
      }
      return 'read';
    };
    expect(parseOkok(parseCsv('Nome;Valor\nx;1'))).toBeNull();
    expect(await code(new Uint8Array())).toBe('empty');
    expect(await code(new Uint8Array(MAX_FILE_BYTES + 1))).toBe('too_big');
    expect(await code(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe('unreadable');
    expect(await code(FIXTURE.slice(0, 700))).toBe('unreadable');
    const bomb = new Uint8Array(60);
    bomb.set([0x50, 0x4b, 3, 4]);
    bomb.set([0x50, 0x4b, 1, 2], 8);
    bomb.set([0xff, 0xff, 0xff, 0x7f], 8 + 24);
    expect(await code(bomb)).toBe('too_big');
  });

  test('another unit is not taken as kilograms; dates and times that do not exist are refused', () => {
    expect(parseOkok([['Data', 'Tempo', 'Peso(lb)'], ['03-10', '07:30', '180']])).toBeNull();
    expect(parseOkok(table([line('13-40'), ['03-10', '', '80'], line('02-29')])).rejected).toEqual([
      {line: 5, reason: 'date'}, {line: 6, reason: 'time'},
    ]);
  });
});

describe('years', () => {
  test('the real layout crosses three years with no doubt', () => {
    const {blocks} = proposeYears(parseOkok(FIXTURE_ROWS));
    expect(blocks.map(({year, doubt}) => [year, doubt])).toEqual([[2025, false], [2024, false], [2023, false]]);
    const entries = applyYears(blocks);
    expect(entries[entries.length - 1]).toMatchObject({year: 2023, month: 8, day: 17});
  });

  test('turn of the year in both orders of the file', () => {
    const rows = [line('01-02'), line('12-30'), line('12-01')];
    expect(proposed(rows, '2026-12-01 ~ 2027-01-02(33Dia)')).toEqual([[2027, false, 1], [2026, false, 2]]);
    expect(proposed([...rows].reverse(), '2026-12-01 ~ 2027-01-02(33Dia)')).toEqual([[2027, false, 1], [2026, false, 2]]);
  });

  test('more than a year without weighing is a doubt, never a guess in silence', () => {
    // From 2022-03 to 2025-03 with only one turn in the lines: one year is missing somewhere.
    const {blocks} = years([line('03-10'), line('01-05'), line('11-20'), line('03-01')], '2022-03-01 ~ 2025-03-10(1105Dia)');
    expect(blocks.map(({options, doubt}) => [options, doubt])).toEqual([
      [[2025], false], [[2025, 2024, 2023], true], [[2024, 2023, 2022], true], [[2022], false],
    ]);
  });

  test('choosing a year keeps the order of the file', () => {
    const {blocks} = years([line('03-10'), line('01-05'), line('11-20'), line('02-01')], undefined, 2025);
    expect(blocks.map(({year}) => year)).toEqual([2025, 2025, 2024, 2024]);
    const changed = chooseYear(blocks, 1, 2024);
    expect(changed.map(({year}) => year)).toEqual([2025, 2024, 2023, 2023]);
    expect(isOrdered(changed)).toBe(true);
  });

  test('the age of each line suggests the year when it changes', () => {
    const {blocks} = years([line('03-10', '80', '40'), line('01-05', '79', '37'), line('03-01', '78', '36')], '2022-03-01 ~ 2025-03-10(1105Dia)');
    expect(blocks[1]).toMatchObject({year: 2023, byAge: true, doubt: true});
  });

  test('without a period the year is asked; a file out of order is refused', () => {
    expect(needsYear(parseOkok(table([line('03-10')])))).toBe(true);
    expect(proposed([line('03-10'), line('12-01')], undefined, 2026)).toEqual([[2026, false, 1], [2025, true, 1]]);
    expect(years([line('03-10'), line('05-01'), line('02-01'), line('06-01')], '2025-01-01 ~ 2025-06-30(180Dia)').error).toBe('order');
  });

  test('dates with the year written need no question, and the future is refused', () => {
    const parsed = parseOkok(table([line('10/03/2025'), line('2024-12-01')]));
    expect(needsYear(parsed)).toBe(false);
    expect(proposeYears(parsed).blocks.map(({year, doubt}) => [year, doubt])).toEqual([[2025, false], [2024, false]]);
    expect(toWeighings([{line: 5, year: 2027, month: 3, day: 1, hour: 7, minute: 0, values: {weight: 80}}], NOW).rejected).toEqual([{line: 5, reason: 'future'}]);
    expect(toWeighings([{line: 5, year: 2025, month: 2, day: 29, hour: 7, minute: 0, values: {weight: 80}}], NOW).rejected).toEqual([{line: 5, reason: 'date'}]);
  });
});

const fixtureWeighings = () => toWeighings(applyYears(proposeYears(parseOkok(FIXTURE_ROWS)).blocks), NOW).weighings;

/** Account in memory, with the rules of the API that matter here. */
const fakeApi = () => {
  const account = {metrics: new Map(), devices: [], nextId: 1, failAfter: Infinity, calls: 0};
  api.fetch.mockImplementation(async (uri, {method = 'GET', params = {}, body} = {}) => {
    if (++account.calls > account.failAfter) throw {status: 503};
    const id = Number(uri.split('/')[1]);
    if (uri === 'health_metrics/sync') {
      let device = account.devices.find(item => item.identifier === body.device.identifier);
      if (!device) account.devices.push((device = {...body.device, id: account.devices.length + 1, creationDate: new Date(NOW + account.devices.length).toISOString()}));
      body.metrics.forEach(metric => {
        const key = `${metric.type}|${metric.externalId}`;
        account.metrics.set(key, {id: account.metrics.get(key)?.id || account.nextId++, ...metric, healthDevice: `/health_devices/${device.id}`, source: device.provider});
      });
      return {created: body.metrics.length, errors: []};
    }
    if (method === 'DELETE' && uri.startsWith('health_metrics/')) {
      const found = [...account.metrics].find(([, metric]) => metric.id === id);
      if (!found) throw {status: 404};
      account.metrics.delete(found[0]);
      return undefined;
    }
    if (method === 'DELETE') {
      account.devices = account.devices.filter(device => device.id !== id);
      return undefined;
    }
    if (uri === 'health_devices') return {member: account.devices};
    const rows = [...account.metrics.values()].filter(metric =>
      (!params.type || metric.type === params.type) &&
      (!params.healthDevice || metric.healthDevice === `/health_devices/${params.healthDevice}`) &&
      (!params['measuredAt[after]'] || new Date(metric.measuredAt) >= new Date(params['measuredAt[after]'])));
    return {member: rows.slice((params.page - 1) * params.itemsPerPage, params.page * params.itemsPerPage)};
  });
  return account;
};

describe('importing and undoing', () => {
  const scaleAt = (weighing, shiftMinutes, metrics) => ({
    device: {provider: 'ble', identifier: 'AA', kind: 'scale'},
    metrics: metrics.map(({type, value}) => ({type, value, measuredAt: new Date(weighing.at + shiftMinutes * 60000).toISOString(), externalId: `ble:${weighing.at}`})),
  });
  const send = body => api.fetch('health_metrics/sync', {method: 'POST', body});

  test('the plan counts what enters, by year, and the repeated line once', () => {
    const plan = buildPlan(fixtureWeighings(), []);
    expect(plan).toMatchObject({known: 0, repeated: 1, completed: []});
    expect(plan.fresh).toHaveLength(35);
    expect(plan.byYear.map(([year]) => year)).toEqual([2025, 2024, 2023]);
    expect(plan.byYear.reduce((sum, [, count]) => sum + count, 0)).toBe(35);
    expect(plan.from).toBe(new Date(2023, 7, 17, 3, 19).getTime());
  });

  test('importing the same file again adds nothing', async () => {
    fakeApi();
    const first = await planImport(fixtureWeighings());
    await sendImport(newImport(OKOK_IMPORT), first.entering);
    expect(await planImport(fixtureWeighings())).toMatchObject({known: 35, repeated: 1, entering: []});
  });

  test('a weighing the scale already sent is not repeated; only the missing measures enter', async () => {
    const account = fakeApi();
    const weighings = fixtureWeighings();
    const [a, b] = [weighings[0], weighings[1]];
    await send(scaleAt(a, 3, [{type: 'weight', value: 90.05}]));
    await send(scaleAt(b, -4, b.metrics));
    const plan = await planImport(weighings);
    expect(plan.fresh).toHaveLength(33);
    expect(plan.known).toBe(1);
    expect(plan.completed).toHaveLength(1);
    expect(plan.completed[0].metrics.map(({type}) => type)).not.toContain('weight');
    await sendImport(newImport(OKOK_IMPORT), plan.entering);
    const near = [...account.metrics.values()].filter(({type, measuredAt}) => type === 'weight' && Math.abs(new Date(measuredAt) - a.at) < 600000);
    expect(near).toHaveLength(1);
  });

  test('undo deletes only what that import brought, also from the list of the account', async () => {
    const account = fakeApi();
    const weighings = fixtureWeighings();
    await send(scaleAt(weighings[0], 1, [{type: 'weight', value: 90}]));
    await sendImport(newImport(OKOK_IMPORT, 1), weighings.slice(1, 4));
    await sendImport(newImport(OKOK_IMPORT, 2), weighings.slice(10, 12));
    const imports = await listImports();
    expect(imports).toHaveLength(2);
    expect(await undoImport(imports[1])).toEqual({measurements: 24, weighings: 3});
    expect(account.devices.map(isImport)).toEqual([false, true]);
    expect([...account.metrics.values()].filter(({type}) => type === 'weight')).toHaveLength(3);
  });

  test('an undo or an import interrupted goes on later, without losing or repeating', async () => {
    const account = fakeApi();
    const weighings = Array.from({length: 200}, (_, index) => ({
      at: index * 86400000,
      metrics: ['weight', 'bmi', 'body_fat'].map(type => ({type, value: 80, measuredAt: new Date(1.5e12 + index * 86400000).toISOString(), externalId: `t${index}`})),
    }));
    expect(toBatches(weighings).map(batch => batch.length)).toEqual([498, 102]);
    const device = newImport(OKOK_IMPORT);
    const state = {sent: 0, refused: []};
    account.failAfter = 1;
    await expect(sendImport(device, weighings, state)).rejects.toBeDefined();
    account.failAfter = Infinity;
    await sendImport(device, weighings, state);
    expect(account.metrics.size).toBe(600);
    expect(account.devices).toHaveLength(1);

    account.failAfter = account.calls + 50;
    await expect(undoImport(account.devices[0])).rejects.toBeDefined();
    expect(account.devices).toHaveLength(1);
    account.failAfter = Infinity;
    await undoImport(account.devices[0]);
    expect([account.metrics.size, account.devices.length]).toEqual([0, 0]);
  });
});

test('old weighings of Health Connect come by app, with body fat in the same moment', () => {
  const at = Date.UTC(2025, 5, 1, 10);
  const record = (type, id, start, value, origin = 'com.example.okok') => ({type, id, start, value, origin, app: origin.includes('okok') ? 'OKOK' : null});
  const groups = groupHistory([
    record('body_fat', 'f1', at + 1000, 21), record('weight', 'w2', at + 86400000, 79), record('weight', 'w1', at, 80),
    record('body_fat', 'f9', at + 9 * 86400000, 22), record('weight', 'c1', at + 2000, 80, 'com.example.copy'),
  ]);
  expect(groups.map(({name, weighings}) => [name, weighings.map(({metrics}) => metrics.map(({type}) => type))])).toEqual([
    ['OKOK', [['weight', 'body_fat'], ['weight'], ['body_fat']]],
    ['com.example.copy', [['weight']]],
  ]);
  expect(groups[0].weighings[0].metrics[0].externalId).toBe('hc:w1');
  // The copy another app made of the same weighing counts once.
  expect(buildPlan(groups.flatMap(({weighings}) => weighings), [])).toMatchObject({repeated: 1, known: 0});
});
