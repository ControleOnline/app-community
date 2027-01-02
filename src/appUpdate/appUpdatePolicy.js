/*
 * Version rules of the in-app update notice and the minimum-version block (app-community#2258,
 * item 4, accepted Design/UX prototype). Pure functions only: the hook (useAppUpdate.js) wires them
 * to the network, the storage and the native Play module. Covered by
 * src/tests/appUpdate/appUpdatePolicy.test.cjs (node --test).
 *
 * Sources of truth (requirement changed on 2026-12-30, app-community#2258):
 * - Web/PWA: the health.json published by every web deploy (scripts/write-health-json.cjs), with
 *   `version` (the release just published) and `min_version` (config/app-version-policy.json).
 * - Native Android: Google Play In-App Updates only. The app never announces a version Play does not
 *   deliver to this device/account/track: no Play answer (sideload, not a tester of the track, Play
 *   unreachable) means no notice and no block. health.json only contributes `min_version`, and the
 *   block needs Play to offer the update too; otherwise the device would be locked with nothing to
 *   install. The version shown never comes from health.json on native (Play only gives a versionCode).
 */
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const SNOOZE_MS = 24 * 60 * 60 * 1000;
const SUCCESS_NOTICE_MS = 4000;
const FETCH_TIMEOUT_MS = 8000;
const DEFAULT_MANIFEST_URL = 'https://app.controleonline.com/health.json';
// Display/PCP terminals stay on screen all day: "Depois" must not hide the notice for 24 h there.
const ALWAYS_REMIND_APP_TYPES = ['PPC'];
// Play in-app update priority (0-5, set per release in the Play Developer API): from 4 up the notice
// starts the immediate (full screen) flow instead of the flexible background download.
const HIGH_PRIORITY = 4;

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

const belowMinimum = (currentVersion, manifest) =>
  !!manifest?.minVersion && compareVersions(currentVersion, manifest.minVersion) === -1;

/** Web/PWA: health.json alone decides. */
const decideWebState = ({currentVersion, manifest}) => {
  const availableVersion = manifest?.version || null;
  if (belowMinimum(currentVersion, manifest)) {
    return {state: 'blocked', availableVersion: availableVersion || manifest.minVersion, immediate: false};
  }
  if (availableVersion && compareVersions(currentVersion, availableVersion) === -1) {
    return {state: 'notice', availableVersion, immediate: false};
  }
  return {state: 'upToDate', availableVersion: null, immediate: false};
};

/**
 * Native: only Play's `appUpdateInfo` (`store`, from appUpdateNative.checkStoreUpdate) can raise the
 * notice or the block. `store` is null without Play (sideload, unknown installer, check failed).
 */
const decideNativeState = ({currentVersion, manifest, store}) => {
  if (!store?.available) return {state: 'upToDate', availableVersion: null, immediate: false};
  const highPriority = Number(store.priority) >= HIGH_PRIORITY && store.immediateAllowed !== false;
  if (belowMinimum(currentVersion, manifest)) {
    return {state: 'blocked', availableVersion: null, immediate: true};
  }
  return {state: 'notice', availableVersion: null, immediate: highPriority};
};

/**
 * What the gate shows for one check:
 * - 'blocked': the running version is below the minimum required (native: and Play has the update);
 * - 'notice': a newer version exists (web: health.json; native: Play says UPDATE_AVAILABLE);
 * - 'upToDate': nothing on the work screen.
 * `immediate` tells "Atualizar" to use the immediate Play flow instead of the flexible one.
 */
const decideUpdateState = ({platform, currentVersion, manifest, store = null} = {}) =>
  platform === 'web'
    ? decideWebState({currentVersion, manifest})
    : decideNativeState({currentVersion, manifest, store});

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
  HIGH_PRIORITY,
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
