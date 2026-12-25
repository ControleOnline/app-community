// fluxo: estoque | tela: InventoryDetail (Saldos de estoque, ui-products#76)
// The screen needs a location object in the route params, so the smoke opens it from the
// first location card. Missing values must show "—", never an invented 0.
const {screenSmoke} = require('../support/screen.cjs');
const {expectNoBottomNavigationItemSelected} = require('../support/bottom-navigation.cjs');

screenSmoke({
  name: 'estoque-saldos',
  title: 'Saldos de estoque',
  route: '/inventories-page',
  ready: async (page, expect) => {
    const card = page.getByRole('button', {name: /^Abrir saldos de /}).first();
    await expect(card).toBeVisible({timeout: 30000});
    await card.click();
    await expect(page.getByText(/Saldos de estoque/).first()).toBeVisible({timeout: 30000});
    await expect(page.getByRole('switch', {name: /Abaixo do mínimo/}).first()).toBeVisible();
    await expect(page.getByText(/\d+ produtos?\b|Nenhum produto/).first()).toBeVisible({timeout: 30000});
    await expect(page.getByText('Não foi possível carregar os saldos')).toHaveCount(0);
    await expectNoBottomNavigationItemSelected(page, expect);
  },
});
