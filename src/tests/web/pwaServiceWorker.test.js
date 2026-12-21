/**
 * Request routing of the offline shell (public/pwa-sw.js, app-community#2107). Above all: nothing of
 * the authenticated API (another origin, Authorization header) is ever answered from the cache.
 */
const fs = require('fs');
const path = require('path');
const {OFFLINE_HTML, requestStrategy, shellAssetUrls} = require('../../../public/pwa-sw.js');

const ORIGIN = 'https://app.example.com';
const request = (url, {method = 'GET', mode = 'cors', cache = 'default', headers = {}} = {}) => ({
  url,
  method,
  mode,
  cache,
  headers: {has: name => Object.keys(headers).some(key => key.toLowerCase() === name.toLowerCase())},
});

describe('offline shell request strategy (#2107)', () => {
  it('serves navigations network-first and hashed bundles cache-first', () => {
    expect(requestStrategy(request(`${ORIGIN}/orders/12`, {mode: 'navigate'}), ORIGIN)).toBe('navigate');
    expect(requestStrategy(request(`${ORIGIN}/_expo/static/js/web/index-abc123.js`), ORIGIN)).toBe('cache-first');
    expect(requestStrategy(request(`${ORIGIN}/assets/node_modules/icons/Ionicons.abc.ttf`), ORIGIN)).toBe('cache-first');
    expect(requestStrategy(request(`${ORIGIN}/manifest.webmanifest`), ORIGIN)).toBe('revalidate');
    expect(requestStrategy(request(`${ORIGIN}/pwa/icon-192.png`), ORIGIN)).toBe('revalidate');
  });

  it('never handles the API, authenticated or non-GET requests', () => {
    expect(requestStrategy(request('https://api.example.com/people', {mode: 'navigate'}), ORIGIN)).toBeNull();
    expect(requestStrategy(request('https://api.example.com/_expo/static/x.js'), ORIGIN)).toBeNull();
    expect(requestStrategy(request(`${ORIGIN}/_expo/static/x.js`, {headers: {Authorization: 'Bearer x'}}), ORIGIN)).toBeNull();
    expect(requestStrategy(request(`${ORIGIN}/orders`, {method: 'POST', mode: 'navigate'}), ORIGIN)).toBeNull();
    expect(requestStrategy(request(`${ORIGIN}/_expo/static/x.js`, {cache: 'no-store'}), ORIGIN)).toBeNull();
  });

  it('leaves monitoring and the worker scripts to the network', () => {
    ['/health.json', '/firebase-messaging-sw.js', '/pwa-sw.js', '/index.html'].forEach(file => {
      expect(requestStrategy(request(`${ORIGIN}${file}`), ORIGIN)).toBeNull();
    });
  });

  it('finds the bundles of an exported index.html for the precache', () => {
    const html = '<script src="/_expo/static/js/web/index-1a2b.js" defer></script>'
      + '<link rel="stylesheet" href="/_expo/static/css/web-3c4d.css">'
      + '<script src="/_expo/static/js/web/index-1a2b.js"></script>';
    expect(shellAssetUrls(html)).toEqual(['/_expo/static/js/web/index-1a2b.js', '/_expo/static/css/web-3c4d.css']);
    expect(shellAssetUrls('')).toEqual([]);
  });

  it('has a pt-BR offline page with a retry action', () => {
    expect(OFFLINE_HTML).toContain('lang="pt-BR"');
    expect(OFFLINE_HTML).toContain('Sem conexão');
    expect(OFFLINE_HTML).toContain('Tentar de novo');
  });

  it('is loaded by the single push worker with a push-only fallback', () => {
    const worker = fs.readFileSync(path.resolve(__dirname, '../../../public/firebase-messaging-sw.js'), 'utf8');
    expect(worker).toMatch(/try \{\s*importScripts\('\/pwa-sw\.js'\);/);
    expect(worker).not.toMatch(/^self\.addEventListener\('install', \(\) => self\.skipWaiting\(\)\);/m);
  });
});
