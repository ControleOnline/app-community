const fs = require('fs');
const path = require('path');
const {renderEnvLocal} = require('../../../scripts/web-build/write-env-local.cjs');

const ROOT = path.resolve(__dirname, '../../..');

describe('web deploy environment config', () => {
  it('generates env.local.js with the shared writer (also used by Cloudflare Pages)', () => {
    const action = fs.readFileSync(
      path.join(ROOT, '.github/actions/web-export-deploy/action.yml'),
      'utf8',
    );

    expect(action).toMatch(/run: node scripts\/web-build\/write-env-local\.cjs/);
    expect(action).toMatch(/WEB_API_ENTRYPOINT: \$\{\{ inputs\.api_entrypoint \}\}/);
    expect(action).toMatch(/WEB_SOCKET: \$\{\{ inputs\.socket \}\}/);
    expect(action).toMatch(/WEB_DOMAIN: \$\{\{ inputs\.domain \}\}/);
    expect(action).toMatch(/BUILD_ZOOM: \$\{\{ inputs\.zoom \}\}/);
  });

  it('copies MANAGER_APP from the shared sample into generated env.local.js', () => {
    const source = renderEnvLocal({
      api: 'https://s.controleonline.com',
      socket: 'wss://wss.s.controleonline.com',
      domain: 'https://staging.controleonline.com',
      zoom: '100',
      sample: {MANAGER_APP: 'https://app.controleonline.com', ZOOM: 80},
    });
    expect(source).toContain("MANAGER_APP: 'https://app.controleonline.com',");
  });

  it('installs native and webOS dependencies without requiring or creating a lockfile', () => {
    for (const actionName of ['android-build', 'lg-webos-build']) {
      const action = fs.readFileSync(
        path.join(ROOT, `.github/actions/${actionName}/action.yml`),
        'utf8',
      );
      expect(action).not.toMatch(/\bnpm ci\b/);
      expect(action).toMatch(/npm install[^\n]*--no-package-lock/);
    }
  });
});
