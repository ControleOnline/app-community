// fluxo: preco-automatico-mercadolivre | tela: MercadoLivreAutoPricingPage (ui-products#57)
// Company defaults of the Mercado Livre automatic pricing: sections and the default rules of 20/12.
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'mercadolivre-auto-pricing',
  title: 'Preço automático (Mercado Livre)',
  route: '/mercado-livre/preco-automatico',
  ready: async (page, expect) => {
    await expect(page.getByText('Preço automático').first()).toBeVisible();
    await expect(page.getByText('Mercado Livre').first()).toBeVisible();
    await expect(page.getByRole('tab', {name: 'Queima Full'}).first()).toBeVisible();
    await expect(page.getByRole('radio', {name: 'Empatar'}).first()).toBeVisible();
  },
});
