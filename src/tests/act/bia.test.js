const {ageAt, estimateComposition, withComposition} = require('../../act/health/bia');

const at = Date.UTC(2026, 11, 31);
const MAN = {heightCm: 175, sex: 'male', birthDate: '1980-05-10'};

test('follows the published equations', () => {
  // index = 175² / 500 = 61.25; FFM = -10.68 + 0.65 * 61.25 + 0.26 * 80 + 0.02 * 500
  expect(estimateComposition({weightKg: 80, impedance: 500}, MAN, at)).toEqual({
    bmi: 26.1, leanKg: 59.93, bodyFatPercent: 25.1, waterKg: 43.16, basalKcal: 1665, muscleKg: 30.22,
  });
  expect(estimateComposition({weightKg: 60, impedance: 600}, {heightCm: 162, sex: 'female'}, at)).toEqual({
    bmi: 22.9, leanKg: 42.85, bodyFatPercent: 28.6, waterKg: 30.03, basalKcal: 1296,
  });
});

test('nothing is estimated without what the equations need', () => {
  expect(estimateComposition({weightKg: 80, impedance: 500}, null, at)).toEqual({});
  expect(estimateComposition({weightKg: 80}, MAN, at)).toEqual({bmi: 26.1});
  expect(estimateComposition({weightKg: 80, impedance: 5}, MAN, at)).toEqual({bmi: 26.1});
});

test('what the scale informed wins', () => {
  const reading = withComposition({weightKg: 80, impedance: 500, bodyFatPercent: 31, waterPercent: 50}, MAN, at);
  expect(reading.bodyFatPercent).toBe(31);
  expect(reading.waterKg).toBeUndefined();
});

test('age counts whole years', () => {
  expect(ageAt('1980-05-10', at)).toBe(46);
  expect(ageAt('1981-01-01', at)).toBe(45);
  expect(ageAt(null, at)).toBeNull();
});
