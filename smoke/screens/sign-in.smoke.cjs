// fluxo: usuario-permissao | tela: SignInPage (sem sessão)
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'sign-in',
  title: 'Login',
  route: '/',
  public: true,
  ready: async (page, expect) => {
    await expect(page.locator('input[type="password"]')).toBeVisible();
  },
});
