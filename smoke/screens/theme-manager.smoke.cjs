// fluxo: outros | tela: Theme Manager (configuração do tema do domínio) — app-community#1460
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'theme-manager',
  title: 'Gerenciador de temas',
  route: '/theme-manager-page',
  ready: async (page, expect) => {
    // Layout flags are theme settings (themes.colors), never an account/device preference.
    await expect(page.getByText('Layout do tema').first()).toBeVisible();
    await expect(page.getByLabel('Mostrar menu lateral').first()).toBeVisible();
    await expect(page.getByLabel('Mostrar módulos como ícones').first()).toBeVisible();
    await expect(page.getByText('Preferência desta conta neste aparelho')).toHaveCount(0);
    // The per-screen color scope was removed: no element may declare one.
    await expect(page.locator('[data-co-theme-screen]')).toHaveCount(0);
  },
});
