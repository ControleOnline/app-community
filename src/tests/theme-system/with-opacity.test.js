jest.mock('@theme-original/ui-layout/branding', () => ({buildAssetUrl: value => value}), {virtual: true});

const normalizeValue = require('react-native-web/dist/cjs/exports/StyleSheet/compiler/normalizeValueWithProperty');
const {withOpacity} = require('../../styles/branding');

describe('withOpacity (app-community#2040)', () => {
  test('a translucent theme colour reaches the web style', () => {
    const value = withOpacity('var(--co-theme-primary)', 0.1);
    expect(value).toContain('color-mix(in srgb, var(--co-theme-primary) 10%, transparent)');
    expect(normalizeValue(value, 'backgroundColor')).toBe(value);
  });

  test('a fixed colour becomes rgba and a translucent one can be mixed again', () => {
    expect(withOpacity('#FF0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)');
    const twice = withOpacity(withOpacity('var(--co-theme-primary)', 0.5), 0.5);
    expect(normalizeValue(twice, 'color')).toBe(twice);
  });
});
