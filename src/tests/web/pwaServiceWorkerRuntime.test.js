/**
 * Runtime of the offline shell (public/pwa-sw.js, app-community#2107) with fake caches and network:
 * install precache, offline reload, the "Sem conexão" page and the controlled update.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../../public/pwa-sw.js'), 'utf8');
const ORIGIN = 'https://app.example.com';
const INDEX = '<html><script src="/_expo/static/js/web/index-aaa.js"></script></html>';

class FakeResponse {
  constructor(body = '', {status = 200, headers = {}} = {}) {
    this.body = body;
    this.status = status;
    this.ok = status >= 200 && status < 300;
    this.type = 'basic';
    const map = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    this.headers = {get: name => map[name.toLowerCase()] || null};
  }
  clone() {
    return new FakeResponse(this.body, {status: this.status, headers: {'content-type': this.headers.get('content-type') || ''}});
  }
  text() {
    return Promise.resolve(this.body);
  }
}

const keyOf = request => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;

const fakeCaches = () => {
  const stores = new Map();
  const open = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return Promise.resolve({
      put: (request, response) => Promise.resolve(store.set(keyOf(request), response)),
      match: request => Promise.resolve(store.get(keyOf(request))),
      keys: () => Promise.resolve([...store.keys()]),
      delete: key => Promise.resolve(store.delete(key)),
    });
  };
  return {
    stores,
    open,
    keys: () => Promise.resolve([...stores.keys()]),
    delete: name => Promise.resolve(stores.delete(name)),
  };
};

const load = ({caches = fakeCaches(), online = true} = {}) => {
  const listeners = {};
  const network = {online};
  const self = {
    addEventListener: (type, listener) => {(listeners[type] ||= []).push(listener);},
    skipWaiting: jest.fn(() => Promise.resolve()),
    clients: {claim: jest.fn(() => Promise.resolve())},
    location: {origin: ORIGIN},
    caches,
  };
  const fetch = jest.fn(request => {
    if (!network.online) return Promise.reject(new TypeError('offline'));
    const pathname = keyOf(request);
    // Like Cloudflare Pages: SPA routes answer index.html.
    if (pathname === '/' || request?.mode === 'navigate') return Promise.resolve(new FakeResponse(INDEX, {headers: {'content-type': 'text/html'}}));
    return Promise.resolve(new FakeResponse(`body of ${pathname}`, {headers: {'content-type': 'text/plain'}}));
  });
  vm.runInNewContext(source, {self, fetch, URL, Response: FakeResponse, Promise});
  const dispatch = async (type, event) => {
    let pending = Promise.resolve();
    let answer;
    await listeners[type][0]({
      ...event,
      waitUntil: promise => {pending = promise;},
      respondWith: promise => {answer = promise;},
    });
    await pending;
    return answer && (await answer);
  };
  return {self, fetch, caches, network, dispatch};
};

const navigation = pathname => ({request: {url: `${ORIGIN}${pathname}`, method: 'GET', mode: 'navigate', cache: 'default', headers: {has: () => false}}});

describe('offline shell runtime (#2107)', () => {
  it('precaches the shell, its bundles and the PWA files on the first install, then activates at once', async () => {
    const sw = load();
    await sw.dispatch('install', {});
    const shell = sw.caches.stores.get('co-pwa-shell-v1');
    const statics = sw.caches.stores.get('co-pwa-static-v1');
    expect(shell.get('/').body).toBe(INDEX);
    expect(statics.has('/_expo/static/js/web/index-aaa.js')).toBe(true);
    expect(statics.has('/manifest.webmanifest')).toBe(true);
    expect(statics.has('/pwa/icon-maskable-512.png')).toBe(true);
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('waits for "Atualizar" when a cache already exists (controlled update)', async () => {
    const caches = fakeCaches();
    await caches.open('co-pwa-shell-v1');
    const sw = load({caches});
    await sw.dispatch('install', {});
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    await sw.dispatch('message', {data: {type: 'SKIP_WAITING'}});
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('installs even when the network fails, so push keeps working', async () => {
    const sw = load({online: false});
    await expect(sw.dispatch('install', {})).resolves.toBeUndefined();
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });

  it('reloads offline from the last saved shell, or answers the "Sem conexão" page', async () => {
    const sw = load();
    const online = await sw.dispatch('fetch', navigation('/orders/1'));
    expect(online.body).toBe(INDEX);
    await new Promise(resolve => setTimeout(resolve, 0)); // background cache write
    sw.network.online = false;
    const offline = await sw.dispatch('fetch', navigation('/orders/1'));
    expect(offline.body).toBe(INDEX);

    const empty = load({online: false});
    const page = await empty.dispatch('fetch', navigation('/'));
    expect(page.status).toBe(503);
    expect(page.body).toContain('Sem conexão');
  });

  it('drops caches of older versions on activate', async () => {
    const caches = fakeCaches();
    await caches.open('co-pwa-shell-v0');
    await caches.open('other-app-cache');
    const sw = load({caches});
    await sw.dispatch('activate', {});
    expect(caches.stores.has('co-pwa-shell-v0')).toBe(false);
    expect(caches.stores.has('other-app-cache')).toBe(true);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });
});
