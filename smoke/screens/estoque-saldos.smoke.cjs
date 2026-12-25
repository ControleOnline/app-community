// fluxo: estoque | tela: InventoryDetail (Saldos de estoque, ui-products#76)
// The screen needs a location object in the route params, so the smoke opens it from the
// first location (card on the phone, name cell on desktop; one is created when the tenant has none). Missing values must show "—", never an invented 0.
const {screenSmoke} = require('../support/screen.cjs');
const {ensureStockLocation, expectNoRawStockTexts, firstLocationOpener} = require('../support/stock.cjs');

screenSmoke({
  name: 'estoque-saldos',
  title: 'Saldos de estoque',
  route: '/inventories-page',
  ready: async (page, expect) => {
    await ensureStockLocation(page, expect);
    const opener = firstLocationOpener(page);
    await expect(opener).toBeVisible({timeout: 30000});
    // DefaultTable footer (ui-common#310): pt-BR even before the translations arrive, never the
    // formatted keys "Page", "Of", "Items" or "Empty". The page bar only exists on desktop.
    await expect(page.getByText(/^(Page \d+|\d+ Items?|Empty|\d+–\d+ Of \d+)$/).filter({visible: true})).toHaveCount(0);
    const pager = page.getByTestId('default-table-pagination').filter({visible: true});
    if (await pager.count()) {
      await expect(pager.first()).toContainText(/\d+–\d+ de \d+|Página \d+|Carregando…/);
    }
    await opener.click();
    // The web shell shows a breadcrumb, not the navigation title, so the screen is identified by its
    // filters. Texts resolve after the first render on a fresh session, hence the longer wait.
    await expect(page.getByRole('switch', {name: /Abaixo do mínimo/}).first()).toBeVisible({timeout: 30000});
    // The Locais screen stays mounted (hidden) under Saldos and has its own "N produtos" texts: match visible only.
    await expect(page.getByText(/\d+ produtos?\b|Nenhum produto/).filter({visible: true}).first()).toBeVisible({timeout: 30000});
    // Title with the location name, not just its type (Design/UX on ui-products#76).
    await expect(page.getByRole('heading', {name: /^Saldos de estoque · .+/}).filter({visible: true}).first()).toBeVisible();
    await expect(page.getByText('Não foi possível carregar os saldos')).toHaveCount(0);
    await expectNoRawStockTexts(page, expect, ['Col Product', 'Col Available', 'Col Sales', 'External Stock', 'Balances Empty', /\bUnit Products?\b/]);
  },
});
