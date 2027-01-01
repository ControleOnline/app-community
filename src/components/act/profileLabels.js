// The shared profile page asks for keys the back-end does not translate yet; the raw key would
// reach the screen in English. Real translations always win.
const LABELS = {
  timezone: 'Fuso horário',
  select_timezone: 'Escolha o fuso horário',
  no_timezone_available: 'Nenhum fuso horário disponível.',
  phones: 'Telefones',
  phone: 'Telefone',
  email: 'E-mail',
  emails: 'E-mails',
  addresses: 'Endereços',
  logout: 'Sair',
  save: 'Salvar',
  select: 'Selecione',
  alias: 'Apelido',
  emailLogin: 'Nome',
  addPhone: 'Adicionar telefone',
  addEmail: 'Adicionar e-mail',
  noPhoneRegistered: 'Nenhum telefone cadastrado.',
  noEmailRegistered: 'Nenhum e-mail cadastrado.',
  unableLoadUserData: 'Não foi possível carregar os seus dados.',
};

const plain = text => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const translateWithFallback = (translate, store, type, key, ...rest) => {
  const text = translate(store, type, key, ...rest);
  return Object.hasOwn(LABELS, key) && (!text || plain(text) === plain(key)) ? LABELS[key] : text;
};

const patched = new WeakSet();

export const installProfileLabels = () => {
  const translator = global.t;
  if (!translator?.t || patched.has(translator)) return;
  const original = translator.t.bind(translator);
  translator.t = (...args) => translateWithFallback(original, ...args);
  patched.add(translator);
};
