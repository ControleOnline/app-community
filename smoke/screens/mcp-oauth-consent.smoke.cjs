// fluxo: integracao-mcp | tela: McpOAuthConsentPage (consentimento OAuth MCP, com sessão)
// api-platform-mcp#230: consent for mcp:read + mcp:write must show translated copy that
// states write access clearly, and an incomplete request must show the invalid state.
// ui-login#85: the consent lists the user's organizations for individual selection; with
// two or more nothing comes ticked and approve stays disabled until one is picked.
// The OAuth params below are synthetic: the screen only reads them, and the smoke never
// presses approve/deny, so no authorization code is issued.
const {screenSmoke} = require('../support/screen.cjs');
const {resolveApiUrl, resolveBaseUrl} = require('../support/env.cjs');

// Without `resource` the consent sends the browser to the MANAGER_APP host, which in
// the dev build is production (no smoke session there). `resource` is the MCP resource
// of this tenant: <API>/mcp/<BASE_URL host> (dev: https://d.controleonline.com/mcp/
// dev.controleonline.com), so the screen stays on BASE_URL with the smoke session.
const mcpResource = () => {
  const baseUrl = resolveBaseUrl();
  const api = resolveApiUrl(baseUrl);
  if (!api) throw new Error('Set SMOKE_API_URL: no deploy.yml API matches the BASE_URL host.');
  return `${api}/mcp/${new URL(baseUrl).hostname}`;
};

const oauthParams = new URLSearchParams({
  response_type: 'code',
  client_id: 'smoke-mcp-client',
  client_name: 'Smoke MCP',
  redirect_uri: 'http://127.0.0.1:33418/callback',
  state: 'smoke-state',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  code_challenge_method: 'S256',
  scope: 'mcp:read mcp:write',
  resource: mcpResource(),
});

// Raw keys would show up as `auth.label...`/camelCase ids instead of the pt-BR copy.
const expectNoRawKeys = async (page, expect) => {
  await expect(page.locator('body')).not.toContainText(
    /auth\.label|titleWrite|approveWrite|permissionWrite|organizationsTitle|selectionRequired|loadFailedTitle/,
  );
};

const LIST = 'list';
const EMPTY = 'empty';
const FAILED = 'failed';

// The organizations block settles into the list, the "no organization" state or the
// load error (the companies endpoint is api-platform-users#108). Any of them is a valid
// screen; a raw spinner forever is not.
const organizationsState = async (page, expect) => {
  const list = page.getByText(/^Organizaç(ões|ão)$/).first();
  const empty = page.getByText('Nenhuma organização disponível.');
  const failed = page.getByText('Não foi possível carregar suas organizações.');
  await expect(list.or(empty).or(failed)).toBeVisible({timeout: 30000});
  if (await failed.isVisible()) return FAILED;
  if (await empty.isVisible()) return EMPTY;
  return LIST;
};

screenSmoke({
  name: 'mcp-oauth-consent',
  title: 'Consentimento MCP (consulta e escrita)',
  route: `/mcp/oauth/consent?${oauthParams.toString()}`,
  ready: async (page, expect) => {
    await expect(page.getByText('Autorizar consultas e alterações?')).toBeVisible({timeout: 30000});
    await expect(page.getByText('Consulta e alterações').first()).toBeVisible();
    await expect(page.getByText('Smoke MCP').first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Não autorizar'})).toBeVisible();
    await organizationsState(page, expect);
    await expectNoRawKeys(page, expect);
  },
  steps: [
    {
      name: 'organizacoes',
      title: 'Organizações: nenhuma marcada, autorizar desabilitado',
      run: async (page, expect) => {
        const state = await organizationsState(page, expect);
        const approve = page.getByRole('button', {name: /^Autorizar/});
        if (state === FAILED) {
          // Nothing to grant yet: approve is not offered, only "Tentar novamente".
          await expect(page.getByRole('button', {name: 'Tentar novamente'})).toBeVisible();
          await expect(approve).toHaveCount(0);
          return true;
        }
        if (state === EMPTY) {
          await expect(approve).toHaveCount(0);
          return true;
        }
        const checkboxes = page.getByRole('checkbox');
        const total = await checkboxes.count();
        if (total === 0) {
          // Single organization: fixed item, already included.
          await expect(page.getByText('Acesso somente a esta organização.')).toBeVisible();
          await expect(approve).toBeEnabled();
          return true;
        }
        await expect(page.getByText(`0 de ${total} marcadas`)).toBeVisible();
        await expect(page.getByText('Marque pelo menos uma organização para autorizar.')).toBeVisible();
        await expect(approve).toBeDisabled();
        // Nothing ticked: plain "Autorizar", never "Autorizar 0 organizações".
        await expect(page.getByRole('button', {name: 'Autorizar', exact: true})).toBeVisible();
        await checkboxes.first().click();
        await expect(page.getByText(`1 de ${total} marcadas`)).toBeVisible();
        await expect(page.getByRole('button', {name: 'Autorizar 1 organização'})).toBeEnabled();
        await expect(page.getByText('As organizações não marcadas continuam sem acesso.')).toBeVisible();
        await expectNoRawKeys(page, expect);
        return true;
      },
    },
    {
      name: 'solicitacao-invalida',
      title: 'Solicitação inválida (sem parâmetros)',
      run: async (page, expect) => {
        await page.goto('/mcp/oauth/consent', {waitUntil: 'domcontentloaded'});
        await expect(page.getByText(/A solicitação de autorização está incompleta ou é inválida/)).toBeVisible({
          timeout: 30000,
        });
        await expect(page.getByRole('button', {name: /^Autorizar/})).toHaveCount(0);
        await expectNoRawKeys(page, expect);
        return true;
      },
    },
  ],
});
