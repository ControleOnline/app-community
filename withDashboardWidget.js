/*
 * Android home-screen widget of the dashboard (app-community#2253).
 * Copies the Kotlin sources (RemoteViews, no extra Gradle dependency) and resources, registers the
 * 2x1 and 4x2 providers, the configure/launch trampoline and the React Native package.
 * Applied only to the Gestor (MANAGER/ADMIN) builds by app.config.js; needs a dev build (not Expo Go).
 */
const {withAndroidManifest, withDangerousMod} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PLUGIN_DIR = path.join(__dirname, 'plugins', 'dashboard-widget');
const TEMPLATES = [
  'WidgetSecureStore', 'DashboardWidgetStore', 'DashboardWidgetFetcher', 'DashboardWidgetUpdater',
  'DashboardWidgetTexts', 'DashboardWidgetChart', 'DashboardWidgetRenderer', 'DashboardWidgetProvider', 'DashboardWidgetLaunchActivity',
  'DashboardWidgetModule', 'DashboardWidgetPackage',
];
const BOOT_PERMISSION = 'android.permission.RECEIVE_BOOT_COMPLETED';

const writeIfChanged = (filePath, contents) => {
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  if (!fs.existsSync(filePath) || fs.readFileSync(filePath, 'utf8') !== contents) fs.writeFileSync(filePath, contents);
};

const fill = (text, packageName) => text.replace(/__PACKAGE__/g, packageName);

const copyResources = (resRoot, packageName) => {
  const source = path.join(PLUGIN_DIR, 'res');
  for (const folder of fs.readdirSync(source)) {
    for (const file of fs.readdirSync(path.join(source, folder))) {
      writeIfChanged(path.join(resRoot, folder, file), fill(fs.readFileSync(path.join(source, folder, file), 'utf8'), packageName));
    }
  }
};

const patchMainApplication = (filePath, packageName) => {
  if (!fs.existsSync(filePath)) return;
  let contents = fs.readFileSync(filePath, 'utf8');
  const importLine = `import ${packageName}.dashboardwidget.DashboardWidgetPackage`;
  if (!contents.includes(importLine)) contents = contents.replace(/^package\s+[^\n]+\n/m, match => `${match}\n${importLine}\n`);
  if (!contents.includes('add(DashboardWidgetPackage())')) {
    contents = contents.replace(/(PackageList\(this\)\.packages\.apply\s*\{\n)/, '$1              add(DashboardWidgetPackage())\n');
  }
  fs.writeFileSync(filePath, contents);
};

const upsert = (list, name, build) => {
  const index = list.findIndex(item => item?.$?.['android:name'] === name);
  const next = build();
  if (index >= 0) list[index] = next;
  else list.push(next);
};

const receiver = (name, label, info) => ({
  $: {'android:name': name, 'android:exported': 'false', 'android:label': label},
  'intent-filter': [
    {action: [{$: {'android:name': 'android.appwidget.action.APPWIDGET_UPDATE'}}]},
    {action: [
      {$: {'android:name': 'android.intent.action.BOOT_COMPLETED'}},
      {$: {'android:name': 'android.intent.action.MY_PACKAGE_REPLACED'}},
    ]},
  ],
  'meta-data': [{$: {'android:name': 'android.appwidget.provider', 'android:resource': info}}],
});

const applyManifest = manifest => {
  const root = manifest.manifest;
  const application = root.application?.[0];
  if (!application) return manifest;
  root['uses-permission'] = root['uses-permission'] || [];
  if (!root['uses-permission'].some(item => item?.$?.['android:name'] === BOOT_PERMISSION)) {
    root['uses-permission'].push({$: {'android:name': BOOT_PERMISSION}});
  }
  application.receiver = application.receiver || [];
  upsert(application.receiver, '.dashboardwidget.DashboardWidgetProvider', () =>
    receiver('.dashboardwidget.DashboardWidgetProvider', '@string/co_dashboard_widget_label', '@xml/co_dashboard_widget_small_info'));
  upsert(application.receiver, '.dashboardwidget.DashboardWidgetLargeProvider', () =>
    receiver('.dashboardwidget.DashboardWidgetLargeProvider', '@string/co_dashboard_widget_large_label', '@xml/co_dashboard_widget_large_info'));
  application.activity = application.activity || [];
  upsert(application.activity, '.dashboardwidget.DashboardWidgetLaunchActivity', () => ({
    $: {
      'android:name': '.dashboardwidget.DashboardWidgetLaunchActivity',
      // Exported only because the launcher starts it to configure a new widget.
      'android:exported': 'true',
      'android:excludeFromRecents': 'true',
      'android:noHistory': 'true',
      'android:taskAffinity': '',
      'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
    },
    'intent-filter': [{action: [{$: {'android:name': 'android.appwidget.action.APPWIDGET_CONFIGURE'}}]}],
  }));
  return manifest;
};

const withDashboardWidget = config => {
  const packageName = config?.android?.package;
  if (!packageName) return config;

  config = withAndroidManifest(config, current => {
    applyManifest(current.modResults);
    return current;
  });

  return withDangerousMod(config, ['android', async current => {
    const androidRoot = current.modRequest.platformProjectRoot;
    const javaRoot = path.join(androidRoot, 'app', 'src', 'main', 'java', ...packageName.split('.'));
    for (const name of TEMPLATES) {
      writeIfChanged(
        path.join(javaRoot, 'dashboardwidget', `${name}.kt`),
        fill(fs.readFileSync(path.join(PLUGIN_DIR, 'templates', `${name}.kt.template`), 'utf8'), packageName),
      );
    }
    copyResources(path.join(androidRoot, 'app', 'src', 'main', 'res'), packageName);
    patchMainApplication(path.join(javaRoot, 'MainApplication.kt'), packageName);
    return current;
  }]);
};

module.exports = withDashboardWidget;
module.exports.applyManifest = applyManifest;
module.exports.TEMPLATES = TEMPLATES;
