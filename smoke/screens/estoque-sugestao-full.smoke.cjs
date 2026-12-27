// fluxo: estoque | tela: FullSuggestions (Sugestão do Full, ui-products#77)
// What to send from the own stock to the Full (GET /products/auto-manage/full-suggestion). A failed
// request or a body without items/totals must show the error alert, never a silent empty list.
// Design/UX on ui-products#77: the page shows its title, no raw `full*` key, and "Imprimir lista" /
// "Gerar envio ao Full" are disabled when there is nothing to send (the smoke company has no Full stock).
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'estoque-sugestao-full',
  title: 'Sugestão do Full',
  route: '/full-suggestions-page',
  ready: async (page, expect) => {
    await expect(page.getByText(/\d+ produtos?\b/).first()).toBeVisible({timeout: 45000});
    await expect(page.getByRole('heading', {name: 'Sugestão do Full'}).first()).toBeVisible();
    await expect(page.getByText(/^full[A-Z][A-Za-z]+$/)).toHaveCount(0);
    await expect(page.getByText('Não foi possível mostrar a sugestão do Full')).toHaveCount(0);
    await expect(page.getByRole('button', {name: /^Ordenar por: /}).first()).toBeVisible();
    await expect(page.getByRole('switch', {name: /Só com envio/}).first()).toBeVisible();
    await expect(page.getByRole('switch', {name: /Urgência/}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Gerar envio ao Full'}).first()).toBeVisible();
  },
  steps: [
    {
      name: 'envio',
      title: 'Sugestão do Full: conferência do envio',
      run: async (page, expect) => {
        const send = page.getByRole('button', {name: 'Gerar envio ao Full'}).first();
        const print = page.getByRole('button', {name: 'Imprimir lista'}).first();
        if (await send.isDisabled()) {
          // Nothing to send: neither action may open an empty list.
          await expect(print).toBeDisabled();
          return true;
        }
        await expect(print).toBeEnabled();
        await send.click();
        await expect(page.getByText('Envio ao Full').first()).toBeVisible({timeout: 15000});
        await expect(page.getByText(/transferência automática da loja para o Full ainda não está disponível/).first()).toBeVisible();
        await expect(page.getByRole('button', {name: 'Copiar lista'}).first()).toBeVisible();
        await page.getByRole('button', {name: 'Fechar'}).first().click();
        return true;
      },
    },
  ],
});
