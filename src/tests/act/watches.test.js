const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async key => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async key => { delete mockStore[key]; }),
}));
jest.mock('../../act/health/healthApi', () => ({
  currentPersonId: jest.fn(() => '7'), fetchGoals: jest.fn(async () => ({steps: 8000})), syncMetrics: jest.fn(), sendDeviceReport: jest.fn(), renameDevice: jest.fn(),
}));
jest.mock('../../act/health/native', () => ({watchRadio: {}, healthConnect: {}, hasBluetooth: jest.fn(async () => true)}));

const {renameDevice, sendDeviceReport, syncMetrics} = require('../../act/health/healthApi');
const ute = require('../../act/health/watches/ute');
const {readable, listenable} = require('../../act/health/watches/gattReads');
const {visitWatch} = require('../../act/health/watches/watchSession');
const {addWatch, listWatches, nameFor, removeWatch, updateWatch} = require('../../act/health/watches/registry');
const {reportText} = require('../../act/health/watches/report');
const {sendReports} = require('../../act/health/watches/reports');
const {syncWatches} = require('../../act/health/watches/syncWatches');
const {settingsPlan} = require('../../act/health/watches/uteSync');
const {createWatchSearch, sortFound} = require('../../act/health/watches/watchSearch');
const {visitText, watchDetails} = require('../../components/act/watchTexts');
const {uuid16} = require('../../act/health/scales/bytes');

// Invented addresses.
const A = '02:00:00:AA:BB:01';
const B = '02:00:00:AA:BB:02';
const service = (short, ...items) => ({uuid: uuid16(short), characteristics: items.map(([uuid, properties]) => ({uuid: uuid16(uuid), properties}))});
const UTE_SERVICES = [
  service('1800', ['2a00', 2]),
  service('180a', ['2a24', 2], ['2a25', 2], ['2a23', 2]),
  service('55ff', ['33f1', 10], ['33f2', 16]),
  service('56ff', ['34f1', 6], ['34f2', 16]),
];
const OTHER_SERVICES = [service('1801', ['2a05', 32]), service('180f', ['2a19', 18]), service('fee7', ['fec9', 2], ['fec8', 16], ['fec7', 8]), service('fe59', ['8ec9', 18])];
// Every history empty, only its end.
const ANSWERS = {
  a1: 'a1524232383156303039', a2: 'a238', a3: 'a3', a00101: 'a00101', f701: 'f701', '3403': '34030100', '3f04': '3f040100001f40',
  b2fa: 'b2fd00', f7fa: 'f7fd00', '34fa': '34fafd00', 3101: '3102',
};
const clock = new Date(2026, 11, 31, 22, 5, 9);

/** Radio with one fake watch per address; an address without services never answers. */
const fakeRadio = (watches, {answers = ANSWERS, reads = {}} = {}) => {
  const listeners = new Set();
  const log = [];
  const emit = (address, characteristic, hex) => listeners.forEach(({ActWatchData}) => ActWatchData?.({address, characteristic: uuid16(characteristic), hex}));
  return {
    log,
    emit,
    listen: handlers => { listeners.add(handlers); return () => listeners.delete(handlers); },
    connect: jest.fn(async address => {
      log.push(['connect', address]);
      if (!watches[address]) throw Object.assign(new Error('timeout'), {code: 'timeout'});
      return watches[address];
    }),
    subscribe: jest.fn(async () => ''),
    read: jest.fn(async (address, _service, characteristic) => reads[characteristic.slice(4, 8)] ?? '00'),
    write: jest.fn(async (address, _service, characteristic, hex) => {
      log.push(['write', address, hex]);
      const answer = [hex, hex.slice(0, 4), hex.slice(0, 2)].map(key => answers[key]).find(Boolean);
      if (!answer) return;
      await Promise.resolve();
      // The stages of the sleep come on the other characteristic.
      [].concat(answer).forEach(frame => emit(address, frame.startsWith('32') ? '34f2' : '33f2', frame));
    }),
    requestMtu: jest.fn(async () => ''),
    disconnect: jest.fn(async address => { log.push(['disconnect', address]); }),
  };
};
const timing = {answerMs: 20, idleMs: 20, listenMs: 1};
const visit = (radio, options) => visitWatch({radio, address: A, now: () => clock, ...timing, ...options});
const sync = options => syncWatches({timing, ...options});

beforeEach(() => {
  Object.keys(mockStore).forEach(key => delete mockStore[key]);
  syncMetrics.mockReset().mockResolvedValue({device: {id: 3}});
  sendDeviceReport.mockReset().mockResolvedValue({});
  renameDevice.mockReset().mockResolvedValue({});
});

describe('UTE protocol', () => {
  test('sends the local clock of the phone', () => {
    expect(ute.timeFrame(clock)).toBe('a307ea0c1f160509');
    expect(ute.timeFrame(new Date(2027, 0, 1, 0, 0, 0))).toBe('a307eb0101000000');
  });
  test('reads version and battery', () => {
    expect(ute.decodeVersion('a1524232383156303039')).toBe('RB281V009');
    expect(ute.decodeVersion('a1')).toBeNull();
    expect(ute.decodeBattery('a238')).toEqual({level: 56, charging: false});
    expect(ute.decodeBattery('a26401')).toEqual({level: 100, charging: true});
    expect(ute.decodeBattery('a2ff')).toBeNull();
  });
  test('never lets a reset or any other command out', () => {
    ['ad', 'AD01', 'a9', 'a900b4', 'd1', '26', 'e811', 'e812', 'a1ad', 'f702', '34', 'a00202'].forEach(frame => expect(() => ute.assertAllowed(frame)).toThrow());
    ['a1', 'a2', 'a307ea0c1f160509', ...Object.values(ute.HISTORY), ...settingsPlan({stepsGoal: 8000}).map(({frame}) => frame)].forEach(frame => expect(ute.assertAllowed(frame)).toBe(frame));
  });
  test('is recognized by the services, not by the name', () => {
    expect(ute.isUte(UTE_SERVICES)).toBe(true);
    expect(ute.isUte([service('55ff', ['33f1', 10])])).toBe(false);
    expect(ute.isUte(OTHER_SERVICES)).toBe(false);
  });
});

test('serial number, system id, device name and firmware services are never read', () => {
  const uuids = [...readable([...UTE_SERVICES, ...OTHER_SERVICES]), ...listenable(OTHER_SERVICES)].map(item => item.characteristic.slice(4, 8));
  ['2a25', '2a23', '2a00', '8ec9', '2a05'].forEach(short => expect(uuids).not.toContain(short));
  expect(uuids).toEqual(expect.arrayContaining(['2a24', '2a19', 'fec9', 'fec8']));
});

describe('visit', () => {
  test('clock first, then identification, settings and histories, one command at a time', async () => {
    const radio = fakeRadio({[A]: UTE_SERVICES}, {reads: {'2a24': '425730343038'}});
    const result = await visit(radio, {stepsGoal: 8000});
    expect(radio.log[0]).toEqual(['connect', A]);
    expect(radio.log.slice(1, -1).map(([, , hex]) => hex)).toEqual([
      'a307ea0c1f160509', 'a1', 'a2', 'a00101', '3f040100001f40', 'f701', '340301001e', 'b2fa', 'f7fa', '34fa', '3101',
    ]);
    expect(radio.log[radio.log.length - 1]).toEqual(['disconnect', A]);
    expect(result).toMatchObject({state: 'connected', recognized: true, time: 'set', timeAt: clock.getTime(), version: 'RB281V009', battery: 56, info: {model: 'BW0408'}});
  });
  test('without the confirmation it does not claim that the clock was set', async () => {
    const result = await visit(fakeRadio({[A]: UTE_SERVICES}, {answers: {}}));
    expect(result).toMatchObject({state: 'connected', time: 'unconfirmed'});
    expect(result.battery).toBeUndefined();
  });
  test('the answer of another watch does not count', async () => {
    const radio = fakeRadio({[A]: UTE_SERVICES}, {answers: {}});
    radio.write.mockImplementation(async () => radio.emit(B, '33f2', 'a3'));
    expect((await visit(radio)).time).toBe('unconfirmed');
  });
  test('an unknown watch is only read and listened to', async () => {
    const radio = fakeRadio({[A]: OTHER_SERVICES}, {reads: {'2a19': '32'}});
    const result = await visit(radio);
    expect(radio.write).not.toHaveBeenCalled();
    expect(radio.subscribe).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({state: 'connected', recognized: false, battery: 50});
  });
  test('a failure never throws and always disconnects', async () => {
    const radio = fakeRadio({});
    expect(await visit(radio)).toMatchObject({state: 'failed', reason: 'unreachable'});
    expect(radio.disconnect).toHaveBeenCalledWith(A);
    radio.connect.mockRejectedValueOnce(Object.assign(new Error('off'), {code: 'bluetooth_off'}));
    expect(await visit(radio)).toMatchObject({reason: 'bluetooth_off'});
  });
  test('the report keeps the frames and hides the address, in both orders', async () => {
    const radio = fakeRadio({[A]: UTE_SERVICES}, {reads: {'33f1': '01020000aabb01ff', '34f1': '01bbaa000002'}});
    const {report} = await visit(radio);
    const text = reportText({name: 'LIGE BW0408', report, appVersion: '1.0.0'});
    expect(text).toContain('serviço 55ff: 33f1(10) 33f2(16)');
    expect(text).toContain('out 33f1 a307ea0c1f160509');
    expect(text).toContain('in 33f2 a238');
    expect(JSON.stringify(report) + text).not.toMatch(/020000aabb01|01bbaa000002|02:00:00/i);
  });
  test('the report fits the limit of the API', async () => {
    const radio = fakeRadio({[A]: OTHER_SERVICES}, {});
    radio.subscribe.mockImplementation(async () => { for (let n = 0; n < 300; n++) radio.emit(A, 'fec8', 'ab'.repeat(500)); });
    expect(JSON.stringify((await visit(radio)).report).length).toBeLessThan(61 * 1024);
  });
});

describe('registered watches', () => {
  test('equal models get different names and are registered once', async () => {
    await addWatch('7', {address: A, name: 'BW0408(ID-BB01)'});
    await addWatch('7', {address: B, name: 'BW0408(ID-BB02)'});
    await addWatch('7', {address: A, name: 'BW0408'});
    expect((await listWatches('7')).map(({name}) => name)).toEqual(['LIGE BW0408', 'LIGE BW0408 2']);
    expect(await listWatches('8')).toEqual([]);
    expect(nameFor('Mi Band', [])).toBe('Mi Band');
  });
  test('simultaneous changes do not lose each other', async () => {
    await addWatch('7', {address: A});
    await addWatch('7', {address: B});
    await Promise.all([updateWatch('7', A, {battery: 10}), updateWatch('7', B, {battery: 20})]);
    expect((await listWatches('7')).map(({battery}) => battery)).toEqual([10, 20]);
    await removeWatch('7', A);
    expect((await listWatches('7')).map(({address}) => address)).toEqual([B]);
  });
});

describe('visiting all', () => {
  const register = async () => {
    await addWatch('7', {address: A});
    await addWatch('7', {address: B});
  };
  test('two watches are connected at the same time', async () => {
    await register();
    const radio = fakeRadio({[A]: UTE_SERVICES, [B]: UTE_SERVICES});
    expect((await sync({radio})).found).toBe(2);
    expect(radio.log.slice(0, 2)).toEqual([['connect', A], ['connect', B]]);
    expect(syncMetrics.mock.calls.map(([body]) => [body.device.identifier, body.device.handler, body.metrics.length])).toEqual([[A, 'ute', 0], [B, 'ute', 0]]);
  });
  test('a watch registered during a visit gets its own right after', async () => {
    await addWatch('7', {address: A});
    const radio = fakeRadio({[A]: UTE_SERVICES, [B]: UTE_SERVICES});
    const first = sync({radio});
    await addWatch('7', {address: B});
    const second = await sync({radio, only: B});
    expect((await first).results.map(({address}) => address)).toEqual([A]);
    expect(second.results.map(({address}) => address)).toEqual([B]);
  });
  test('an absent watch is tried again alone and keeps what was known', async () => {
    await register();
    await updateWatch('7', B, {battery: 80, contactAt: 1});
    const radio = fakeRadio({[A]: UTE_SERVICES});
    expect((await sync({radio})).found).toBe(1);
    expect(radio.log.filter(([what, address]) => what === 'connect' && address === B)).toHaveLength(2);
    const [first, second] = await listWatches('7');
    expect(first).toMatchObject({battery: 56, last: {state: 'connected', time: 'set'}});
    expect(second).toMatchObject({battery: 80, contactAt: 1, last: {state: 'failed', reason: 'unreachable'}});
  });
  test('without the address on the API the report waits and the screen goes on', async () => {
    await register();
    sendDeviceReport.mockRejectedValue({status: 404});
    expect((await sync({radio: fakeRadio({[A]: UTE_SERVICES, [B]: UTE_SERVICES})})).found).toBe(2);
    expect(sendDeviceReport).toHaveBeenCalledTimes(1);
    // Not asked again the same day; the reports are kept for when the address exists.
    const sent = [];
    expect(await sendReports('7', async body => sent.push(body))).toEqual([]);
    delete mockStore['act-health-watch-reports-paused:7'];
    expect(await sendReports('7', async body => sent.push(body))).toEqual([A, B]);
    expect(sent[0]).toMatchObject({identifier: A, name: 'LIGE BW0408', handler: 'ute', firmware: 'RB281V009', report: {services: expect.any(Array)}});
    expect(await sendReports('7', jest.fn())).toEqual([]);
  });
  test('long texts of the watch fit the limits of the API', async () => {
    await addWatch('7', {address: A});
    await sync({radio: fakeRadio({[A]: UTE_SERVICES}, {answers: {...ANSWERS, a1: `a1${'41'.repeat(200)}`}, reads: {'2a24': '42'.repeat(200)}})});
    const [body] = sendDeviceReport.mock.calls[0];
    expect([body.firmware.length, body.model.length]).toEqual([80, 80]);
  });
  test('a name changed offline is corrected on the server', async () => {
    await register();
    await updateWatch('7', A, {name: 'Do trabalho'});
    syncMetrics.mockResolvedValue({device: {id: 3, name: 'LIGE BW0408'}});
    await sync({radio: fakeRadio({[A]: UTE_SERVICES}), only: A});
    expect(renameDevice).toHaveBeenCalledWith(3, 'Do trabalho');
  });
});

describe('search', () => {
  test('likely watches come first and nameless devices are left out', () => {
    const device = (name, extra) => ({address: name, name, rssi: -50, likely: false, connected: false, ...extra});
    expect(sortFound([device('TV'), device(''), device('Fone', {rssi: -30}), device('BW0408', {likely: true, rssi: -90})]).map(({name}) => name))
      .toEqual(['BW0408', 'Fone', 'TV']);
  });
  test('includes a watch already connected to the phone and stops by itself', async () => {
    jest.useFakeTimers();
    const states = [];
    let handlers;
    const radio = {
      listen: next => { handlers = next; return () => {}; }, startScan: jest.fn(async () => true), stopScan: jest.fn(async () => true),
      known: async () => [{address: A, name: 'BW0408', connected: true}],
    };
    const search = createWatchSearch({radio, onChange: state => states.push(state)});
    await search.start();
    handlers.ActWatchAdvert({address: B, name: 'X1', rssi: -60, services: [uuid16('55ff')]});
    expect(states[states.length - 1].found.map(({name, likely}) => [name, likely])).toEqual([['BW0408', true], ['X1', true]]);
    jest.advanceTimersByTime(20000);
    expect(states[states.length - 1].phase).toBe('done');
    expect(radio.stopScan).toHaveBeenCalled();
    jest.useRealTimers();
  });
});

describe('texts', () => {
  test('say exactly what happened', () => {
    expect(visitText({state: 'connected', time: 'set', timeAt: clock.getTime()})).toBe('Conectado. Hora acertada às 22:05.');
    expect(visitText({state: 'connected', time: 'unconfirmed'})).toContain('não confirmou');
    expect(visitText({state: 'connected'})).toContain('nada foi alterado');
    expect(visitText({state: 'failed', reason: 'unreachable'})).toContain('outro aplicativo ou celular');
    expect(visitText({state: 'failed', reason: 'bluetooth_off'})).toContain('desligado');
    expect(watchDetails({battery: 56, charging: true})).toEqual(['Bateria: 56% (carregando)']);
  });
  test('data from Health Connect is never called a synced watch', () => {
    const {ACT_I18N} = require('../../components/act/i18n');
    expect(ACT_I18N.watchDone.fallback).toBe('Dados do Fit e do celular atualizados.');
    expect(Object.values(ACT_I18N).some(({fallback}) => /relógio sincronizado/i.test(fallback))).toBe(false);
  });
});
