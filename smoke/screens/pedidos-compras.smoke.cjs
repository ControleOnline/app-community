// fluxo: compras | tela: OrderHistoryPage, aba Compras (ui-orders#98)
// On a purchase the company is the client: the list must filter client=/people/<company>, never provider.
const {screenSmoke} = require('../support/screen.cjs');

const isOrdersList = request =>
  request.method() === 'GET' && /\/orders(\?|$)/.test(request.url()) && request.resourceType() !== 'document';

screenSmoke({
  name: 'pedidos-compras',
  title: 'Histórico de pedidos · Compras',
  route: '/order-history-page?orderTypeFilter=purchase',
  ready: async (page, expect) => {
    // The first list request already ran inside goto, so reload once to read its query string.
    const listRequest = page.waitForRequest(isOrdersList, {timeout: 30000});
    await page.reload({waitUntil: 'domcontentloaded'});
    const query = new URL((await listRequest).url()).searchParams;
    expect(query.get('client') || query.getAll('client[]')[0], 'purchase tab filters the company as client').toMatch(/\/people\/\d+/);
    expect([...query.keys()].filter(key => key.startsWith('provider')), 'purchase tab must not filter provider').toEqual([]);
    await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});

    await expect(page.getByText('Não foi possível carregar as compras')).toHaveCount(0);
    // Either purchase rows (dates on cards/grid) or the 90-day empty notice with its way out.
    const empty = page.getByText(/Nenhuma compra nos últimos 90 dias/).first();
    const row = page.getByText(/\d{2}\/\d{2}\/\d{4}/).first();
    await expect(empty.or(row)).toBeVisible({timeout: 30000});
    if (await empty.isVisible()) await expect(page.getByText('Ver últimos 12 meses').first()).toBeVisible();
  },
});
