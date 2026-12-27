// app-community#2142: the Cloudflare Pages build must apply the same configuration
// and steps as the GitHub web build. These checks fail when deploy.yml or the
// web-export-deploy action change and scripts/web-build does not follow.
const fs = require('fs');
const path = require('path');
const os = require('os');
const yaml = require('yaml');
const {execFileSync} = require('child_process');
const {resolveWebTarget, TARGETS} = require('../../../scripts/web-build/web-target.cjs');
const manifest = require('../../../scripts/web-build/cloudflare-pages-projects.json');
const {pagesConfig} = require('../../../scripts/web-build/cloudflare-pages-config.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const workflow = yaml.parse(fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8'));
const action = yaml.parse(fs.readFileSync(path.join(ROOT, '.github/actions/web-export-deploy/action.yml'), 'utf8'));
const buildScript = fs.readFileSync(path.join(ROOT, 'scripts/web-build/cloudflare-pages-build.cjs'), 'utf8');

function configureOutputs(environment) {
  const step = workflow.jobs.configure.steps.find(entry => entry.id === 'set').run;
  const script = step.replace('${{ github.event.inputs.environment || github.ref_name }}', environment);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'co-cf-pages-'));
  try {
    const file = path.join(directory, 'output');
    const env = {...process.env, GITHUB_OUTPUT: file};
    for (const name of ['VAR_WEB_TARGET', 'VAR_APP_API_ENTRYPOINT', 'VAR_APP_SOCKET', 'VAR_WEB_MANAGER_DOMAIN', 'ANDROID_MATRIX_OVERRIDE']) delete env[name];
    execFileSync('bash', ['-c', script], {env, encoding: 'utf8'});
    return Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n').filter(line => line.includes('=')).map(line => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator), line.slice(separator + 1)];
    }));
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
}

describe('Cloudflare Pages build mirrors the GitHub web build (#2142)', () => {
  test.each(['dev', 'staging', 'master'])('%s uses the API and socket of the configure job', environment => {
    const outputs = configureOutputs(environment);
    for (const {app_domain: domain} of JSON.parse(outputs.web_matrix).include) {
      const target = resolveWebTarget({CO_WEB_ENV: environment, CO_APP_DOMAIN: domain});
      expect(target.api).toBe(outputs.api);
      expect(target.socket).toBe(outputs.socket);
      expect(target.domain).toBe(domain);
    }
  });

  test('zoom and manager layout follow the web job expressions', () => {
    const web = workflow.jobs.web;
    const exportStep = web.steps.find(step => step.uses === './.github/actions/web-export-deploy');
    expect(exportStep.with.zoom).toBe("${{ needs.configure.outputs.env != 'master' && '100' || '' }}");
    expect(TARGETS.dev.zoom).toBe('100');
    expect(TARGETS.staging.zoom).toBe('100');
    expect(TARGETS.master.zoom).toBe('');
    expect(web.env.EXPO_PUBLIC_MANAGER_LAYOUT).toBe("${{ needs.configure.outputs.env == 'master' && (vars.MANAGER_LAYOUT || 'legacy') || 'modern' }}");
    expect(resolveWebTarget({CO_WEB_ENV: 'master', CO_APP_DOMAIN: 'https://manager.controleonline.com'}).managerLayout).toBe('legacy');
    expect(resolveWebTarget({CO_WEB_ENV: 'master', CO_APP_DOMAIN: 'https://manager.controleonline.com', MANAGER_LAYOUT: 'modern'}).managerLayout).toBe('modern');
    expect(resolveWebTarget({CO_WEB_ENV: 'staging', CO_APP_DOMAIN: 'https://staging.controleonline.com', MANAGER_LAYOUT: 'legacy'}).managerLayout).toBe('modern');
  });

  test('the action build commands run unchanged in the Pages build', () => {
    const byName = Object.fromEntries(action.runs.steps.filter(step => step.name).map(step => [step.name, step]));
    for (const name of ['Install frozen package versions', 'Build the reviewed package composition']) {
      expect(buildScript).toContain(`// ${name}`);
      expect(buildScript).toContain(`run('${byName[name].run.trim()}'`);
    }
    for (const line of byName['Validate installed module and company contracts'].run.trim().split('\n')) {
      expect(buildScript).toContain(`run('${line.trim()}'`);
    }
    for (const name of ['Validate development API target', 'Creating Config', 'Update Submodules', 'Write health.json (version, commit, build date)']) {
      expect(buildScript).toContain(`// ${name.replace(/ \(.*/, '')}`);
    }
    expect(byName['Build the reviewed package composition'].env.APP_ENV).toBe('production');
    expect(buildScript).toContain("APP_ENV: 'production'");
  });

  test('every Pages project builds its own branch and public domain', () => {
    const branchEnv = {dev: 'dev', staging: 'staging', master: 'master'};
    const masterDomains = JSON.parse(configureOutputs('master').web_matrix).include.map(entry => entry.app_domain);
    for (const [project, site] of Object.entries(manifest.projects)) {
      expect(site.CO_WEB_ENV).toBe(branchEnv[site.branch]);
      expect(() => resolveWebTarget(site)).not.toThrow();
      if (site.CO_WEB_ENV === 'master' && project !== 'app-community') expect(masterDomains).toContain(site.CO_APP_DOMAIN);
      const body = pagesConfig(project);
      expect(body.build_config.build_command).toBe('node scripts/web-build/cloudflare-pages-build.cjs');
      expect(body.deployment_configs.production.env_vars.SKIP_DEPENDENCY_INSTALL.value).toBe('1');
      expect(body.deployment_configs.production.env_vars.CO_APP_DOMAIN.value).toBe(site.CO_APP_DOMAIN);
    }
    for (const domain of masterDomains) {
      expect(Object.values(manifest.projects).map(site => site.CO_APP_DOMAIN)).toContain(domain);
    }
  });
});
