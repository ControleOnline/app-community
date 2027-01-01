// Screens of the accepted prototype (https://claude.ai/artifact/TNt85V8gn6rSxc8b1QXtzD, app-community#2331).
// Copy uses the customer's language ("empresa", never "tenant"). Every text goes through the translation
// catalog (store `sso`, see ../i18n/translator.js); the pt-BR source text is the key and the fallback.

import {filterCompanies, initials} from '../flow/flow.js';
import {h, icon} from './dom.js';
import logoUrl from '../../../src/assets/brand/logo-horizontal-branco.svg';
import symbolUrl from '../../../src/assets/brand/simbolo.svg';

const FALLBACK_APP_URL = 'https://manager.controleonline.com';
const OPEN_APP_AFTER_MS = 10000;

// Values are translation keys (pt-BR source text), resolved with M() at render time.
const NOTICES = {
  expired: ['info', 'Sua sessão expirou. Entre de novo para continuar.'],
  logout: ['info', 'Você saiu deste app. Os outros apps continuam conectados.'],
  'logout-all': ['info', 'Você saiu de todos os apps.'],
  'password-changed': ['success', 'Senha alterada. Entre com a nova senha.'],
};

const ERRORS = {
  credentials: 'E-mail ou senha incorretos.',
  required: 'Preencha o e-mail e a senha.',
  rate_limited: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  offline: 'Sem conexão. Confira a internet e tente de novo.',
  error: 'Não foi possível entrar agora. Tente de novo em instantes.',
  weak: 'Informe o código e uma senha com pelo menos 8 caracteres.',
  code: 'Código inválido ou vencido. Peça um novo código.',
};

// Set once by main.js after the catalog loads; before that the keys themselves are shown.
let translate = (type, key, params) => (params ? key.replace(/\{(\w+)\}/g, (m, n) => (params[n] === undefined ? m : params[n])) : key);
const setTranslator = t => {
  if (typeof t === 'function') translate = t;
};
const L = (key, params) => translate('label', key, params);
const M = (key, params) => translate('message', key, params);
// App names are catalog labels too ("Loja", "Atendimento"...).
const appName = state => L(state.appLabel || 'app');

const alertBox = (tone, message) =>
  h('div', {class: `alert alert-${tone}`, role: tone === 'danger' ? 'alert' : 'status'}, icon(tone), h('span', {text: message}));

const busyButton = (label, busyLabel) => {
  const button = h('button', {type: 'submit', class: 'button-primary', text: label});
  button.dataset.busyLabel = busyLabel;
  return button;
};

// Forms disable the primary action and show "Entrando…" while the request runs (feedback imediato).
const onSubmit = handler => event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  if (button) {
    button.disabled = true;
    if (button.dataset.busyLabel) button.textContent = button.dataset.busyLabel;
  }
  handler(new FormData(form));
};

const linkButton = (label, onClick) => h('button', {type: 'button', class: 'link', text: label, onClick});

const card = (...children) => h('main', {class: 'card'}, h('img', {class: 'card-symbol', src: symbolUrl, alt: 'ControleOnline'}), ...children);

const field = ({label, name, type = 'text', value = '', autocomplete, invalid, inputmode}) =>
  h(
    'label',
    {class: 'field'},
    h('span', {class: 'field-label', text: label}),
    h('input', {name, type, value, autocomplete, inputmode, required: true, 'aria-invalid': invalid ? 'true' : null}),
  );

const brandPanel = () =>
  h(
    'aside',
    {class: 'brand-panel'},
    h('img', {src: logoUrl, alt: 'ControleOnline', class: 'brand-logo'}),
    h('p', {class: 'brand-copy', text: M('Um login para todos os apps da sua empresa.')}),
  );

const connecting = () => card(h('div', {class: 'spinner', role: 'progressbar', 'aria-label': L('Conectando')}), h('h1', {text: L('Conectando…')}));

const login = (state, actions) => {
  const notice = state.notice && NOTICES[state.notice];
  const error = state.error && ERRORS[state.error] && M(ERRORS[state.error]);
  return h(
    'div',
    {class: 'split'},
    brandPanel(),
    card(
      h('h1', {text: L('Entrar')}),
      state.returnHost
        ? h(
            'div',
            {class: 'destination'},
            h('strong', {text: M('Você vai entrar no {app}', {app: appName(state)})}),
            h('span', {text: M('Depois voltamos para {host}', {host: state.returnHost})}),
          )
        : null,
      notice ? alertBox(notice[0], M(notice[1])) : null,
      h(
        'form',
        {class: 'form', novalidate: true, onSubmit: onSubmit(data => actions.submitLogin(data.get('email'), data.get('password')))},
        field({label: L('E-mail'), name: 'email', type: 'email', value: state.email, autocomplete: 'username', inputmode: 'email', invalid: Boolean(error)}),
        field({label: L('Senha'), name: 'password', type: 'password', autocomplete: 'current-password', invalid: Boolean(error)}),
        error ? alertBox('danger', error) : null,
        busyButton(L('Entrar'), L('Entrando…')),
      ),
      h('div', {class: 'links'}, linkButton(L('Esqueci a senha'), () => actions.openRecover(state.email))),
    ),
  );
};

const tenantChoice = (state, actions) =>
  card(
    h('h1', {text: L('Onde você quer entrar?')}),
    h('p', {class: 'muted', text: M('Sua conta tem acesso a mais de um ambiente.')}),
    h(
      'ul',
      {class: 'choice-list'},
      state.tenants.map(option =>
        h(
          'li',
          {},
          h(
            'button',
            {type: 'button', class: 'choice', onClick: () => actions.selectTenant(state.ticket, option.tenant)},
            h('span', {class: 'avatar', text: initials(option.name)}),
            h('span', {class: 'choice-text'}, h('strong', {text: option.name})),
          ),
        ),
      ),
    ),
    h('div', {class: 'links'}, linkButton(L('Entrar com outra conta'), actions.switchAccount)),
  );

const companyRow = (option, state, selectedKey) =>
  h(
    'li',
    {},
    h(
      'label',
      {class: 'choice'},
      h('input', {type: 'radio', name: 'company', value: option.key, checked: option.key === selectedKey}),
      h('span', {class: 'avatar', text: initials(option.name)}),
      h(
        'span',
        {class: 'choice-text'},
        h('strong', {text: option.name}),
        h('span', {class: 'muted', text: [option.role, option.domain].filter(Boolean).join(' · ')}),
      ),
      option.isDefault ? h('span', {class: 'badge', text: L('Padrão')}) : null,
      option.key === state.currentKey ? h('span', {class: 'badge badge-muted', text: L('Atual')}) : null,
    ),
  );

const companies = (state, actions) => {
  const selectedKey = (state.companies.find(item => item.key === state.currentKey) || state.companies.find(item => item.isDefault) || state.companies[0]).key;
  const list = h('ul', {class: 'choice-list'});
  const empty = h('p', {class: 'muted empty', text: M('Nenhuma empresa encontrada.'), hidden: true});
  const paint = query => {
    const visible = filterCompanies(state.companies, query);
    list.replaceChildren(...visible.map(option => companyRow(option, state, selectedKey)));
    empty.hidden = visible.length > 0;
  };
  paint('');
  return card(
    h('h1', {text: L('Escolher empresa')}),
    h('p', {class: 'muted', text: M('Com qual empresa você quer usar o {app}?', {app: appName(state)})}),
    h(
      'form',
      {
        class: 'form',
        onSubmit: onSubmit(data => {
          const option = state.companies.find(item => item.key === data.get('company'));
          if (option) actions.chooseCompany(option, {makeDefault: data.get('default') === 'on'});
        }),
      },
      state.searchable
        ? h('input', {type: 'search', class: 'search', placeholder: L('Buscar empresa'), 'aria-label': L('Buscar empresa'), onInput: event => paint(event.target.value)})
        : null,
      list,
      empty,
      h('label', {class: 'check'}, h('input', {type: 'checkbox', name: 'default'}), h('span', {text: L('Usar como padrão')})),
      busyButton(L('Continuar'), L('Abrindo…')),
    ),
    h('div', {class: 'links'}, linkButton(L('Entrar com outra conta'), actions.switchAccount)),
  );
};

const returning = (state, actions) => {
  const manual = h('a', {class: 'button-secondary', href: state.redirect, text: L('Abrir o {app}', {app: appName(state)}), hidden: true});
  setTimeout(() => {
    manual.hidden = false;
  }, OPEN_APP_AFTER_MS);
  actions.navigate(state.redirect);
  return card(
    h('div', {class: 'spinner', role: 'progressbar', 'aria-label': L('Voltando')}),
    h('h1', {text: L('Voltando ao {app}…', {app: appName(state)})}),
    alertBox('success', M('Login confirmado.')),
    manual,
  );
};

const noAccess = (state, actions) =>
  card(
    alertBox('danger', L('Sem acesso')),
    h('h1', {text: L('Esta conta não tem acesso')}),
    h('p', {class: 'muted', text: `${M('Nenhuma empresa ativa está liberada para esta conta.')} ${M('Fale com o administrador da sua empresa.')}`}),
    h('button', {type: 'button', class: 'button-primary', text: L('Entrar com outra conta'), onClick: actions.switchAccount}),
  );

const blocked = state =>
  card(
    alertBox('warning', L('Retorno bloqueado')),
    h('h1', {text: L('Não vamos redirecionar você')}),
    h('p', {class: 'muted', text: M('Por segurança, o endereço de retorno abaixo não é permitido:')}),
    h('code', {class: 'host', text: state.host || L('(vazio)')}),
    h('a', {class: 'button-primary', href: FALLBACK_APP_URL, text: L('Ir para o {app}', {app: L('Manager')})}),
  );

const signedOut = (state, actions) =>
  card(
    h('h1', {text: L('Você saiu do {app}', {app: appName(state)})}),
    h('p', {class: 'muted', text: M('Os outros apps continuam conectados.')}),
    h('button', {type: 'button', class: 'button-primary', text: L('Entrar de novo'), onClick: actions.resume}),
    h('div', {class: 'links'}, linkButton(L('Entrar com outra conta'), actions.switchAccount)),
  );

const offline = (state, actions) =>
  card(
    alertBox('warning', L('Sem conexão')),
    h('h1', {text: L('Não conseguimos falar com o login')}),
    h('p', {class: 'muted', text: M('Confira a internet e tente de novo.')}),
    h('button', {type: 'button', class: 'button-primary', text: L('Tentar de novo'), onClick: event => {
      event.currentTarget.disabled = true;
      event.currentTarget.textContent = L('Tentando…');
      actions.retry(state);
    }}),
  );

const recover = (state, actions) =>
  card(
    h('h1', {text: L('Esqueci a senha')}),
    h('p', {class: 'muted', text: `${M('Informe seu e-mail.')} ${M('Vamos mandar um código para criar uma nova senha.')}`}),
    h(
      'form',
      {class: 'form', novalidate: true, onSubmit: onSubmit(data => actions.recover(data.get('email')))},
      field({label: L('E-mail'), name: 'email', type: 'email', value: state.email, autocomplete: 'username', inputmode: 'email'}),
      state.error ? alertBox('danger', M(ERRORS[state.error] || ERRORS.error)) : null,
      busyButton(L('Enviar código'), L('Enviando…')),
    ),
    h('div', {class: 'links'}, linkButton(L('Voltar para o login'), actions.backToLogin)),
  );

const recoverSent = (state, actions) =>
  card(
    h('h1', {text: L('Confira seu e-mail')}),
    alertBox('info', M('Se o e-mail estiver cadastrado, enviamos um código para ele.')),
    h(
      'form',
      {class: 'form', novalidate: true, onSubmit: onSubmit(data => actions.confirmRecover(state.email, data.get('code'), data.get('password')))},
      field({label: L('Código'), name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric'}),
      field({label: L('Nova senha'), name: 'password', type: 'password', autocomplete: 'new-password'}),
      state.error ? alertBox('danger', M(ERRORS[state.error] || ERRORS.error)) : null,
      busyButton(L('Salvar nova senha'), L('Salvando…')),
    ),
    h('div', {class: 'links'}, linkButton(L('Voltar para o login'), actions.backToLogin)),
  );

const connected = (state, actions) =>
  card(
    alertBox('success', L('Você está conectado')),
    h('h1', {text: state.email || L('Login único ControleOnline')}),
    h('p', {class: 'muted', text: M('Abra qualquer app da ControleOnline e ele vai usar este login.')}),
    h('button', {type: 'button', class: 'button-secondary', text: L('Sair de todos os apps'), onClick: () => actions.logout('all')}),
  );

const SCREENS = {
  blocked,
  companies,
  connected,
  connecting,
  login,
  'no-access': noAccess,
  offline,
  recover,
  'recover-sent': recoverSent,
  returning,
  'signed-out': signedOut,
  tenant: tenantChoice,
};

const renderScreen = (state, actions) => (SCREENS[state.screen] || connecting)(state, actions);

export {renderScreen, setTranslator};
