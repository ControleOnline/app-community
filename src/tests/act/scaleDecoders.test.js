import {recognizeAdvert, createStabilizer} from '../../act/health/scales';
import {createChipseaParser, chipseaGatt, chipseaHello} from '../../act/health/scales/chipsea';
import {decodeBodyComposition, decodeWeightMeasurement, standardGatt} from '../../act/health/scales/standard';
import {uuid16, xorOf, fromHex} from '../../act/health/scales/bytes';

const hex = bytes => bytes.map(byte => byte.toString(16).padStart(2, '0')).join('');
const maker = (id, data, extra = {}) => ({address: 'E9:CA:E7:DF:23:15', manufacturer: [{id, hex: data}], ...extra});

describe('OKOK broadcast scales', () => {
  test('reads a real C0 frame', () => {
    const {reading, protocol} = recognizeAdvert(maker(0x0ac0, '07C71388000025E9CAE7DF2315'));
    expect(protocol.id).toBe('okok');
    expect(reading).toMatchObject({weightKg: 19.91, stable: true});
  });

  test('keeps the unsettled flag and ignores a C0 frame of another device', () => {
    expect(recognizeAdvert(maker(0x0ac0, '02BC1194000020E9CAE7DF2315')).reading).toMatchObject({weightKg: 70, impedance: 450, stable: false});
    expect(recognizeAdvert(maker(0x0ac0, '02BC1194000021AABBCCDDEEFF'))).toBeNull();
  });

  test('V20 needs a valid checksum', () => {
    const frame = [0, 0, 0, 0, 0, 0, 5, 0, 0x1c, 0x52, 0x13, 0x88, 0, 0, 0, 0, 0, 0, 0];
    frame[12] = xorOf(frame, 0, 12, 0x20);
    expect(recognizeAdvert(maker(0x20ca, hex(frame))).reading).toEqual({weightKg: 72.5, impedance: 500, stable: true});
    frame[12] ^= 1;
    expect(recognizeAdvert(maker(0x20ca, hex(frame)))).toBeNull();
  });

  test('V11 converts pounds', () => {
    const frame = Array(23).fill(0);
    [frame[3], frame[4], frame[9]] = [0x06, 0x40, 0x10]; // 160.0 lb
    frame[16] = xorOf(frame, 0, 16, 0xca ^ 0x11);
    expect(recognizeAdvert(maker(0x11ca, hex(frame))).reading).toEqual({weightKg: 72.57, stable: null});
  });

  test('ignores unrelated devices', () => {
    expect(recognizeAdvert(maker(0x004c, '021500'))).toBeNull();
  });
});

describe('Chipsea connected scales', () => {
  test('reads live and locked frames', () => {
    const parse = createChipseaParser();
    expect(parse('ca100e000402d0')).toEqual({weightKg: 7.2, stable: false});
    expect(parse('ca100e000002d0')).toEqual({weightKg: 72, stable: false});
    expect(parse('ca100e000102d0')).toEqual({weightKg: 72, stable: true});
  });

  test('joins split measurements and ignores stored history', () => {
    const payload = [0, 0, 0, 0, 0x05, 0, 0, 0, 0, 1, 0x1c, 0x52, 0, 200, 2, 0x26, 1, 0x90, 6, 0x40, 0, 80, 30];
    const piece = (kind, index, data) => hex([0xca, 0x11, data.length + 2, kind, (index << 4) | 2, ...data]);
    const parse = createChipseaParser();
    expect(parse(piece(18, 1, payload.slice(0, 13)))).toBeNull();
    expect(parse(piece(18, 2, payload.slice(13)))).toMatchObject({weightKg: 72.5, stable: true, bodyFatPercent: 20, basalKcal: 1600, boneKg: 3});
    expect(parse(piece(18, 2, payload.slice(13)))).toBeNull();
    parse(piece(19, 1, payload.slice(0, 13)));
    expect(parse(piece(19, 2, payload.slice(13)))).toBeNull();
  });

  test('drops the composition computed with a neutral profile', () => {
    const parse = chipseaGatt.createParser();
    const frame = 'ca1010000102d000c8022601900640005 01e'.replace(' ', '');
    expect(parse({characteristic: uuid16('fff1'), hex: frame})).toEqual({weightKg: 72, stable: true});
  });

  test('greets with the date and a valid checksum', () => {
    const bytes = fromHex(chipseaHello(new Date(2026, 11, 31, 8, 5, 9)));
    expect(bytes).toHaveLength(20);
    expect(bytes.slice(4, 10)).toEqual([26, 12, 31, 8, 5, 9]);
    expect(bytes[17]).toBe(xorOf(bytes, 1, 17));
  });
});

describe('Bluetooth standard services', () => {
  test('weight in kg and lb', () => {
    expect(decodeWeightMeasurement('00a438')).toEqual({weightKg: 72.5, stable: true});
    expect(decodeWeightMeasurement('01803e')).toEqual({weightKg: 72.57, stable: true});
    expect(decodeWeightMeasurement('00ffff')).toBeNull();
  });

  test('body composition skips absent fields', () => {
    // flags: timestamp, basal metabolism (kJ), impedance and weight
    const frame = hex([0x0a, 0x06, 0xc8, 0x00, 0xea, 7, 12, 31, 8, 0, 0, 0x26, 0x1a, 0x88, 0x13, 0xa4, 0x38]);
    expect(decodeBodyComposition(frame)).toEqual({stable: true, bodyFatPercent: 20, basalKcal: 1600, impedance: 500, weightKg: 72.5});
  });

  test('joins weight and composition messages', () => {
    const parse = standardGatt.createParser();
    expect(parse({characteristic: uuid16('2a9c'), hex: '0000c800'})).toBeNull();
    expect(parse({characteristic: uuid16('2a9d'), hex: '00a438'})).toEqual({weightKg: 72.5, bodyFatPercent: 20, stable: true});
  });
});

describe('Xiaomi broadcast scales', () => {
  const service = (short, data) => ({address: 'aa', serviceData: [{uuid: uuid16(short), hex: data}]});
  test('first generation: kg, lb and person off the scale', () => {
    expect(recognizeAdvert(service('181d', '22a438ea070c1f080000')).reading).toEqual({weightKg: 72.5, stable: true});
    expect(recognizeAdvert(service('181d', '23803eea070c1f080000')).reading).toEqual({weightKg: 72.57, stable: true});
    expect(recognizeAdvert(service('181d', 'a2a438ea070c1f080000')).reading.stable).toBe(false);
  });
  test('second generation with impedance', () => {
    expect(recognizeAdvert(service('181b', '0226ea070c1f080000f401a438')).reading).toEqual({weightKg: 72.5, impedance: 500, stable: true});
  });
});

describe('stable weight', () => {
  test('trusts the scale when it reports stability', () => {
    const accept = createStabilizer();
    expect(accept({weightKg: 70, stable: false}, 0)).toBeNull();
    expect(accept({weightKg: 70, stable: true}, 1)).toMatchObject({weightKg: 70});
  });
  test('waits for repeated equal values otherwise', () => {
    const accept = createStabilizer();
    expect(accept({weightKg: 70, stable: null}, 0)).toBeNull();
    expect(accept({weightKg: 71, stable: null}, 1000)).toBeNull();
    expect(accept({weightKg: 71, stable: null}, 1800)).toBeNull();
    expect(accept({weightKg: 71, stable: null}, 2600)).toMatchObject({weightKg: 71, stable: true});
  });
  test('refuses impossible weights', () => {
    expect(createStabilizer()({weightKg: 900, stable: true}, 0)).toBeNull();
    expect(createStabilizer()({weightKg: 0, stable: true}, 0)).toBeNull();
  });
});
