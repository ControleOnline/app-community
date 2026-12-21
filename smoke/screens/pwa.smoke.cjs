// fluxo: usuario-permissao | tela: SignInPage (sem sessão) — app-community#2107
// Installable web app on the published front: same-origin manifest/worker/icons are real files
// (never the SPA index.html fallback), the worker controls the page, the shell is cached, an offline
// reload still opens the app and Chromium reports no installability error.
const fs = require('fs');
const path = require('path');
const {test, expect} = require('playwright/test');
const {resultsDir} = require('../support/env.cjs');

const NO_SESSION = {cookies: [], origins: []};

test.describe('PWA: manifest, service worker e offline', () => {
  test.use({storageState: NO_SESSION});

  test('pwa files are served with the right types', async ({request}) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.status()).toBe(200);
    expect(manifest.headers()['content-type']).toMatch(/application\/manifest\+json/);
    const body = await manifest.json();
    expect(body.start_url).toBe('/');
    expect(body.scope).toBe('/');
    expect(body.display).toBe('standalone');

    const worker = await request.get('/firebase-messaging-sw.js');
    expect(worker.headers()['content-type']).toMatch(/javascript/);
    expect(await worker.text()).toContain("importScripts('/pwa-sw.js')");
    expect((await request.get('/pwa-sw.js')).headers()['content-type']).toMatch(/javascript/);

    for (const icon of body.icons) {
      const response = await request.get(icon.src);
      expect(response.status(), icon.src).toBe(200);
      expect(response.headers()['content-type'], icon.src).toMatch(/^image\/png/);
    }
  });

  test('installable, cached shell and offline reload', async ({page, context, browserName}, testInfo) => {
    test.skip(browserName !== 'chromium', 'installability is reported by Chromium');
    await page.goto('/', {waitUntil: 'load'});
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, {timeout: 30000});

    const cdp = await context.newCDPSession(page);
    const {installabilityErrors} = await cdp.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);

    const shell = await page.evaluate(async () => {
      const cache = await caches.open('co-pwa-shell-v1');
      return !!(await cache.match('/'));
    });
    expect(shell).toBe(true);

    await context.setOffline(true);
    await page.reload({waitUntil: 'load'});
    await expect(page.locator('#root')).toBeAttached();
    const dir = path.join(resultsDir, 'screens');
    fs.mkdirSync(dir, {recursive: true});
    await page.screenshot({path: path.join(dir, `pwa-offline-${testInfo.project.name}.png`)});
    await context.setOffline(false);
  });
});
