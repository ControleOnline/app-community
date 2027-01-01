const {withAndroidManifest, withAppBuildGradle, withDangerousMod} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

// Health Connect and Bluetooth scales, only for On Act (app-community#2442). app.config.js adds this
// plugin when the app type is ACT, so no other app gets its permissions, dependencies or code.
const TEMPLATE_DIR = path.join(__dirname, 'plugins', 'act-health', 'templates');
const TEMPLATES = [
  'ActHealthPackage.kt',
  'ActHealthModule.kt',
  'ActHealthConnect.kt',
  'ActHealthWriter.kt',
  'ActHealthSyncWorker.kt',
  'ActHealthRationaleActivity.kt',
  'ActScaleModule.kt',
  'ActWatchLink.kt',
  'ActWatchModule.kt',
];

const DEPENDENCIES = [
  'implementation("androidx.health.connect:connect-client:1.1.0")',
  'implementation("androidx.work:work-runtime:2.10.5")',
  'implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")',
];

const HEALTH_PERMISSIONS = [
  'READ_WEIGHT',
  'READ_BODY_FAT',
  'READ_STEPS',
  'READ_ACTIVE_CALORIES_BURNED',
  'READ_TOTAL_CALORIES_BURNED',
  'READ_SLEEP',
  'READ_HEART_RATE',
  'READ_RESTING_HEART_RATE',
  'READ_OXYGEN_SATURATION',
  'READ_HEALTH_DATA_IN_BACKGROUND',
  // Sharing the watch and the scale with Health Connect; only asked when the person turns it on.
  'WRITE_WEIGHT',
  'WRITE_BODY_FAT',
  'WRITE_STEPS',
  'WRITE_SLEEP',
  'WRITE_HEART_RATE',
  'WRITE_OXYGEN_SATURATION',
].map(name => `android.permission.health.${name}`);

const RATIONALE_ACTIVITY = '.acthealth.ActHealthRationaleActivity';
const RATIONALE =
  'O On Act lê peso, gordura corporal, passos, calorias, sono, batimentos e oxigenação do Health Connect ' +
  'para mostrar a sua saúde na tela inicial. Se você ligar o compartilhamento, grava lá as leituras do relógio ' +
  'e da balança. Os dados ficam na sua conta e só você os vê. ' +
  'Você pode tirar a permissão quando quiser, nas configurações do Health Connect.';
const PRIVACY_LABEL = 'Ver a política de privacidade';

const addPermission = (manifest, attributes) => {
  const list = (manifest['uses-permission'] = manifest['uses-permission'] || []);
  const existing = list.find(item => item?.$?.['android:name'] === attributes['android:name']);
  if (existing) Object.assign(existing.$, attributes);
  else list.push({$: attributes});
};

const applyManifest = manifest => {
  HEALTH_PERMISSIONS.forEach(name => addPermission(manifest, {'android:name': name}));
  // Printing (withThermalPrinter) already declares the other Bluetooth permissions; it only talks to
  // paired printers, so the search permission is the one missing to find a scale.
  addPermission(manifest, {
    'android:name': 'android.permission.BLUETOOTH_SCAN',
    'android:usesPermissionFlags': 'neverForLocation',
  });

  const features = (manifest['uses-feature'] = manifest['uses-feature'] || []);
  if (!features.some(item => item?.$?.['android:name'] === 'android.hardware.bluetooth_le')) {
    features.push({$: {'android:name': 'android.hardware.bluetooth_le', 'android:required': 'false'}});
  }

  manifest.queries = manifest.queries?.length ? manifest.queries : [{}];
  const queries = manifest.queries[0];
  queries.package = queries.package || [];
  if (!queries.package.some(item => item?.$?.['android:name'] === 'com.google.android.apps.healthdata')) {
    queries.package.push({$: {'android:name': 'com.google.android.apps.healthdata'}});
  }

  // Names of the apps that wrote the watch data; without this Android hides them.
  queries.intent = queries.intent || [];
  const launcher = 'android.intent.action.MAIN';
  if (!queries.intent.some(item => item?.action?.some(action => action?.$?.['android:name'] === launcher))) {
    queries.intent.push({
      action: [{$: {'android:name': launcher}}],
      category: [{$: {'android:name': 'android.intent.category.LAUNCHER'}}],
    });
  }

  const application = manifest.application[0];
  application.activity = application.activity || [];
  if (!application.activity.some(item => item?.$?.['android:name'] === RATIONALE_ACTIVITY)) {
    application.activity.push({
      $: {'android:name': RATIONALE_ACTIVITY, 'android:exported': 'true'},
      'intent-filter': [{action: [{$: {'android:name': 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE'}}]}],
    });
    // Android 14+ opens the same screen from the system permission settings.
    application['activity-alias'] = application['activity-alias'] || [];
    application['activity-alias'].push({
      $: {
        'android:name': '.acthealth.ViewPermissionUsageActivity',
        'android:exported': 'true',
        'android:targetActivity': RATIONALE_ACTIVITY,
        'android:permission': 'android.permission.START_VIEW_PERMISSION_USAGE',
      },
      'intent-filter': [
        {
          action: [{$: {'android:name': 'android.intent.action.VIEW_PERMISSION_USAGE'}}],
          category: [{$: {'android:name': 'android.intent.category.HEALTH_PERMISSIONS'}}],
        },
      ],
    });
  }
  return manifest;
};

const addDependencies = contents =>
  DEPENDENCIES.reduce((result, line) => {
    const artifact = line.match(/"([^":]+:[^":]+):/)[1];
    return result.includes(`${artifact}:`)
      ? result
      : result.replace(/^dependencies\s*\{\s*\n/m, match => `${match}    ${line}\n`);
  }, contents);

const patchMainApplication = (contents, packageName) => {
  const importLine = `import ${packageName}.acthealth.ActHealthPackage`;
  let result = contents;
  if (!result.includes(importLine)) {
    result = result.replace(/^package\s+[^\n]+\n/m, match => `${match}\n${importLine}\n`);
  }
  if (!result.includes('add(ActHealthPackage())')) {
    result = result.replace(
      /(PackageList\(this\)\.packages\.apply\s*\{\n)/,
      '$1              add(ActHealthPackage())\n',
    );
  }
  return result;
};

const renderTemplate = (name, packageName, privacyUrl) =>
  fs
    .readFileSync(path.join(TEMPLATE_DIR, `${name}.template`), 'utf8')
    .replace(/__PACKAGE__/g, packageName)
    .replace('__RATIONALE__', RATIONALE)
    .replace('__PRIVACY_LABEL__', PRIVACY_LABEL)
    .replace('__PRIVACY_URL__', /^https:\/\/[\w./-]+$/.test(privacyUrl || '') ? privacyUrl : '');

module.exports = function withActHealth(config, {privacyUrl} = {}) {
  const packageName = config?.android?.package;
  if (!packageName) return config;

  config = withAndroidManifest(config, current => {
    applyManifest(current.modResults.manifest);
    return current;
  });

  config = withAppBuildGradle(config, current => {
    current.modResults.contents = addDependencies(current.modResults.contents);
    return current;
  });

  return withDangerousMod(config, [
    'android',
    async current => {
      const packageRoot = path.join(
        current.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...packageName.split('.'),
      );
      const moduleRoot = path.join(packageRoot, 'acthealth');
      fs.mkdirSync(moduleRoot, {recursive: true});
      TEMPLATES.forEach(name => {
        fs.writeFileSync(path.join(moduleRoot, name), renderTemplate(name, packageName, privacyUrl));
      });
      const mainApplication = path.join(packageRoot, 'MainApplication.kt');
      fs.writeFileSync(
        mainApplication,
        patchMainApplication(fs.readFileSync(mainApplication, 'utf8'), packageName),
      );
      return current;
    },
  ]);
};

module.exports.__private__ = {TEMPLATES, addDependencies, applyManifest, patchMainApplication, renderTemplate};
