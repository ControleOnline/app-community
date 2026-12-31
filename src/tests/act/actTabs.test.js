jest.mock('@env', () => ({env: {}}), {virtual: true});

const {ACT_TABS, isActTabRoute} = require('../../components/act/actTabs');
const {filterServices} = require('../../components/act/serviceSearch');
const {mockServiceCategories, mockServices, mockPersonalInfo} = require('../../components/act/mockProfileData');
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

describe('On Act services search', () => {
  test('matches ignoring accents and case', () => {
    expect(filterServices(mockServices, 'NUTRICIONISTA').map(s => s.id)).toEqual([2]);
    expect(filterServices(mockServices, 'equilibrio').map(s => s.id)).toEqual([5]);
    expect(filterServices(mockServices, 'Clínica').map(s => s.id)).toEqual([3]);
  });

  test('narrows by category and returns everything without filters', () => {
    expect(filterServices(mockServices, '', 'exams').every(s => s.category === 'exams')).toBe(true);
    expect(filterServices(mockServices, '', null)).toHaveLength(mockServices.length);
    expect(filterServices(mockServices, 'inexistente')).toEqual([]);
  });

  test('mock data references only known categories', () => {
    const ids = new Set(mockServiceCategories.map(c => c.id));
    expect(mockServices.every(s => ids.has(s.category))).toBe(true);
    expect(mockPersonalInfo.medical.length).toBeGreaterThan(0);
  });
});
