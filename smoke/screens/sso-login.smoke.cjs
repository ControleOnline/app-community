// fluxo: usuario-permissao | tela: SSO front (sso.controleonline.com, sem sessão)
// app-community#2331 (SSO 3/5): the SSO front lives in sso/ and is published by Cloudflare
// Pages (project app-sso). It is not a Manager route, so the smoke opens its own host:
// SMOKE_SSO_URL, or the Pages branch preview that matches the BASE_URL environment
// (dev.* → https://dev.app-sso.pages.dev, staging.* → https://staging.app-sso.pages.dev).
// No credentials are typed: the states below come from the URL contract and client-side
// validation only, so the smoke never creates a session or a handoff code.
const {screenSmoke} = require('../support/screen.cjs');
const {resolveBaseUrl} = require('../support/env.cjs');

const ssoUrl = () => {
  const explicit = String(process.env.SMOKE_SSO_URL || '').trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const host = new URL(resolveBaseUrl()).hostname;
  const branch = host.startsWith('staging.') ? 'staging' : 'dev';
  return `https://${branch}.app-sso.pages.dev`;
};

const SSO = ssoUrl();

// The URL an app sends (ui-login utils/ssoLogin.js): return=<app>/sso/callback&state&app&domain.
const appRequest = (extra = {}) => {
  const base = resolveBaseUrl();
  return new URLSearchParams({
    return: `${base}/sso/callback`,
    state: 'smoke-state',
    app: 'MANAGER',
    domain: new URL(base).hostname,
    ...extra,
  }).toString();
};

const loginReady = async (page, expect) => {
  await expect(page.getByRole('heading', {name: 'Entrar', exact: true})).toBeVisible({timeout: 30000});
  await expect(page.getByLabel('E-mail')).toBeVisible();
  await expect(page.getByLabel('Senha')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Entrar', exact: true})).toBeVisible();
};

screenSmoke({
  name: 'sso-login',
  title: 'Login único (SSO)',
  route: `${SSO}/`,
  public: true,
  ready: loginReady,
  steps: [
    {
      name: 'campos-vazios',
      title: 'Entrar sem e-mail e senha',
      run: async (page, expect) => {
        await page.getByRole('button', {name: 'Entrar', exact: true}).click();
        await expect(page.getByText('Preencha o e-mail e a senha.')).toBeVisible();
        return true;
      },
    },
    {
      name: 'sessao-expirada',
      title: 'Sessão expirada',
      run: async (page, expect) => {
        await page.goto(`${SSO}/?reason=expired`, {waitUntil: 'domcontentloaded'});
        await loginReady(page, expect);
        await expect(page.getByText('Sua sessão expirou. Entre de novo para continuar.')).toBeVisible();
        return true;
      },
    },
    {
      name: 'esqueci-senha',
      title: 'Esqueci a senha',
      run: async (page, expect) => {
        await page.goto(`${SSO}/`, {waitUntil: 'domcontentloaded'});
        await loginReady(page, expect);
        await page.getByRole('button', {name: 'Esqueci a senha'}).click();
        await expect(page.getByRole('heading', {name: 'Esqueci a senha'})).toBeVisible();
        await expect(page.getByRole('button', {name: 'Enviar código'})).toBeVisible();
        await expect(page.getByRole('button', {name: 'Voltar para o login'})).toBeVisible();
        return true;
      },
    },
    {
      name: 'retorno-bloqueado',
      title: 'Retorno bloqueado (endereço sem https)',
      run: async (page, expect) => {
        // Malformed return: refused before any call to auth.controleonline.com.
        await page.goto(`${SSO}/?return=${encodeURIComponent('http://evil.example/sso/callback')}&state=smoke`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(page.getByText('Retorno bloqueado')).toBeVisible({timeout: 30000});
        await expect(page.getByRole('heading', {name: 'Não vamos redirecionar você'})).toBeVisible();
        await expect(page.getByText('evil.example')).toBeVisible();
        await expect(page.getByLabel('Senha')).toHaveCount(0);
        return true;
      },
    },
    {
      name: 'pedido-do-app',
      title: 'Pedido de login vindo do Manager',
      run: async (page, expect) => {
        // Depends on GET /sso/return-check on the auth host (api-auth#17). Until that release,
        // the front shows "Retorno bloqueado" or "Sem conexão", and the step is reported as skipped.
        await page.goto(`${SSO}/?${appRequest()}`, {waitUntil: 'domcontentloaded'});
        const login = page.getByRole('heading', {name: 'Entrar', exact: true});
        const blocked = page.getByText('Retorno bloqueado');
        const offline = page.getByText('Sem conexão');
        await expect(login.or(blocked).or(offline)).toBeVisible({timeout: 30000});
        if (await blocked.isVisible()) return 'auth host refused the dev return address (return-check not released or not allowlisted)';
        if (await offline.isVisible()) return 'auth host unreachable from the SSO front';
        await loginReady(page, expect);
        return true;
      },
    },
  ],
});
