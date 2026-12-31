jest.mock('react-native', () => ({Platform: {OS: 'android'}}));
jest.mock('@env', () => ({env: {}}), {virtual: true});

const {ACT_FEATURES, isFeatureEnabled, isPremiumFeature} = require('../../components/act/entitlements');
const {HEALTH_ACTIONS, runHealthAction} = require('../../components/act/healthActions');
const {ACT_I18N, tAct} = require('../../components/act/i18n');
const {progressOf} = require('../../components/act/actFormat');
const {mockHealthData} = require('../../components/act/mockHealthData');
const {app_type_options, resolve_app_type_from_domain} = require('../../appType');

describe('On Act entitlements', () => {
  test('free features are enabled for everyone', () => {
    expect(isFeatureEnabled('weight')).toBe(true);
    expect(isFeatureEnabled('deviceSync')).toBe(true);
  });

  test('premium features need the entitlement', () => {
    expect(isPremiumFeature('bodyComposition')).toBe(true);
    expect(isFeatureEnabled('bodyComposition')).toBe(false);
    expect(isFeatureEnabled('bodyComposition', ['bodyComposition'])).toBe(true);
  });

  test('unknown features are never enabled', () => {
    expect(isFeatureEnabled('mystery', ['mystery'])).toBe(false);
    expect(Object.values(ACT_FEATURES).every(tier => ['free', 'premium'].includes(tier))).toBe(true);
  });
});

describe('On Act health actions', () => {
  test('phone runs the action on the device and web asks the phone remotely', async () => {
    await expect(runHealthAction(HEALTH_ACTIONS.scale, 'android')).resolves.toMatchObject({channel: 'device'});
    await expect(runHealthAction(HEALTH_ACTIONS.watch, 'web')).resolves.toMatchObject({channel: 'remote'});
  });

  test('rejects unknown actions', async () => {
    await expect(runHealthAction('reboot')).rejects.toThrow('Unknown health action');
  });
});

describe('On Act labels and data', () => {
  afterEach(() => {
    delete global.t;
  });

  test('falls back to pt-BR instead of showing raw keys', () => {
    global.t = {t: (store, type, key) => key};
    expect(tAct(ACT_I18N.readScale)).toBe('Ler balança');

    // Real Translate behavior for a key without translation: the humanized key.
    const formatMessage = key => key.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
    global.t = {t: (store, type, key) => formatMessage(key), formatMessage};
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
    expect(progressOf(mockHealthData.steps.value, mockHealthData.steps.goal)).toBeCloseTo(0.684);
  });
});

describe('ACT app type', () => {
  test('is offered in the app type selector and resolved from its domain', () => {
    expect(app_type_options).toContain('ACT');
    expect(resolve_app_type_from_domain('https://act.controleonline.com')).toBe('ACT');
  });
});
