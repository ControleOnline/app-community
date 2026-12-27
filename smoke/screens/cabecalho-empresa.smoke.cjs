// fluxo: outros | tela: Cabeçalho da empresa no Manager (app-community#2181)
// With a company logo the header shows only the logo (no name below it). Switching
// companies is the compact chevron beside the logo; the logo itself goes to Início.
// Read-only: the company selector is opened and closed without choosing a company.
const {screenSmoke} = require('../support/screen.cjs');

const header = page => page.getByTestId('manager-header-company');

async function expectLogoOnly(page, expect) {
  const home = header(page).getByTestId('manager-company-home');
  await expect(home).toBeVisible();
  await expect(home).toHaveAttribute('aria-label', /^Logo de .+ — ir para o Início$/);
  // The smoke company (Recantos4) has a logo, so the name fallback must not render.
  await expect(header(page).getByTestId('manager-company-name')).toHaveCount(0);
  const box = await home.boundingBox();
  expect(box?.width, 'logo area has width').toBeGreaterThan(0);
}

screenSmoke({
  name: 'cabecalho-empresa',
  title: 'Cabeçalho — só o logo da empresa',
  route: '/',
  ready: async (page, expect) => {
    await expectLogoOnly(page, expect);
    const switcher = header(page).getByTestId('manager-company-trigger');
    if (await switcher.count()) {
      await expect(switcher).toHaveAttribute('aria-label', /^Trocar empresa \(atual: .+\)$/);
      const [logoBox, switchBox] = [await header(page).getByTestId('manager-company-home').boundingBox(), await switcher.boundingBox()];
      // The chevron sits beside the logo, on the same row.
      expect(switchBox.x).toBeGreaterThanOrEqual(logoBox.x + logoBox.width - 1);
      expect(Math.abs((switchBox.y + switchBox.height / 2) - (logoBox.y + logoBox.height / 2))).toBeLessThan(12);
      // The chevron glyph must be visible against the header background (headerCompanyIcon token).
      const {glyph, background} = await switcher.evaluate(node => {
        const icon = node.querySelector('[data-testid="manager-company-chevron"] > *');
        let el = node, bg = 'rgba(0, 0, 0, 0)';
        while (el && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent')) { bg = getComputedStyle(el).backgroundColor; el = el.parentElement; }
        return {glyph: icon ? getComputedStyle(icon).color : null, background: bg};
      });
      expect(glyph, 'chevron glyph color').toBeTruthy();
      expect(glyph, 'chevron glyph differs from the header background').not.toBe(background);
    }
  },
});

screenSmoke({
  name: 'cabecalho-empresa-troca',
  title: 'Cabeçalho — seta abre Selecionar Empresa',
  route: '/',
  ready: async (page, expect) => {
    await expectLogoOnly(page, expect);
    const switcher = header(page).getByTestId('manager-company-trigger');
    if (!(await switcher.count())) return; // single company: no chevron to open
    await switcher.click();
    await expect(page.getByText('Selecionar Empresa', {exact: true})).toBeVisible();
  },
});
