// fluxo: estoque | tela: PurchaseSuggestions (Sugestões de compra, ui-products#76)
// Grouped by supplier; a failed api.fetch or empty company must show the error alert,
// never a silent empty list, so the smoke fails on the alert.
const {screenSmoke} = require('../support/screen.cjs');
const {expectNoRawStockTexts} = require('../support/stock.cjs');

screenSmoke({
  name: 'estoque-sugestoes',
  title: 'Sugestões de compra',
  route: '/purchase-suggestions-page',
  ready: async (page, expect) => {
    await expect(page.getByText(/\d+ produtos?\b/).first()).toBeVisible({timeout: 45000});
    // The web shell draws no navigation title, so the screen header carries it (Design/UX on ui-products#76).
    await expect(page.getByRole('heading', {name: 'Sugestões de compra'}).filter({visible: true}).first()).toBeVisible();
    // Sales period in pt-BR, never ISO ("vendas de 2026-11-26 a …").
    await expect(page.getByText(/vendas de \d{4}-\d{2}-\d{2}/)).toHaveCount(0);
    await expect(page.getByRole('button', {name: /^Período: /}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Fornecedor: /}).first()).toBeVisible();
    await expect(page.getByRole('switch', {name: /Só o que precisa comprar/}).first()).toBeVisible();
    await expect(page.getByText('Não foi possível mostrar as sugestões')).toHaveCount(0);
    await expectNoRawStockTexts(page, expect, ['Supplier Label', 'Product Name', 'Col Stock', 'Col Minimum', 'Col Sold', 'Total Profit', 'Col Buy', 'All Suppliers']);
  },
});
