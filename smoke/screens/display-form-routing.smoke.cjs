// fluxo: device-configuracao | tela: DisplayForm — Roteamento de pedidos (ui-ppc#55, ui-ppc#70)
// New conference display: the routing card loads GET /display-routing and shows
// channels and warehouses with Sim/Não, the live summary and the default tag.
// ui-ppc#70: pt-BR texts with accents, "Ponto" instead of "Bullet", and the option buttons
// wrap inside the card on a phone (no sideways scroll).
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
    await expect(page.getByText('Configure o nome e o tipo do painel de produção').first()).toBeVisible();
    await expect(page.getByText(/painel de producao/)).toHaveCount(0);
  },
  steps: [
    {
      name: 'apresentacao',
      title: 'Apresentação operacional — opções cabem no card',
      run: async (page, expect) => {
        const section = page.getByText('Apresentação operacional', {exact: true}).first();
        await section.scrollIntoViewIfNeeded();
        await expect(section).toBeVisible();
        await expect(page.getByText('Ponto', {exact: true}).first()).toBeVisible();
        await expect(page.getByText('Bullet', {exact: true})).toHaveCount(0);
        const longOption = page.getByText('Respeitar configuração de cada grupo', {exact: true}).first();
        await expect(longOption).toBeVisible();
        const box = await longOption.boundingBox();
        const width = await page.evaluate(() => window.innerWidth);
        expect(box.x + box.width, 'longest option inside the viewport').toBeLessThanOrEqual(width);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, 'no horizontal overflow on the form').toBeLessThanOrEqual(1);
        return true;
      },
    },
  ],
});
