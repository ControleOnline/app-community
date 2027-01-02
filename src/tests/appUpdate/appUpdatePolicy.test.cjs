// Rules of the update notice / minimum-version block (app-community#2258, item 4).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../../appUpdate/appUpdatePolicy');

const {
  CHECK_INTERVAL_MS,
  DEFAULT_MANIFEST_URL,
  SNOOZE_MS,
  compareVersions,
  decideUpdateState,
  isCheckDue,
  isSnoozed,
  justUpdated,
  parseManifest,
  resolveManifestUrl,
  storeUrls,
} = policy;

test('compareVersions orders dotted versions numerically', () => {
  assert.equal(compareVersions('1.10.294', '1.10.310'), -1);
  assert.equal(compareVersions('1.10.310', '1.10.310'), 0);
  assert.equal(compareVersions('1.10.310', '1.9.999'), 1);
  assert.equal(compareVersions('1.10', '1.10.0'), 0);
  assert.equal(compareVersions('v1.2.3', '1.2.3'), 0);
});

test('compareVersions never guesses on malformed input', () => {
  assert.equal(compareVersions('', '1.0.0'), null);
  assert.equal(compareVersions('1.0.0-rc.1', '1.0.0'), null);
  assert.equal(compareVersions(undefined, '1.0.0'), null);
});

test('parseManifest keeps only valid version and min_version', () => {
  assert.deepEqual(parseManifest({version: '1.10.310', min_version: '1.10.300', status: 'ok'}), {
    version: '1.10.310',
    minVersion: '1.10.300',
  });
  assert.deepEqual(parseManifest({version: '1.10.310'}), {version: '1.10.310', minVersion: null});
  assert.equal(parseManifest({version: 'abc', min_version: null}), null);
  assert.equal(parseManifest('<html>'), null);
  assert.equal(parseManifest(null), null);
});

const web = (currentVersion, manifest) => decideUpdateState({platform: 'web', currentVersion, manifest});
const android = (currentVersion, manifest, store) =>
  decideUpdateState({platform: 'android', currentVersion, manifest, store});
const PLAY_UPDATE = {available: true, flexibleAllowed: true, immediateAllowed: true, priority: 0};

test('web: below the minimum blocks, showing the available version', () => {
  assert.deepEqual(web('1.10.294', {version: '1.10.310', minVersion: '1.10.300'}), {
    state: 'blocked',
    availableVersion: '1.10.310',
    immediate: false,
  });
});

test('web: newer health.json version at or above the minimum shows the notice', () => {
  assert.deepEqual(web('1.10.294', {version: '1.10.310', minVersion: '1.10.294'}), {
    state: 'notice',
    availableVersion: '1.10.310',
    immediate: false,
  });
});

test('web: up to date, or no manifest at all (offline/API down), shows nothing', () => {
  assert.equal(web('1.10.310', {version: '1.10.310'}).state, 'upToDate');
  assert.equal(web('1.10.320', {version: '1.10.310'}).state, 'upToDate');
  assert.equal(web('1.10.294', null).state, 'upToDate');
  assert.equal(web('unknown', {version: '1.10.310', minVersion: '1.10.300'}).state, 'upToDate');
});

// Jagunços tablet, 2026-12-30: 1.10.344 installed, health.json at 1.10.346, Play offering nothing.
test('android: newer health.json without a Play update shows nothing', () => {
  const manifest = {version: '1.10.346', minVersion: null};
  assert.deepEqual(android('1.10.344', manifest, {available: false}), {
    state: 'upToDate',
    availableVersion: null,
    immediate: false,
  });
  assert.equal(android('1.10.344', manifest, null).state, 'upToDate');
  assert.equal(android('1.10.344', manifest, undefined).state, 'upToDate');
});

test('android: Play UPDATE_AVAILABLE shows the flexible notice, never a health.json version', () => {
  assert.deepEqual(android('1.10.344', {version: '1.10.346'}, PLAY_UPDATE), {
    state: 'notice',
    availableVersion: null,
    immediate: false,
  });
  assert.equal(android('1.10.344', null, PLAY_UPDATE).state, 'notice');
  assert.equal(android('1.10.350', {version: '1.10.346'}, PLAY_UPDATE).state, 'notice');
});

test('android: high Play priority asks for the immediate flow when Play allows it', () => {
  assert.equal(android('1.10.344', null, {...PLAY_UPDATE, priority: 4}).immediate, true);
  assert.equal(android('1.10.344', null, {...PLAY_UPDATE, priority: 5}).immediate, true);
  assert.equal(android('1.10.344', null, {...PLAY_UPDATE, priority: 3}).immediate, false);
  assert.equal(android('1.10.344', null, {...PLAY_UPDATE, priority: 5, immediateAllowed: false}).immediate, false);
});

test('android: min_version blocks only when Play also has the update', () => {
  const manifest = {version: '1.10.346', minVersion: '1.10.346'};
  assert.deepEqual(android('1.10.344', manifest, PLAY_UPDATE), {
    state: 'blocked',
    availableVersion: null,
    immediate: true,
  });
  assert.equal(android('1.10.344', manifest, {available: false}).state, 'upToDate');
  assert.equal(android('1.10.344', manifest, null).state, 'upToDate');
});

test('"Depois" hides for 24 h, but never across opens on display/PCP devices', () => {
  const now = 1_000_000_000;
  assert.equal(isSnoozed({snoozedAt: now - 1000, appType: 'MANAGER', now}), true);
  assert.equal(isSnoozed({snoozedAt: now - SNOOZE_MS - 1, appType: 'MANAGER', now}), false);
  assert.equal(isSnoozed({snoozedAt: now - 1000, appType: 'PPC', now}), false);
  assert.equal(isSnoozed({snoozedAt: null, appType: 'PPC', now, sessionSnoozed: true}), true);
  assert.equal(isSnoozed({snoozedAt: 'garbage', appType: 'POS', now}), false);
});

test('checks run on open and every 30 min', () => {
  const now = 10 * CHECK_INTERVAL_MS;
  assert.equal(isCheckDue({lastCheckAt: 0, now}), true);
  assert.equal(isCheckDue({lastCheckAt: now - 1000, now}), false);
  assert.equal(isCheckDue({lastCheckAt: now - CHECK_INTERVAL_MS, now}), true);
  assert.equal(isCheckDue({lastCheckAt: now - 1000, now, force: true}), true);
});

test('"App atualizado" only after a real version increase', () => {
  assert.equal(justUpdated({previousVersion: '1.10.294', currentVersion: '1.10.310'}), true);
  assert.equal(justUpdated({previousVersion: '1.10.310', currentVersion: '1.10.310'}), false);
  assert.equal(justUpdated({previousVersion: null, currentVersion: '1.10.310'}), false);
});

test('manifest URL: same origin on web, production front on native, env override', () => {
  assert.equal(
    resolveManifestUrl({platform: 'web', origin: 'https://manager.jaguncos.com.br/'}),
    'https://manager.jaguncos.com.br/health.json',
  );
  assert.equal(resolveManifestUrl({platform: 'android'}), DEFAULT_MANIFEST_URL);
  assert.equal(
    resolveManifestUrl({platform: 'android', env: {VERSION_MANIFEST_URL: 'https://x.test/health.json'}}),
    'https://x.test/health.json',
  );
});

test('store page of each variant package', () => {
  assert.deepEqual(storeUrls('br.com.jaguncos.ppc'), {
    market: 'market://details?id=br.com.jaguncos.ppc',
    web: 'https://play.google.com/store/apps/details?id=br.com.jaguncos.ppc',
  });
});
