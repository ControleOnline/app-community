// fluxo: estoque | tela: InventoryDetail (Saldos de estoque, ui-products#76)
// The screen needs a location object in the route params, so the smoke opens it from the
// first location (card on the phone, name cell on desktop; one is created when the tenant has none). Missing values must show "—", never an invented 0.
const {screenSmoke} = require('../support/screen.cjs');
const {expectNoBottomNavigationItemSelected} = require('../support/bottom-navigation.cjs');
const {ensureStockLocation, expectNoRawStockTexts, firstLocationOpener} = require('../support/stock.cjs');

screenSmoke({
  name: 'estoque-saldos',
  title: 'Saldos de estoque',
  route: '/inventories-page',
  ready: async (page, expect) => {
    await ensureStockLocation(page, expect);
    const opener = firstLocationOpener(page);
    await expect(opener).toBeVisible({timeout: 30000});
    await opener.click();
    await expect(page.getByText(/Saldos de estoque/).first()).toBeVisible({timeout: 30000});
    await expect(page.getByRole('switch', {name: /Abaixo do mínimo/}).first()).toBeVisible();
    await expect(page.getByText(/\d+ produtos?\b|Nenhum produto/).first()).toBeVisible({timeout: 30000});
    await expect(page.getByText('Não foi possível carregar os saldos')).toHaveCount(0);
    await expectNoRawStockTexts(page, expect, ['Col Product', 'Col Available', 'Col Sales', 'External Stock']);
    await expectNoBottomNavigationItemSelected(page, expect);
  },
});
