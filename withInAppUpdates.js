const {withAppBuildGradle, withDangerousMod} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

// Google Play In-App Updates for the update notice / minimum-version block (app-community#2258).
// Adds the Play app-update library and the AppUpdate native module (src/appUpdate/appUpdateNative.js).
const TEMPLATE_DIR = path.join(__dirname, 'plugins', 'in-app-updates', 'templates');
const TEMPLATES = ['AppUpdatePackage.kt', 'AppUpdateModule.kt'];
const PLAY_APP_UPDATE_DEPENDENCY =
  'implementation("com.google.android.play:app-update:2.1.0")';

const ensureFileContents = (filePath, contents) => {
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  const currentContents = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, 'utf8')
    : null;
  if (currentContents !== contents) {
    fs.writeFileSync(filePath, contents);
  }
};

const readTemplate = (templateName, packageName) =>
  fs
    .readFileSync(path.join(TEMPLATE_DIR, `${templateName}.template`), 'utf8')
    .replace(/__PACKAGE__/g, packageName);

/** Adds the Play app-update dependency once to android/app/build.gradle. */
const ensurePlayDependency = contents => {
  if (contents.includes('com.google.android.play:app-update')) {
    return contents;
  }
  return contents.replace(
    /^dependencies\s*\{\s*\n/m,
    match => `${match}    ${PLAY_APP_UPDATE_DEPENDENCY}\n`,
  );
};

const patchMainApplication = (filePath, packageName) => {
  if (!fs.existsSync(filePath)) {
    return;
  }
  let contents = fs.readFileSync(filePath, 'utf8');
  const importLine = `import ${packageName}.appupdate.AppUpdatePackage`;

  if (!contents.includes(importLine)) {
    contents = contents.replace(
      /^package\s+[^\n]+\n/m,
      match => `${match}\n${importLine}\n`,
    );
  }

  if (!contents.includes('add(AppUpdatePackage())')) {
    contents = contents.replace(
      /(PackageList\(this\)\.packages\.apply\s*\{\n)/,
      `$1              add(AppUpdatePackage())\n`,
    );
  }

  fs.writeFileSync(filePath, contents);
};

module.exports = function withInAppUpdates(config) {
  const packageName = config?.android?.package;
  if (!packageName) {
    return config;
  }

  config = withAppBuildGradle(config, currentConfig => {
    if (currentConfig.modResults.language === 'groovy') {
      currentConfig.modResults.contents = ensurePlayDependency(
        currentConfig.modResults.contents,
      );
    }
    return currentConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async currentConfig => {
      const androidRoot = currentConfig.modRequest.platformProjectRoot;
      const javaRoot = path.join(androidRoot, 'app', 'src', 'main', 'java');
      const packagePath = packageName.split('.');
      const moduleRoot = path.join(javaRoot, ...packagePath, 'appupdate');

      TEMPLATES.forEach(templateName => {
        ensureFileContents(
          path.join(moduleRoot, templateName),
          readTemplate(templateName, packageName),
        );
      });

      patchMainApplication(
        path.join(javaRoot, ...packagePath, 'MainApplication.kt'),
        packageName,
      );

      return currentConfig;
    },
  ]);

  return config;
};

module.exports.__private__ = {
  PLAY_APP_UPDATE_DEPENDENCY,
  ensurePlayDependency,
  patchMainApplication,
};
