#!/usr/bin/env node
// Build command of the Cloudflare Pages projects (app-community#2142).
// Runs the same steps as .github/actions/web-export-deploy, in the same order.
// Each project only sets which site it builds (see cloudflare-pages-projects.json):
//   CO_WEB_ENV      dev | staging | master
//   CO_APP_DOMAIN   public origin of the site, e.g. https://manager.controleonline.com
// Optional, same names as the GitHub variables: MANAGER_LAYOUT, APP_API_ENTRYPOINT,
// APP_SOCKET (master only) FIREBASE_WEB_VAPID_KEY and EXPO_PUBLIC_FIREBASE_MESSAGING_*.
// The project must set SKIP_DEPENDENCY_INSTALL=1: dependencies are installed here
// with the same flags as GitHub, not by the Pages default install.
const fs = require('node:fs');
const path = require('node:path');
const {execSync} = require('node:child_process');
const {resolveWebTarget} = require('./web-target.cjs');
const {writeEnvLocal} = require('./write-env-local.cjs');
const {validateDevApiTarget} = require('../validate-dev-api-target.cjs');

const ROOT = path.resolve(__dirname, '..', '..');

function run(command, env = {}) {
  console.log(`\n$ ${command}`);
  execSync(command, {cwd: ROOT, stdio: 'inherit', env: {...process.env, ...env}});
}

// Cloudflare Pages does not upload folders named node_modules, so the
// react-native-vector-icons fonts under dist/assets/node_modules would be lost
// and icons would render as squares (#1687). Pages only; the FTP build keeps the folder.
function renamePagesNodeModules(dist) {
  const from = path.join(dist, 'assets', 'node_modules');
  if (!fs.existsSync(from)) return 0;
  fs.renameSync(from, path.join(dist, 'assets', 'nm'));
  let changed = 0;
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(js|html|json|css)$/.test(entry.name)) {
        const text = fs.readFileSync(file, 'utf8');
        if (!text.includes('assets/node_modules/')) continue;
        fs.writeFileSync(file, text.split('assets/node_modules/').join('assets/nm/'));
        changed += 1;
      }
    }
  };
  walk(dist);
  return changed;
}

function main(env = process.env) {
  const target = resolveWebTarget(env);
  console.log(`Cloudflare Pages build: env=${target.env} domain=${target.domain} api=${target.api} socket=${target.socket} layout=${target.managerLayout}`);

  // Validate development API target
  validateDevApiTarget({domain: target.domain, api: target.api, socket: target.socket});

  // Creating Config
  writeEnvLocal({
    api: target.api,
    socket: target.socket,
    domain: target.domain,
    zoom: target.zoom,
    vapidKey: env.FIREBASE_WEB_VAPID_KEY,
    messaging: env,
  });

  // Update Submodules: the repository has no submodules (no .gitmodules), nothing to do.

  // Install frozen package versions
  run('npm install --legacy-peer-deps --ignore-scripts --no-package-lock --no-audit --no-fund');

  const buildEnv = {APP_ENV: 'production', EXPO_PUBLIC_MANAGER_LAYOUT: target.managerLayout};

  // Validate installed module and company contracts
  run('node scripts/validate-module-contract.cjs --mode=production', buildEnv);
  run('node scripts/validate-company-contract.cjs', buildEnv);

  // Build the reviewed package composition
  run('npm run manager:prepare && npx expo export --platform web', buildEnv);

  // Write health.json (version, commit, build date). Pages exposes the commit as CF_PAGES_COMMIT_SHA.
  run('node scripts/write-health-json.cjs dist', {
    HEALTH_DOMAIN: target.domain,
    GITHUB_SHA: env.GITHUB_SHA || env.CF_PAGES_COMMIT_SHA || '',
  });

  const rewritten = renamePagesNodeModules(path.join(ROOT, 'dist'));
  console.log(`dist/assets/node_modules → dist/assets/nm (${rewritten} files rewritten)`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}

module.exports = {main, renamePagesNodeModules};
