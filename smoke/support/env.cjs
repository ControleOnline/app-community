// Environment contract for the screen smokes. Credentials only come from the environment.
const path = require('path');

const DEFAULT_BASE_URL = 'https://staging.controleonline.com';
// Smokes write data and use the shared test user: never run them against production hosts.
const ALLOWED_HOSTS = [
  'dev.controleonline.com',
  'staging.controleonline.com',
  'localhost',
  '127.0.0.1',
];

const resultsDir = path.resolve(
  process.env.SMOKE_RESULTS_DIR || path.join(__dirname, '..', '..', 'smoke-results'),
);
const authStatePath = path.join(resultsDir, '.auth', 'state.json');

function resolveBaseUrl() {
  const raw = String(process.env.BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/$/, '');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`BASE_URL is not a valid URL: ${raw}`);
  }
  const extra = String(process.env.SMOKE_ALLOWED_HOSTS || '')
    .split(',')
    .map(host => host.trim().toLowerCase())
    .filter(Boolean);
  if (![...ALLOWED_HOSTS, ...extra].includes(url.hostname.toLowerCase())) {
    throw new Error(
      `BASE_URL host ${url.hostname} is not a dev/staging host. ` +
        'Screen smokes never run against production (set SMOKE_ALLOWED_HOSTS for another validation tenant).',
    );
  }
  return url.origin;
}

function readCredentials() {
  const username = String(process.env.SMOKE_ADMIN_USERNAME || '').trim();
  const password = String(process.env.SMOKE_ADMIN_PASSWORD || '');
  return username && password ? {username, password} : null;
}

module.exports = {resolveBaseUrl, readCredentials, resultsDir, authStatePath};
