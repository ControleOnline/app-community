const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {renderEnvLocal, loadSample} = require('./write-env-local.cjs');
const {resolveWebTarget} = require('./web-target.cjs');
const {renamePagesNodeModules} = require('./cloudflare-pages-build.cjs');
const {pagesConfig} = require('./cloudflare-pages-config.cjs');

const sample = {MANAGER_APP: 'https://app.controleonline.com', ZOOM: 80};

function evaluate(source) {
  const module = {exports: {}};
  new Function('module', 'process', source)(module, {env: {}});
  return module.exports.env;
}

test('env.local.js carries the same keys the GitHub action wrote', () => {
  const env = evaluate(renderEnvLocal({
    api: 'https://s.controleonline.com',
    socket: 'wss://wss.s.controleonline.com',
    domain: 'https://staging.controleonline.com',
    zoom: '100',
    vapidKey: 'BPk_-x!"',
    sample,
  }));
  assert.deepEqual(env, {
    API_ENTRYPOINT: 'https://s.controleonline.com',
    API_PLAYWRIGHT: 'https://s.controleonline.com',
    SOCKET: 'wss://wss.s.controleonline.com',
    DOMAIN: 'https://staging.controleonline.com',
    MANAGER_APP: 'https://app.controleonline.com',
    ZOOM: 100,
    FIREBASE_WEB_VAPID_KEY: 'BPk_-x',
    NEW_RELIC: {LICENSE_KEY: '', APPLICATION_ID: '', ACCOUNT_ID: '', TRUST_KEY: '', BEACON: '', ERROR_BEACON: ''},
  });
});

test('APP_TYPE is never written and the sample zoom applies on master', () => {
  const source = renderEnvLocal({api: 'https://api.controleonline.com', socket: 'wss://api.controleonline.com', domain: 'https://shop.controleonline.com', zoom: '', sample});
  assert.doesNotMatch(source, /APP_TYPE:/);
  assert.equal(evaluate(source).ZOOM, 80);
});

test('empty domain is left out, unsafe values are refused', () => {
  assert.doesNotMatch(renderEnvLocal({api: 'https://a.b', socket: 'wss://a.b', domain: '', sample}), /DOMAIN:/);
  assert.throws(() => renderEnvLocal({api: "https://a.b'+x", socket: 'wss://a.b', sample}), /API_ENTRYPOINT/);
  assert.throws(() => renderEnvLocal({api: 'http://a.b', socket: 'wss://a.b', sample}), /API_ENTRYPOINT/);
  assert.throws(() => renderEnvLocal({api: 'https://a.b', socket: 'wss://a.b', zoom: '9;x', sample}), /ZOOM/);
});

test('SOCKET is optional: empty writes an empty value, a bad URL is still refused (app-community#2436)', () => {
  assert.equal(evaluate(renderEnvLocal({api: 'https://a.b', socket: '', sample})).SOCKET, '');
  assert.equal(evaluate(renderEnvLocal({api: 'https://a.b', sample})).SOCKET, '');
  assert.throws(() => renderEnvLocal({api: 'https://a.b', socket: 'ws://a.b', sample}), /SOCKET/);
});

test('the repository sample still loads', () => {
  assert.ok(loadSample().API_ENTRYPOINT);
});

test('dev and staging targets use the wss.* sockets of the GitHub build', () => {
  assert.equal(resolveWebTarget({CO_WEB_ENV: 'dev', CO_APP_DOMAIN: 'https://dev.controleonline.com'}).socket, 'wss://wss.d.controleonline.com');
  assert.equal(resolveWebTarget({CO_WEB_ENV: 'staging', CO_APP_DOMAIN: 'https://staging.controleonline.com/'}).domain, 'https://staging.controleonline.com');
  const master = resolveWebTarget({CO_WEB_ENV: 'master', CO_APP_DOMAIN: 'https://admin.controleonline.com', APP_API_ENTRYPOINT: 'https://x.example'});
  assert.equal(master.api, 'https://x.example');
  assert.equal(resolveWebTarget({CO_WEB_ENV: 'dev', CO_APP_DOMAIN: 'https://dev.controleonline.com', APP_API_ENTRYPOINT: 'https://x.example'}).api, 'https://d.controleonline.com');
  assert.throws(() => resolveWebTarget({CO_WEB_ENV: 'prod', CO_APP_DOMAIN: 'https://a.b'}), /CO_WEB_ENV/);
  assert.throws(() => resolveWebTarget({CO_WEB_ENV: 'dev'}), /CO_APP_DOMAIN/);
});

test('Pages keeps the icon fonts by renaming assets/node_modules', () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'co-pages-dist-'));
  try {
    fs.mkdirSync(path.join(dist, 'assets', 'node_modules', 'icons'), {recursive: true});
    fs.writeFileSync(path.join(dist, 'assets', 'node_modules', 'icons', 'a.ttf'), 'font');
    fs.mkdirSync(path.join(dist, '_expo'), {recursive: true});
    fs.writeFileSync(path.join(dist, '_expo', 'index.js'), 'x="/assets/node_modules/icons/a.ttf";y="/assets/node_modules/b"');
    fs.writeFileSync(path.join(dist, 'index.html'), '<html></html>');
    assert.equal(renamePagesNodeModules(dist), 1);
    assert.ok(fs.existsSync(path.join(dist, 'assets', 'nm', 'icons', 'a.ttf')));
    assert.ok(!fs.existsSync(path.join(dist, 'assets', 'node_modules')));
    assert.equal(fs.readFileSync(path.join(dist, '_expo', 'index.js'), 'utf8'), 'x="/assets/nm/icons/a.ttf";y="/assets/nm/b"');
    assert.equal(renamePagesNodeModules(dist), 0);
  } finally {
    fs.rmSync(dist, {recursive: true, force: true});
  }
});

test('Pages config body sets build command and site variables', () => {
  const body = pagesConfig('app-staging');
  assert.equal(body.production_branch, 'staging');
  assert.equal(body.build_config.build_command, 'node scripts/web-build/cloudflare-pages-build.cjs');
  assert.deepEqual(body.deployment_configs.production.env_vars.CO_WEB_ENV, {type: 'plain_text', value: 'staging'});
  assert.equal(body.deployment_configs.preview.env_vars.SKIP_DEPENDENCY_INSTALL.value, '1');
  assert.equal(body.deployment_configs.production.env_vars.branch, undefined);
  assert.throws(() => pagesConfig('nope'), /Unknown Pages project/);
});

test('messaging identifiers are written only when the build has them', () => {
  const base = {api: 'https://a.b', socket: 'wss://a.b', sample};
  assert.doesNotMatch(renderEnvLocal(base), /FIREBASE_MESSAGING/);
  const env = evaluate(renderEnvLocal({...base, messaging: {EXPO_PUBLIC_FIREBASE_MESSAGING_API_KEY: "k'1"}}));
  assert.equal(env.EXPO_PUBLIC_FIREBASE_MESSAGING_API_KEY, 'k1');
});
