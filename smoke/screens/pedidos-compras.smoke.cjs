// fluxo: compras | tela: OrderHistoryPage, aba Compras (ui-orders#98)
// On a purchase the company is the client: the list must filter client=/people/<company>, never provider.
// QA rejection (ui-orders#98): pt-BR texts only, the period chip in words, one empty message, "Nova compra".
// Design/UX rejection (ui-orders#98): warning texts reach WCAG AA (4.5:1) and the search placeholder is never cut.
const {screenSmoke} = require('../support/screen.cjs');

const ROUTE = '/order-history-page?orderTypeFilter=purchase';
const RAW_KEYS = /Purchases Empty Period|Purchases Empty90d|View Last12 Months|New Purchase|Search Purchases Placeholder|Period 90d/;

const isOrdersList = request =>
  request.method() === 'GET' && /\/orders(\?|$)/.test(request.url()) && request.resourceType() !== 'document';

const expectNoRawKeys = async (page, expect) => {
  await expect(page.getByText(RAW_KEYS)).toHaveCount(0);
  await expect(page.getByText(/:\s*90d\b/)).toHaveCount(0);
};

// WCAG contrast of the text color against the first opaque background up the tree (card white by default).
const textContrast = locator => locator.evaluate(el => {
  const rgb = value => (value.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  let bg = [255, 255, 255];
  for (let node = el; node; node = node.parentElement) {
    const c = rgb(getComputedStyle(node).backgroundColor);
    if (c.length >= 3 && (c.length < 4 || c[3] === 1)) { bg = c.slice(0, 3); break; }
  }
  const [a, b] = [lum(rgb(getComputedStyle(el).color).slice(0, 3)), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
});

// Rows for the card probe: Recantos4 has no purchases on dev, so the card state is shown with routed rows
// (one estimated purchase, one with supplier, one whose supplier is still to be defined). GET only; nothing is saved.
const buildPurchases = companyIri => {
  const today = new Date().toISOString().slice(0, 10);
  const company = {'@id': companyIri, id: Number(companyIri.match(/\d+/)[0]), name: 'Recantos4'};
  const status = {'@id': '/statuses/1', id: 1, status: 'open', realStatus: 'open'};
  const base = {orderType: 'purchase', client: company, status, orderDate: `${today} 10:00:00`, alterDate: `${today} 10:00:00`};
  return [
    {...base, '@id': '/orders/990001', id: 990001, app: 'EstimatedPurchase', provider: {'@id': '/people/990011', id: 990011, name: 'Ambev'}, price: 152.4, orderProducts: [{id: 1}, {id: 2}]},
    {...base, '@id': '/orders/990002', id: 990002, app: 'StockAdjustment', provider: {'@id': '/people/990012', id: 990012, name: 'Hortifruti Central'}, price: 89.9, orderProducts: [{id: 3}]},
    {...base, '@id': '/orders/990003', id: 990003, app: 'StockAdjustment', provider: null, price: 40, orderProducts: []},
  ];
};

screenSmoke({
  name: 'pedidos-compras',
  title: 'Histórico de pedidos · Compras',
  route: ROUTE,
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
    if (await empty.isVisible()) {
      await expect(page.getByText('Ver últimos 12 meses').first()).toBeVisible();
      // One empty message: the notice replaces the table's default one.
      await expect(page.getByText('Nenhum registro encontrado')).toHaveCount(0);
    }
    await expect(page.getByText('Últimos 90 dias').first(), 'period chip in words').toBeVisible();
    await expect(page.getByText('Nova compra').first(), 'add button of the purchase tab').toBeVisible();
    await expectNoRawKeys(page, expect);
  },
  steps: [
    {
      name: 'ultimos-12-meses',
      title: 'Ver últimos 12 meses',
      run: async (page, expect) => {
        const action = page.getByText('Ver últimos 12 meses').first();
        if (!(await action.isVisible().catch(() => false))) return 'the company has purchases in the last 90 days';
        await action.click();
        await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
        const empty = page.getByText('Nenhuma compra no período selecionado').first();
        const row = page.getByText(/\d{2}\/\d{2}\/\d{4}/).first();
        await expect(empty.or(row)).toBeVisible({timeout: 30000});
        // Custom period chip shows its dates, not "Personalizado" or a raw shortcut.
        await expect(page.getByText(/\d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}/).first()).toBeVisible();
        await expect(page.getByText('Nenhum registro encontrado')).toHaveCount(0);
        await expectNoRawKeys(page, expect);
        return true;
      },
    },
    {
      name: 'cards-com-compras',
      title: 'Cards com compras (estimada, com e sem fornecedor)',
      run: async (page, expect) => {
        await page.route(/\/orders(\?|$)/, async route => {
          const request = route.request();
          if (request.method() !== 'GET' || request.resourceType() === 'document') return route.continue();
          const client = new URL(request.url()).searchParams.get('client') || '/people/4';
          const member = buildPurchases(client);
          return route.fulfill({json: {member, 'hydra:member': member, totalItems: member.length, 'hydra:totalItems': member.length}});
        });
        await page.goto(ROUTE, {waitUntil: 'domcontentloaded'});
        await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
        await expect(page.getByText('Ambev').first()).toBeVisible({timeout: 30000});
        await expect(page.getByText('Hortifruti Central').first()).toBeVisible();
        await expect(page.getByText('Fornecedor a definir').first()).toBeVisible();
        await expect(page.getByText('Compra estimada').first()).toBeVisible();
        await expect(page.getByText(/Nenhuma compra/)).toHaveCount(0);
        // Warning is only a signal (dot, border, tint); the texts themselves must reach AA on the card.
        for (const label of ['Fornecedor a definir', 'Compra estimada']) {
          expect(await textContrast(page.getByText(label).first()), `${label} contrast >= 4.5:1`).toBeGreaterThanOrEqual(4.5);
        }
        await expectNoRawKeys(page, expect);
        return true;
      },
    },
    {
      name: 'busca-360px',
      title: 'Busca inteira no celular (360 px)',
      run: async (page, expect) => {
        await page.setViewportSize({width: 360, height: 780});
        await page.waitForTimeout(500);
        const search = page.locator('input[placeholder]').filter({visible: true}).first();
        if (!(await search.count())) return 'no search field on this layout';
        await expect(search).toHaveAttribute('placeholder', 'Buscar');
        // The placeholder text must fit the field's inner width, so it is never cut mid-letter.
        const fit = await search.evaluate(el => {
          const style = getComputedStyle(el);
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const inner = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return {text: ctx.measureText(el.placeholder).width, inner};
        });
        expect(fit.text, `placeholder fits (${JSON.stringify(fit)})`).toBeLessThanOrEqual(fit.inner);
        return true;
      },
    },
  ],
});
