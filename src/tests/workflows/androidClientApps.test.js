// Client apps built by the main deploy (app-community#2258, #2169).
const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const workflow = yaml.parse(fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8'));
const action = fs.readFileSync(path.join(root, '.github/actions/android-build/action.yml'), 'utf8');
const job = workflow.jobs.android;
const matrix = job.strategy.matrix.include;
const build = job.steps.find(step => step.uses === './.github/actions/android-build');

describe('client apps in the Android deploy matrix', () => {
  const clients = matrix.filter(entry => entry.client === 'jaguncos');

  test('Jagunços PCP and Gestor keep their Play packages and upload key alias', () => {
    expect(clients.map(entry => entry.package_name).sort())
      .toEqual(['br.com.jaguncos.manager', 'br.com.jaguncos.ppc']);
    for (const entry of clients) {
      expect(entry.key_alias).toBe('upload');
      expect(entry.assets_variant).toBe('jaguncos');
      expect(entry.brand_repository).toBe('jaguncos/app-community');
      expect(entry.publish_github).toBe('false');
      expect(entry.app_domain).toBe('https://manager.jaguncos.com.br');
    }
    expect(clients.find(entry => entry.package_name === 'br.com.jaguncos.ppc').app_type).toBe('PPC');
  });

  test('Gestor entries require push so they are never published without FCM (#2420)', () => {
    const gestor = matrix.filter(entry => entry.display_name === 'Gestor');
    expect(gestor).toHaveLength(2);
    for (const entry of gestor) expect(entry.require_push).toBe('true');
    expect(build.with.require_push).toBe("${{ matrix.require_push || 'false' }}");
  });

  test('client entries sign with the client key, others with the Controle Online key', () => {
    expect(build.env.CERT).toBe("${{ matrix.client == 'jaguncos' && secrets.JAGUNCOS_CERT || secrets.CERT }}");
    expect(build.env.ANDROID_KEYSTORE_PASSWORD)
      .toBe("${{ matrix.client == 'jaguncos' && secrets.JAGUNCOS_ANDROID_KEYSTORE_PASSWORD || secrets.ANDROID_KEYSTORE_PASSWORD }}");
    expect(build.with.key_alias).toBe('${{ matrix.key_alias || vars.ANDROID_KEY_ALIAS }}');
  });

  test('Controle Online entries are unchanged (no client fields)', () => {
    const own = matrix.filter(entry => !entry.client);
    expect(own).toHaveLength(8);
    for (const entry of own) {
      expect(entry.package_name).toBeUndefined();
      expect(entry.brand_repository).toBeUndefined();
      expect(entry.app_domain).toMatch(/\.controleonline\.com$/);
    }
  });

  test('android-build writes APP_TYPE into env.local.js (#2169)', () => {
    expect(action).toContain("APP_TYPE: '${{ inputs.app_type }}',");
  });
});

describe('client sites on Cloudflare Pages (#2155)', () => {
  test('production deploy triggers the client Pages hooks from a secret', () => {
    const clientWeb = workflow.jobs['client-web'];
    expect(clientWeb.if).toContain("needs.configure.outputs.env == 'master'");
    const step = clientWeb.steps.find(s => s.name === 'Trigger client Pages builds');
    expect(step.env.HOOKS).toBe('${{ secrets.JAGUNCOS_PAGES_DEPLOY_HOOKS }}');
  });
});
