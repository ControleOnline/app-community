// fluxo: estoque | tela: InventoryMovements (Histórico de movimentações, ui-products#76)
// One paginated GET /order_products; count = API totalItems; type comes from the order type.
const {screenSmoke} = require('../support/screen.cjs');
const {expectNoRawStockTexts} = require('../support/stock.cjs');

screenSmoke({
  name: 'estoque-historico',
  title: 'Histórico de movimentações',
  route: '/inventory-movements',
  ready: async (page, expect) => {
    await expect(page.getByText(/\d+ movimentaç(ão|ões)\b/).first()).toBeVisible({timeout: 30000});
    // The web shell draws no navigation title, so the screen header carries it (Design/UX on ui-products#76).
    await expect(page.getByRole('heading', {name: 'Histórico de movimentações'}).filter({visible: true}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Local: /}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Tipo: /}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Período: /}).first()).toBeVisible();
    await expect(page.getByText('Não foi possível carregar o histórico')).toHaveCount(0);
    await expectNoRawStockTexts(page, expect, ['Order Date', 'Col Date', 'Col Product', 'Movement Type', 'Col Location', 'Col Quantity', 'All Locations']);
    // Rows show the order date (desktop grid and phone cards); the grid used to show "-" (QA on ui-products#76).
    const count = Number(((await page.getByText(/\d+ movimentaç(ão|ões)\b/).first().innerText()).match(/\d+/) || ['0'])[0]);
    if (count > 0) await expect(page.getByText(/\d{2}\/\d{2}\/\d{4}/).first()).toBeVisible({timeout: 30000});
  },
});
