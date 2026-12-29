const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync} = require('child_process');
const yaml = require('yaml');

// FCM push (app-community#2029): native builds must get google-services.json from the secret.
const root = path.resolve(__dirname, '../../..');
const readYaml = file => yaml.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const action = readYaml('.github/actions/android-build/action.yml');
const firebaseStep = action.runs.steps.find(step => step.name === 'Firebase config');
const SECRET = '${{ secrets.FIREBASE_GOOGLE_SERVICES_JSON }}';

const googleServices = JSON.stringify({
  project_info: {project_id: 'demo-project'},
  client: [{client_info: {android_client_info: {package_name: 'com.controleonline.manager'}}}],
});

const runFirebaseStep = (secret, {requirePush = 'false'} = {}) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-'));
  const githubEnv = path.join(cwd, 'github.env');
  fs.writeFileSync(githubEnv, '');
  const stdout = execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', firebaseStep.run], {
    cwd,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      APP_LOWER: 'manager',
      PACKAGE_NAME: 'com.controleonline.manager',
      FIREBASE_GOOGLE_SERVICES_JSON: secret,
      GITHUB_ENV: githubEnv,
      REQUIRE_PUSH: requirePush,
    },
  });
  return {stdout, env: fs.readFileSync(githubEnv, 'utf8'), cwd};
};

describe('Android google-services.json from the secret (#2029)', () => {
  test.each([
    ['Deploy', readYaml('.github/workflows/deploy.yml').jobs.android.steps],
    ['Native Build Checks', readYaml('.github/workflows/native-build-checks.yml').jobs.android.steps],
  ])('%s passes FIREBASE_GOOGLE_SERVICES_JSON to android-build', (_name, steps) => {
    const build = steps.find(step => step.uses === './.github/actions/android-build');
    expect(build.env.FIREBASE_GOOGLE_SERVICES_JSON).toBe(SECRET);
  });

  test.each([
    ['raw JSON', googleServices],
    ['base64', Buffer.from(googleServices).toString('base64')],
  ])('secret as %s points app.config.js to the file and logs project/packages only', (_kind, secret) => {
    const {stdout, env, cwd} = runFirebaseStep(secret);
    expect(env.trim()).toBe('FIREBASE_ANDROID_GOOGLE_SERVICES_FILE=./config/firebase/google-services.ci.json');
    expect(JSON.parse(fs.readFileSync(path.join(cwd, 'config/firebase/google-services.ci.json'), 'utf8')))
      .toEqual(JSON.parse(googleServices));
    expect(stdout).toContain('Firebase project: demo-project | packages: com.controleonline.manager');
  });

  test('without the app package it warns and builds without push', () => {
    const other = googleServices.replace('com.controleonline.manager', 'com.other.app');
    const {stdout, env} = runFirebaseStep(other);
    expect(env).toBe('');
    expect(stdout).toContain('has no Android app for com.controleonline.manager');
  });

  test('without the secret it warns and builds without push', () => {
    const {stdout, env} = runFirebaseStep('');
    expect(env).toBe('');
    expect(stdout).toContain('No google-services.json');
  });

  // app-community#2420: Jagunços Gestor 1.10.341 was published without FCM and never registered a token.
  test('require_push fails the build when the package is missing', () => {
    const other = googleServices.replace('com.controleonline.manager', 'com.other.app');
    expect(() => runFirebaseStep(other, {requirePush: 'true'})).toThrow(/has no Android app for com.controleonline.manager/);
    expect(() => runFirebaseStep('', {requirePush: 'true'})).toThrow(/No google-services.json/);
  });

  test('require_push keeps a build whose file covers the package', () => {
    const {env} = runFirebaseStep(googleServices, {requirePush: 'true'});
    expect(env.trim()).toBe('FIREBASE_ANDROID_GOOGLE_SERVICES_FILE=./config/firebase/google-services.ci.json');
  });

  test('the action passes require_push to the Firebase step', () => {
    expect(firebaseStep.env.REQUIRE_PUSH).toBe('${{ inputs.require_push }}');
    expect(action.inputs.require_push.default).toBe('false');
  });
});
