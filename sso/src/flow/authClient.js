// Thin client for auth.controleonline.com (api-auth docs/technical/sso-model-and-token.md).
// Every call resolves to a plain object: the server body plus `httpStatus`, or {status: 'offline'}
// when the network fails, so the screens can show "Sem conexão" without losing what was typed.

const DEFAULT_AUTH_URL = 'https://auth.controleonline.com';

const createAuthClient = ({baseUrl = DEFAULT_AUTH_URL, fetchImpl = globalThis.fetch} = {}) => {
  const base = String(baseUrl || DEFAULT_AUTH_URL).replace(/\/+$/, '');

  const call = async (method, path, {body, token} = {}) => {
    const headers = {Accept: 'application/json'};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch {
      return {status: 'offline'};
    }
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    const status = data && typeof data.status === 'string' ? data.status : response.ok ? 'ok' : 'denied';
    if (response.status === 429) return {...data, status: 'rate_limited', httpStatus: 429};
    if (response.status >= 500) return {...data, status: 'error', httpStatus: response.status};
    return {...data, status, httpStatus: response.status};
  };

  return {
    login: (login, password, tenant) => call('POST', '/sso/login', {body: tenant ? {login, password, tenant} : {login, password}}),
    select: (ticket, tenant) => call('POST', '/sso/select', {body: {ticket, tenant}}),
    refresh: refreshToken => call('POST', '/sso/refresh', {body: {refresh_token: refreshToken}}),
    companies: (token, domain) =>
      call('GET', `/sso/companies${domain ? `?domain=${encodeURIComponent(domain)}` : ''}`, {token}),
    handoff: (refreshToken, redirectUri, tenant, company) =>
      call('POST', '/sso/handoff', {body: {refresh_token: refreshToken, redirect_uri: redirectUri, tenant, company}}),
    returnCheck: redirectUri => call('GET', `/sso/return-check?redirect_uri=${encodeURIComponent(redirectUri)}`),
    logout: (refreshToken, scope) => call('POST', '/sso/logout', {body: {refresh_token: refreshToken, scope}}),
    recover: email => call('POST', '/sso/recover', {body: {email}}),
    recoverConfirm: (email, code, password) => call('POST', '/sso/recover/confirm', {body: {email, code, password}}),
  };
};

export {DEFAULT_AUTH_URL, createAuthClient};
