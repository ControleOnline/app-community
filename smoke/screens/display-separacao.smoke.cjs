// fluxo: venda-producao | tela: Display de separação (DisplayDetails, tipo picking) — bloco ui-ppc#116
// Opens the displays list, enters the first picking display of the test company (or the picking layout
// by route) and captures: the list, the magnifier search left open (ui-ppc#71), the product lookup
// "Consulta" of a product with nothing to pick (ui-ppc#115), the "Código não reconhecido" screen for a
// code that is neither a product nor a label (ui-ppc#115) and the labels modal (ui-ppc#114).
// Also opens the camera modal and checks its translated state (ui-ppc#74, iPhone ZXing fallback).
// Nothing is picked, packed or printed. The only write is switching "Mostrar opções de impressão de
// etiquetas" on for the smoke's own browser device (a fresh device per run), so the modal can open.
const {screenSmoke} = require('../support/screen.cjs');

// Keyboard-wedge scanners type the code in a burst and end it with Enter (useKeyboardScanner).
const UNKNOWN_CODE = 'SMOKE000000000116';
const PICKING_CARD = /^SEPARA[ÇC][ÃA]O$/;
const PICKING_ROUTE = '/display-details?displayType=picking';
const SEARCH_LABEL = 'Buscar pelo SKU ou nome';
const SEARCH_PLACEHOLDER = 'Ex.: hub usb preto';
const BACK = 'Voltar à lista';
const PRINT_TOP = /^🖨 Imprimir etiquetas/;
const LABEL_PRINT_CONFIG_KEY = 'display-label-print-enabled';
const CAMERA_LABEL = 'Ler com a câmera';
const CAMERA_STATE = /Preparando a câmera|Não foi possível abrir a câmera|Permita o uso da câmera/;
const API_HEADERS =['api-token', 'authorization', 'device', 'device-type'];

// API address, session headers and company, read from the picking board request of the app itself.
const session = {base: '', provider: '', headers: null};

function watchPickingApi(page) {
  page.on('request', async request => {
    const url = request.url();
    if (session.base || !url.includes('/marketplace/picking?')) return;
    const headers = await request.allHeaders().catch(() => request.headers());
    session.base = url.split('/marketplace/picking')[0];
    session.provider = new URL(url).searchParams.get('provider_id') || '';
    session.headers = Object.fromEntries(Object.entries(headers).filter(([name]) => API_HEADERS.includes(name)));
  });
}

async function openPickingDisplay(page, expect) {
  const card = page.getByText(PICKING_CARD).first();
  const hasCard = await card.waitFor({state: 'visible', timeout: 15000}).then(() => true, () => false);
  if (hasCard) {
    await card.click();
    await page.waitForURL(/display-details/, {timeout: 30000});
  } else {
    await page.goto(PICKING_ROUTE, {waitUntil: 'domcontentloaded'});
  }
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  await expect(page.getByText(PICKING_CARD), 'the display opened instead of staying on the list').toHaveCount(0);
  // The header always shows the reader status; the list or its empty/loading state comes below.
  await expect(page.getByText('Leitor pronto').first(), 'picking header with the reader status').toBeVisible({timeout: 30000});
}

// Same call the device screen makes (DeviceLabelPrintSection): config of this browser device only.
async function enableLabelPrint(page) {
  if (!session.base || !session.provider || !session.headers?.device) return false;
  const response = await page.request.post(`${session.base}/device_configs/add-configs`, {
    headers: {...session.headers, 'content-type': 'application/json'},
    data: {
      device: session.headers.device,
      people: `/people/${session.provider}`,
      type: session.headers['device-type'] || 'DISPLAY',
      configs: JSON.stringify({[LABEL_PRINT_CONFIG_KEY]: '1'}),
    },
  }).catch(() => null);
  return Boolean(response && response.ok());
}

async function ready(page, expect) {
  // Desktop and phone projects can share a worker: every run reads its own device and session.
  Object.assign(session, {base: '', provider: '', headers: null});
  watchPickingApi(page);
  await openPickingDisplay(page, expect);
  await expect.poll(() => session.base, {timeout: 15000}).not.toBe('').catch(() => {});
  if (await enableLabelPrint(page)) {
    // The device config is read when the app starts: open the display again with it.
    await page.goto('/display-list', {waitUntil: 'domcontentloaded'});
    await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
    await openPickingDisplay(page, expect);
  }
}

// Any product of the test company: with an empty picking list it has nothing to pick (Consulta).
async function firstProductId(page) {
  if (!session.base || !session.provider) return null;
  for (const company of [session.provider, `/people/${session.provider}`]) {
    const response = await page.request
      .get(`${session.base}/products`, {
        headers: {...session.headers, accept: 'application/ld+json'},
        params: {company, type: 'product', itemsPerPage: 1},
      })
      .catch(() => null);
    if (!response || !response.ok()) continue;
    const body = await response.json().catch(() => null);
    const item = (body && (body['hydra:member'] || body.member || (Array.isArray(body) ? body : [])))?.[0];
    if (item && item.id) return item.id;
  }
  return null;
}

async function backToList(page) {
  const back = page.getByRole('button', {name: BACK}).last();
  if (await back.isVisible().catch(() => false)) await back.click();
}

async function blurAndScan(page, code) {
  // Keys typed into a focused input are ignored by the reader (ignoreEditableTargets).
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.keyboard.type(code, {delay: 5});
  await page.keyboard.press('Enter');
}

const waitForScan = page =>
  page
    .waitForResponse(response => response.url().includes('/marketplace/picking/scan'), {timeout: 10000})
    .then(() => true, () => false);

screenSmoke({
  name: 'display-separacao',
  title: 'Display de separação',
  route: '/display-list',
  ready,
  steps: [
    {
      name: 'busca-lupa',
      title: 'Busca pela lupa no topo (aberta)',
      run: async (page, expect) => {
        await page.getByLabel(SEARCH_LABEL).first().click();
        const field = page.getByPlaceholder(SEARCH_PLACEHOLDER);
        await expect(field, 'search field of the magnifier').toBeVisible();
        // A query shows the results (or the empty answer) in the capture; the modal stays open.
        await field.fill('a');
        return true;
      },
    },
    {
      name: 'consulta',
      title: 'Consulta de produto sem nada para separar',
      run: async (page, expect) => {
        await backToList(page);
        await expect(page.getByPlaceholder(SEARCH_PLACEHOLDER), 'search closed').toHaveCount(0);
        const productId = await firstProductId(page);
        if (!productId) return 'nenhum produto cadastrado na empresa de teste';
        const scanned = waitForScan(page);
        // Internal label of the product (PickingRules::parseInternalCode): P<id>.
        await blurAndScan(page, `P${productId}`);
        if (!(await scanned)) return 'leitor da separação inativo na empresa de teste';
        const banner = page.getByRole('alert').filter({hasText: /Consulta/}).first();
        const shown = await banner.waitFor({state: 'visible', timeout: 15000}).then(() => true, () => false);
        if (!shown) return `o produto P${productId} tem itens a separar (abriu a quantidade, não a Consulta)`;
        await expect(page.getByText('Estoque por galpão'), 'stock per warehouse').toBeVisible();
        return true;
      },
    },
    {
      name: 'codigo-nao-reconhecido',
      title: 'Código não reconhecido (nem produto nem etiqueta)',
      run: async (page, expect) => {
        await backToList(page);
        const scanned = waitForScan(page);
        await blurAndScan(page, UNKNOWN_CODE);
        if (!(await scanned)) return 'leitor da separação inativo na empresa de teste';
        const alert = page.getByRole('alert').filter({hasText: UNKNOWN_CODE}).first();
        await expect(alert, 'unknown code screen').toBeVisible({timeout: 15000});
        // ui-ppc#71: the result never carries a search field; the search lives in the header.
        await expect(alert.getByPlaceholder(SEARCH_PLACEHOLDER), 'no search field inside the result').toHaveCount(0);
        // Design/UX (ui-ppc#116): no search button inside the result either, only the header magnifier.
        await expect(alert.getByRole('button', {name: /Buscar pelo SKU/}), 'no search button inside the result').toHaveCount(0);
        return true;
      },
    },
    {
      name: 'etiquetas-do-dia',
      title: 'Modal Etiquetas de envio do dia',
      run: async (page, expect) => {
        await backToList(page);
        const button = page.getByText(PRINT_TOP).first();
        if (!(await button.isVisible().catch(() => false))) {
          return 'impressão de etiquetas desligada no dispositivo (não foi possível ligar pela API)';
        }
        await button.click();
        await expect(page.getByText(/Etiquetas de envio do dia/).first(), 'labels modal').toBeVisible();
        // ui-ppc#114: no DANFE section and no raw keys for the operator.
        await expect(page.getByText(/DANFE/i), 'no DANFE in the operator modal').toHaveCount(0);
        await expect(page.getByText(/Print On|Thermal80Hint/), 'no raw translation keys').toHaveCount(0);
        // ui-ppc#114: the company rule label-print-allow-printer-change is off by default, so the operator
        // never picks a printer and the old A4/thermal hint is gone from the top.
        await expect(page.getByText('Imprimir em', {exact: true}), 'no printer choice by default').toHaveCount(0);
        await expect(page.getByText(/A4 com 4 etiquetas por folha/), 'no layout hint').toHaveCount(0);
        // Every button stays inside the modal card (360 px phones, ui-ppc#114).
        const card = await page.getByLabel('Etiquetas de envio do dia').last().boundingBox();
        if (card) {
          for (const box of await page.getByLabel('Etiquetas de envio do dia').last().getByRole('button').evaluateAll(
            nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return {x: r.x, w: r.width}; }),
          )) {
            expect(box.x + box.w, 'button inside the modal').toBeLessThanOrEqual(card.x + card.width + 1);
          }
        }
        // Nothing to print (Design/UX, ui-ppc#116): a notice and only "Fechar", never a disabled button.
        if (await page.getByText('Todas as etiquetas de hoje já foram impressas.').isVisible().catch(() => false)) {
          await expect(page.getByText('O que imprimir'), 'no print options in the empty state').toHaveCount(0);
          await expect(page.getByRole('button', {name: 'Nenhuma etiqueta pendente'}), 'no disabled print button').toHaveCount(0);
          // QA retest (ui-ppc#116): no blank area between the summary and the notice.
          const titleBox = await page.getByText(/Etiquetas de envio do dia/).first().boundingBox();
          const noticeBox = await page.getByText('Nenhuma etiqueta pendente').first().boundingBox();
          if (titleBox && noticeBox) {
            const gap = noticeBox.y - (titleBox.y + titleBox.height);
            console.log(`[display-separacao] labels modal gap title→notice ${Math.round(gap)}px`);
            expect(gap, 'notice right below the summary').toBeLessThan(120);
          }
        }
        return true;
      },
    },
    {
      name: 'camera-modal',
      title: 'Modal Ler com a câmera (estado pt-BR, sem chave crua)',
      run: async (page, expect) => {
        // Close the labels modal of the previous step, if it is still open.
        await page.keyboard.press('Escape').catch(() => {});
        await backToList(page);
        const button = page.getByLabel(CAMERA_LABEL).first();
        if (!(await button.isVisible().catch(() => false))) return 'botão da câmera oculto (navegador sem entrada de vídeo)';
        await button.click();
        await expect(page.getByText(CAMERA_LABEL).last(), 'camera modal title').toBeVisible();
        // ui-ppc#74: the frame is never an open video without a state. Headless has no camera, so the
        // translated "preparing" or "unavailable"/"permission" text is what shows; a real phone reads.
        await expect(page.getByText(CAMERA_STATE).first(), 'translated camera state').toBeVisible({timeout: 15000});
        await expect(page.getByText(/preparingCamera|cameraUnavailable|cameraPermissionNeeded/), 'no raw keys').toHaveCount(0);
        // QA (ui-ppc#74): the flip label is visible and not painted in its own background colour.
        const flipLabel = page.getByText('Trocar câmera', {exact: false}).last();
        await expect(flipLabel, 'flip camera label').toBeVisible();
        const colors = await flipLabel.evaluate(node => {
          let bg = node;
          while (bg && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
          return {text: getComputedStyle(node).color, background: bg ? getComputedStyle(bg).backgroundColor : ''};
        });
        expect(colors.text, 'flip label colour differs from its background').not.toBe(colors.background);
        return true;
      },
    },
  ],
});
