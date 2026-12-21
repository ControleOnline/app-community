// fluxo: device-configuracao | tela: DisplayForm — Roteamento de pedidos (ui-ppc#55)
// New conference display: the routing card loads GET /display-routing and shows
// channels and warehouses with Sim/Não, the live summary and the default tag.
// Read-only: nothing is saved (the form is left without pressing Criar).
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'display-form-routing',
  title: 'Novo display — Roteamento de pedidos',
  route: '/display-form?display_type=conference',
  ready: async (page, expect) => {
    await expect(page.getByText('Roteamento de pedidos').first()).toBeVisible();
    await expect(page.getByText('Canais de venda').first()).toBeVisible();
    await expect(page.getByText(/Este display recebe pedidos de \d+ de \d+ canais/).first()).toBeVisible();
    await expect(page.getByRole('switch', {name: /Mercado Livre: (Sim|Não)/}).first()).toBeVisible();
  },
});
