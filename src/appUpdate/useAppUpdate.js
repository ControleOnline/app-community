/*
 * State of the update notice / minimum-version block (app-community#2258, item 4).
 *
 * Phases: 'upToDate' | 'notice' | 'downloading' | 'ready' | 'error' | 'success' | 'blocked'.
 * - Checks on open, when the app comes back to the foreground and every 30 min. Without internet or
 *   with the manifest down nothing is shown and nothing is blocked: the last saved answer is used.
 * - Native: the notice and the block come only from Google Play In-App Updates (see
 *   appUpdatePolicy.js); without a Play answer nothing is shown. "Atualizar" runs the flexible flow,
 *   or the immediate one for high-priority releases; the block always runs the immediate one.
 * - Web: only the block. The "Nova versão disponível" notice of the web is the existing PWA journey
 *   (ui-common PwaInstallPrompt, app-community#2107), so two notices never show together. The block
 *   activates the new service worker and reloads (window.coPwa from src/web/pwa.js).
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CHECK_INTERVAL_MS,
  FETCH_TIMEOUT_MS,
  SUCCESS_NOTICE_MS,
  decideUpdateState,
  isCheckDue,
  isSnoozed,
  justUpdated,
  parseManifest,
  resolveManifestUrl,
} from './appUpdatePolicy';
import {
  checkStoreUpdate,
  completeStoreUpdate,
  getNativeAppInfo,
  openStorePage,
  resolveInstallChannel,
  startStoreUpdate,
  subscribeStoreUpdate,
} from './appUpdateNative';

const packageJson = require('../../package.json');

const STORAGE_MANIFEST = 'co-app-update:manifest';
const STORAGE_SNOOZED_AT = 'co-app-update:snoozed-at';
const STORAGE_LAST_VERSION = 'co-app-update:last-version';
const FOREGROUND_THROTTLE_MS = 60 * 1000;
// Phases started by the user: a background re-check must not replace them (only a block can).
const USER_PHASES = ['downloading', 'ready', 'error', 'success'];

const readJson = async key => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeValue = async (key, value) => {
  try {
    await AsyncStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    // Storage full or unavailable: the gate still works for this session.
  }
};

const fetchManifest = async url => {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort?.(), FETCH_TIMEOUT_MS);
  try {
    const separator = url.includes('?') ? '&' : '?';
    const response = await fetch(`${url}${separator}_=${Date.now()}`, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!response?.ok) return null;
    return parseManifest(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const webOrigin = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.origin || '' : '';

const reloadWeb = () => {
  if (typeof window === 'undefined') return false;
  const pwa = window.coPwa;
  if (pwa?.applyUpdate) {
    pwa.applyUpdate();
    return true;
  }
  window.location?.reload?.();
  return true;
};

export default function useAppUpdate({appType, env = {}} = {}) {
  const [status, setStatus] = useState({
    phase: 'upToDate',
    currentVersion: String(packageJson.version || ''),
    availableVersion: null,
    percent: 0,
    channel: Platform.OS === 'web' ? 'web' : 'unknown',
    busy: false,
  });
  const info = useRef({packageName: null, lastCheckAt: 0, sessionSnoozed: false, ready: false, immediate: false});
  const statusRef = useRef(status);
  statusRef.current = status;
  // Read through a ref so the checks keep a stable identity (the effects below run once).
  const options = useRef({appType, env});
  options.current = {appType, env};

  const patch = useCallback(next => setStatus(current => ({...current, ...next})), []);

  const check = useCallback(
    async ({force = false} = {}) => {
      const meta = info.current;
      if (!meta.ready) return;
      const now = Date.now();
      if (!isCheckDue({lastCheckAt: meta.lastCheckAt, now, force})) return;
      meta.lastCheckAt = now;

      const url = resolveManifestUrl({platform: Platform.OS, env: options.current.env, origin: webOrigin()});
      let manifest = await fetchManifest(url);
      if (manifest) writeValue(STORAGE_MANIFEST, manifest);
      else manifest = await readJson(STORAGE_MANIFEST);

      const {channel, currentVersion} = statusRef.current;
      const store = channel === 'play' ? await checkStoreUpdate() : null;
      const decision = decideUpdateState({platform: Platform.OS, currentVersion, manifest, store});
      meta.immediate = decision.immediate;

      const phase = statusRef.current.phase;
      if (decision.state === 'blocked') {
        patch({phase: 'blocked', availableVersion: decision.availableVersion});
        return;
      }
      if (store?.downloaded) {
        patch({phase: 'ready', availableVersion: decision.availableVersion});
        return;
      }
      if (USER_PHASES.includes(phase)) return;
      if (decision.state === 'notice' && Platform.OS !== 'web') {
        const snoozedAt = await AsyncStorage.getItem(STORAGE_SNOOZED_AT).catch(() => null);
        const hidden = isSnoozed({
          snoozedAt,
          appType: options.current.appType,
          now,
          sessionSnoozed: meta.sessionSnoozed,
        });
        patch({phase: hidden ? 'upToDate' : 'notice', availableVersion: decision.availableVersion});
        return;
      }
      patch({phase: 'upToDate', availableVersion: null});
    },
    [patch],
  );

  // Boot: real installed version, channel, "App atualizado…" after an update, first check.
  useEffect(() => {
    let alive = true;
    (async () => {
      const nativeInfo = await getNativeAppInfo();
      const channel = await resolveInstallChannel();
      const currentVersion = String(nativeInfo?.versionName || packageJson.version || '');
      info.current.packageName = nativeInfo?.packageName || null;
      const previousVersion = await AsyncStorage.getItem(STORAGE_LAST_VERSION).catch(() => null);
      writeValue(STORAGE_LAST_VERSION, currentVersion);
      if (!alive) return;
      const updated = justUpdated({previousVersion, currentVersion});
      statusRef.current = {
        ...statusRef.current,
        channel,
        currentVersion,
        phase: updated ? 'success' : statusRef.current.phase,
        availableVersion: updated ? currentVersion : statusRef.current.availableVersion,
      };
      setStatus(statusRef.current);
      info.current.ready = true;
      check({force: true});
    })();
    return () => {
      alive = false;
    };
  }, [check]);

  // "App atualizado para a versão X." for 4 s.
  useEffect(() => {
    if (status.phase !== 'success') return undefined;
    const timer = setTimeout(() => patch({phase: 'upToDate', availableVersion: null}), SUCCESS_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [status.phase, patch]);

  // Every 30 min, and when the app comes back to the foreground.
  useEffect(() => {
    const interval = setInterval(() => check(), CHECK_INTERVAL_MS);
    const subscription = AppState.addEventListener?.('change', state => {
      if (state !== 'active') return;
      const elapsed = Date.now() - info.current.lastCheckAt;
      if (elapsed >= FOREGROUND_THROTTLE_MS) check({force: true});
    });
    return () => {
      clearInterval(interval);
      subscription?.remove?.();
    };
  }, [check]);

  // Flexible download progress from Play.
  useEffect(
    () =>
      subscribeStoreUpdate(event => {
        const total = Number(event?.totalBytes) || 0;
        const done = Number(event?.bytesDownloaded) || 0;
        switch (event?.status) {
          case 'pending':
          case 'downloading':
            patch({phase: 'downloading', percent: total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0});
            break;
          case 'downloaded':
            patch({phase: 'ready', percent: 100});
            break;
          case 'failed':
            patch({phase: 'error'});
            break;
          case 'canceled':
            patch({phase: 'notice'});
            break;
          default:
        }
      }),
    [patch],
  );

  const openStoreOrFail = useCallback(async () => {
    const opened = await openStorePage(info.current.packageName);
    if (!opened) patch({phase: 'error'});
    return opened;
  }, [patch]);

  /** "Atualizar" (notice) and "Tentar de novo" (error). */
  const update = useCallback(async () => {
    if (Platform.OS === 'web') return reloadWeb();
    patch({busy: true});
    try {
      if (statusRef.current.channel === 'play') {
        const result = await startStoreUpdate({immediate: info.current.immediate});
        if (result === 'started') {
          patch({phase: 'downloading', percent: 0});
          return true;
        }
        if (result === 'canceled') {
          patch({phase: 'notice'});
          return false;
        }
        if (result === 'failed') {
          patch({phase: 'error'});
          return false;
        }
      }
      return await openStoreOrFail();
    } finally {
      patch({busy: false});
    }
  }, [openStoreOrFail, patch]);

  /** "Atualizar agora" (block). */
  const updateNow = useCallback(async () => {
    if (Platform.OS === 'web') return reloadWeb();
    patch({busy: true});
    try {
      if (statusRef.current.channel === 'play') {
        const result = await startStoreUpdate({immediate: true});
        if (result === 'started' || result === 'canceled') return result === 'started';
      }
      const opened = await openStorePage(info.current.packageName);
      return opened;
    } finally {
      patch({busy: false});
    }
  }, [patch]);

  /** "Reiniciar": installs the downloaded update (the app restarts). */
  const restart = useCallback(async () => {
    const done = await completeStoreUpdate();
    if (!done) patch({phase: 'error'});
    return done;
  }, [patch]);

  /** "Depois": 24 h, or only until the next open on display/PCP devices. */
  const later = useCallback(() => {
    info.current.sessionSnoozed = true;
    writeValue(STORAGE_SNOOZED_AT, String(Date.now()));
    patch({phase: 'upToDate'});
  }, [patch]);

  return {...status, update, updateNow, restart, later, openStore: openStoreOrFail, reloadWeb};
}
