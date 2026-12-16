#!/usr/bin/env node
// Runs screen smokes against a published URL (dev or staging) and writes a pt-BR summary.
//   node smoke/run.cjs                      -> every screen, desktop and mobile
//   node smoke/run.cjs marketplace-integration-mercadolivre --project=desktop
//   BASE_URL=https://dev.controleonline.com node smoke/run.cjs home
// Playwright comes from the repository node_modules (CI) or from a tools folder outside the
// repository (CO_SMOKE_TOOLS, default ~/.local/share/co-smoke-tools), installed on first use.
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');

const smokeDir = __dirname;
const repoRoot = path.resolve(smokeDir, '..');
const screensDir = path.join(smokeDir, 'screens');
const {resultsDir, resolveBaseUrl} = require('./support/env.cjs');
const {writeSummary} = require('./support/summary.cjs');

const wantedVersion = (() => {
  const pkg = require(path.join(repoRoot, 'package.json'));
  return (pkg.devDependencies || {}).playwright || (pkg.dependencies || {}).playwright || '1.60.0';
})();

function resolveFrom(dir) {
  try {
    return path.dirname(require.resolve('playwright/package.json', {paths: [dir]}));
  } catch {
    return null;
  }
}

function ensureTools() {
  const fromRepo = resolveFrom(repoRoot);
  if (fromRepo) return {nodeModules: path.dirname(fromRepo), cli: path.join(fromRepo, 'cli.js')};
  const toolsDir = process.env.CO_SMOKE_TOOLS || path.join(os.homedir(), '.local/share/co-smoke-tools');
  let installed = resolveFrom(toolsDir);
  const installedVersion = installed && require(path.join(installed, 'package.json')).version;
  if (!installed || installedVersion !== wantedVersion) {
    console.log(`Instalando playwright@${wantedVersion} em ${toolsDir} (uma vez, fora do repositório)...`);
    fs.mkdirSync(toolsDir, {recursive: true});
    const pkgFile = path.join(toolsDir, 'package.json');
    if (!fs.existsSync(pkgFile)) fs.writeFileSync(pkgFile, '{"name":"co-smoke-tools","private":true}\n');
    const npm = spawnSync('npm', ['install', '--no-audit', '--no-fund', `playwright@${wantedVersion}`], {
      cwd: toolsDir,
      stdio: 'inherit',
    });
    if (npm.status !== 0) process.exit(npm.status || 1);
    installed = resolveFrom(toolsDir);
  }
  const cli = path.join(installed, 'cli.js');
  const browsers = spawnSync(process.execPath, [cli, 'install', 'chromium'], {stdio: 'inherit'});
  if (browsers.status !== 0) process.exit(browsers.status || 1);
  return {nodeModules: path.dirname(installed), cli};
}

const args = process.argv.slice(2);
const screens = args.filter(arg => !arg.startsWith('-'));
const passthrough = args.filter(arg => arg.startsWith('-'));
const available = fs.readdirSync(screensDir).filter(file => file.endsWith('.smoke.cjs'));

const files = screens.map(name => {
  const exact = `${name.replace(/\.smoke\.cjs$/, '')}.smoke.cjs`;
  const match = available.includes(exact) ? [exact] : available.filter(file => file.includes(name));
  if (match.length === 0) {
    console.error(`Tela "${name}" não encontrada. Disponíveis: ${available.map(f => f.replace('.smoke.cjs', '')).join(', ')}`);
    process.exit(2);
  }
  return match.map(file => path.join(screensDir, file));
}).flat();

const baseUrl = resolveBaseUrl();
const tools = ensureTools();
fs.rmSync(path.join(resultsDir, 'screens'), {recursive: true, force: true});

console.log(`Smoke de tela em ${baseUrl} (${files.length ? files.length + ' tela(s)' : 'todas as telas'})`);
const result = spawnSync(
  process.execPath,
  [tools.cli, 'test', '--config', path.join(smokeDir, 'playwright.config.cjs'), ...files, ...passthrough],
  {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_PATH: [tools.nodeModules, process.env.NODE_PATH].filter(Boolean).join(path.delimiter),
    },
  },
);

const summary = writeSummary(baseUrl);
if (summary) console.log(`\nCapturas e relatório: ${summary}`);
process.exit(result.status ?? 1);
