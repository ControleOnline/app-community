// fluxo: device-configuracao | tela: Detalhe do aparelho (DeviceDetail) — bloco ui-ppc#116 (ui-common#289–#294)
// Opens the devices list, enters (via its type chip) the first DISPLAY device of the test company (the PCP display, where
// the label printer section lives) and captures the whole detail: header icons and "?", theme-coloured
// switches, single-border lists, "Impressora fixa deste aparelho" with the current printer, "Sim/Não" with
// accent and the labels warning when there is no printer. Read-only: nothing is saved.
// ui-common#290: header icons and "?" must reach 3:1 on the button, "?" at 19px, pt-BR labels.
// ui-common#291: switch thumbs follow the company theme, never react-native-web's teal #009688.
// ui-common#292: each <select> draws no border/outline/arrow of its own; the rounded wrapper is the only
// border and shows the theme focus (inputFocusBorder + halo) when the list gets focus.
// ui-common#293: "Não" and the other device detail/list texts keep their pt-BR accents.
// ui-common#294: with label printing on, the notice says which printer the labels use (green) or what is
// missing (yellow, also when the chosen printer was removed); on DISPLAY "Impressão de Preparo" in the
// warning is a link that scrolls to that section and highlights it.
// ui-common#289: "Impressora fixa deste aparelho" opens with the saved `printer`, lists the groups
// "Ligadas a este aparelho" / "Outras impressoras da empresa", and the line under "Pode trocar de
// impressora?" says what the print button does. A held-then-aborted save shows "Salvando…", then the
// inline error with the list back on the saved value (nothing is persisted).
const {screenSmoke} = require('../support/screen.cjs');

// react-native-web default activeThumbColor (the teal thumb from ui-common#291).
const RNW_DEFAULT_THUMB = 'rgb(0, 150, 136)';

// RNW renders <div root><div track/><div thumb/><input role="switch"/></div>; reads each colored layer.
async function readSwitchColors(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('input[role="switch"]')].map(input => {
      const layers = [...(input.parentElement?.children || [])]
        .filter(node => node !== input)
        .map(node => getComputedStyle(node).backgroundColor)
        .filter(color => color && color !== 'rgba(0, 0, 0, 0)');
      return {checked: input.checked, disabled: input.disabled, layers};
    }),
  );
}

// ui-common#292: native <select> styles plus its rounded wrapper (the only visible border).
async function readSelectBorders(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('select')].map(select => {
      const own = getComputedStyle(select);
      const wrap = getComputedStyle(select.parentElement);
      return {
        selectBorder: own.borderTopWidth,
        selectOutline: own.outlineStyle,
        selectAppearance: own.appearance || own.webkitAppearance,
        wrapBorder: wrap.borderTopWidth,
        wrapRadius: wrap.borderTopLeftRadius,
        wrapColor: wrap.borderTopColor,
        wrapShadow: wrap.boxShadow,
        // DevicePickerField draws its own chevron next to the <select>; other pickers keep the native arrow.
        appChevron: select.parentElement.children.length > 1,
      };
    }),
  );
}

async function expectSingleBorder(expect, selects) {
  for (const item of selects) {
    expect(item.selectBorder, `select own border ${JSON.stringify(item)}`).toBe('0px');
    expect(item.selectOutline, `select own outline ${JSON.stringify(item)}`).toBe('none');
    if (item.appChevron) {
      expect(item.selectAppearance, `select native arrow ${JSON.stringify(item)}`).toBe('none');
    }
    expect(item.wrapBorder, `wrapper border ${JSON.stringify(item)}`).not.toBe('0px');
    expect(parseFloat(item.wrapRadius), `wrapper rounded ${JSON.stringify(item)}`).toBeGreaterThan(0);
  }
}

// Focus without changing the value: the wrapper border takes the focus colour and the halo appears.
async function selectFocus(page, expect) {
  const before = await readSelectBorders(page);
  if (!before.length) return 'no select on this device detail';
  const index = before.findIndex(item => item.appChevron);
  if (index < 0) return 'no DevicePickerField select on this device detail';
  const select = page.locator('select').nth(index);
  await select.scrollIntoViewIfNeeded().catch(() => {});
  await select.focus();
  await expect
    .poll(async () => (await readSelectBorders(page))[index]?.wrapShadow, {timeout: 5000, message: 'focus halo'})
    .not.toBe('none');
  const after = (await readSelectBorders(page))[index];
  console.log(`[aparelho-detalhe] select focus ${JSON.stringify({before: before[index], after})}`);
  await expectSingleBorder(expect, [after]);
  expect(after.wrapShadow, 'focus halo on the wrapper').not.toBe('none');
  expect(after.wrapColor, 'focus changes the wrapper border colour').not.toBe(before[index].wrapColor);
  return true;
}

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

// ui-common#290: header icons and the "?" are drawn ON the filled button, so their color must reach
// 3:1 against the button background in the company theme (icons = UI components, "?" = 19px bold).
const ON_BUTTON_LABELS = ['Editar nome', 'Copiar configurações de outro aparelho', 'Excluir aparelho'];

async function readOnButtonContrast(page) {
  return page.evaluate(labels => {
    const rgb = value => (String(value).match(/[\d.]+/g) || []).slice(0, 4).map(Number);
    const lum = ([r, g, b]) =>
      [r, g, b]
        .map(v => v / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((acc, c, i) => acc + c * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => {
      const [l1, l2] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };
    const glyphOf = button =>
      [...button.querySelectorAll('*')].reverse().find(node => node.textContent.trim()) || button;
    const measure = (button, name) => {
      const bg = getComputedStyle(button).backgroundColor;
      const glyph = glyphOf(button);
      const style = getComputedStyle(glyph);
      return {name, bg, fg: style.color, fontSize: style.fontSize, ratio: Number(ratio(style.color, bg).toFixed(2))};
    };
    const header = labels
      .map(label => document.querySelector(`[aria-label="${label}"]`))
      .map((button, i) => (button ? measure(button, labels[i]) : {name: labels[i], missing: true}));
    const help = [...document.querySelectorAll('[role="button"]')]
      .filter(node => node.textContent.trim() === '?')
      .map(button => measure(button, '?'));
    return {header, help};
  }, ON_BUTTON_LABELS);
}

async function ready(page, expect) {
  const found = {configs: null};
  watchDeviceConfigs(page, found);
  await page.goto(LIST_ROUTE, {waitUntil: 'domcontentloaded'});
  await expect.poll(() => Boolean(found.configs), {timeout: 30000, message: 'device list loaded'}).toBe(true);

  const configs = found.configs;
  const target =
    configs.find(config => PREFERRED_TYPES.includes(String(config.type || '').toUpperCase())) || configs[0];
  // The card name does not navigate; the type chip (testID device-config-<configId>) opens the detail
  // (ui-ppc#116 QA retest). The direct route stays as a fallback when the chip is off-screen.
  const configId = String(target.id || target['@id'] || '').split('/').pop();
  const chip = page.getByTestId(`device-config-${configId}`).first();
  await chip.scrollIntoViewIfNeeded({timeout: 15000}).catch(() => {});
  // ui-common#293: device list card badge "Impressora Não" and the counter "configuração(ões)".
  await expect(page.getByText(/Impressora Nao\b|configuracao\(oes\)|ainda nao possui|hostname nao configurado/), 'device list texts with accents').toHaveCount(0);
  if (await chip.isVisible().catch(() => false)) {
    await chip.click();
  }
  const opened = await page.waitForURL(/device-detail/, {timeout: 15000}).then(() => true, () => false);
  if (!opened) {
    console.log(`[aparelho-detalhe] chip device-config-${configId} did not open the detail; using the route`);
    await page.goto(`/device-detail?deviceId=${deviceIdOf(target.device)}`, {waitUntil: 'domcontentloaded'});
    await page.waitForURL(/device-detail/, {timeout: 30000});
  }
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  await expect(page.getByText(/Nao\b/), '"Não" with accent').toHaveCount(0);
  // ui-common#293: the other device detail labels keep their accents too.
  await expect(
    page.getByText(/Impressao automatica|Modo de operacao|Fechamento diario|URL do audio|destino de impressao|politica de ordem|Nao foi possivel/),
    'device detail labels with pt-BR accents',
  ).toHaveCount(0);

  await expect(page.getByLabel('Excluir aparelho'), 'delete button with pt-BR label').toBeVisible({timeout: 30000});
  // ui-ppc#116 Design/UX: the phone bottom bar reads "Início" / "Perfil" (translation rows), not English.
  await expect(page.getByText(/^(Home|Profile)$/), 'bottom bar labels in pt-BR').toHaveCount(0);
  const contrast = await readOnButtonContrast(page);
  console.log(`[aparelho-detalhe] on-button contrast ${JSON.stringify(contrast)}`);
  for (const item of contrast.header) {
    expect(item.missing, `header button "${item.name}" present`).toBeFalsy();
    expect(item.ratio, `"${item.name}" icon ${item.fg} on ${item.bg}`).toBeGreaterThanOrEqual(3);
  }
  expect(contrast.help.length, 'section "?" buttons rendered').toBeGreaterThan(0);
  for (const item of contrast.help) {
    expect(item.ratio, `"?" ${item.fg} on ${item.bg}`).toBeGreaterThanOrEqual(3);
    expect(item.fontSize, '"?" is 19px').toBe('19px');
  }

  const switches = await readSwitchColors(page);
  console.log(`[aparelho-detalhe] switch colors ${JSON.stringify(switches)}`);
  expect(switches.length, 'device detail switches rendered').toBeGreaterThan(0);
  for (const item of switches) {
    expect(item.layers, `switch layers ${JSON.stringify(item)} avoid RNW teal`).not.toContain(RNW_DEFAULT_THUMB);
  }
  const selects = await readSelectBorders(page);
  console.log(`[aparelho-detalhe] select borders ${JSON.stringify(selects)}`);
  await expectSingleBorder(expect, selects);

  const on = switches.filter(item => item.checked && !item.disabled);
  for (const item of on) {
    // Track and thumb must differ so the "on" state reads (thumb over the company-colored track).
    expect(new Set(item.layers).size, `on switch track/thumb differ ${JSON.stringify(item)}`).toBeGreaterThan(1);
  }
}

// ui-common#291 "on" state without persisting anything: every write is held and then aborted, so the
// switch shows its optimistic "on" colors for the capture and the device config stays unchanged.
async function switchOn(page, expect) {
  const switches = await readSwitchColors(page);
  const index = switches.findIndex(item => !item.checked && !item.disabled);
  if (index < 0) return 'no enabled switch turned off on this device';

  await page.route('**/*', async route => {
    if (route.request().method() === 'GET') return route.continue();
    await new Promise(resolve => setTimeout(resolve, 15000));
    return route.abort().catch(() => {});
  });
  await page.locator('input[role="switch"]').nth(index).click({force: true});
  await expect
    .poll(async () => (await readSwitchColors(page))[index]?.checked, {timeout: 5000, message: 'switch turned on'})
    .toBe(true);

  const item = (await readSwitchColors(page))[index];
  console.log(`[aparelho-detalhe] switch on ${JSON.stringify(item)}`);
  expect(item.layers, `on switch ${JSON.stringify(item)} avoids RNW teal`).not.toContain(RNW_DEFAULT_THUMB);
  expect(new Set(item.layers).size, `on switch track/thumb differ ${JSON.stringify(item)}`).toBeGreaterThan(1);
  return true;
}

// ui-common#294: reads the label printer notice; when it carries the link, follows it (scroll only).
async function labelPrinterNotice(page, expect) {
  const notice = page.getByTestId('device-label-printer-notice');
  if (!(await notice.count())) return 'label printing is off on this device (no notice)';
  await notice.scrollIntoViewIfNeeded().catch(() => {});
  // innerText comes back empty for this RNW notice; textContent starts with the Feather icon glyph.
  const text = ((await notice.textContent()) || '').replace(/^[^\p{L}]+/u, '').trim();
  console.log(`[aparelho-detalhe] label printer notice: ${text}`);
  expect(text, 'notice says where the labels go or what is missing').toMatch(
    /^As etiquetas vão para: |^Nenhuma impressora para as etiquetas\.|^A impressora escolhida para este aparelho \(.+\) não foi encontrada\./,
  );
  const link = page.getByTestId('device-label-printer-notice-link');
  if (!(await link.count())) {
    expect(text, 'a warning on a DISPLAY device links to Impressão de Preparo').toMatch(/^As etiquetas vão para: /);
    return true;
  }
  await expect(link, 'link text').toHaveText('Impressão de Preparo');
  await link.click();
  const section = page.getByTestId('device-preparation-printing-section');
  await expect(section, 'Impressão de Preparo reached').toBeInViewport({timeout: 5000});
  await expect
    .poll(() => section.evaluate(node => getComputedStyle(node).backgroundColor), {timeout: 3000, message: 'highlight'})
    .not.toBe('rgba(0, 0, 0, 0)');
  return true;
}

// ui-common#289: fixed printer field, behavior line and the failed-save revert (write aborted).
async function fixedPrinter(page, expect) {
  const field = page.getByTestId('device-fixed-printer-field');
  if (!(await field.count())) return 'no Impressão de Preparo on this device (not a DISPLAY)';
  await field.scrollIntoViewIfNeeded().catch(() => {});
  await expect(field.getByText('Impressora fixa deste aparelho'), 'fixed printer label').toBeVisible();
  const select = page.getByTestId('device-display-printer-picker');
  const options = await select.evaluate(node =>
    [...node.options].map(option => ({value: option.value, label: option.label || option.text, disabled: option.disabled})),
  );
  const saved = await select.inputValue();
  console.log(`[aparelho-detalhe] fixed printer saved="${saved}" options ${JSON.stringify(options)}`);
  expect(options[0], 'first option clears the fixed printer').toMatchObject({value: '', label: 'Nenhuma (sem impressora fixa)'});
  const headers = options.filter(option => option.value.startsWith('__group-'));
  for (const header of headers) expect(header.disabled, `group header ${header.label} not selectable`).toBe(true);
  expect(headers.map(header => header.label).join(' ')).toMatch(/Ligadas a este aparelho|Outras impressoras da empresa|^$/);

  const behavior = page.getByTestId('device-print-button-behavior');
  const text = ((await behavior.textContent()) || '').replace(/^[^\p{L}]+/u, '').trim();
  console.log(`[aparelho-detalhe] print button behavior: ${text}`);
  expect(text, 'line under "Pode trocar de impressora?"').toMatch(
    saved
      ? /^O botão Imprimir usa sempre .+, sem perguntar\.$|^O botão Imprimir abre a escolha de impressora, com .+ marcada\.$/
      : /^Sem impressora fixa, o display imprime na impressora padrão da empresa\.|^O botão Imprimir abre a escolha de impressora\.$/,
  );

  const target = options.find(option => !option.disabled && option.value !== saved);
  if (!target) return 'only one selectable option (no revert probe)';
  await page.route('**/*', async route => {
    if (route.request().method() === 'GET') return route.continue();
    await new Promise(resolve => setTimeout(resolve, 4000));
    return route.abort().catch(() => {});
  });
  await select.selectOption(target.value);
  await expect(field.getByText('Salvando…'), 'saving state').toBeVisible({timeout: 3000});
  await expect(page.getByTestId('device-fixed-printer-error'), 'inline save error').toBeVisible({timeout: 15000});
  await expect(select, 'list back on the saved value').toHaveValue(saved);
  await expect(page.getByTestId('device-fixed-printer-error-action'), 'retry action').toHaveText('Tentar de novo');
  await page.unrouteAll({behavior: 'ignoreErrors'});
  return true;
}

screenSmoke({
  name: 'aparelho-detalhe',
  title: 'Detalhe do aparelho (display)',
  route: LIST_ROUTE,
  ready,
  steps: [
    {name: 'lista-com-foco', title: 'Lista de seleção com foco (sem salvar)', run: selectFocus},
    {name: 'aviso-etiquetas', title: 'Aviso da impressora das etiquetas e link para Impressão de Preparo', run: labelPrinterNotice},
    {name: 'impressora-fixa', title: 'Impressora fixa, linha do botão Imprimir e erro ao salvar (sem salvar)', run: fixedPrinter},
    {name: 'interruptor-ligado', title: 'Interruptor ligado (sem salvar)', run: switchOn},
  ],
});
