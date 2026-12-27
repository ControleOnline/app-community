// fluxo: outros | tela: Perfil → Notificações (ui-common#243, ui-people#51/#57) — app-community#2060, #2191
// The profile shows a single "Notificações" entry before "Sair"; it opens NotificationsPage
// with "Este aparelho" (Testar neste aparelho) and one card per type × channel.
// Read-only: no switch is toggled and no test button is pressed (they send real notifications).
const {screenSmoke} = require('../support/screen.cjs');

const TYPES = ['Pedidos', 'Chamados'];
const CHANNELS = ['Push neste aparelho', 'E-mail', 'WhatsApp'];
// "App e avisos" (#2107): sentence case on desktop and phone. The catalog had saved these rows in
// Title Case ("App E Avisos"), shown once translations loaded (app-community#2191).
const PWA_SECTION_TEXTS = [
  'App e avisos',
  'Instale o app e escolha se este aparelho recebe avisos.',
  'App neste aparelho',
  'Avisos neste aparelho',
];
const PWA_TITLE_CASE_TEXTS = [
  'App E Avisos',
  'Instale O App E Escolha Se Este Aparelho Recebe Avisos.',
  'App Neste Aparelho',
  'Avisos Neste Aparelho',
  'Não Instalado',
  'Não Ativado',
  'Bloqueado No Navegador',
  'Como Liberar',
  'Instalar App',
  'Ativar Avisos',
];
const MISSING_CONTACT_LINK = {
  'E-mail': 'Adicionar e-mail no perfil',
  WhatsApp: 'Adicionar telefone no perfil',
};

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
    // The hint follows the type switch; the old fixed "off" text is gone (Design/UX #2060).
    await expect(page.getByText('Desligado, nenhum canal deste tipo avisa você.')).toHaveCount(0);
    for (const type of TYPES) {
      await expect(page.getByText(`Receber notificações de ${type.toLowerCase()}`).first()).toBeVisible();
      for (const channel of CHANNELS) {
        const testButton = page.getByLabel(`Testar ${type} por ${channel}`).first();
        const missing = MISSING_CONTACT_LINK[channel];
        if (!missing) {
          await expect(testButton).toBeAttached();
          continue;
        }
        // A channel with no contact in the profile has no test button, only the
        // "Adicionar no perfil" link (ui-common#299), so accept either state.
        await expect(testButton.or(page.getByLabel(missing)).first()).toBeAttached();
      }
    }
    // The section reads the catalog when it mounts, so a Title Case row only shows once the
    // catalog is cached (#2191): let it load, then open the screen again inside the app.
    await page.waitForLoadState('networkidle', {timeout: 10000}).catch(() => {});
    await page.goBack();
    await page.getByLabel('Notificações', {exact: true}).first().click();
    await expect(page).toHaveURL(/notifications-page/);
    await expect(page.getByText('Este aparelho').first()).toBeVisible();
    await page.waitForLoadState('networkidle', {timeout: 10000}).catch(() => {});
    for (const text of PWA_SECTION_TEXTS) {
      await expect(page.getByText(text, {exact: true}).first()).toBeVisible();
    }
    for (const text of PWA_TITLE_CASE_TEXTS) {
      await expect(page.getByText(text, {exact: true})).toHaveCount(0);
    }
  },
});
