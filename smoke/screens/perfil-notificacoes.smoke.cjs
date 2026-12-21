// fluxo: outros | tela: Perfil → Notificações (ui-common#243, ui-people#51/#57) — app-community#2060
// The profile shows a single "Notificações" entry before "Sair"; it opens NotificationsPage
// with "Este aparelho" (Testar neste aparelho) and one card per type × channel.
// Read-only: no switch is toggled and no test button is pressed (they send real notifications).
const {screenSmoke} = require('../support/screen.cjs');

const TYPES = ['Pedidos', 'Chamados'];
const CHANNELS = ['Push neste aparelho', 'E-mail', 'WhatsApp'];

screenSmoke({
  name: 'perfil',
  title: 'Perfil — entrada Notificações',
  route: '/profile-page',
  ready: async (page, expect) => {
    await expect(page.getByLabel('Notificações', {exact: true}).first()).toBeVisible();
    // The old separate buttons were folded into the Notificações screen (ui-people#57).
    await expect(page.getByText('Configurar notificações de pedidos')).toHaveCount(0);
  },
});

screenSmoke({
  name: 'perfil-notificacoes',
  title: 'Perfil → Notificações',
  route: '/profile-page',
  ready: async (page, expect) => {
    await page.getByLabel('Notificações', {exact: true}).first().click();
    await expect(page).toHaveURL(/notifications-page/);
    await expect(page.getByText('Este aparelho').first()).toBeVisible();
    await expect(page.getByText('Testar neste aparelho').first()).toBeVisible();
    for (const type of TYPES) {
      await expect(page.getByText(`Receber notificações de ${type.toLowerCase()}`).first()).toBeVisible();
      for (const channel of CHANNELS) {
        await expect(page.getByLabel(`Testar ${type} por ${channel}`).first()).toBeAttached();
      }
    }
  },
});
