// fluxo: integracao-marketplace | tela: MarketplaceIntegrationPage (Mercado Livre)
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'marketplace-integration-mercadolivre',
  title: 'Integração Mercado Livre',
  route: '/marketplace-integration-page?providerKey=mercadolivre',
  ready: async (page, expect) => {
    await expect(page.getByText('Mercado Livre').first()).toBeVisible();
  },
});
