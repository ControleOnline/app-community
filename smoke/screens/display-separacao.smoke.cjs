// fluxo: venda-producao | tela: Display de separação (DisplayDetails, tipo picking) — bloco ui-ppc#116
// Opens the displays list, enters the first picking display of the test company (or the picking layout
// by route) and captures: the list, the magnifier search (ui-ppc#71), the "Código não reconhecido"
// screen for a code that is neither a product nor a label (ui-ppc#115) and the labels modal (ui-ppc#114).
// Nothing is picked, packed or printed: the scanned code matches nothing and the modal is only opened.
const {screenSmoke} = require('../support/screen.cjs');

// Keyboard-wedge scanners type the code in a burst and end it with Enter (useKeyboardScanner).
const UNKNOWN_CODE = 'SMOKE000000000116';
const PICKING_CARD = /^SEPARA[ÇC][ÃA]O$/;
const PICKING_ROUTE = '/display-details?displayType=picking';
const SEARCH_LABEL = 'Buscar pelo SKU ou nome';
const PRINT_TOP = /^🖨 Imprimir etiquetas/;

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

async function blurAndScan(page, code) {
  // Keys typed into a focused input are ignored by the reader (ignoreEditableTargets).
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.keyboard.type(code, {delay: 5});
  await page.keyboard.press('Enter');
}

screenSmoke({
  name: 'display-separacao',
  title: 'Display de separação',
  route: '/display-list',
  ready: openPickingDisplay,
  steps: [
    {
      name: 'busca-lupa',
      title: 'Busca pela lupa no topo',
      run: async (page, expect) => {
        await page.getByLabel(SEARCH_LABEL).first().click();
        await expect(page.getByPlaceholder('Ex.: hub usb preto'), 'search field of the magnifier').toBeVisible();
        await page.keyboard.press('Escape').catch(() => {});
        const back = page.getByRole('button', {name: 'Voltar à lista'}).last();
        if (await back.isVisible().catch(() => false)) await back.click();
        return true;
      },
    },
    {
      name: 'codigo-nao-reconhecido',
      title: 'Código não reconhecido (nem produto nem etiqueta)',
      run: async (page, expect) => {
        const scanRequest = page
          .waitForResponse(response => response.url().includes('/marketplace/picking/scan'), {timeout: 10000})
          .then(() => true, () => false);
        await blurAndScan(page, UNKNOWN_CODE);
        if (!(await scanRequest)) return 'leitor da separação inativo na empresa de teste';
        const alert = page.getByRole('alert').filter({hasText: UNKNOWN_CODE}).first();
        await expect(alert, 'unknown code screen').toBeVisible({timeout: 15000});
        // ui-ppc#71: the result never carries a search field; the search lives in the header.
        await expect(alert.getByPlaceholder('Ex.: hub usb preto'), 'no search field inside the result').toHaveCount(0);
        return true;
      },
    },
    {
      name: 'etiquetas-do-dia',
      title: 'Modal Etiquetas de envio do dia',
      run: async (page, expect) => {
        const back = page.getByRole('button', {name: 'Voltar à lista'}).first();
        if (await back.isVisible().catch(() => false)) await back.click();
        const button = page.getByText(PRINT_TOP).first();
        if (!(await button.isVisible().catch(() => false))) {
          return 'impressão de etiquetas desligada no dispositivo da empresa de teste';
        }
        await button.click();
        await expect(page.getByText(/Etiquetas de envio do dia/).first(), 'labels modal').toBeVisible();
        // ui-ppc#114: no DANFE section and no raw keys for the operator.
        await expect(page.getByText(/DANFE/i), 'no DANFE in the operator modal').toHaveCount(0);
        await expect(page.getByText(/Print On|Thermal80Hint/), 'no raw translation keys').toHaveCount(0);
        return true;
      },
    },
  ],
});
