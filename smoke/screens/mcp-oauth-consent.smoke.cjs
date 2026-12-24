// fluxo: integracao-mcp | tela: McpOAuthConsentPage (consentimento OAuth MCP, com sessão)
// api-platform-mcp#230: consent for mcp:read + mcp:write must show translated copy that
// states write access clearly, and an incomplete request must show the invalid state.
// The OAuth params below are synthetic: the screen only reads them, and the smoke never
// presses approve/deny, so no authorization code is issued.
const {screenSmoke} = require('../support/screen.cjs');

const oauthParams = new URLSearchParams({
  response_type: 'code',
  client_id: 'smoke-mcp-client',
  client_name: 'Smoke MCP',
  redirect_uri: 'http://127.0.0.1:33418/callback',
  state: 'smoke-state',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  code_challenge_method: 'S256',
  scope: 'mcp:read mcp:write',
});

// Raw keys would show up as `auth.label...`/camelCase ids instead of the pt-BR copy.
const expectNoRawKeys = async (page, expect) => {
  await expect(page.locator('body')).not.toContainText(/auth\.label|titleWrite|approveWrite|permissionWrite/);
};

screenSmoke({
  name: 'mcp-oauth-consent',
  title: 'Consentimento MCP (consulta e escrita)',
  route: `/mcp/oauth/consent?${oauthParams.toString()}`,
  ready: async (page, expect) => {
    await expect(page.getByText('Autorizar consultas e alterações?')).toBeVisible({timeout: 30000});
    await expect(page.getByText('Permissão solicitada')).toBeVisible();
    await expect(page.getByText(/Consulta e alteração \(criar\/editar\)/)).toBeVisible();
    await expect(page.getByText('Smoke MCP').first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Não autorizar'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Autorizar consulta e escrita'})).toBeVisible();
    await expectNoRawKeys(page, expect);
  },
  steps: [
    {
      name: 'solicitacao-invalida',
      title: 'Solicitação inválida (sem parâmetros)',
      run: async (page, expect) => {
        await page.goto('/mcp/oauth/consent', {waitUntil: 'domcontentloaded'});
        await expect(page.getByText(/A solicitação de autorização está incompleta ou é inválida/)).toBeVisible({
          timeout: 30000,
        });
        await expect(page.getByRole('button', {name: 'Autorizar consulta e escrita'})).toHaveCount(0);
        await expectNoRawKeys(page, expect);
        return true;
      },
    },
  ],
});
