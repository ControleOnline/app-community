// fluxo: device-configuracao | tela: Cadastro de impressora (PrinterDeviceForm) — bloco ui-ppc#116 (ui-common#285)
// Opens the new network printer form and captures it, then checks that the running device (the Gestor
// tablet or this browser) is offered as "Este aparelho" in "Aparelho responsável". Read-only: the form
// is left without pressing "Cadastrar impressora".
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'impressora-cadastro',
  title: 'Cadastro de impressora de rede',
  route: '/printer-device-form',
  ready: async (page, expect) => {
    await expect(page.getByText('Aparelho responsável').first()).toBeVisible({timeout: 30000});
    await expect(page.getByText(/Carregando aparelhos da empresa/), 'company devices loaded').toHaveCount(0, {timeout: 30000});
  },
  steps: [
    {
      name: 'aparelho-responsavel',
      title: 'Aparelho responsável com "Este aparelho"',
      run: async (page, expect) => {
        // On web the Picker is a native <select>.
        const select = page.locator('select').filter({has: page.locator('option', {hasText: 'Selecione o aparelho responsável'})}).first();
        if (!(await select.isVisible().catch(() => false))) return 'lista de aparelhos não apareceu';
        const current = select.locator('option', {hasText: /Este aparelho/}).first();
        await expect(current, '"Este aparelho" offered as responsible device').toHaveCount(1);
        await select.selectOption({label: await current.innerText()});
        return true;
      },
    },
  ],
});
