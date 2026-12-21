/*
 * Installable web app (PWA, app-community#1899). Runs only in the browser (http/https), never on
 * native or file:// builds:
 * - fetches the manifest of the current domain from the API and, when it answers, points
 *   <link rel="manifest"> to it and fills theme-color, the iOS Home Screen title/icon and the title;
 * - registers the single service worker (/firebase-messaging-sw.js, the same URL the web push of
 *   ui-common uses, so there is never a second worker on the "/" scope);
 * - publishes window.coPwa (update/offline state and the "Atualizar" action, app-community#2107).
 * Without a tenant manifest (unknown domain, *.pages.dev) the static /manifest.webmanifest of
 * public/index.html stays in place.
 * iOS/iPadOS only delivers web push to the app added to the Home Screen (16.4+).
 */
import {env} from '@env';
import {SERVICE_WORKER_URL, headFromManifest, manifestUrlFor} from './pwaManifest';
import {createPwaUpdateStore} from './pwaUpdate';

const isBrowser =
  typeof window !== 'undefined'
  && typeof document !== 'undefined'
  && /^https?:$/.test(String(window.location?.protocol || ''));

const upsertHead = (tag, key, value, attributes) => {
  let element = document.head.querySelector(`${tag}[${key}="${value}"]`);
  if (!element) {
    element = document.createElement(tag);
    element.setAttribute(key, value);
    document.head.appendChild(element);
  }
  Object.entries(attributes).forEach(([name, content]) => element.setAttribute(name, content));
};

// Read by the inline script of public/index.html to put the manifest in the initial document.
const HEAD_CACHE_KEY = 'co-pwa-head';

const cacheHead = value => {
  try {
    if (value) window.localStorage.setItem(HEAD_CACHE_KEY, JSON.stringify({host: window.location.host, ...value}));
    else window.localStorage.removeItem(HEAD_CACHE_KEY);
  } catch (e) {}
};

const applyManifest = (url, manifest, initialTitle) => {
  const head = headFromManifest(manifest);
  if (!head) {
    cacheHead(null);
    return;
  }
  cacheHead({manifestUrl: url, touchIcon: head.touchIcon, shortName: head.shortName, themeColor: head.themeColor});
  upsertHead('link', 'rel', 'manifest', {href: url, crossorigin: 'anonymous'});
  upsertHead('meta', 'name', 'apple-mobile-web-app-title', {content: head.shortName});
  if (head.themeColor) upsertHead('meta', 'name', 'theme-color', {content: head.themeColor});
  if (head.touchIcon) upsertHead('link', 'rel', 'apple-touch-icon', {href: head.touchIcon});
  // Only the build-time title; titles set later by the navigation stay untouched.
  if (document.title === initialTitle) document.title = head.name;
};

if (isBrowser) {
  const initialTitle = document.title;
  const url = manifestUrlFor(env?.API_ENTRYPOINT, window.location.host);
  if (url && typeof fetch === 'function') {
    fetch(url, {credentials: 'omit'})
      .then(response => (response.ok ? response.json() : null))
      .then(manifest => applyManifest(url, manifest, initialTitle))
      .catch(() => {});
  }

  const updates = createPwaUpdateStore(window);
  window.coPwa = updates;

  if (window.isSecureContext && navigator.serviceWorker) {
    window.addEventListener('load', () => {
      // updateViaCache 'none': the worker and /pwa-sw.js are always revalidated on update checks.
      navigator.serviceWorker
        .register(SERVICE_WORKER_URL, {updateViaCache: 'none'})
        .then(registration => updates.track(registration))
        .catch(() => {});
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') updates.checkForUpdate();
    });
  }
}
