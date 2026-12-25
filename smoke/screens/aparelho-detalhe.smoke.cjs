// fluxo: device-configuracao | tela: Detalhe do aparelho (DeviceDetail) — bloco ui-ppc#116 (ui-common#289–#294)
// Opens the devices list, enters the first DISPLAY device of the test company (the PCP display, where
// the label printer section lives) and captures the whole detail: header icons and "?", theme-coloured
// switches, single-border lists, "Impressora deste aparelho" with the current printer, "Sim/Não" with
// accent and the labels warning when there is no printer. Read-only: nothing is saved.
const {screenSmoke} = require('../support/screen.cjs');

const LIST_ROUTE = '/devices-index?store=device_config';
const PREFERRED_TYPES = ['DISPLAY', 'PPC'];

const memberOf = body => (body && (body.member || body['hydra:member'] || (Array.isArray(body) ? body : []))) || [];
const deviceIdOf = device => String(device?.id || device?.['@id'] || '').split('/').pop();

// The list request of the page itself already carries the company filter of the session.
function watchDeviceConfigs(page, found) {
  page.on('response', async response => {
    if (found.configs || !/\/device_configs(\?|$)/.test(response.url()) || !response.ok()) return;
    const body = await response.json().catch(() => null);
    const configs = memberOf(body).filter(config => config?.device);
    if (configs.length) found.configs = configs;
  });
}

async function ready(page, expect) {
  const found = {configs: null};
  watchDeviceConfigs(page, found);
  await page.goto(LIST_ROUTE, {waitUntil: 'domcontentloaded'});
  await expect.poll(() => Boolean(found.configs), {timeout: 30000, message: 'device list loaded'}).toBe(true);

  const configs = found.configs;
  const target =
    configs.find(config => PREFERRED_TYPES.includes(String(config.type || '').toUpperCase())) || configs[0];
  const alias = String(target.device.alias || '').trim();
  const row = alias ? page.getByText(alias, {exact: true}).first() : null;
  if (row && (await row.isVisible().catch(() => false))) {
    await row.click();
  } else {
    await page.goto(`/device-detail?deviceId=${deviceIdOf(target.device)}`, {waitUntil: 'domcontentloaded'});
  }
  await page.waitForURL(/device-detail/, {timeout: 30000});
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  await expect(page.getByText(/Nao\b/), '"Não" with accent').toHaveCount(0);
}

screenSmoke({
  name: 'aparelho-detalhe',
  title: 'Detalhe do aparelho (display)',
  route: LIST_ROUTE,
  ready,
});
