const withActHealth = require('../../../withActHealth');
const {addDependencies, applyManifest, patchMainApplication, renderTemplate, TEMPLATES} = withActHealth.__private__;

const loadConfig = (appType, platform = 'android') => {
  const saved = {...process.env};
  Object.assign(process.env, {APP_TYPE: appType, EXPO_PUBLIC_APP_TYPE: appType, EXPO_PLATFORM: platform});
  let config;
  jest.isolateModules(() => {
    const factory = require('../../../app.config.js');
    const source = require('../../../app.json');
    config = typeof factory === 'function' ? factory({config: JSON.parse(JSON.stringify(source.expo))}) : factory;
  });
  process.env = saved;
  return JSON.stringify(config);
};

test('only On Act gets the health module', () => {
  expect(loadConfig('ACT')).toContain('withActHealth');
  expect(loadConfig('ACT')).toContain('"minSdkVersion":26');
  ['MANAGER', 'CRM', 'POS', 'SHOP', 'DELIVERY'].forEach(type => {
    expect(loadConfig(type)).not.toContain('withActHealth');
    expect(loadConfig(type)).not.toContain('"minSdkVersion":26');
  });
});

test('manifest changes are complete and repeatable', () => {
  const manifest = {application: [{}]};
  applyManifest(manifest);
  const once = JSON.stringify(manifest);
  expect(JSON.stringify(applyManifest(manifest))).toBe(once);
  expect(once.match(/android\.permission\.health\./g)).toHaveLength(10);
  expect(once).toContain('ACTION_SHOW_PERMISSIONS_RATIONALE');
  expect(once).toContain('neverForLocation');
});

test('gradle and MainApplication patches are repeatable', () => {
  const gradle = addDependencies('android {}\ndependencies {\n    implementation("x:y:1")\n}\n');
  expect(gradle).toContain('connect-client:1.1.0');
  expect(addDependencies(gradle)).toBe(gradle);
  const source = 'package com.x\n\nclass A {\n  PackageList(this).packages.apply {\n  }\n}\n';
  const patched = patchMainApplication(source, 'com.x');
  expect(patched).toContain('add(ActHealthPackage())');
  expect(patchMainApplication(patched, 'com.x')).toBe(patched);
});

test('templates render without leftovers', () => {
  TEMPLATES.forEach(name => expect(renderTemplate(name, 'com.x', 'https://example.com/privacy')).not.toMatch(/__[A-Z_]+__/));
});
