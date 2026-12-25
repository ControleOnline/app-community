// fluxo: estoque | tela: InventoryMovements (Histórico de movimentações, ui-products#76)
// One paginated GET /order_products; count = API totalItems; type comes from the order type.
const {screenSmoke} = require('../support/screen.cjs');
const {expectNoBottomNavigationItemSelected} = require('../support/bottom-navigation.cjs');

screenSmoke({
  name: 'estoque-historico',
  title: 'Histórico de movimentações',
  route: '/inventory-movements',
  ready: async (page, expect) => {
    await expect(page.getByText(/\d+ movimentaç(ão|ões)\b/).first()).toBeVisible({timeout: 30000});
    await expect(page.getByRole('button', {name: /^Local: /}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Tipo: /}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Período: /}).first()).toBeVisible();
    await expect(page.getByText('Não foi possível carregar o histórico')).toHaveCount(0);
    await expectNoBottomNavigationItemSelected(page, expect);
  },
});
