// SSO front flow (prototype accepted in app-community#2331): connect → login → choose company → return.
// Every step returns the next screen state; the DOM layer only renders it. Fail-closed rules:
// - a `return` the server does not allow is never followed ("Retorno bloqueado");
// - no live company link = "Sem acesso", with no data on screen;
// - a refused refresh drops the stored central session and asks for the password again.

import {buildReturnRedirect, displayHost} from './request.js';

const SEARCH_FROM = 6;

const text = value => String(value ?? '').trim();

const tenantOption = entry => {
  if (entry && typeof entry === 'object') {
    const tenant = text(entry.tenant || entry.tenant_host || entry.host);
    return tenant ? {tenant, name: text(entry.name || entry.company_name) || tenant} : null;
  }
  const tenant = text(entry);
  return tenant ? {tenant, name: tenant} : null;
};

const companyOption = (entry, defaults) => {
  const company = Number(entry?.company_id);
  const tenant = text(entry?.tenant);
  if (!tenant || !Number.isFinite(company) || company <= 0) return null;
  const domain = Array.isArray(entry.domains) && entry.domains[0] ? text(entry.domains[0].domain) : '';
  return {
    key: `${tenant}#${company}`,
    tenant,
    company,
    name: text(entry.name) || `Empresa ${company}`,
    role: text(entry.role),
    domain,
    isDefault: Boolean(defaults && defaults.tenant === tenant && Number(defaults.company) === company),
  };
};

const initials = name =>
  text(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0].toUpperCase())
    .join('') || '?';

const filterCompanies = (companies, query) => {
  const needle = text(query).toLowerCase();
  if (!needle) return companies;
  return companies.filter(item => `${item.name} ${item.domain}`.toLowerCase().includes(needle));
};

const failureScreen = (result, fallback) => {
  if (result.status === 'offline') return {screen: 'offline', retry: fallback};
  return null;
};

const createFlow = ({request, client, store}) => {
  const loginScreen = (extra = {}) => ({
    screen: 'login',
    appLabel: request.appLabel,
    returnHost: request.returnHost,
    email: extra.email ?? (request.email || store.email()),
    notice: extra.notice ?? null,
    error: extra.error ?? null,
  });

  const returning = redirect => ({screen: 'returning', appLabel: request.appLabel, redirect});

  const finish = async option => {
    if (!request.returnUrl) {
      return {screen: 'connected', email: store.email(), company: option ? option.name : ''};
    }
    const refreshToken = store.refreshToken();
    if (!refreshToken) return loginScreen({notice: 'expired'});
    const result = await client.handoff(refreshToken, request.returnUrl, option?.tenant, option?.company);
    const offline = failureScreen(result, 'finish');
    if (offline) return {...offline, option};
    if (result.status !== 'ok' || !result.code) return {screen: 'no-access', email: store.email()};
    return returning(buildReturnRedirect(request.returnUrl, {code: result.code, state: request.state}));
  };

  const loadCompanies = async token => {
    const result = await client.companies(token, request.domain);
    const offline = failureScreen(result, 'companies');
    if (offline) return {...offline, token};
    if (result.status !== 'ok') {
      store.clearSession();
      return loginScreen({notice: 'expired'});
    }
    const defaults = store.defaultCompany(request.domain);
    const companies = (Array.isArray(result.companies) ? result.companies : [])
      .map(entry => companyOption(entry, defaults))
      .filter(Boolean);
    if (companies.length === 0) return {screen: 'no-access', email: store.email()};
    if (companies.length === 1 && !request.switchCompany) return finish(companies[0]);
    const preferred = companies.find(item => item.isDefault);
    if (preferred && !request.switchCompany) return finish(preferred);
    return {
      screen: 'companies',
      appLabel: request.appLabel,
      companies,
      mainName: text(result.main?.name),
      currentKey: result.current ? `${text(result.current.tenant)}#${Number(result.current.company)}` : '',
      searchable: companies.length >= SEARCH_FROM,
      query: '',
    };
  };

  // Login or select succeeded: keep the central (sso family) refresh token and move on.
  const signedIn = async result => {
    if (result.refresh_token) store.saveRefreshToken(result.refresh_token);
    return loadCompanies(result.token);
  };

  const start = async () => {
    if (request.rawReturn && !request.returnUrl) {
      return {screen: 'blocked', host: displayHost(request.rawReturn)};
    }
    if (request.returnUrl) {
      const check = await client.returnCheck(request.returnUrl);
      const offline = failureScreen(check, 'start');
      if (offline) return offline;
      if (check.status !== 'allowed') return {screen: 'blocked', host: request.returnHost};
    }
    if (request.reason === 'logout-all') {
      store.clearSession();
      return loginScreen({notice: 'logout-all'});
    }
    const refreshToken = store.refreshToken();
    if (!refreshToken) {
      return loginScreen({notice: request.reason === 'logout' ? 'logout' : request.reason === 'expired' ? 'expired' : null});
    }
    // Local logout keeps the central session for the other apps, but must not log the person
    // straight back in: "Saiu do <app>" waits for an explicit "Entrar de novo".
    if (request.reason === 'logout') return {screen: 'signed-out', appLabel: request.appLabel};
    return resume();
  };

  const resume = async () => {
    const refreshToken = store.refreshToken();
    if (!refreshToken) return loginScreen();
    const refreshed = await client.refresh(refreshToken);
    const offline = failureScreen(refreshed, 'resume');
    if (offline) return offline;
    if (refreshed.status !== 'ok' || !refreshed.token) {
      store.clearSession();
      return loginScreen({notice: 'expired'});
    }
    return signedIn(refreshed);
  };

  const submitLogin = async (email, password) => {
    const login = text(email).toLowerCase();
    if (!login || !password) return loginScreen({email: login, error: 'required'});
    const result = await client.login(login, password);
    if (result.status === 'offline') return loginScreen({email: login, error: 'offline'});
    if (result.status === 'rate_limited') return loginScreen({email: login, error: 'rate_limited'});
    if (result.status === 'error') return loginScreen({email: login, error: 'error'});
    // Wrong password, unknown e-mail and "no active link" share one generic message (no account probing).
    if (result.status === 'choose') {
      store.saveEmail(login);
      const tenants = (Array.isArray(result.tenants) ? result.tenants : []).map(tenantOption).filter(Boolean);
      return {screen: 'tenant', appLabel: request.appLabel, ticket: text(result.ticket), tenants};
    }
    if (result.status !== 'ok' || !result.token) return loginScreen({email: login, error: 'credentials'});
    store.saveEmail(login);
    return signedIn(result);
  };

  const selectTenant = async (ticket, tenant) => {
    const result = await client.select(ticket, tenant);
    const offline = failureScreen(result, 'tenant');
    if (offline) return offline;
    // The ticket lives 5 minutes; a refused select asks for the password again.
    if (result.status !== 'ok' || !result.token) return loginScreen({notice: 'expired'});
    return signedIn(result);
  };

  const chooseCompany = async (option, {makeDefault} = {}) => {
    if (makeDefault) store.saveDefaultCompany(request.domain, option.tenant, option.company);
    return finish(option);
  };

  const recover = async email => {
    const login = text(email).toLowerCase();
    if (!login) return {screen: 'recover', email: '', error: 'required'};
    const result = await client.recover(login);
    if (result.status === 'offline') return {screen: 'recover', email: login, error: 'offline'};
    // Always the same answer, whether the account exists or not.
    return {screen: 'recover-sent', email: login};
  };

  const confirmRecover = async (email, code, password) => {
    const login = text(email).toLowerCase();
    if (!text(code) || String(password || '').length < 8) return {screen: 'recover-sent', email: login, error: 'weak'};
    const result = await client.recoverConfirm(login, text(code), password);
    if (result.status === 'offline') return {screen: 'recover-sent', email: login, error: 'offline'};
    if (result.status !== 'ok' && result.status !== 'changed') return {screen: 'recover-sent', email: login, error: 'code'};
    return loginScreen({email: login, notice: 'password-changed'});
  };

  const logout = async scope => {
    const refreshToken = store.refreshToken();
    if (refreshToken) await client.logout(refreshToken, scope === 'all' ? 'all' : 'local');
    store.clearSession();
    return loginScreen({notice: scope === 'all' ? 'logout-all' : 'logout'});
  };

  const switchAccount = () => {
    store.clearSession();
    store.saveEmail('');
    return loginScreen({email: '', notice: null});
  };

  return {chooseCompany, confirmRecover, finish, loadCompanies, logout, recover, resume, selectTenant, start, submitLogin, switchAccount};
};

export {SEARCH_FROM, createFlow, filterCompanies, initials};
