// The SSO front keeps only its own central session (refresh token of the `sso` family) and two
// conveniences: the last e-mail and the company chosen as default per app domain. App tokens are never
// stored here: each app receives a one-time code and exchanges it for its own session.

const KEYS = Object.freeze({
  refresh: 'sso.refresh_token',
  email: 'sso.email',
  defaults: 'sso.default_company',
});

const safe = fn => {
  try {
    return fn();
  } catch {
    return null;
  }
};

const createSessionStore = storage => {
  const get = key => safe(() => storage?.getItem(key)) || '';
  const set = (key, value) => safe(() => (value ? storage?.setItem(key, value) : storage?.removeItem(key)));

  const readDefaults = () => {
    const parsed = safe(() => JSON.parse(get(KEYS.defaults) || '{}'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  };

  return {
    refreshToken: () => get(KEYS.refresh),
    saveRefreshToken: token => set(KEYS.refresh, token),
    clearSession: () => set(KEYS.refresh, ''),
    email: () => get(KEYS.email),
    saveEmail: email => set(KEYS.email, email),
    defaultCompany: domain => {
      const entry = readDefaults()[domain];
      return entry && entry.tenant && entry.company ? entry : null;
    },
    saveDefaultCompany: (domain, tenant, company) => {
      if (!domain) return;
      const all = readDefaults();
      all[domain] = {tenant, company};
      set(KEYS.defaults, JSON.stringify(all));
    },
  };
};

export {KEYS, createSessionStore};
