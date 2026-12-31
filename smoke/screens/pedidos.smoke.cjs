// fluxo: pedidos | tela: OrderHistoryPage (Pedidos, ui-default#99 / app-community#2255 bloco 3)
// The orders list declares no configs.dashboard yet, so the DefaultTable "Painel" button must not
// exist ("sem a config, nada muda"). A dashboard card opens the list with the route param
// dashboardFilters (JSON text on web); the list then shows the removable "Vindo do painel" chip,
// and removing it drops only the filters the dashboard sent.
const {screenSmoke} = require('../support/screen.cjs');

const ROUTE = '/order-history-page';
const DRILLDOWN = {alterDate: {shortcut: '30d', customRange: {from: '', to: ''}}};
const DRILLDOWN_ROUTE = `${ROUTE}?dashboardFilters=${encodeURIComponent(JSON.stringify(DRILLDOWN))}`;

const visibleChip = page => page.getByTestId('default-table-dashboard-chip').filter({visible: true});

async function waitForOrders(page, expect) {
  // Rows, cards or the empty state: the list finished its first load.
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByText(/Carregando/).filter({visible: true})).toHaveCount(0, {timeout: 30000});
}

screenSmoke({
  name: 'pedidos',
  title: 'Pedidos',
  route: ROUTE,
  ready: async (page, expect) => {
    await waitForOrders(page, expect);
    // No dashboard config on orders: no "Painel" button and no drill-down chip.
    await expect(page.getByTestId('default-table-dashboard-button')).toHaveCount(0);
    await expect(visibleChip(page)).toHaveCount(0);
    // Never the formatted keys of the new texts.
    await expect(page.getByText(/^(Dashboard|From Dashboard)$/).filter({visible: true})).toHaveCount(0);
  },
  steps: [
    {
      name: 'vindo-do-painel',
      title: 'Lista aberta por um quadro do painel (chip "Vindo do painel")',
      run: async (page, expect) => {
        await page.goto(DRILLDOWN_ROUTE, {waitUntil: 'domcontentloaded'});
        await waitForOrders(page, expect);
        const chip = visibleChip(page);
        await expect(chip.first()).toBeVisible({timeout: 30000});
        await expect(chip.first()).toContainText('Vindo do painel');
        await expect(chip.first()).toHaveAttribute('aria-label', /Remover filtro Vindo do painel/);
        return true;
      },
    },
    {
      name: 'chip-removido',
      title: 'Chip "Vindo do painel" removido',
      run: async (page, expect) => {
        await page.goto(DRILLDOWN_ROUTE, {waitUntil: 'domcontentloaded'});
        await waitForOrders(page, expect);
        const chip = visibleChip(page);
        await expect(chip.first()).toBeVisible({timeout: 30000});
        await chip.first().click();
        await expect(visibleChip(page)).toHaveCount(0, {timeout: 15000});
        return true;
      },
    },
  ],
});
