/*
 * Controlled update and connectivity state of the installable web app (app-community#2107).
 *
 * A new version shows up in two ways and both end in the same "Nova versão disponível" notice:
 * - a new service worker finished installing and is waiting (public/pwa-sw.js never skips waiting
 *   by itself once a cache exists);
 * - the index.html guard found a newer bundle than the loaded one (public/index.html sets
 *   window.__coPwaUpdate and fires 'co-pwa-update').
 * applyUpdate() runs only from the user's "Atualizar" tap: it activates the waiting worker and
 * reloads once when it takes control, or reloads with a cache-busting query for a new bundle.
 *
 * The store is published as window.coPwa so the shared UI (ui-common PwaInstallPrompt) reads it
 * without importing app code. Covered by src/tests/web/pwaUpdate.test.js.
 */
const UPDATE_EVENT = 'co-pwa-update';
const RELOAD_PARAM = '_r';
const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

const createPwaUpdateStore = (win, {now = () => Date.now()} = {}) => {
  const nav = win?.navigator;
  const listeners = new Set();
  let registration = null;
  let reloading = false;
  let lastCheck = 0;
  let state = {
    updateAvailable: !!win?.__coPwaUpdate,
    updating: false,
    online: nav?.onLine !== false,
  };

  const emit = patch => {
    state = {...state, ...patch};
    listeners.forEach(listener => {
      try {
        listener(state);
      } catch (e) {}
    });
  };

  const hasController = () => !!nav?.serviceWorker?.controller;

  const watchInstalling = worker => {
    if (!worker) return;
    worker.addEventListener?.('statechange', () => {
      // Without a controller this is the first install: nothing to update.
      if (worker.state === 'installed' && hasController()) emit({updateAvailable: true});
    });
  };

  const track = reg => {
    if (!reg) return reg;
    registration = reg;
    if (reg.waiting && hasController()) emit({updateAvailable: true});
    watchInstalling(reg.installing);
    reg.addEventListener?.('updatefound', () => watchInstalling(reg.installing));
    return reg;
  };

  const reload = () => {
    if (reloading) return;
    reloading = true;
    try {
      const url = new URL(win.location.href);
      url.searchParams.set(RELOAD_PARAM, String(now()));
      win.location.replace(url.toString());
    } catch (e) {
      win?.location?.reload?.();
    }
  };

  const applyUpdate = () => {
    emit({updating: true});
    const waiting = registration?.waiting;
    if (waiting && hasController()) {
      nav.serviceWorker.addEventListener?.('controllerchange', reload);
      waiting.postMessage({type: 'SKIP_WAITING'});
      // A worker that never takes control must not leave the user stuck on "Atualizando…".
      win.setTimeout?.(reload, 4000);
      return 'worker';
    }
    reload();
    return 'reload';
  };

  /** Asks the browser for a newer worker; throttled so focus changes do not hammer the server. */
  const checkForUpdate = () => {
    if (!registration?.update || now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return false;
    lastCheck = now();
    Promise.resolve(registration.update()).catch(() => {});
    return true;
  };

  win?.addEventListener?.(UPDATE_EVENT, () => emit({updateAvailable: true}));
  win?.addEventListener?.('online', () => emit({online: true}));
  win?.addEventListener?.('offline', () => emit({online: false}));

  return {
    getState: () => state,
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    track,
    applyUpdate,
    checkForUpdate,
  };
};

module.exports = {RELOAD_PARAM, UPDATE_CHECK_INTERVAL_MS, UPDATE_EVENT, createPwaUpdateStore};
