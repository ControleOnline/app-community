/*
 * Version rules of the in-app update notice and the minimum-version block (app-community#2258,
 * item 4, accepted Design/UX prototype). Pure functions only: the hook (useAppUpdate.js) wires them
 * to the network, the storage and the native Play module. Covered by
 * src/tests/appUpdate/appUpdatePolicy.test.cjs (node --test).
 *
 * Source of truth: the health.json published by every web deploy (scripts/write-health-json.cjs)
 * carries `version` (the release just published) and `min_version` (config/app-version-policy.json).
 * Every variant (ControleOnline apps, Jagunços PCP/Gestor, web) is built from the same release, so
 * one manifest serves all of them.
 */
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const SNOOZE_MS = 24 * 60 * 60 * 1000;
const SUCCESS_NOTICE_MS = 4000;
const FETCH_TIMEOUT_MS = 8000;
const DEFAULT_MANIFEST_URL = 'https://app.controleonline.com/health.json';
// Display/PCP terminals stay on screen all day: "Depois" must not hide the notice for 24 h there.
const ALWAYS_REMIND_APP_TYPES = ['PPC'];

/** "1.10.294" -> [1, 10, 294]; null for anything that is not a dotted numeric version. */
const parseVersion = value => {
  const text = String(value ?? '').trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(text)) return null;
  return text.split('.').map(Number);
};

/** -1, 0 or 1; null when one side is not a valid version (never guess: no notice, no block). */
const compareVersions = (left, right) => {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return null;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] || 0) - (b[index] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
};

/** Only the two fields the gate needs; anything malformed is dropped. */
const parseManifest = data => {
  if (!data || typeof data !== 'object') return null;
  const version = parseVersion(data.version) ? String(data.version).trim() : null;
  const minVersion = parseVersion(data.min_version) ? String(data.min_version).trim() : null;
  if (!version && !minVersion) return null;
  return {version, minVersion};
};

/**
 * What the gate shows for one check:
 * - 'blocked': the running version is below the minimum required;
 * - 'notice': a newer version exists (manifest, or the Play store says an update is available);
 * - 'upToDate': nothing on the work screen.
 */
const decideUpdateState = ({currentVersion, manifest, storeUpdateAvailable = false} = {}) => {
  const minVersion = manifest?.minVersion || null;
  const availableVersion = manifest?.version || null;
  if (minVersion && compareVersions(currentVersion, minVersion) === -1) {
    return {state: 'blocked', availableVersion: availableVersion || minVersion};
  }
  const newerInManifest = availableVersion && compareVersions(currentVersion, availableVersion) === -1;
  if (storeUpdateAvailable || newerInManifest) {
    return {state: 'notice', availableVersion: newerInManifest ? availableVersion : null};
  }
  return {state: 'upToDate', availableVersion: null};
};

/** "Depois" hides the notice for 24 h, except on display/PCP devices (only until the next open). */
const isSnoozed = ({snoozedAt, appType, now = Date.now(), sessionSnoozed = false} = {}) => {
  if (sessionSnoozed) return true;
  if (ALWAYS_REMIND_APP_TYPES.includes(String(appType || '').toUpperCase())) return false;
  const at = Number(snoozedAt);
  return Number.isFinite(at) && at > 0 && now - at < SNOOZE_MS;
};

/** Checks run on open, on coming back to the foreground and every 30 min. */
const isCheckDue = ({lastCheckAt, now = Date.now(), force = false} = {}) =>
  force || !lastCheckAt || now - Number(lastCheckAt) >= CHECK_INTERVAL_MS;

/** The version just installed is newer than the one that ran last: show "App atualizado…". */
const justUpdated = ({previousVersion, currentVersion} = {}) =>
  compareVersions(previousVersion, currentVersion) === -1;

/**
 * Where the manifest is read. Web reads its own deploy (same origin). Native builds come only from
 * the production release, so they read the production front unless VERSION_MANIFEST_URL says
 * otherwise.
 */
const resolveManifestUrl = ({platform, env = {}, origin = ''} = {}) => {
  if (env.VERSION_MANIFEST_URL) return String(env.VERSION_MANIFEST_URL);
  if (platform === 'web' && origin) return `${String(origin).replace(/\/+$/, '')}/health.json`;
  return DEFAULT_MANIFEST_URL;
};

/** Play Store page of this package: market:// opens the store app, https:// is the fallback. */
const storeUrls = packageName => ({
  market: `market://details?id=${packageName}`,
  web: `https://play.google.com/store/apps/details?id=${packageName}`,
});

module.exports = {
  ALWAYS_REMIND_APP_TYPES,
  CHECK_INTERVAL_MS,
  DEFAULT_MANIFEST_URL,
  FETCH_TIMEOUT_MS,
  SNOOZE_MS,
  SUCCESS_NOTICE_MS,
  compareVersions,
  decideUpdateState,
  isCheckDue,
  isSnoozed,
  justUpdated,
  parseManifest,
  parseVersion,
  resolveManifestUrl,
  storeUrls,
};
