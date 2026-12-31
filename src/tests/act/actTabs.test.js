jest.mock('@env', () => ({env: {}}), {virtual: true});

const {ACT_TABS, isActTabRoute} = require('../../components/act/actTabs');
const {tAct} = require('../../components/act/i18n');

describe('On Act bottom tabs', () => {
  test('has the four fixed tabs in order', () => {
    expect(ACT_TABS.map(tab => tab.route)).toEqual([
      'HomePage',
      'ActServicesSearchPage',
      'ActPersonalMedicalPage',
      'ProfilePage',
    ]);
  });

  test('every tab has an icon and a pt-BR fallback label', () => {
    ACT_TABS.forEach(tab => {
      expect(tab.icon).toBeTruthy();
      expect(tAct(tab.label)).not.toBe('');
    });
  });

  test('bar shows only on tab routes', () => {
    expect(isActTabRoute('ProfilePage')).toBe(true);
    expect(isActTabRoute('SignInPage')).toBe(false);
    expect(isActTabRoute(undefined)).toBe(false);
  });
});
