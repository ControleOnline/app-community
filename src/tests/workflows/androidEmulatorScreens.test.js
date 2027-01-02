const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const workflow = yaml.parse(read('.github/workflows/android-emulator-screens.yml'));
const nativeChecks = yaml.parse(read('.github/workflows/native-build-checks.yml'));
const scriptDir = 'scripts/android-emulator';
const modules = fs.readdirSync(path.join(root, scriptDir)).filter(file => file.endsWith('.py')).sort();
const sources = Object.fromEntries(modules.map(file => [file, read(`${scriptDir}/${file}`)]));
const script = Object.values(sources).join('\n');

const job = workflow.jobs.screens;
const step = name => job.steps.find(item => item.name && item.name.startsWith(name));

describe('Android emulator screens workflow (#2347)', () => {
  test('dispatch inputs: app_domain follows the native-build-checks matrix, Gestor by default', () => {
    const inputs = workflow.on.workflow_dispatch.inputs;
    const nativeDomains = nativeChecks.jobs.android.strategy.matrix.include.map(app => app.app_domain);
    expect(inputs.app_domain.options).toEqual(nativeDomains);
    expect(inputs.app_domain.default).toBe('https://manager.controleonline.com');
    expect(Object.keys(inputs)).toEqual(expect.arrayContaining(['ref', 'scenario', 'apk_run_id', 'api_environment']));
  });

  test('never targets the production API', () => {
    expect(workflow.on.workflow_dispatch.inputs.api_environment.options).toEqual(['staging', 'dev']);
    expect(step('Resolve app and API').run).not.toContain('api.controleonline.com');
  });

  test('builds with the shared android-build action without signing or publishing', () => {
    const build = step('Build APK');
    expect(build.uses).toBe('./.github/actions/android-build');
    expect(build.with).toMatchObject({sign_release: 'false', publish_play: 'false', publish_github: 'false', build_apk: 'true'});
  });

  test('emulator: API 34 x86_64 with KVM on ubuntu-latest', () => {
    expect(job['runs-on']).toBe('ubuntu-latest');
    expect(step('Enable KVM').run).toContain('/dev/kvm');
    const emulator = step('Emulator captures');
    expect(emulator.uses).toMatch(/^reactivecircus\/android-emulator-runner@/);
    // api-level became an input (default 34) with the health scenario (#2442).
    expect(String(emulator.with['api-level'])).toMatch(/\b34\b/);
    expect(emulator.with.arch).toBe('x86_64');
  });

  test('test user comes from secrets and the artifact is android-screens-<run_id>', () => {
    const emulator = step('Emulator captures');
    expect(emulator.env.SMOKE_ADMIN_USERNAME).toBe('${{ secrets.SMOKE_ADMIN_USERNAME }}');
    expect(emulator.env.SMOKE_ADMIN_PASSWORD).toBe('${{ secrets.SMOKE_ADMIN_PASSWORD }}');
    expect(step('Upload screens').with.name).toBe('android-screens-${{ github.run_id }}');
  });

  test('capture script: both themes, redaction and no screenshot with credentials on screen', () => {
    expect(script).toContain("cmd uimode night {\"yes\" if enabled else \"no\"}");
    expect(script).toContain('def redact(');
    expect(script).toContain("screenshot refused while credentials may be on screen");
    expect(script).not.toMatch(/print\([^)]*(USER|PASSWORD)\b/);
    expect(script).toContain("'summary.md'");
  });

  test('capture script is split into modules of at most 500 lines (shared-quality-code-quality)', () => {
    expect(modules).toEqual(expect.arrayContaining(['app.py', 'capture.py', 'device.py', 'widget.py']));
    expect(step('Emulator captures').with.script).toContain(`${scriptDir}/capture.py`);
    expect(step('Checkout capture script').with['sparse-checkout']).toBe(scriptDir);
    for (const [file, source] of Object.entries(sources)) {
      // The file name in the value makes a failure point at the module that grew.
      expect(`${file}: ${source.split('\n').length <= 500}`).toBe(`${file}: true`);
    }
  });

  test('widget scenario taps the card rows and fails while a widget still asks to be configured (QA 2027-01-01)', () => {
    const widget = sources['widget.py'];
    expect(widget).toContain('def card_options(');
    expect(widget).toContain("screenshot(f'03b-widget-selecao-");
    expect(widget).toContain("debug_capture(f'{step}-2-selected')");
    expect(widget).toContain("save button is disabled");
    expect(widget).toMatch(/if find_text\(nodes, r'toque para configurar[^']*'\):\n\s+raise RuntimeError/);
  });
});
