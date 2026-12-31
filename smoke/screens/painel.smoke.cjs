// fluxo: dashboards | tela: DashboardPage (Painel geral e painel da seção, ui-report#15 / app-community#2255)
// Customizable board: grid of the catalog cards (4 columns desktop, 2 mobile), period chips,
// "Atualizado às", help "?", and "Personalizar" (remove, add back, size, restore, Cancelar/Salvar).
// Real API only. The edit steps end with Cancelar, except "salvar", which saves the layout the user
// already had (same cards) and reads it back; it is skipped while the layout endpoint
// (api-platform-report#23) is not deployed on dev.
const {screenSmoke} = require('../support/screen.cjs');

const board = page => page.locator('[data-testid^="dashboard-board-"]').first();
const cards = page => page.locator('[data-testid^="dashboard-card-"]').filter({visible: true});

const expectNoRawTexts = async (page, expect) => {
  for (const raw of [/\bperiod[ _](today|7d|30d|month)\b/i, /\bempty board\b/i, /\bupdated at\b/i, /\bcard error\b/i]) {
    await expect(page.getByText(raw)).toHaveCount(0);
  }
};

const openCustomize = async (page, expect) => {
  await page.getByTestId('dashboard-customize').click();
  await expect(page.getByTestId('dashboard-save')).toBeVisible({timeout: 10000});
  await expect(page.getByTestId('dashboard-cancel')).toBeVisible();
  await expect(page.getByTestId('dashboard-add-card')).toBeVisible();
  await expect(page.getByTestId('dashboard-restore')).toBeVisible();
};

// The catalog cards point to Manager screens (OrderHistoryPage, ClientsIndex). The board only shows
// cards whose screen is in the runtime menu, so the smoke opens it in the MANAGER app, where the
// Painel button lives; the smoke session starts as ADMIN and the choice persists across page.goto.
const useManagerApp = async (page, expect) => {
  const picker = page.getByRole('button', {name: 'Selecionar tipo de app'}).first();
  await expect(picker).toBeVisible({timeout: 30000});
  if (/MANAGER/.test(await picker.innerText())) return;
  await picker.click();
  await page.getByText('MANAGER', {exact: true}).first().click();
  await expect(picker).toContainText('MANAGER', {timeout: 30000});
  await page.goto('/dashboard', {waitUntil: 'domcontentloaded'});
};

screenSmoke({
  name: 'painel',
  title: 'Painel geral',
  route: '/dashboard',
  ready: async (page, expect) => {
    await useManagerApp(page, expect);
    await expect(board(page)).toBeVisible({timeout: 45000});
    await expect(page.getByRole('heading', {name: 'Painel geral'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Hoje'}).first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Ajuda'}).first()).toBeVisible();
    await expect(page.getByTestId('dashboard-customize')).toBeVisible();
    // Cards come from /report/dashboard/cards; the smoke company has the 4 catalog cards (#2253).
    await expect(cards(page).first()).toBeVisible({timeout: 30000});
    await expect(page.getByTestId('dashboard-updated-at')).toContainText(/Atualizado às \d{2}:\d{2}/, {timeout: 30000});
    await expect(page.getByText('Não foi possível carregar o painel.')).toHaveCount(0);
    await expectNoRawTexts(page, expect);
  },
  steps: [
    {
      name: 'ajuda',
      title: 'Ajuda do painel',
      run: async (page, expect) => {
        await page.getByRole('button', {name: 'Ajuda'}).first().click();
        await expect(page.getByText(/Toque em um quadro para abrir a lista/).first()).toBeVisible({timeout: 10000});
        return true;
      },
    },
    {
      name: 'personalizar',
      title: 'Personalizar: remover e adicionar de volta',
      run: async (page, expect) => {
        await openCustomize(page, expect);
        const before = await cards(page).count();
        const first = cards(page).first();
        const firstId = (await first.getAttribute('data-testid')).replace('dashboard-card-', '');
        await first.getByRole('button', {name: /^Remover quadro/}).click();
        await expect(cards(page)).toHaveCount(before - 1);
        await page.getByTestId('dashboard-add-card').click();
        await expect(page.getByTestId('dashboard-add-panel')).toBeVisible({timeout: 10000});
        await expect(page.getByRole('heading', {name: 'Adicionar quadro'}).first()).toBeVisible();
        await page.getByTestId(`dashboard-add-${firstId}`).click();
        await expect(cards(page)).toHaveCount(before);
        // Size chips: only the sizes the card accepts, and at least one per card.
        await expect(page.getByRole('button', {name: /^Tamanho \dx\d$/}).first()).toBeVisible();
        return true;
      },
    },
    {
      name: 'restaurar',
      title: 'Personalizar: Restaurar padrão com confirmação',
      run: async (page, expect) => {
        await page.getByTestId('dashboard-restore').click();
        await expect(page.getByText('Restaurar o padrão?').first()).toBeVisible({timeout: 10000});
        await page.getByTestId('dashboard-restore-confirm').click();
        await expect(page.getByText('Restaurar o padrão?')).toHaveCount(0);
        await page.getByTestId('dashboard-cancel').click();
        await expect(page.getByTestId('dashboard-customize')).toBeVisible();
        return true;
      },
    },
    {
      name: 'salvar',
      title: 'Personalizar: Salvar e reler o layout',
      run: async (page, expect) => {
        const order = async () => (await cards(page).evaluateAll(nodes => nodes.map(node => node.dataset.testid))).join(',');
        const before = await order();
        await openCustomize(page, expect);
        await page.getByTestId('dashboard-save').click();
        const notice = page.getByTestId('dashboard-notice');
        await expect(notice).toBeVisible({timeout: 20000});
        if (/Não foi possível salvar/.test(await notice.innerText())) {
          await page.getByTestId('dashboard-cancel').click();
          return 'layout endpoint not available on this API (api-platform-report#23)';
        }
        await expect(notice).toHaveText('Layout salvo para você nesta empresa.');
        await page.reload({waitUntil: 'domcontentloaded'});
        await expect(cards(page).first()).toBeVisible({timeout: 45000});
        expect(await order()).toBe(before);
        return true;
      },
    },
    {
      name: 'secao-vendas',
      title: 'Painel da seção Vendas',
      run: async (page, expect) => {
        await page.goto('/dashboard?section=sales', {waitUntil: 'domcontentloaded'});
        await expect(page.locator('[data-testid="dashboard-board-section-sales"]')).toBeVisible({timeout: 45000});
        await expect(page.getByRole('heading', {name: 'Painel · Vendas'}).first()).toBeVisible();
        // Catalog v1 cards have no `section` yet (api-platform-report#22): the empty board CTA shows instead.
        await expect(cards(page).first().or(page.getByText('Seu painel está vazio').first())).toBeVisible({timeout: 30000});
        await expectNoRawTexts(page, expect);
        return true;
      },
    },
  ],
});
