/* global self, Response */
/*
 * Offline shell of the web app (app-community#2107), loaded with importScripts() by the single
 * service worker /firebase-messaging-sw.js (push lives there; this file only caches).
 *
 * Rules:
 * - Only same-origin GET requests of the front are handled. The API lives on another origin
 *   (api.controleonline.com and tenants), so authenticated API answers are never cached; requests
 *   carrying Authorization, opting out with cache:'no-store' or hitting a no-cache path pass through.
 * - Navigations are network-first: online users always get the current index.html. The last good
 *   shell is kept for offline reloads; with nothing saved the "Sem conexão" page is answered.
 * - Content-hashed bundles and assets (/_expo/static/, /assets/) are cache-first; manifest, icons
 *   and favicon are stale-while-revalidate.
 * - Updates are controlled: a new worker waits until the page asks for it ("Atualizar" posts
 *   {type: 'SKIP_WAITING'}); the page never reloads by itself. The first install, and the upgrade
 *   from the push-only worker that had no cache, activate at once because nothing is cached yet.
 *
 * The pure helpers are exported for src/tests/web/pwaServiceWorker.test.js.
 */
(function (scope) {
  var CACHE_PREFIX = 'co-pwa-';
  var SHELL_CACHE = CACHE_PREFIX + 'shell-v1';
  var STATIC_CACHE = CACHE_PREFIX + 'static-v1';
  var SHELL_KEY = '/';
  var STATIC_LIMIT = 250;
  var PRECACHE_URLS = [
    '/manifest.webmanifest',
    '/pwa/icon-192.png',
    '/pwa/icon-512.png',
    '/pwa/icon-maskable-512.png',
    '/pwa/apple-touch-icon.png',
    '/favicon.ico',
  ];
  // Always fresh from the network (monitoring and the worker scripts themselves).
  var NETWORK_ONLY_PATHS = ['/health.json', '/firebase-messaging-sw.js', '/pwa-sw.js'];
  var IMMUTABLE_PREFIXES = ['/_expo/static/', '/assets/'];
  var REVALIDATE_PATHS = ['/manifest.webmanifest', '/favicon.ico'];
  var REVALIDATE_PREFIXES = ['/pwa/'];
  var BUNDLE_PATTERN = /\/_expo\/static\/[^"'\s)]+\.(?:js|css)/g;

  var startsWithAny = function (value, prefixes) {
    return prefixes.some(function (prefix) {
      return value.indexOf(prefix) === 0;
    });
  };

  /**
   * How the worker answers one request: 'navigate', 'cache-first', 'revalidate' or null (not
   * handled: the browser goes to the network as if there were no worker).
   */
  var requestStrategy = function (request, origin) {
    if (!request || request.method !== 'GET') return null;
    var url;
    try {
      url = new URL(request.url);
    } catch (e) {
      return null;
    }
    if (url.origin !== origin) return null; // API and third parties: never cached.
    if (request.cache === 'no-store') return null;
    var headers = request.headers;
    if (headers && typeof headers.has === 'function' && headers.has('authorization')) return null;
    if (NETWORK_ONLY_PATHS.indexOf(url.pathname) !== -1) return null;
    if (request.mode === 'navigate') return 'navigate';
    if (startsWithAny(url.pathname, IMMUTABLE_PREFIXES)) return 'cache-first';
    if (REVALIDATE_PATHS.indexOf(url.pathname) !== -1 || startsWithAny(url.pathname, REVALIDATE_PREFIXES)) {
      return 'revalidate';
    }
    return null;
  };

  /** Same-origin bundle URLs referenced by an index.html (the shell precached on install). */
  var shellAssetUrls = function (html) {
    var found = String(html || '').match(BUNDLE_PATTERN) || [];
    return found.filter(function (url, index) {
      return found.indexOf(url) === index;
    });
  };

  // pt-BR copy of the prototype (app-community#2107); the i18n store is not available in a worker.
  var OFFLINE_HTML =
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<meta name="theme-color" content="#00BAB1"><title>Sem conexão</title>'
    + '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;'
    + 'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F4F7FA;color:#1F2933}'
    + 'main{max-width:360px;padding:24px;text-align:center}h1{font-size:20px;margin:16px 0 8px}'
    + 'p{font-size:15px;line-height:1.5;color:#52606D;margin:0 0 24px}'
    + 'button{min-height:44px;padding:0 24px;border:0;border-radius:8px;background:#00BAB1;color:#fff;'
    + 'font-size:15px;font-weight:600;cursor:pointer}button:focus-visible{outline:3px solid #1F2933;outline-offset:2px}'
    + '</style></head><body><main><img src="/pwa/icon-192.png" width="72" height="72" alt="">'
    + '<h1>Sem conexão</h1><p>Não foi possível abrir o app. Confira a internet e tente de novo.</p>'
    + '<button type="button" onclick="location.reload()">Tentar de novo</button></main></body></html>';

  var api = {
    CACHE_PREFIX: CACHE_PREFIX,
    SHELL_CACHE: SHELL_CACHE,
    STATIC_CACHE: STATIC_CACHE,
    PRECACHE_URLS: PRECACHE_URLS,
    OFFLINE_HTML: OFFLINE_HTML,
    requestStrategy: requestStrategy,
    shellAssetUrls: shellAssetUrls,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (!scope || typeof scope.addEventListener !== 'function' || typeof scope.caches === 'undefined') {
    return;
  }

  var caches = scope.caches;
  var ok = function (response) {
    return !!response && response.ok && response.type !== 'opaque';
  };

  var trimCache = function (name, limit) {
    return caches.open(name).then(function (cache) {
      return cache.keys().then(function (keys) {
        var excess = keys.length - limit;
        if (excess <= 0) return undefined;
        // Cache keys keep insertion order: drop the oldest entries.
        return Promise.all(keys.slice(0, excess).map(function (key) {
          return cache.delete(key);
        }));
      });
    });
  };

  // Every failure is swallowed: an install error would also drop the push worker.
  var precache = function () {
    return Promise.all([caches.open(SHELL_CACHE), caches.open(STATIC_CACHE)])
      .then(function (opened) {
        var shell = opened[0];
        var statics = opened[1];
        var saveStatic = function (url) {
          return fetch(url, {cache: 'no-cache'})
            .then(function (response) {
              return ok(response) ? statics.put(url, response) : undefined;
            })
            .catch(function () {});
        };
        var html = fetch(SHELL_KEY, {cache: 'no-cache'})
          .then(function (response) {
            if (!ok(response)) return undefined;
            return response.clone().text().then(function (text) {
              return shell.put(SHELL_KEY, response).then(function () {
                return Promise.all(shellAssetUrls(text).map(saveStatic));
              });
            });
          })
          .catch(function () {});
        return Promise.all([html].concat(PRECACHE_URLS.map(saveStatic)));
      })
      .catch(function () {});
  };

  var hasOwnCache = function () {
    return caches.keys().then(function (keys) {
      return keys.some(function (key) {
        return key.indexOf(CACHE_PREFIX) === 0;
      });
    });
  };

  scope.addEventListener('install', function (event) {
    event.waitUntil(
      hasOwnCache()
        .then(function (cachedBefore) {
          return precache().then(function () {
            if (!cachedBefore) return scope.skipWaiting();
            return undefined;
          });
        })
        .catch(function () {
          return scope.skipWaiting();
        }),
    );
  });

  scope.addEventListener('activate', function (event) {
    event.waitUntil(
      caches
        .keys()
        .then(function (keys) {
          return Promise.all(keys
            .filter(function (key) {
              return key.indexOf(CACHE_PREFIX) === 0 && key !== SHELL_CACHE && key !== STATIC_CACHE;
            })
            .map(function (key) {
              return caches.delete(key);
            }));
        })
        .catch(function () {})
        .then(function () {
          return scope.clients.claim();
        }),
    );
  });

  scope.addEventListener('message', function (event) {
    if (event && event.data && event.data.type === 'SKIP_WAITING') scope.skipWaiting();
  });

  var navigate = function (request) {
    return fetch(request)
      .then(function (response) {
        if (ok(response) && /text\/html/i.test(response.headers.get('content-type') || '')) {
          var copy = response.clone();
          caches.open(SHELL_CACHE).then(function (cache) {
            return cache.put(SHELL_KEY, copy);
          }).catch(function () {});
        }
        return response;
      })
      .catch(function () {
        return caches.open(SHELL_CACHE)
          .then(function (cache) {
            return cache.match(SHELL_KEY);
          })
          .then(function (cached) {
            return cached || new Response(OFFLINE_HTML, {
              status: 503,
              headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'},
            });
          });
      });
  };

  var cacheFirst = function (request) {
    return caches.open(STATIC_CACHE).then(function (cache) {
      return cache.match(request).then(function (cached) {
        if (cached) return cached;
        return fetch(request).then(function (response) {
          if (ok(response)) {
            cache.put(request, response.clone()).then(function () {
              return trimCache(STATIC_CACHE, STATIC_LIMIT);
            }).catch(function () {});
          }
          return response;
        });
      });
    });
  };

  var revalidate = function (request, event) {
    return caches.open(STATIC_CACHE).then(function (cache) {
      return cache.match(request).then(function (cached) {
        var network = fetch(request)
          .then(function (response) {
            if (ok(response)) return cache.put(request, response.clone()).then(function () {
              return response;
            });
            return response;
          });
        if (cached) {
          event.waitUntil(network.catch(function () {}));
          return cached;
        }
        return network;
      });
    });
  };

  scope.addEventListener('fetch', function (event) {
    var strategy = requestStrategy(event.request, scope.location.origin);
    if (strategy === 'navigate') event.respondWith(navigate(event.request));
    else if (strategy === 'cache-first') event.respondWith(cacheFirst(event.request));
    else if (strategy === 'revalidate') event.respondWith(revalidate(event.request, event));
  });
})(typeof self !== 'undefined' ? self : undefined);
