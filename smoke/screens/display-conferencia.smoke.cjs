// fluxo: venda-producao | tela: Display de conferência (DisplayDetails, tipo conference) — ui-ppc#19
// Opens the displays list, enters the first conference display of the test company and captures:
// the order list, the "Imprimir etiquetas" panel (when the company has labels to print) and the
// warning for an unknown scanned code (when the marketplace label reader is active).
// Nothing is printed or packed: the panel is only opened, and the scanned code matches no shipment.
// ui-ppc#72: on the product conference (Mercado Livre connected) the header counts the shipments of
// shipments/pending ("N envios para embalar" / "Nada para embalar") with a "?" help, and the printer
// opens "Nenhuma etiqueta pendente" when there is nothing to print.
const {screenSmoke} = require('../support/screen.cjs');

// Keyboard-wedge scanners type the code in a burst and end it with Enter (useKeyboardScanner).
const UNKNOWN_CODE = 'SMOKE000000000019';
const CONFERENCE_CARD = /^CONFER[ÊE]NCIA$/;
const PRINT_BUTTON = /^Imprimir etiquetas \(\d+\)$/;
const SHIPMENT_COUNTER = /^(envios? para embalar|Nada para embalar)$/;
const COUNTER_HELP = 'O que este número conta?';

// Without a saved display the route type alone opens the conference layout (DisplayDetails), so
// the smoke still runs on a company that only has production/tracking displays.
const CONFERENCE_ROUTE = '/display-details?displayType=conference';

async function openConferenceDisplay(page, expect) {
  const card = page.getByText(CONFERENCE_CARD).first();
  const hasCard = await card.waitFor({state: 'visible', timeout: 15000}).then(() => true, () => false);
  if (hasCard) {
    await card.click();
    await page.waitForURL(/display-details/, {timeout: 30000});
  } else {
    await page.goto(CONFERENCE_ROUTE, {waitUntil: 'domcontentloaded'});
  }
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  await page
    .locator('[role="progressbar"]:visible')
    .first()
    .waitFor({state: 'hidden', timeout: 30000})
    .catch(() => {});
  await expect(page.getByText(CONFERENCE_CARD), 'the display opened instead of staying on the list').toHaveCount(0);
}

screenSmoke({
  name: 'display-conferencia',
  title: 'Display de conferência',
  route: '/display-list',
  ready: openConferenceDisplay,
  steps: [
    {
      name: 'contador-envios',
      title: 'Contador de envios para embalar e ajuda',
      run: async (page, expect) => {
        // `shipments/pending` is the counter source: wait for it so the header is not a skeleton.
        await page
          .waitForResponse(response => response.url().includes('/shipments/pending'), {timeout: 15000})
          .catch(() => {});
        const counter = page.getByText(SHIPMENT_COUNTER).first();
        if (!(await counter.isVisible().catch(() => false))) {
          return 'conferência por produtos inativa (Mercado Livre não conectado na empresa de teste)';
        }
        await page.getByRole('button', {name: COUNTER_HELP}).first().click();
        await expect(page.getByText(/envios do Mercado Livre/).first(), 'help explains what the number counts').toBeVisible();
        await page.getByText(/^Entendi$/).first().click();

        // With nothing to pack the printer still opens and says there is no pending label.
        if ((await counter.textContent()) === 'Nada para embalar') {
          const printer = page.getByRole('button', {name: /^Imprimir etiquetas \(0\)$/}).first();
          if (await printer.isVisible().catch(() => false)) {
            await printer.click();
            await expect(page.getByText('Nenhuma etiqueta pendente').first(), 'empty notice instead of doing nothing').toBeVisible();
            await page.getByText(/^Entendi$/).first().click();
          }
        }
        return true;
      },
    },
    {
      name: 'imprimir-etiquetas',
      title: 'Painel Imprimir etiquetas',
      run: async (page, expect) => {
        const button = page.getByText(PRINT_BUTTON).first();
        if (!(await button.isVisible().catch(() => false))) {
          return 'sem envios de marketplace para imprimir ou impressão de etiquetas desligada no dispositivo';
        }
        await button.click();
        await expect(page.getByText(/4 por folha/i).first(), 'print panel with the A4/thermal choice').toBeVisible();
        return true;
      },
    },
    {
      name: 'codigo-desconhecido',
      title: 'Aviso de código não reconhecido',
      run: async (page, expect) => {
        // Close the print panel (same button) so the scan reaches the window listener.
        if (await page.getByText(/4 por folha/i).first().isVisible().catch(() => false)) {
          await page.getByText(PRINT_BUTTON).first().click();
        }

        // The marketplace reader is active when the scan reaches the API; the API answers an
        // unknown code with 404 {found: false}, which the screen turns into the warning.
        const scanRequest = page
          .waitForResponse(response => response.url().includes('/shipments/scan'), {timeout: 10000})
          .then(() => true, () => false);
        // Keys typed into a focused input are ignored by the reader (ignoreEditableTargets).
        await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
        await page.keyboard.type(UNKNOWN_CODE, {delay: 5});
        await page.keyboard.press('Enter');

        if (!(await scanRequest)) {
          return 'leitor de etiquetas inativo (Mercado Livre não conectado na empresa de teste)';
        }
        // Texts come from the translation store, so the warning is found by its role and the code.
        const alert = page.getByRole('alert').filter({hasText: UNKNOWN_CODE}).first();
        await expect(alert, 'warning for a code that is not a pending label').toBeVisible();
        return true;
      },
    },
  ],
});
