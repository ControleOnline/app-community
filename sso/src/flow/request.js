// What an app sends to the SSO front (contract in @controleonline/ui-login utils/ssoLogin.js):
// GET /?return=<app>/sso/callback&state=<random>&app=MANAGER&domain=<host>[&reason=expired|logout&email=...]
// The front never trusts `return` by itself: auth.controleonline.com decides (GET /sso/return-check),
// and the handoff refuses any return outside the allowlist again on the server.

const APP_LABELS = Object.freeze({
  ADMIN: 'Admin',
  CRM: 'CRM',
  DELIVERY: 'Delivery',
  MANAGER: 'Manager',
  MKT: 'Marketing',
  POS: 'PDV',
  PPC: 'Painel',
  SERVICE: 'Atendimento',
  SHOP: 'Loja',
});

const REASONS = Object.freeze(['expired', 'logout', 'logout-all']);

const text = value => String(value ?? '').trim();

const isLocalHost = host => host === 'localhost' || host === '127.0.0.1';

// Same shape rule the server applies before the allowlist: https (http only on localhost),
// no user/password in the URL and no fragment. Anything else is "Retorno bloqueado".
const parseReturnUrl = value => {
  const raw = text(value);
  if (!raw) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const secure = url.protocol === 'https:' || (url.protocol === 'http:' && isLocalHost(url.hostname));
  if (!secure || url.username || url.password || url.hash || raw.includes('#')) return null;
  return url;
};

const parseRequest = search => {
  const params = new URLSearchParams(text(search).replace(/^\?/, ''));
  const rawReturn = text(params.get('return'));
  const returnUrl = parseReturnUrl(rawReturn);
  const app = text(params.get('app')).toUpperCase();
  const reason = text(params.get('reason')).toLowerCase();
  return {
    rawReturn,
    returnUrl: returnUrl ? returnUrl.toString() : '',
    returnHost: returnUrl ? returnUrl.host : '',
    state: text(params.get('state')),
    app: APP_LABELS[app] ? app : '',
    appLabel: APP_LABELS[app] || 'app',
    domain: text(params.get('domain')).toLowerCase() || (returnUrl ? returnUrl.hostname : ''),
    reason: REASONS.includes(reason) ? reason : '',
    email: text(params.get('email')).toLowerCase(),
    switchCompany: params.get('switch') === '1',
  };
};

// Where the browser goes after a successful handoff. Only the one-time code travels, never a token.
const buildReturnRedirect = (returnUrl, {code, state}) => {
  const url = new URL(returnUrl);
  url.searchParams.set('code', code);
  if (state) url.searchParams.set('state', state);
  return url.toString();
};

// Display-only host for messages ("Depois voltamos para manager.controleonline.com").
const displayHost = value => {
  const url = parseReturnUrl(value);
  if (url) return url.host;
  return text(value).replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0].slice(0, 120);
};

export {APP_LABELS, buildReturnRedirect, displayHost, parseRequest, parseReturnUrl};
