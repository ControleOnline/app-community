// fluxo: estoque | tela: Inventories (Locais de estoque, ui-products#76)
// DefaultTable of the company locations: real type badge, product totals, "Novo local" and the
// edit modal (Nome + Tipo radio group, ui-products#78). ui-products#79: each location shows its own
// type ("Padrão" is only the column of default entry/exit marks, never a type badge) and the bar has
// the "Todos os tipos" filter. The smoke never saves the edit form; it only creates a location when the
// tenant has none, or when one of the typed locations below is missing (support/stock.cjs).
const {screenSmoke} = require('../support/screen.cjs');
const {ensureStockLocation, ensureTypedLocation, expectNoRawStockTexts, firstLocationOpener} = require('../support/stock.cjs');

// One location per type the screen must tell apart (ui-products#79: "Estoque loja" vs "Full").
const TYPED_LOCATIONS = [
  {name: 'Smoke vendas', radio: 'Vendas', badge: 'Vendas'},
  {name: 'Smoke Full', radio: 'Full (marketplace)', badge: 'Full'},
];

const expectNoLoadError = async (page, expect) => {
  await expect(page.getByText('Não foi possível carregar os locais')).toHaveCount(0);
};

screenSmoke({
  name: 'estoque-locais',
  title: 'Locais de estoque',
  route: '/inventories-page',
  ready: async (page, expect) => {
    await expect(page.getByText(/\d+ (local|locais)\b/).first()).toBeVisible({timeout: 30000});
    // A tenant without locations gets one through the real form (support/stock.cjs).
    await ensureStockLocation(page, expect);
    // The web shell draws no navigation title, so the screen header carries it (Design/UX on ui-products#76).
    await expect(page.getByRole('heading', {name: 'Locais de estoque'}).filter({visible: true}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Sugestões de compra'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Sugestão do Full'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Histórico de movimentações'}).first()).toBeVisible();
    await expect(firstLocationOpener(page)).toBeVisible();
    await expectNoRawStockTexts(page, expect, ['Col Location', 'Col Type', 'Col Products', 'Default Marks', 'All Types', /\bUnit (Products?|Locations?)\b/]);
    await expectNoLoadError(page, expect);
  },
  steps: [
    {
      name: 'tipos',
      title: 'Locais: tipo real de cada local',
      run: async (page, expect) => {
        await expect(page.getByText('Todos os tipos').first()).toBeVisible({timeout: 15000});
        // Each location shows its own type badge (ui-products#79 QA). Dev data for the smoke company:
        // "Smoke vendas" (sales) and "Smoke Full" (fulfillment); a missing one is created by the form.
        for (const location of TYPED_LOCATIONS) await ensureTypedLocation(page, expect, location);
        for (const {badge} of TYPED_LOCATIONS) {
          await expect(page.getByText(badge, {exact: true}).filter({visible: true}).first()).toBeVisible({timeout: 15000});
        }
        // Default entry/exit marks are separate from the type. Dev data: product "Skol" uses
        // "Smoke vendas" as default entry and exit location (seeded through the API, ui-products#79).
        await expect(page.getByText('Padrão de entrada', {exact: true}).filter({visible: true}).first()).toBeVisible({timeout: 30000});
        await expect(page.getByText('Padrão de saída', {exact: true}).filter({visible: true}).first()).toBeVisible();
        // "Padrão" alone may only be the table column header, never a location type badge.
        expect(await page.getByText('Padrão', {exact: true}).count()).toBeLessThanOrEqual(1);
        await expect(page.getByText('Depósito', {exact: true})).toHaveCount(0);
        return true;
      },
    },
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
        // A location saved with a legacy type ("default"/"warehouse") opens with no choice (ui-products#79).
        expect(await group.getByRole('radio', {checked: true}).count()).toBeLessThanOrEqual(1);
        const overflowing = await radios.evaluateAll(nodes =>
          nodes
            .filter(node => node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().height < 44)
            .map(node => node.textContent),
        );
        expect(overflowing).toEqual([]);
        // ui-products#78 (QA): the form texts come from the translations, never the raw keys.
        await expectNoRawStockTexts(page, expect, [
          /\blocation(Name|Type|TypeHelpButton|NameRequired|SaveError)\b/,
          /\bLocation (Name|Type|Name Required|Save Error)\b/,
        ]);
        const nameInput = page.getByRole('textbox', {name: 'Nome do local'}).first();
        await expect(nameInput).toBeVisible();
        await expect(page.getByRole('button', {name: 'O que significa cada tipo'}).first()).toBeVisible();
        // Empty name: validation stops before any request, so nothing is saved.
        await nameInput.fill('');
        await page.getByRole('button', {name: 'Salvar'}).first().click();
        await expect(page.getByText('Informe o nome do local.').first()).toBeVisible({timeout: 10000});
        await page.getByRole('button', {name: 'Cancelar'}).first().click();
        return true;
      },
    },
  ],
});
