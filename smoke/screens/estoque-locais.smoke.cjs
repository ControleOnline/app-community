// fluxo: estoque | tela: Inventories (Locais de estoque, ui-products#76)
// DefaultTable of the company locations: real type badge, product totals, "Novo local" and the
// edit modal (Nome + Tipo radio group, ui-products#78). The smoke never saves the form.
const {screenSmoke} = require('../support/screen.cjs');

const expectNoLoadError = async (page, expect) => {
  await expect(page.getByText('Não foi possível carregar os locais')).toHaveCount(0);
};

screenSmoke({
  name: 'estoque-locais',
  title: 'Locais de estoque',
  route: '/inventories-page',
  ready: async (page, expect) => {
    await expect(page.getByText(/\d+ (local|locais)\b/).first()).toBeVisible({timeout: 30000});
    await expect(page.getByRole('button', {name: 'Sugestões de compra'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Sugestão do Full'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Histórico de movimentações'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /^Abrir saldos de /}).first()).toBeVisible();
    await expectNoLoadError(page, expect);
  },
  steps: [
    {
      name: 'editar',
      title: 'Locais: modal Editar local',
      run: async (page, expect) => {
        const edit = page.getByRole('button', {name: 'Editar'}).first();
        if (!(await edit.count())) return 'no location to edit in this tenant';
        await edit.click();
        await expect(page.getByText('Editar local').first()).toBeVisible({timeout: 15000});
        await expect(page.getByRole('button', {name: 'Salvar'}).first()).toBeVisible();
        await expect(page.getByRole('button', {name: 'Cancelar'}).first()).toBeVisible();
        // ui-products#78: Tipo is a radio group of 5 options; no label may overflow its option.
        const group = page.getByRole('radiogroup', {name: 'Tipo'}).first();
        await expect(group).toBeVisible();
        const radios = group.getByRole('radio');
        await expect(radios).toHaveCount(5);
        await expect(group.getByRole('radio', {name: 'Full (marketplace)'})).toBeVisible();
        await expect(group.getByRole('radio', {checked: true})).toHaveCount(1);
        const overflowing = await radios.evaluateAll(nodes =>
          nodes
            .filter(node => node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().height < 44)
            .map(node => node.textContent),
        );
        expect(overflowing).toEqual([]);
        return true;
      },
    },
  ],
});
