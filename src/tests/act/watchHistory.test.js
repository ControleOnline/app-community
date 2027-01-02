const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async key => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async key => { delete mockStore[key]; }),
}));
jest.mock('../../act/health/healthApi', () => ({
  currentPersonId: jest.fn(() => '7'), fetchGoals: jest.fn(async () => ({steps: 8000})), syncMetrics: jest.fn(), sendDeviceReport: jest.fn(), renameDevice: jest.fn(),
}));
jest.mock('../../act/health/native', () => ({
  watchRadio: {}, hasBluetooth: jest.fn(async () => true), healthConnect: {setHourlySync: jest.fn()},
}));

const {syncMetrics} = require('../../act/health/healthApi');
const {hasBluetooth, healthConnect} = require('../../act/health/native');
const history = require('../../act/health/watches/uteHistory');
const {stepsGoalFrame, isAnswerTo} = require('../../act/health/watches/ute');
const {settingsPlan, syncUte} = require('../../act/health/watches/uteSync');
const {createChannel} = require('../../act/health/watches/uteChannel');
const {createReport, reportText} = require('../../act/health/watches/report');
const {addWatch, listWatches} = require('../../act/health/watches/registry');
const {syncWatches, syncWatchesIfDue} = require('../../act/health/watches/syncWatches');
const {scheduleHourly} = require('../../act/health/hourlySync');
const {pendingFor} = require('../../act/health/outbox');
const {historyTexts, homeWatchText, settingTexts} = require('../../components/act/watchTexts');
const {uuid16} = require('../../act/health/scales/bytes');

const A = '02:00:00:AA:BB:01';
const B = '02:00:00:AA:BB:02';
const now = new Date(2026, 11, 31, 15, 20).getTime();
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const context = {address: A, now};
const byte = value => value.toString(16).padStart(2, '0');
const date = (month, day) => `07ea${byte(month)}${byte(day)}`;
const stepsFrame = (month, day, hour, steps) => `b2${date(month, day)}${byte(hour)}${steps.toString(16).padStart(4, '0')}${'00'.repeat(10)}`;
const heartFrame = (month, day, hour, values) => `f7${date(month, day)}${byte(hour)}${values.map(byte).join('')}`;
const oxygenFrame = (month, day, hour, values) => `34fa${date(month, day)}${byte(hour)}00${values.map(byte).join('')}`;
const night = [
  `3101${date(12, 31)}03`,
  `32${[[23, 10, 2, 50], [0, 0, 1, 90], [1, 30, 4, 30]].map(([h, m, stage, minutes]) => `${byte(h)}${byte(m)}${byte(stage)}01${minutes.toString(16).padStart(4, '0')}`).join('')}`,
  `32${[[2, 0, 3, 10], [2, 10, 2, 200]].map(([h, m, stage, minutes]) => `${byte(h)}${byte(m)}${byte(stage)}01${minutes.toString(16).padStart(4, '0')}`).join('')}`,
];
const HEART = [0xff, 0, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69];
const OXYGEN = [0xff, 0xff, 96, 0xff, 0xff, 97, 0xff, 0xff, 97, 0xff, 0xff, 96];

const WHOLE = {
  a1: ['a14142'], a2: ['a238'], a3: ['a3'], a00101: ['a00101'], f701: ['f701'], 3403: ['3403'], '3f04': ['3f04'],
  b2fa: [stepsFrame(7, 13, 9, 999), stepsFrame(12, 31, 14, 700), stepsFrame(12, 31, 15, 120), 'b2fd00'],
  f7fa: [heartFrame(12, 31, 8, HEART), 'f7fd00'], '34fa': [oxygenFrame(12, 31, 4, OXYGEN), '34fafd00'], 3101: [...night, '3102'],
};
const answerOf = (answers, hex) => answers[hex] ?? answers[hex.slice(0, 4)] ?? answers[hex.slice(0, 2)];
const SERVICES = [
  {uuid: uuid16('55ff'), characteristics: [{uuid: uuid16('33f1'), properties: 8}, {uuid: uuid16('33f2'), properties: 16}]},
  {uuid: uuid16('56ff'), characteristics: [{uuid: uuid16('34f1'), properties: 4}, {uuid: uuid16('34f2'), properties: 16}]},
];
const fakeRadio = answersByWatch => {
  const listeners = new Set();
  return {
    listen: handlers => { listeners.add(handlers); return () => listeners.delete(handlers); },
    connect: jest.fn(async address => { if (!answersByWatch[address]) throw Object.assign(new Error('timeout'), {code: 'timeout'}); return SERVICES; }),
    subscribe: jest.fn(async () => ''), read: jest.fn(async () => ''), requestMtu: jest.fn(async () => ''), disconnect: jest.fn(async () => true),
    write: jest.fn(async (address, _service, _characteristic, hex) => {
      await Promise.resolve();
      (answerOf(answersByWatch[address], hex) || []).forEach(frame =>
        listeners.forEach(({ActWatchData}) => ActWatchData({address, characteristic: uuid16(frame.startsWith('32') ? '34f2' : '33f2'), hex: frame})));
    }),
  };
};
const timing = {answerMs: 20, idleMs: 20, listenMs: 1, now: () => new Date(now)};
const sent = () => syncMetrics.mock.calls.flatMap(([{device, metrics}]) => metrics.map(metric => ({device: device.identifier, ...metric})));

beforeEach(() => {
  Object.keys(mockStore).forEach(key => delete mockStore[key]);
  syncMetrics.mockReset().mockResolvedValue({device: {id: 3}});
});

describe('frames', () => {
  test('steps of one hour', () => {
    expect(history.decodeSteps(stepsFrame(12, 31, 14, 700))).toEqual([{at: at(31, 14), value: 700, closing: false}]);
    expect(history.decodeSteps('b2fd00')).toBeNull();
  });
  test('heart rate every ten minutes, ending at the hour; not measured is skipped', () => {
    const readings = history.decodeHeartRate(heartFrame(12, 31, 8, HEART)).filter(({value}) => value !== null);
    expect(readings).toHaveLength(10);
    expect(readings[0]).toEqual({at: at(31, 6, 30), value: 60});
    expect(readings[9]).toEqual({at: at(31, 8), value: 69});
    expect(history.decodeHeartRate(heartFrame(12, 31, 0, HEART))[2].at).toBe(at(30, 22, 30));
  });
  test('oxygen', () => {
    expect(history.decodeOxygen(oxygenFrame(12, 31, 4, OXYGEN)).filter(({value}) => value !== null)).toEqual([
      {at: at(31, 2, 30), value: 96}, {at: at(31, 3), value: 97}, {at: at(31, 3, 30), value: 97}, {at: at(31, 4), value: 96},
    ]);
  });
  test('sleep crosses midnight and arrives in pieces', () => {
    const reader = history.createSleepReader();
    expect(night.every(reader.take)).toBe(true);
    const [session, ...rest] = reader.sessions();
    expect(rest).toEqual([]);
    expect([session.start, session.end]).toEqual([at(30, 23, 10), at(31, 5, 30)]);
    expect(history.sleepPhases(session)).toEqual({deep: 90, light: 250, rem: 30, awake: 10, asleep: 370});
  });
  test('a nap is another session and repeated pieces count once', () => {
    const reader = history.createSleepReader();
    [...night, night[2], `32${'0e00020100' + '1e'}`].forEach(reader.take);
    expect(reader.sessions().map(({start}) => start)).toEqual([at(30, 23, 10), at(31, 14)]);
  });
  test('the steps goal only within what the watch accepts', () => {
    expect(stepsGoalFrame(8000)).toBe('3f040100001f40');
    [undefined, 0, 999, 30001, 8000.5].forEach(goal => expect(stepsGoalFrame(goal)).toBeNull());
    expect(settingsPlan({}).map(({key}) => key)).toEqual(['units', 'heartRate', 'oxygen']);
    expect(isAnswerTo('f701', 'f7fd00')).toBe(false);
  });
});

describe('dates and identity', () => {
  test('a reading from before the clock was set, in the future or with an impossible date does not enter', () => {
    const readings = [
      ...history.decodeSteps(stepsFrame(7, 13, 9, 500)), // clock stuck in July
      ...history.decodeSteps(stepsFrame(12, 31, 17, 500)), // later than now
      ...history.decodeSteps(stepsFrame(2, 31, 10, 500)), // no such day
      ...history.decodeSteps(stepsFrame(12, 30, 10, 500)),
    ];
    expect(history.stepMetrics(readings, context).map(({value, measuredAt}) => [value, measuredAt.slice(0, 13)])).toEqual([[500, '2026-12-30T10']]);
  });
  test('an hour of steps has start, end and always the same id, different for each watch', () => {
    const read = (address, hour, steps) => history.stepMetrics(history.decodeSteps(stepsFrame(12, 31, hour, steps)), {address, now})[0];
    expect(read(A, 14, 700)).toMatchObject({externalId: 'ble:020000AABB01:steps:2026-12-31T14', value: 700});
    expect(read(A, 14, 700).endAt.slice(0, 16)).toBe('2026-12-31T15:00');
    expect(read(A, 15, 10).endAt.slice(0, 16)).toBe('2026-12-31T15:20');
    expect(read(A, 15, 90).externalId).toBe(read(A, 15, 10).externalId);
    expect(read(B, 14, 700).externalId).not.toBe(read(A, 14, 700).externalId);
  });
});

describe('the whole visit', () => {
  const visitWith = (answers, options) => {
    const radio = fakeRadio({[A]: answers});
    const channel = createChannel({radio, address: A, report: createReport(A), answerMs: 20, idleMs: 20});
    radio.listen({ActWatchData: ({characteristic, hex}) => channel.receive(characteristic, hex)});
    return syncUte({channel, address: A, now: () => new Date(now), keep: async () => {}, ...options}).then(result => ({radio, result}));
  };
  test('a command without answer does not stop the clock nor the readings', async () => {
    const {result} = await visitWith({...WHOLE, '3403': undefined, a1: undefined, '34fa': undefined}, {stepsGoal: 8000});
    expect(result.time).toBe('set');
    expect(result.settings).toMatchObject({units: {ok: true}, goal: {ok: true}, heartRate: {ok: true}, oxygen: {ok: false}});
    expect(result.history).toMatchObject({steps: {state: 'read', count: 2}, heartRate: {state: 'read', count: 10}, oxygen: {state: 'silent', count: 0}, sleep: {state: 'read', count: 1}});
  });
  test('a history cut in the middle is marked', async () => {
    const {result} = await visitWith({...WHOLE, f7fa: WHOLE.f7fa.slice(0, 1)});
    expect(result.history.heartRate).toMatchObject({state: 'partial', count: 10});
    expect(result.history.sleep.state).toBe('read');
  });
  test('what was already confirmed is not written again; a new goal is', async () => {
    const {result} = await visitWith(WHOLE, {stepsGoal: 8000});
    const {radio} = await visitWith(WHOLE, {stepsGoal: 9000, applied: result.settings});
    const frames = radio.write.mock.calls.map(([, , , hex]) => hex);
    expect(frames).toContain('3f040100002328');
    ['a00101', 'f701', '340301001e'].forEach(frame => expect(frames).not.toContain(frame));
  });
  test('each history is stored before the next is asked', async () => {
    const order = [];
    const radio = fakeRadio({[A]: WHOLE});
    const channel = createChannel({radio, address: A, report: createReport(A), answerMs: 20, idleMs: 20});
    radio.listen({ActWatchData: ({characteristic, hex}) => channel.receive(characteristic, hex)});
    const write = radio.write.getMockImplementation();
    radio.write.mockImplementation(async (...args) => { order.push(args[3]); return write(...args); });
    await syncUte({channel, address: A, now: () => new Date(now), keep: async ({metrics}) => { order.push(metrics[0].type); }});
    expect(order.slice(-8)).toEqual(['b2fa', 'steps', 'f7fa', 'heart_rate', '34fa', 'oxygen_saturation', '3101', 'sleep_duration']);
  });
});

describe('to the account', () => {
  test('two watches send their own readings and reading again does not duplicate', async () => {
    await addWatch('7', {address: A});
    await addWatch('7', {address: B});
    const radio = fakeRadio({[A]: WHOLE, [B]: WHOLE});
    const result = await syncWatches({radio, timing});
    expect(result).toMatchObject({registered: 2, found: 2, readings: 34});
    const first = sent();
    expect(first).toHaveLength(34);
    expect(new Set(first.map(({externalId}) => externalId)).size).toBe(34);
    expect(new Set(first.map(({device}) => device))).toEqual(new Set([A, B]));
    expect(first.some(({measuredAt}) => measuredAt.startsWith('2026-07'))).toBe(false);
    await syncWatches({radio, timing});
    expect(new Set(sent().map(({externalId}) => externalId)).size).toBe(34);
    expect(await pendingFor('7')).toEqual([]);
  });
  test('without connection the readings wait on the phone', async () => {
    await addWatch('7', {address: A});
    syncMetrics.mockRejectedValue(new Error('Network request failed'));
    expect(await syncWatches({radio: fakeRadio({[A]: WHOLE}), timing})).toMatchObject({found: 1, waiting: 17});
    expect(await pendingFor('7')).toHaveLength(17);
  });
  test('by itself: not twice within minutes, not without permission, not without watches', async () => {
    const radio = fakeRadio({[A]: WHOLE});
    expect(await syncWatchesIfDue({radio, timing})).toBeNull();
    await addWatch('7', {address: A});
    hasBluetooth.mockResolvedValueOnce(false);
    expect(await syncWatchesIfDue({radio, timing})).toBeNull();
    expect((await syncWatchesIfDue({radio, timing})).found).toBe(1);
    expect(await syncWatchesIfDue({radio, timing})).toBeNull();
    expect(radio.connect).toHaveBeenCalledTimes(1);
  });
  test('the hourly task runs while there is a watch, even with Health Connect off', async () => {
    await scheduleHourly();
    await addWatch('7', {address: A});
    await scheduleHourly();
    expect(healthConnect.setHourlySync.mock.calls.slice(-2)).toEqual([[false], [true]]);
  });
});

describe('texts of the card', () => {
  test('what was written, what was read and what the model does not offer', async () => {
    await addWatch('7', {address: A});
    await syncWatches({radio: fakeRadio({[A]: {...WHOLE, '3403': undefined, '34fa': undefined}}), timing});
    const [watch] = await listWatches('7');
    expect(settingTexts(watch)).toEqual([
      'Gravado no relógio: data e hora, formato 24 h e quilômetros, meta de passos (8.000), batimentos automáticos.',
      'O relógio não confirmou: oxigenação automática.',
    ]);
    const lines = historyTexts(watch).join('\n');
    expect(lines).toMatch(/Passos: 2 leituras/);
    expect(lines).toContain('Último sono: 6h 10min (profundo 1h 30min, leve 4h 10min, REM 0h 30min)');
    expect(lines).toContain('Não respondeu neste modelo: Oxigenação.');
    expect(lines).toContain('não entrega distância nem calorias');
    const text = reportText({name: 'X', report: watch.report, appVersion: '1'});
    expect(text).toContain('b2 2026-12-31 hora 14 … (18 bytes)');
    expect(text).not.toContain(stepsFrame(12, 31, 14, 700));
  });
  test('the home says read only when a watch answered', () => {
    expect(homeWatchText({phase: 'done', result: {registered: 2, found: 1}})).toBe('Relógios lidos: 1 de 2.');
    expect(homeWatchText({phase: 'done', result: {registered: 2, found: 0}})).toContain('Nenhum relógio respondeu');
    expect(homeWatchText({phase: 'idle', result: null})).toBe('');
  });
});

// The first real visit: a watch stuck in July, its histories full of readings with that date.
const JULY = {
  ...WHOLE,
  b2fa: [stepsFrame(7, 13, 9, 120), stepsFrame(7, 13, 10, 300), stepsFrame(7, 13, 11, 0), stepsFrame(7, 14, 8, 50), 'b2fd1e'],
  f7fa: [...Array.from({length: 14}, (_, index) => heartFrame(7, 13, index + 8, HEART)), 'f7fd2a'],
  '34fa': ['34fafd00'],
  3101: ['e511005b', `3101${date(7, 13)}00`, '3102'],
};
const visitOnce = async answers => {
  await syncWatches({radio: fakeRadio({[A]: answers}), timing});
  return (await listWatches('7'))[0];
};

describe('readings with the wrong date', () => {
  test('are counted with their dates, never stored, and the card says so', async () => {
    await addWatch('7', {address: A});
    const watch = await visitOnce(JULY);
    expect(sent()).toEqual([]);
    expect(watch.history.steps).toMatchObject({state: 'read', packets: 4, values: 3, empty: 1, wrongDate: 3, count: 0});
    expect(watch.history.heartRate).toMatchObject({packets: 14, values: 140, empty: 28, wrongDate: 140});
    const lines = historyTexts(watch);
    expect(lines).toContain('Passos: 3 registros com data errada (de 13/07/2026 até 14/07/2026) não foram gravados.');
    expect(lines).toContain('Batimentos: 140 registros com data errada (de 13/07/2026) não foram gravados.');
    expect(lines).toContain('Sem registros no relógio: Oxigenação.');
    expect(lines).toContain('Ainda sem medidas: Sono.');
  });
  test('the next visits keep reading: new ones enter even mixed with the old ones', async () => {
    await addWatch('7', {address: A});
    await visitOnce(JULY);
    const mixed = {...JULY, b2fa: [...JULY.b2fa.slice(0, 2), stepsFrame(12, 31, 14, 700), JULY.b2fa[3], 'b2fd00'], f7fa: [JULY.f7fa[0], heartFrame(12, 31, 14, HEART), JULY.f7fa[1], 'f7fd00']};
    const watch = await visitOnce(mixed);
    expect(sent().map(({type}) => type).sort()).toEqual([...Array(10).fill('heart_rate'), 'steps']);
    expect(sent().every(({measuredAt}) => measuredAt.startsWith('2026-12-31'))).toBe(true);
    expect(watch.history.steps).toMatchObject({count: 1, wrongDate: 3});
    syncMetrics.mockClear();
    await visitOnce({...mixed, b2fa: [stepsFrame(12, 31, 15, 90), 'b2fd00']});
    expect(sent().filter(({type}) => type === 'steps').map(({value}) => value)).toEqual([90]);
  });
});

test('the turn of the day and of the year keeps every reading on its date', () => {
  const later = new Date(2027, 0, 1, 1, 30).getTime();
  const turn = {address: A, now: later};
  const steps = [stepsFrame(12, 31, 23, 200), '07eb'].slice(0, 1).concat(`b207eb010100${'0064'}${'00'.repeat(10)}`);
  expect(history.stepMetrics(steps.flatMap(history.decodeSteps), turn).map(({value, measuredAt, endAt}) => [value, measuredAt.slice(0, 13), endAt.slice(0, 13)]))
    .toEqual([[200, '2026-12-31T23', '2027-01-01T00'], [100, '2027-01-01T00', '2027-01-01T01']]);
  // Hour 24 closes the day it names.
  const [closing] = history.stepMetrics(history.decodeSteps(stepsFrame(12, 31, 24, 80)), turn);
  expect([closing.measuredAt.slice(0, 13), closing.endAt.slice(0, 13), closing.externalId]).toEqual(['2026-12-31T23', '2027-01-01T00', 'ble:020000AABB01:steps:2026-12-31T24']);
  const heart = history.pointMetrics('heart_rate', history.decodeHeartRate(heartFrame(12, 31, 24, HEART)), turn);
  expect([heart[0].measuredAt.slice(0, 16), heart[9].measuredAt.slice(0, 16)]).toEqual(['2026-12-31T22:30', '2027-01-01T00:00']);
  const midnight = history.pointMetrics('heart_rate', history.decodeHeartRate(`f707eb010100${HEART.map(byte).join('')}`), turn);
  expect(midnight.map(({externalId}) => externalId)).toEqual(heart.map(({externalId}) => externalId));
  const reader = history.createSleepReader();
  [`310107eb010102`, `32${'17000201003c'}${'00000101003c'}`].forEach(reader.take);
  expect(reader.sessions().map(({start, end}) => [start, end])).toEqual([[new Date(2026, 11, 31, 23).getTime(), new Date(2027, 0, 1, 1).getTime()]]);
});

describe('diagnosis', () => {
  test('always has the end and the first and last frame of each history, its dates and its counts, never a value', async () => {
    await addWatch('7', {address: A});
    const long = {...JULY, f7fa: [...Array.from({length: 300}, (_, index) => heartFrame(7, 13, index % 24, HEART)), heartFrame(7, 14, 5, HEART), 'f7fd2a']};
    const {report} = await visitOnce(long);
    const text = reportText({name: 'X', report, appVersion: '1'});
    expect(text).toContain('in 33f2 f7fd2a');
    expect(text).toContain('in 33f2 b2fd1e');
    expect(text).toContain('in 33f2 f7 2026-07-13 hora 00 … (18 bytes)');
    expect(text).toContain('in 33f2 f7 2026-07-14 hora 05 … (18 bytes)');
    expect(text).toContain('heartRate: read, pacotes 301, gravados 0, vazios 602, data errada 3010 (2026-07-12 a 2026-07-14)');
    expect(text).toMatch(/quadros: 3\d\d/);
    expect(text).toContain('e5 … (4 bytes)');
    expect(text).not.toMatch(/e511|3c3d3e/);
    expect(text.split('\n').length).toBeLessThan(75);
    expect(JSON.stringify(report).length).toBeLessThan(61 * 1024);
  });
});

test('a visit saved by the previous version does not claim that the watch had no records', () => {
  const old = {state: 'read', count: 0};
  expect(historyTexts({history: {steps: old, sleep: old}})).toEqual([]);
  const report = {result: {state: 'connected', recognized: true, history: {steps: old}}, services: [], notes: [], frames: [{direction: 'in', characteristic: '33f2', hex: 'a238'}]};
  expect(reportText({name: 'X', report, appVersion: '1'})).not.toMatch(/undefined/);
});

describe('sleep that is stored', () => {
  const {sleepMetrics} = require('../../act/health/watches/uteSleep');
  // Each stage: hour, minute, stage (1 deep, 2 light, 3 awake, 4 REM) and minutes.
  const delivery = (day, ...stages) => [
    `3101${day}${byte(stages.length)}`,
    `32${stages.map(([hour, minute, stage, minutes]) => `${byte(hour)}${byte(minute)}${byte(stage)}01${minutes.toString(16).padStart(4, '0')}`).join('')}`,
  ];
  const DAY = '07eb0101';
  const read = (frames, when, nights) => {
    const reader = history.createSleepReader();
    frames.forEach(reader.take);
    return sleepMetrics(reader.sessions(), {address: A, now: when.getTime(), nights});
  };
  const ids = ({kept}) => kept.map(({metric}) => [metric.externalId.split(':sleep:')[1], metric.value]);
  const morning = new Date(2027, 0, 1, 8);
  const evening = new Date(2027, 0, 1, 20);
  const NIGHT = [[1, 0, 2, 200], [4, 20, 1, 100]];
  const NAP = [14, 0, 2, 45];

  test('three minutes still with the phone are not a night', () => {
    const result = read(delivery(DAY, [0, 23, 2, 3]), new Date(2027, 0, 1, 1));
    expect(result.kept).toEqual([]);
    expect(result.short).toEqual([3]);
  });
  test('the limit counts after joining the pieces and only the time asleep', () => {
    expect(ids(read(delivery(DAY, [1, 0, 2, 15], [1, 30, 2, 15]), morning))).toEqual([['2027-01-01:1', 30]]);
    expect(read(delivery(DAY, [1, 0, 2, 29], [1, 29, 3, 60]), morning).kept).toEqual([]);
  });
  test('the first real sleep takes number 1, the one of the false record', () => {
    expect(ids(read(delivery(DAY, [0, 23, 2, 3], [2, 0, 2, 240]), morning))).toEqual([['2027-01-01:1', 240]]);
  });
  test('a night read before midnight and again in the morning is the same one', () => {
    const before = read(delivery(DAY, [22, 50, 2, 60]), new Date(2026, 11, 31, 23, 55));
    const after = read(delivery(DAY, [22, 50, 2, 60], [23, 50, 1, 400]), morning, before.nights);
    expect([ids(before), ids(after)]).toEqual([[['2027-01-01:1', 60]], [['2027-01-01:1', 460]]]);
  });
  test('a nap never takes the place of the night, delivered together, later or alone', () => {
    const first = read(delivery(DAY, ...NIGHT), morning);
    expect(ids(first)).toEqual([['2027-01-01:1', 300]]);
    expect(ids(read(delivery(DAY, ...NIGHT, NAP), evening, first.nights))).toEqual([['2027-01-01:1', 300], ['2027-01-01:1400', 45]]);
    const alone = ['3101' + DAY + '02', `32${'09000300' + '0001'}${'0e000201002d'}`];
    expect(ids(read(alone, evening, first.nights))).toEqual([['2027-01-01:1400', 45]]);
    expect(ids(read(alone, evening))).toEqual([['2027-01-01:1400', 45]]);
  });
  test('the second half of a broken night keeps its own id when the first is no longer delivered', () => {
    const whole = read(delivery(DAY, [1, 0, 2, 100], [5, 0, 2, 90]), morning);
    expect(ids(whole)).toEqual([['2027-01-01:1', 100], ['2027-01-01:0500', 90]]);
    expect(ids(read(delivery(DAY, [5, 0, 2, 90]), evening, whole.nights))).toEqual([['2027-01-01:0500', 90]]);
  });
  test('the card shows the short one and the nights are remembered', async () => {
    await addWatch('7', {address: A});
    const short = await visitOnce({...WHOLE, 3101: [`3101${date(12, 31)}01`, `32${'0017020100' + '03'}`, '3102']});
    expect(sent().some(({type}) => type === 'sleep_duration')).toBe(false);
    expect(historyTexts(short)).toContain('Sono: 3 min. Não gravado: muito curto.');
    expect(historyTexts(short).join()).not.toContain('Ainda sem medidas');
    const watch = await visitOnce(WHOLE);
    expect(Object.keys(watch.nights)).toEqual(['2026-12-31']);
    expect(sent().find(({type}) => type === 'sleep_duration')).toMatchObject({value: 370, externalId: 'ble:020000AABB01:sleep:2026-12-31:1'});
  });
});
