// fluxo: usuario-permissao | tela: AppUpdateGate (aviso de versão / bloqueio por versão mínima) — app-community#2258
// Real front, no session needed (the gate wraps every screen, the login included):
// 1. the published health.json carries version + min_version and the app opens with nothing on the
//    work screen (the published front is at or above its own minimum: state "Atualizado");
// 2. the block: the environment can't be put below its own minimum without breaking it for everyone,
//    so only the min_version field of the real health.json answer is raised above the running
//    version (route.fetch + fulfill; every other request is real). The full screen replaces the app,
//    the "?" sheet explains the steps and "Atualizar agora" reloads the page.
const fs = require('fs');
const path = require('path');
const {test, expect} = require('playwright/test');
const {resultsDir} = require('../support/env.cjs');

const NO_SESSION = {cookies: [], origins: []};
const VERSION = /^\d+(\.\d+)*$/;

const capture = async (page, testInfo, step) => {
  const dir = path.join(resultsDir, 'screens');
  fs.mkdirSync(dir, {recursive: true});
  await page.screenshot({path: path.join(dir, `atualizacao-app-${step}-${testInfo.project.name}.png`), fullPage: true});
};

const bump = version => {
  const parts = String(version).split('.').map(Number);
  parts[parts.length - 1] += 1;
  return parts.join('.');
};

test.describe('Atualização do app: aviso e bloqueio por versão mínima', () => {
  test.use({storageState: NO_SESSION});

  test('atualizado: health.json publica a versão e a mínima, sem aviso na tela', async ({page, request}, testInfo) => {
    const response = await request.get(`/health.json?_=${Date.now()}`);
    expect(response.status()).toBe(200);
    const health = await response.json();
    expect(health.version).toMatch(VERSION);
    expect(health.min_version).toMatch(VERSION);

    await page.goto('/', {waitUntil: 'load'});
    await expect(page.locator('#root')).toBeAttached();
    await page.waitForTimeout(4000);
    await expect(page.getByTestId('app-update-blocked')).toHaveCount(0);
    await expect(page.getByText('Atualize o app para continuar')).toHaveCount(0);
    await capture(page, testInfo, 'atualizado');
  });

  test('bloqueio: versão abaixo da mínima troca o app pela tela de atualização', async ({page}, testInfo) => {
    let running = null;
    await page.route(/\/health\.json(\?.*)?$/, async route => {
      const real = await route.fetch();
      const json = await real.json();
      running = json.version;
      await route.fulfill({response: real, json: {...json, min_version: bump(json.version)}});
    });

    await page.goto('/', {waitUntil: 'load'});
    const blocked = page.getByTestId('app-update-blocked');
    await expect(blocked).toBeVisible({timeout: 30000});
    await expect(page.getByText('Atualize o app para continuar')).toBeVisible();
    await expect(
      page.getByText('Esta versão não funciona mais com o sistema. A atualização leva cerca de 1 minuto.'),
    ).toBeVisible();
    await expect(page.getByText('Neste aparelho', {exact: true})).toBeVisible();
    await expect(page.getByText('Disponível', {exact: true})).toBeVisible();
    expect(running).toMatch(VERSION);
    await expect(page.getByTestId('app-update-current-version')).toHaveText(running);
    await expect(page.getByTestId('app-update-update-now')).toHaveText('Atualizar agora');
    await expect(page.getByTestId('app-update-support')).toHaveText('Falar com o suporte');
    // Never a raw key, build number or commit on the block.
    await expect(blocked).not.toContainText(/versionCode|commit|built_at/);
    await capture(page, testInfo, 'bloqueio');

    await page.getByTestId('app-update-help-button').click();
    await expect(page.getByText('Como atualizar', {exact: true})).toBeVisible();
    await expect(page.getByText('Toque em Atualizar agora.')).toBeVisible();
    await capture(page, testInfo, 'bloqueio-ajuda');
    await page.getByText('Fechar', {exact: true}).click();
    await expect(page.getByText('Como atualizar', {exact: true})).toHaveCount(0);

    const reloaded = page.waitForEvent('framenavigated', {timeout: 15000});
    await page.getByTestId('app-update-update-now').click();
    await reloaded;
    await expect(page.getByTestId('app-update-blocked')).toBeVisible({timeout: 30000});
  });
});
