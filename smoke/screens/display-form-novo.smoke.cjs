// fluxo: device-configuracao | tela: Novo display (DisplayForm) — bloco ui-ppc#116 (ui-ppc#70)
// Opens the new display form without a preset type, so every type button shows: on a phone they wrap
// to new lines instead of overflowing. Read-only: nothing is saved (the form is left without "Criar").
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'display-form-novo',
  title: 'Novo display — tipos',
  route: '/display-form',
  ready: async (page, expect) => {
    await expect(page.getByText('Novo Display').first()).toBeVisible({timeout: 30000});
    await expect(page.getByText('Tipo', {exact: true}).first()).toBeVisible();
    // No sideways scroll: the type buttons must wrap inside the viewport.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, 'no horizontal overflow on the form').toBeLessThanOrEqual(1);
  },
});
