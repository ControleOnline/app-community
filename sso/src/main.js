import './styles.css';
import {createAuthClient} from './flow/authClient.js';
import {createFlow} from './flow/flow.js';
import {parseRequest} from './flow/request.js';
import {createSessionStore} from './flow/session.js';
import {createTranslator} from './i18n/translator.js';
import {renderScreen, setTranslator} from './ui/screens.js';

// VITE_SSO_AUTH_URL lets a preview build talk to another auth host; production uses the default.
const client = createAuthClient({baseUrl: import.meta.env.VITE_SSO_AUTH_URL || undefined});
const store = createSessionStore(window.localStorage);
const request = parseRequest(window.location.search);
const flow = createFlow({request, client, store});
// Texts come from the translation catalog (store `sso`) of the platform; see ./i18n/translator.js.
const translator = createTranslator({
  apiUrl: import.meta.env.VITE_SSO_API_URL || undefined,
  appDomain: request.domain || undefined,
  people: import.meta.env.VITE_SSO_TRANSLATE_PEOPLE || undefined,
});
const root = document.getElementById('app');

let current = {screen: 'connecting'};

const show = state => {
  current = state;
  root.replaceChildren(renderScreen(state, actions));
  const focusTarget = root.querySelector('input:not([type="hidden"]):not([type="radio"]), h1');
  if (focusTarget && focusTarget.tagName === 'INPUT') focusTarget.focus();
};

const run = async step => {
  try {
    show(await step());
  } catch {
    show({screen: 'offline', retry: 'start'});
  }
};

const actions = {
  submitLogin: (email, password) => run(() => flow.submitLogin(email, password)),
  selectTenant: (ticket, tenant) => run(() => flow.selectTenant(ticket, tenant)),
  chooseCompany: (option, options) => run(() => flow.chooseCompany(option, options)),
  resume: () => run(flow.resume),
  logout: scope => run(() => flow.logout(scope)),
  switchAccount: () => show(flow.switchAccount()),
  openRecover: email => show({screen: 'recover', email: email || ''}),
  recover: email => run(() => flow.recover(email)),
  confirmRecover: (email, code, password) => run(() => flow.confirmRecover(email, code, password)),
  backToLogin: () => run(flow.start),
  // Same tab, replace: the SSO page must not stay in history with a spent code.
  navigate: url => window.location.replace(url),
  retry: state => {
    if (state.retry === 'finish') return run(() => flow.finish(state.option));
    if (state.retry === 'companies') return run(() => flow.loadCompanies(state.token));
    if (state.retry === 'resume') return run(flow.resume);
    return run(flow.start);
  },
};

show(current);
// The catalog load is capped (timeout in the translator), so the login never waits on it for long.
translator.load().finally(() => {
  setTranslator(translator.t);
  document.title = `${translator.t('label', 'Entrar')} · ControleOnline`;
  run(flow.start);
});
