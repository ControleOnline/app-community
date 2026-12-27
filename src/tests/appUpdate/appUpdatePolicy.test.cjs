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

test('below the minimum blocks, showing the available version', () => {
  const manifest = {version: '1.10.310', minVersion: '1.10.300'};
  assert.deepEqual(decideUpdateState({currentVersion: '1.10.294', manifest}), {
    state: 'blocked',
    availableVersion: '1.10.310',
  });
});

test('newer than the device but at or above the minimum shows the notice', () => {
  const manifest = {version: '1.10.310', minVersion: '1.10.294'};
  assert.deepEqual(decideUpdateState({currentVersion: '1.10.294', manifest}), {
    state: 'notice',
    availableVersion: '1.10.310',
  });
});

test('Play saying an update exists shows the notice even when the manifest lags', () => {
  const manifest = {version: '1.10.300', minVersion: null};
  assert.deepEqual(decideUpdateState({currentVersion: '1.10.310', manifest, storeUpdateAvailable: true}), {
    state: 'notice',
    availableVersion: null,
  });
});

test('up to date, or no manifest at all (offline/API down), shows nothing', () => {
  assert.equal(decideUpdateState({currentVersion: '1.10.310', manifest: {version: '1.10.310'}}).state, 'upToDate');
  assert.equal(decideUpdateState({currentVersion: '1.10.320', manifest: {version: '1.10.310'}}).state, 'upToDate');
  assert.equal(decideUpdateState({currentVersion: '1.10.294', manifest: null}).state, 'upToDate');
  assert.equal(decideUpdateState({currentVersion: 'unknown', manifest: {version: '1.10.310', minVersion: '1.10.300'}}).state, 'upToDate');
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
