#!/usr/bin/env node
// Writes config/env.local.js for a web export. Shared by the GitHub action
// (.github/actions/web-export-deploy) and the Cloudflare Pages build
// (scripts/web-build/cloudflare-pages-build.cjs), so both builds publish the
// same configuration (app-community#2142).
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const UNSAFE = /['\\\r\n`]/;

function quoted(name, value) {
  const text = String(value ?? '');
  if (UNSAFE.test(text)) throw new Error(`${name} contains characters that cannot be written to env.local.js`);
  return `'${text}'`;
}

function requiredUrl(name, value) {
  const text = String(value || '').trim();
  if (!/^(https|wss):\/\/[^\s]+$/.test(text)) throw new Error(`${name} must be an https:// or wss:// URL (got "${text}")`);
  return text;
}

function resolveZoom(buildZoom, sample) {
  // Same precedence as the action: input zoom, then the sample, then 100.
  const zoom = String(buildZoom || '').trim() || String(sample.ZOOM ?? '').trim() || '100';
  if (!/^\d+$/.test(zoom)) throw new Error(`ZOOM must be an integer (got "${zoom}")`);
  return zoom;
}

/**
 * Renders env.local.js. Keys and order match what the action wrote with its
 * heredoc before #2142. APP_TYPE is not written: the runtime reads it from
 * people_domain.app_type (GET /people/company/default).
 */
// Public identifiers of the Realtime Database project (app-community#2393), read by ui-common.
const MESSAGING_KEYS = ['API_KEY', 'APP_ID', 'PROJECT_ID', 'AUTH_DOMAIN']
  .map(name => `EXPO_PUBLIC_FIREBASE_MESSAGING_${name}`);

function renderEnvLocal({api, socket, domain, zoom, vapidKey, messaging = {}, sample}) {
  const apiUrl = requiredUrl('API_ENTRYPOINT', api);
  // Optional since the WebSocket shutdown (app-community#2436): empty means Firebase only.
  const socketUrl = String(socket || '').trim() ? requiredUrl('SOCKET', socket) : '';
  const lines = [
    'const env = {',
    `  API_ENTRYPOINT: ${quoted('API_ENTRYPOINT', apiUrl)},`,
    `  API_PLAYWRIGHT: ${quoted('API_PLAYWRIGHT', apiUrl)},`,
    `  SOCKET: ${quoted('SOCKET', socketUrl)},`,
  ];
  if (String(domain || '').trim()) lines.push(`  DOMAIN: ${quoted('DOMAIN', requiredUrl('DOMAIN', domain))},`);
  const managerApp = sample.MANAGER_APP ?? '';
  if (managerApp) lines.push(`  MANAGER_APP: ${quoted('MANAGER_APP', managerApp)},`);
  // Public key of the Firebase Web Push certificate; only base64url characters are kept.
  const vapid = String(vapidKey || '').replace(/[^A-Za-z0-9_-]/g, '');
  lines.push(
    '  // APP_TYPE not written — runtime defaultCompany.appType',
    `  ZOOM: ${resolveZoom(zoom, sample)},`,
    `  FIREBASE_WEB_VAPID_KEY: '${vapid}',`,
    ...MESSAGING_KEYS.flatMap(key => {
      const value = String(messaging[key] || '').replace(/[^A-Za-z0-9_:.-]/g, '');
      return value ? [`  ${key}: '${value}',`] : [];
    }),
    // Read at runtime, as before. Expo only inlines EXPO_PUBLIC_* in web
    // bundles, so on web these stay empty; New Relic is configured per company.
    '  NEW_RELIC: {',
    "    LICENSE_KEY: process.env.NEW_RELIC_LICENSE_KEY || '',",
    "    APPLICATION_ID: process.env.NEW_RELIC_APPLICATION_ID || '',",
    "    ACCOUNT_ID: process.env.NEW_RELIC_ACCOUNT_ID || '',",
    "    TRUST_KEY: process.env.NEW_RELIC_TRUST_KEY || '',",
    "    BEACON: process.env.NEW_RELIC_BEACON || '',",
    "    ERROR_BEACON: process.env.NEW_RELIC_ERROR_BEACON || ''",
    '  }',
    '};',
    'module.exports = { env };',
    '',
  );
  return lines.join('\n');
}

function loadSample(root = ROOT) {
  return require(path.join(root, 'config', 'env.local.sample')).env;
}

function writeEnvLocal(options, root = ROOT) {
  const file = path.join(root, 'config', 'env.local.js');
  fs.writeFileSync(file, renderEnvLocal({...options, sample: options.sample || loadSample(root)}));
  return file;
}

if (require.main === module) {
  const file = writeEnvLocal({
    api: process.env.WEB_API_ENTRYPOINT,
    socket: process.env.WEB_SOCKET,
    domain: process.env.WEB_DOMAIN,
    zoom: process.env.BUILD_ZOOM,
    vapidKey: process.env.FIREBASE_WEB_VAPID_KEY,
    messaging: process.env,
  });
  console.log('env.local.js written:', file);
}

module.exports = {renderEnvLocal, writeEnvLocal, loadSample};
