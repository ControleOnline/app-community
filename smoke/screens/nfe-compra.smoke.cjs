// fluxo: outros | tela: NF-e de compra → itens (conciliação) — ui-accounting#17, app-community#2462
// Read-only: nothing is confirmed, linked or created.
const {screenSmoke} = require('../support/screen.cjs');

const EMPTY = 'Nenhuma NF-e de compra neste filtro';

async function listReady(page, expect) {
  await expect(page.getByRole('button', {name: 'Sem vínculo'}).first(), 'status filters').toBeVisible({timeout: 30000});
  await expect(page.getByText(EMPTY).or(page.getByText(/itens conciliados/)).first(), 'invoices or empty state').toBeVisible({timeout: 30000});
}

screenSmoke({
  name: 'nfe-compra',
  title: 'NF-e de compra',
  route: '/purchase-invoices-page',
  ready: listReady,
});

screenSmoke({
  name: 'nfe-compra-itens',
  title: 'Itens da NF-e de compra',
  route: '/purchase-invoices-page',
  ready: async (page, expect) => {
    await listReady(page, expect);
    const invoice = page.getByText(/itens conciliados/).first();
    // A company without purchase NF-e has no items screen to open.
    if (!(await invoice.isVisible())) return;
    await invoice.click();
    await expect(page).toHaveURL(/purchase-invoice-items-page/);
    await expect(page.getByText(/^NF-e \d+/).first()).toBeVisible({timeout: 30000});
  },
});
