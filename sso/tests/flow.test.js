import {test} from 'node:test';
import assert from 'node:assert/strict';

import {createFlow, filterCompanies, initials} from '../src/flow/flow.js';
import {buildReturnRedirect, parseRequest} from '../src/flow/request.js';
import {createSessionStore} from '../src/flow/session.js';
import {createAuthClient} from '../src/flow/authClient.js';

const memoryStorage = (seed = {}) => {
  const data = new Map(Object.entries(seed));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    data,
  };
};

const RETURN = 'https://manager.controleonline.com/sso/callback';
const query = extra => `?return=${encodeURIComponent(RETURN)}&state=abc&app=MANAGER&domain=manager.controleonline.com${extra || ''}`;

const company = (tenant, id, name) => ({tenant, company_id: id, name, role: 'admin', domains: [{domain: `${tenant}`}]});

const fakeClient = overrides => {
  const calls = [];
  const record = (name, value) => (...args) => {
    calls.push([name, ...args]);
    return Promise.resolve(typeof value === 'function' ? value(...args) : value);
  };
  const defaults = {
    returnCheck: {status: 'allowed'},
    login: {status: 'ok', token: 't1', refresh_token: 'r1', tenant: 'a.com'},
    select: {status: 'ok', token: 't2', refresh_token: 'r2'},
    refresh: {status: 'ok', token: 't3', refresh_token: 'r3'},
    companies: {status: 'ok', companies: [company('a.com', 1, 'Alfa')], main: {name: 'Alfa'}, current: {tenant: 'a.com'}},
    handoff: {status: 'ok', code: 'code-1', expires_in: 60},
    logout: {status: 'ok'},
    recover: {status: 'sent'},
    recoverConfirm: {status: 'ok'},
  };
  const client = {calls};
  for (const name of Object.keys(defaults)) client[name] = record(name, name in (overrides || {}) ? overrides[name] : defaults[name]);
  return client;
};

const setup = (search, overrides, seed) => {
  const storage = memoryStorage(seed);
  const store = createSessionStore(storage);
  const client = fakeClient(overrides);
  const flow = createFlow({request: parseRequest(search), client, store});
  return {flow, client, store, storage};
};

test('return outside https or with credentials/fragment is blocked before any login', async () => {
  for (const bad of ['http://evil.com/cb', 'https://user:pw@manager.controleonline.com/cb', 'https://manager.controleonline.com/cb#x', 'javascript:alert(1)']) {
    const {flow, client} = setup(`?return=${encodeURIComponent(bad)}&state=s`);
    const state = await flow.start();
    assert.equal(state.screen, 'blocked', bad);
    assert.equal(client.calls.length, 0, 'no server call for a malformed return');
  }
});

test('return the server does not allow shows "Retorno bloqueado" with the host as text', async () => {
  const {flow} = setup(query(), {returnCheck: {status: 'blocked'}});
  const state = await flow.start();
  assert.deepEqual(state, {screen: 'blocked', host: 'manager.controleonline.com'});
});

test('no central session: login screen tells which app the person returns to', async () => {
  const {flow} = setup(query());
  const state = await flow.start();
  assert.equal(state.screen, 'login');
  assert.equal(state.appLabel, 'Manager');
  assert.equal(state.returnHost, 'manager.controleonline.com');
});

test('one company: login goes straight back with only a one-time code in the URL', async () => {
  const {flow, client, store} = setup(query());
  await flow.start();
  const state = await flow.submitLogin('Luiz@Example.com', 'secret');
  assert.equal(state.screen, 'returning');
  assert.equal(state.redirect, `${RETURN}?code=code-1&state=abc`);
  assert.ok(!state.redirect.includes('t1') && !state.redirect.includes('r1'), 'tokens never travel in the URL');
  assert.equal(store.refreshToken(), 'r1');
  assert.equal(store.email(), 'luiz@example.com');
  assert.deepEqual(client.calls.find(c => c[0] === 'handoff'), ['handoff', 'r1', RETURN, 'a.com', 1]);
  assert.deepEqual(client.calls.find(c => c[0] === 'companies'), ['companies', 't1', 'manager.controleonline.com']);
});

test('wrong password and denied share one generic error', async () => {
  const {flow} = setup(query(), {login: {status: 'denied', httpStatus: 401}});
  const state = await flow.submitLogin('a@b.com', 'x');
  assert.equal(state.screen, 'login');
  assert.equal(state.error, 'credentials');
  assert.equal(state.email, 'a@b.com');
});

test('offline login keeps the typed e-mail', async () => {
  const {flow} = setup(query(), {login: {status: 'offline'}});
  const state = await flow.submitLogin('a@b.com', 'x');
  assert.equal(state.error, 'offline');
  assert.equal(state.email, 'a@b.com');
});

test('several tenants: choose, then select with the ticket', async () => {
  const {flow, client} = setup(query(), {login: {status: 'choose', ticket: 'tk', tenants: ['a.com', {tenant: 'b.com', name: 'Beta'}]}});
  const state = await flow.submitLogin('a@b.com', 'x');
  assert.equal(state.screen, 'tenant');
  assert.deepEqual(state.tenants, [{tenant: 'a.com', name: 'a.com'}, {tenant: 'b.com', name: 'Beta'}]);
  const next = await flow.selectTenant('tk', 'b.com');
  assert.equal(next.screen, 'returning');
  assert.deepEqual(client.calls.find(c => c[0] === 'select'), ['select', 'tk', 'b.com']);
});

test('two or more companies across tenants: list them, chosen one goes to the handoff', async () => {
  const companies = [company('a.com', 1, 'Alfa Ltda'), company('b.com', 7, 'Beta SA')];
  const {flow, client, store} = setup(query(), {companies: {status: 'ok', companies, main: {name: 'Alfa Ltda'}, current: {tenant: 'a.com', company: 1}}});
  const state = await flow.submitLogin('a@b.com', 'x');
  assert.equal(state.screen, 'companies');
  assert.equal(state.companies.length, 2);
  assert.equal(state.currentKey, 'a.com#1');
  assert.equal(state.searchable, false);
  const next = await flow.chooseCompany(state.companies[1], {makeDefault: true});
  assert.equal(next.screen, 'returning');
  assert.deepEqual(client.calls.find(c => c[0] === 'handoff'), ['handoff', 'r1', RETURN, 'b.com', 7]);
  assert.deepEqual(store.defaultCompany('manager.controleonline.com'), {tenant: 'b.com', company: 7});
});

test('default company skips the list, unless the app asked to switch company', async () => {
  const companies = [company('a.com', 1, 'Alfa'), company('b.com', 7, 'Beta')];
  const seed = {'sso.refresh_token': 'old', 'sso.default_company': JSON.stringify({'manager.controleonline.com': {tenant: 'b.com', company: 7}})};
  const direct = setup(query(), {companies: {status: 'ok', companies}}, seed);
  assert.equal((await direct.flow.start()).screen, 'returning');
  const switching = setup(query('&switch=1'), {companies: {status: 'ok', companies}}, seed);
  const state = await switching.flow.start();
  assert.equal(state.screen, 'companies');
  assert.equal(state.companies.find(c => c.isDefault).name, 'Beta');
});

test('no operable company = "Sem acesso" and no handoff', async () => {
  const {flow, client} = setup(query(), {companies: {status: 'ok', companies: []}});
  const state = await flow.submitLogin('a@b.com', 'x');
  assert.equal(state.screen, 'no-access');
  assert.equal(client.calls.some(c => c[0] === 'handoff'), false);
});

test('live central session skips the login; refused refresh drops it (Sessão expirada)', async () => {
  const live = setup(query(), {}, {'sso.refresh_token': 'old'});
  assert.equal((await live.flow.start()).screen, 'returning');
  assert.equal(live.store.refreshToken(), 'r3', 'refresh token rotates');

  const dead = setup(query(), {refresh: {status: 'denied', httpStatus: 401}}, {'sso.refresh_token': 'old'});
  const state = await dead.flow.start();
  assert.equal(state.screen, 'login');
  assert.equal(state.notice, 'expired');
  assert.equal(dead.store.refreshToken(), '');
});

test('local logout from an app does not log straight back in', async () => {
  const {flow, client} = setup(query('&reason=logout'), {}, {'sso.refresh_token': 'old'});
  const state = await flow.start();
  assert.equal(state.screen, 'signed-out');
  assert.equal(client.calls.some(c => c[0] === 'refresh'), false);
  assert.equal((await flow.resume()).screen, 'returning');
});

test('central logout clears the stored session; front logout calls the API with the scope', async () => {
  const all = setup(query('&reason=logout-all'), {}, {'sso.refresh_token': 'old'});
  assert.equal((await all.flow.start()).notice, 'logout-all');
  assert.equal(all.store.refreshToken(), '');

  const front = setup(query(), {}, {'sso.refresh_token': 'old'});
  const state = await front.flow.logout('all');
  assert.deepEqual(front.client.calls[0], ['logout', 'old', 'all']);
  assert.equal(state.notice, 'logout-all');
});

test('recover always answers the same', async () => {
  const {flow} = setup(query(), {recover: {status: 'sent'}});
  assert.deepEqual(await flow.recover('X@Y.com'), {screen: 'recover-sent', email: 'x@y.com'});
});

test('recover confirm: short password refused locally, good code returns to login', async () => {
  const {flow, client} = setup(query(), {recoverConfirm: {status: 'ok'}});
  assert.equal((await flow.confirmRecover('x@y.com', '123456', 'short')).error, 'weak');
  assert.equal(client.calls.length, 0);
  const state = await flow.confirmRecover('x@y.com', '123456', 'long-enough');
  assert.equal(state.screen, 'login');
  assert.equal(state.notice, 'password-changed');
  const denied = setup(query(), {recoverConfirm: {status: 'denied', httpStatus: 403}});
  assert.equal((await denied.flow.confirmRecover('x@y.com', '000000', 'long-enough')).error, 'code');
});

test('helpers: initials, search and redirect', () => {
  assert.equal(initials('alfa beta gama'), 'AB');
  assert.equal(initials(''), '?');
  const list = [{name: 'Alfa', domain: 'a.com'}, {name: 'Beta', domain: 'b.com'}];
  assert.deepEqual(filterCompanies(list, 'bet'), [list[1]]);
  assert.equal(buildReturnRedirect('https://x.com/sso/callback?keep=1', {code: 'c', state: 's'}), 'https://x.com/sso/callback?keep=1&code=c&state=s');
});

test('auth client maps HTTP results and network failure', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push([url, init]);
    if (url.endsWith('/sso/refresh')) return {ok: false, status: 429, json: async () => ({status: 'denied'})};
    if (url.includes('/sso/companies')) throw new Error('network');
    return {ok: true, status: 200, json: async () => ({status: 'ok', token: 't'})};
  };
  const client = createAuthClient({baseUrl: 'https://auth.example.com/', fetchImpl});
  assert.equal((await client.login('a@b.com', 'p')).token, 't');
  assert.equal((await client.refresh('r')).status, 'rate_limited');
  assert.equal((await client.companies('t', 'x.com')).status, 'offline');
  assert.equal(seen[0][0], 'https://auth.example.com/sso/login');
  assert.equal(seen[0][1].credentials, 'omit');
  assert.equal(seen[2][1].headers.Authorization, 'Bearer t');
});
