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
  watchRadio: {}, hasBluetooth: jest.fn(async () => true), healthConnect: {status: jest.fn(), requestWritePermissions: jest.fn(), write: jest.fn(async () => 1), setHourlySync: jest.fn()},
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
const {setSharing, share, toShared} = require('../../act/health/healthShare');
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
  healthConnect.write.mockReset().mockResolvedValue(1);
  healthConnect.status.mockResolvedValue({writeGranted: false});
});

describe('frames', () => {
  test('steps of one hour', () => {
    expect(history.decodeSteps(stepsFrame(12, 31, 14, 700))).toEqual([{at: at(31, 14), value: 700}]);
    expect(history.decodeSteps('b2fd00')).toBeNull();
  });
  test('heart rate every ten minutes, ending at the hour; not measured is skipped', () => {
    const readings = history.decodeHeartRate(heartFrame(12, 31, 8, HEART));
    expect(readings).toHaveLength(10);
    expect(readings[0]).toEqual({at: at(31, 6, 30), value: 60});
    expect(readings[9]).toEqual({at: at(31, 8), value: 69});
    expect(history.decodeHeartRate(heartFrame(12, 31, 0, HEART))[0].at).toBe(at(30, 22, 30));
  });
  test('oxygen', () => {
    expect(history.decodeOxygen(oxygenFrame(12, 31, 4, OXYGEN))).toEqual([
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

describe('Health Connect copy', () => {
  const metric = {type: 'steps', value: 700, measuredAt: '2026-12-31T14:00:00-03:00', endAt: '2026-12-31T15:00:00-03:00', externalId: 'ble:X:steps:1'};
  test('only when turned on, with a stable id', async () => {
    await share('7', toShared([metric], {device: 'watch'}));
    expect(healthConnect.write).not.toHaveBeenCalled();
    healthConnect.requestWritePermissions.mockResolvedValueOnce({writeGranted: false});
    expect(await setSharing('7', true)).toBe(false);
    healthConnect.requestWritePermissions.mockResolvedValueOnce({writeGranted: true});
    expect(await setSharing('7', true)).toBe(true);
    await share('7', toShared([metric], {device: 'watch', now: 5}));
    expect(healthConnect.write).toHaveBeenCalledWith([expect.objectContaining({id: 'ble:X:steps:1:steps', version: 5, type: 'steps', value: 700})]);
  });
  test('a refused copy waits and never duplicates', async () => {
    healthConnect.requestWritePermissions.mockResolvedValueOnce({writeGranted: true});
    await setSharing('7', true);
    healthConnect.write.mockRejectedValueOnce(new Error('busy'));
    await share('7', toShared([metric], {device: 'watch'}));
    await share('7', toShared([{...metric, value: 720}], {device: 'watch'}));
    expect(healthConnect.write.mock.calls[1][0].map(({value}) => value)).toEqual([720]);
  });
  test('weight and fat of one weighing have different ids; estimates of the API do not go', () => {
    const shared = toShared(['weight', 'body_fat', 'impedance', 'bmi'].map(type => ({...metric, type})), {device: 'scale'});
    expect(shared.map(({id}) => id)).toEqual(['ble:X:steps:1:weight', 'ble:X:steps:1:body_fat']);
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
    expect(text).toContain('b2… (18 bytes)');
    expect(text).not.toContain(stepsFrame(12, 31, 14, 700));
  });
  test('the home says read only when a watch answered', () => {
    expect(homeWatchText({phase: 'done', result: {registered: 2, found: 1}})).toBe('Relógios lidos: 1 de 2.');
    expect(homeWatchText({phase: 'done', result: {registered: 2, found: 0}})).toContain('Nenhum relógio respondeu');
    expect(homeWatchText({phase: 'idle', result: null})).toBe('');
  });
});
