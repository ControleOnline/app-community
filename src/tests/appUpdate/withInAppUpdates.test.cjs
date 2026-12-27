// Play In-App Updates native module wiring (app-community#2258, item 4).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '../../..');
const {ensurePlayDependency, patchMainApplication, PLAY_APP_UPDATE_DEPENDENCY} =
  require(path.join(root, 'withInAppUpdates.js')).__private__;
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const GRADLE = `android {\n}\n\ndependencies {\n    implementation("com.facebook.react:react-android")\n}\n`;

test('adds the Play app-update library once', () => {
  const once = ensurePlayDependency(GRADLE);
  assert.ok(once.includes(`dependencies {\n    ${PLAY_APP_UPDATE_DEPENDENCY}\n`));
  assert.equal(ensurePlayDependency(once), once);
});

test('registers AppUpdatePackage in MainApplication once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appupdate-'));
  const file = path.join(dir, 'MainApplication.kt');
  fs.writeFileSync(
    file,
    'package com.controleonline.ppc\n\nclass MainApplication {\n  val packages = PackageList(this).packages.apply {\n  }\n}\n',
  );
  patchMainApplication(file, 'com.controleonline.ppc');
  patchMainApplication(file, 'com.controleonline.ppc');
  const contents = fs.readFileSync(file, 'utf8');
  assert.equal(contents.match(/import com\.controleonline\.ppc\.appupdate\.AppUpdatePackage/g).length, 1);
  assert.equal(contents.match(/add\(AppUpdatePackage\(\)\)/g).length, 1);
});

test('plugin is in app.json and removed from the web export', () => {
  assert.ok(JSON.parse(read('app.json')).expo.plugins.includes('./withInAppUpdates'));
  assert.ok(read('app.config.js').includes("'./withInAppUpdates'"));
});

test('module exposes the calls used by src/appUpdate/appUpdateNative.js', () => {
  const kotlin = read('plugins/in-app-updates/templates/AppUpdateModule.kt.template');
  const bridge = read('src/appUpdate/appUpdateNative.js');
  for (const method of ['getAppInfo', 'getInstallSource', 'checkUpdate', 'startUpdate', 'completeUpdate']) {
    assert.ok(kotlin.includes(`fun ${method}(`), `Kotlin ${method}`);
    assert.ok(bridge.includes(`.${method}`), `JS ${method}`);
  }
  assert.ok(kotlin.includes('override fun getName(): String = "AppUpdate"'));
  assert.ok(bridge.includes("'AppUpdateStatus'") && kotlin.includes('"AppUpdateStatus"'));
});

test('the gate brings its own SafeAreaProvider (it renders above the layout provider)', () => {
  // Regression: SafeAreaView outside a provider threw on web and the block screen never showed.
  const gate = read('src/appUpdate/AppUpdateGate.js');
  assert.match(gate, /import \{[^}]*SafeAreaProvider[^}]*\} from 'react-native-safe-area-context'/);
  const providers = gate.match(/<SafeAreaProvider style=\{styles\.root\}>/g) || [];
  assert.equal(providers.length, 2, 'both the block and the normal render need the provider');
});
