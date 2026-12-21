// fluxo: status-publico | tela: MonitorStatusPage /status (sem sessão; app-community#2056)
// The page opens without login and always shows the reading time. When our API has no reading at all it
// shows the error state with "Tentar de novo" (never a false "all good").
const {screenSmoke} = require('../support/screen.cjs');

screenSmoke({
  name: 'status',
  title: 'Situação dos serviços',
  route: '/status',
  public: true,
  ready: async (page, expect) => {
    await expect(page.locator('input[type="password"]'), '/status must open without login').toHaveCount(0);
    const summary = page.getByTestId('monitor-summary');
    const error = page.getByTestId('monitor-error');
    await expect(summary.or(error)).toBeVisible({timeout: 30000});
    if (await summary.isVisible()) {
      await expect(page.getByTestId('monitor-read-at')).toContainText(/\d{2}:\d{2}/);
    }
  },
});
