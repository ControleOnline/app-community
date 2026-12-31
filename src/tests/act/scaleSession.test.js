import {createScaleSession} from '../../act/health/scaleSession';
import {uuid16} from '../../act/health/scales/bytes';

const MAC = 'E9:CA:E7:DF:23:15';
const okok = (weight, flags) => ({address: MAC, name: '', rssi: -50, manufacturer: [{id: 0x0ac0, hex: `${weight}00000000${flags}E9CAE7DF2315`}]});
const setup = () => {
  let handlers = {};
  const states = [];
  const radio = {
    startScan: jest.fn(async () => true), stopScan: jest.fn(async () => true), connect: jest.fn(async () => true),
    disconnect: jest.fn(async () => true), write: jest.fn(async () => true),
    listen: jest.fn(next => { handlers = next; return () => { handlers = {}; }; }),
  };
  const session = createScaleSession({radio, onChange: state => states.push(state)});
  return {radio, session, last: () => states[states.length - 1], emit: (event, body) => handlers[event]?.(body)};
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('broadcast scale: live value, then asks to confirm the settled one', async () => {
  const {session, emit, last, radio} = setup();
  await session.start();
  emit('ActScaleAdvert', okok('1b58', '24'));
  expect(last()).toMatchObject({phase: 'weighing', liveKg: 70});
  emit('ActScaleAdvert', okok('1c52', '25'));
  jest.advanceTimersByTime(3000);
  expect(last()).toMatchObject({phase: 'confirm', reading: {weightKg: 72.5}, scale: {address: MAC}});
  expect(radio.stopScan).toHaveBeenCalled();
});

test('weighing again ignores the previous value still being broadcast', async () => {
  const {session, emit, last} = setup();
  await session.start();
  emit('ActScaleAdvert', okok('1c52', '25'));
  jest.advanceTimersByTime(3000);
  await session.start();
  emit('ActScaleAdvert', okok('1c52', '25'));
  jest.advanceTimersByTime(3000);
  expect(last().phase).toBe('searching');
  emit('ActScaleAdvert', okok('1c66', '25'));
  jest.advanceTimersByTime(3000);
  expect(last()).toMatchObject({phase: 'confirm', reading: {weightKg: 72.7}});
});

test('connected scale: joins weight and body composition', async () => {
  const {session, emit, last, radio} = setup();
  await session.start();
  emit('ActScaleAdvert', {address: MAC, name: 'Scale', rssi: -50, services: [uuid16('181b')]});
  await Promise.resolve();
  await Promise.resolve();
  expect(radio.connect).toHaveBeenCalledWith(MAC, expect.arrayContaining([uuid16('181b')]));
  emit('ActScaleState', {state: 'ready'});
  emit('ActScaleData', {characteristic: uuid16('2a9d'), hex: '00a438'});
  emit('ActScaleData', {characteristic: uuid16('2a9c'), hex: '0000c800'});
  jest.advanceTimersByTime(3000);
  expect(last().reading).toEqual({weightKg: 72.5, bodyFatPercent: 20, stable: true});
});

test('searches again when the scale sleeps before weighing', async () => {
  const {session, emit, last, radio} = setup();
  await session.start();
  emit('ActScaleAdvert', {address: MAC, name: 'Chipsea-BLE', rssi: -50});
  emit('ActScaleState', {state: 'ready'});
  expect(radio.write).toHaveBeenCalledTimes(1);
  emit('ActScaleState', {state: 'disconnected'});
  expect(last().phase).toBe('searching');
  expect(radio.startScan).toHaveBeenCalledTimes(2);
});

test('explains Bluetooth off and offers help when nothing is recognized', async () => {
  const off = setup();
  off.radio.startScan.mockRejectedValueOnce(Object.assign(new Error('off'), {code: 'bluetooth_off'}));
  await off.session.start();
  expect(off.last().phase).toBe('bluetooth_off');

  const {session, emit, last} = setup();
  await session.start();
  emit('ActScaleAdvert', {address: 'AA', name: 'Fone', rssi: -40, manufacturer: [{id: 0x4c, hex: '02'}]});
  jest.advanceTimersByTime(20000);
  expect(last()).toMatchObject({phase: 'searching', slow: true});
  expect(session.evidence().adverts).toHaveLength(1);
});

test('the search ends by itself and when the person leaves, without touching the adapter', async () => {
  const {session, last, radio} = setup();
  await session.start();
  jest.advanceTimersByTime(120000);
  expect(last()).toMatchObject({phase: 'not_found', slow: true});
  const stops = radio.stopScan.mock.calls.length;
  await session.start();
  session.stop();
  expect(last().phase).toBe('idle');
  expect(radio.stopScan.mock.calls.length).toBeGreaterThan(stops);
  jest.advanceTimersByTime(300000);
  expect(last().phase).toBe('idle');
});
