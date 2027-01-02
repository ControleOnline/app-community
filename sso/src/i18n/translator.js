// Texts of the SSO front come from the translation catalog of the platform (api `/translates`, store `sso`),
// the same rows the apps read through `global.t.t(store, type, key)` (app-community#2331, QA item 1).
// Like the apps, the key is the pt-BR source text (max 64 chars, the `translate.key` column) and it is the
// fallback while a row does not exist yet, so the login never shows an empty label or a technical key.
// The catalog is public for reading: it is fetched anonymously with the `App-Domain` of the app that sent
// the person here. It never blocks the login: on error or timeout the page renders with the keys.

const DEFAULT_API_URL = 'https://api.controleonline.com';
const DEFAULT_APP_DOMAIN = 'manager.controleonline.com';
const DEFAULT_PEOPLE = '1';
const DEFAULT_LANGUAGE = 'pt-br';
const TRANSLATE_STORE = 'sso';
const KEY_MAX_LENGTH = 64;
const LOAD_TIMEOUT_MS = 2500;

const text = value => String(value ?? '').trim();

const fill = (message, params) =>
  params ? message.replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name]))) : message;

const languageOf = item => text(item?.language?.language || item?.language).toLowerCase();

const createTranslator = ({
  apiUrl = DEFAULT_API_URL,
  appDomain = DEFAULT_APP_DOMAIN,
  people = DEFAULT_PEOPLE,
  language = DEFAULT_LANGUAGE,
  fetchImpl = globalThis.fetch,
  timeoutMs = LOAD_TIMEOUT_MS,
} = {}) => {
  const base = text(apiUrl || DEFAULT_API_URL).replace(/\/+$/, '');
  const wanted = text(language || DEFAULT_LANGUAGE).toLowerCase();
  const messages = new Map();

  const load = async () => {
    const query = new URLSearchParams({store: TRANSLATE_STORE, people: text(people) || DEFAULT_PEOPLE, itemsPerPage: '500'});
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetchImpl(`${base}/translates?${query}`, {
        method: 'GET',
        headers: {Accept: 'application/ld+json', 'App-Domain': text(appDomain) || DEFAULT_APP_DOMAIN},
        credentials: 'omit',
        signal: controller ? controller.signal : undefined,
      });
      if (!response.ok) return false;
      const data = await response.json();
      const items = Array.isArray(data) ? data : data?.member || data?.['hydra:member'] || [];
      items.forEach(item => {
        const itemLanguage = languageOf(item);
        if (itemLanguage && itemLanguage !== wanted) return;
        const value = text(item?.translate);
        if (value) messages.set(`${text(item?.type)}:${text(item?.key)}`, value);
      });
      return true;
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  // t('message', 'Você saiu do {app}', {app: 'Manager'})
  const t = (type, key, params) => fill(messages.get(`${type}:${key}`) || key, params);

  return {load, t, size: () => messages.size};
};

export {KEY_MAX_LENGTH, TRANSLATE_STORE, createTranslator};
