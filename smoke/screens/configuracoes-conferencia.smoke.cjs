// fluxo: venda-producao | tela: Configurações gerais › Conferência (Manager) — ui-ppc#114 / ui-crm#150
// Opens the general settings, goes to the "Conferência" tab and checks the company switch "Operador pode
// trocar de impressora" of the Mercado Livre labels modal: translated title, "?" help and state, no raw
// key. Read only: the switch is never pressed, so the company setting of the test company is untouched.
const {screenSmoke} = require('../support/screen.cjs');

const TAB = 'Conferência';
const SWITCH_TITLE = 'Operador pode trocar de impressora';
const RAW_KEYS = /labelPrintAllowPrinterChange|Label Print Allow Printer Change|^Enabled$|^Disabled$/;

async function openPrintTab(page, expect) {
  const tab = page.getByText(TAB, {exact: true}).first();
  await expect(tab, 'Conferência tab').toBeVisible({timeout: 30000});
  await tab.click();
  await expect(page.getByText(SWITCH_TITLE).first(), 'labels printer switch').toBeVisible({timeout: 30000});
}

screenSmoke({
  name: 'configuracoes-conferencia',
  title: 'Configurações › Conferência',
  route: '/general-settings',
  ready: openPrintTab,
  steps: [
    {
      name: 'chave-troca-impressora',
      title: 'Chave "Operador pode trocar de impressora"',
      run: async (page, expect) => {
        const toggle = page.getByRole('switch', {name: SWITCH_TITLE}).first();
        await expect(toggle, 'switch with its accessible name').toBeVisible();
        // Off unless the company turned it on (ui-ppc#114 default); either way the state is in Portuguese.
        await expect(toggle.getByText(/^(Ativada|Desativada)$/), 'translated state').toBeVisible();
        await expect(page.getByText(RAW_KEYS), 'no raw translation keys').toHaveCount(0);
        await toggle.scrollIntoViewIfNeeded().catch(() => {});
        return true;
      },
    },
    {
      name: 'ajuda-troca-impressora',
      title: 'Ajuda "?" da chave',
      run: async (page, expect) => {
        const row = page.getByText(SWITCH_TITLE).first().locator('xpath=..');
        const help = row.getByRole('button').first();
        if (!(await help.isVisible().catch(() => false))) return 'botão de ajuda não encontrado ao lado do título';
        await help.click();
        await expect(page.getByText(/impressora do aparelho, sem perguntar/).first(), 'help text').toBeVisible();
        return true;
      },
    },
  ],
});
