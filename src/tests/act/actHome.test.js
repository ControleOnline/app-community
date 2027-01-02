jest.mock('react-native', () => ({Platform: {OS: 'android'}}));
jest.mock('@env', () => ({env: {}}), {virtual: true});

const {ACT_FEATURES, isFeatureEnabled, isPremiumFeature} = require('../../components/act/entitlements');
const {ACT_I18N, tAct} = require('../../components/act/i18n');
const {progressOf} = require('../../components/act/actFormat');
const {homeCards} = require('../../components/act/homeCards');
const {app_type_options, resolve_app_type_from_domain} = require('../../appType');

describe('On Act entitlements', () => {
  test('free features are enabled for everyone', () => {
    expect(isFeatureEnabled('weight')).toBe(true);
    expect(isFeatureEnabled('deviceSync')).toBe(true);
  });

  test('no card is locked', () => {
    expect(Object.keys(ACT_FEATURES).filter(isPremiumFeature)).toEqual([]);
    expect(Object.keys(ACT_FEATURES).every(feature => isFeatureEnabled(feature))).toBe(true);
  });

  test('unknown features are never enabled', () => {
    expect(isFeatureEnabled('mystery', ['mystery'])).toBe(false);
    expect(Object.values(ACT_FEATURES).every(tier => ['free', 'premium'].includes(tier))).toBe(true);
  });
});

describe('On Act home cards', () => {
  const card = (summary, id) => homeCards(summary).find(item => item.id === id);

  test('nothing is invented without data', () => {
    [null, {}, {today: {steps: null}, composition: null, sleep: null}].forEach(summary => {
      expect(homeCards(summary).every(item => item.empty && item.value === undefined)).toBe(true);
    });
  });

  test('shows real values with and without goals', () => {
    const summary = {today: {steps: 5000, activeCalories: 300, totalCalories: 1800}, goals: {steps: 10000}, sleep: {minutes: 400}, heartRate: {value: 71}};
    expect(card(summary, 'steps')).toMatchObject({value: '5.000', progress: 0.5});
    expect(card(summary, 'calories')).toMatchObject({value: '1.800', extra: '300 ativas'});
    expect(card(summary, 'calories').progress).toBeUndefined();
    expect(card(summary, 'sleep').value).toBe('6h 40min');
    expect(card(summary, 'heart')).toMatchObject({value: '71 bpm', label: ACT_I18N.heartRateNow});
  });

  test('zero steps today is a value, not missing data', () => {
    expect(card({today: {steps: 0}}, 'steps').value).toBe('0');
  });

  test('composition lists only what exists', () => {
    expect(card({composition: {body_fat: {value: 21.5}, bmi: {value: 24.1}}}, 'composition')).toMatchObject({value: '21,5% gordura', detail: 'IMC 24,1'});
  });
});

describe('On Act labels and data', () => {
  afterEach(() => {
    delete global.t;
  });

  test('falls back to pt-BR instead of showing raw keys', () => {
    global.t = {t: (store, type, key) => key};
    expect(tAct(ACT_I18N.readScale)).toBe('Ler balança');

    // Real values for a key without translation: humanized by the app or title-cased by the API.
    global.t = {t: () => 'Act Tab Home'};
    expect(tAct(ACT_I18N.tabHome)).toBe('Home');
    global.t = {t: () => 'Act read scale'};
    expect(tAct(ACT_I18N.readScale)).toBe('Ler balança');
  });

  test('uses the back-end translation when available', () => {
    global.t = {t: () => 'Read scale'};
    expect(tAct(ACT_I18N.readScale)).toBe('Read scale');
  });

  test('progress stays between 0 and 1', () => {
    expect(progressOf(15000, 10000)).toBe(1);
    expect(progressOf(-5, 10)).toBe(0);
    expect(progressOf(1, 0)).toBe(0);
  });
});

describe('ACT app type', () => {
  test('is offered in the app type selector and resolved from its domain', () => {
    expect(app_type_options).toContain('ACT');
    expect(resolve_app_type_from_domain('https://act.controleonline.com')).toBe('ACT');
  });
});
