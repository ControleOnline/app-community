/*
 * Every text of the dashboard widget (app-community#2253): the configuration page and the native
 * Android widget. Nothing is shown without going through the app translator (global.t, store
 * `configs`, type `dashboard_widget`), with the pt-BR text as the key (same pattern as ui-common
 * pwaTexts.js). Without a translation the pt-BR text is kept and the missing key is queued for the
 * catalog. Keys stay within 64 characters (live `translate_key` column).
 *
 * The native widget runs with the app closed and cannot reach the translator, so the app hands it the
 * translated `NATIVE_TEXTS` with the session; the widget falls back to its own strings.xml.
 * CommonJS so node:test can check it without a bundler.
 */
const TRANSLATION_STORE = 'configs';
const TRANSLATION_TYPE = 'dashboard_widget';

const TEXTS = {
  title: 'Widget do painel',
  web_help_add: 'Toque e segure na tela inicial do Android e escolha Widgets.',
  web_help_drag: 'Arraste o widget deste app; a configuração abre sozinha.',
  intro: 'Escolha o que este widget mostra.',
  intro_source: 'As opções são as mesmas informações do painel inicial.',
  section_cards: 'Informações',
  cards_limit: 'Até {max}. A ordem do toque é a ordem no widget.',
  cards_highlight: 'A primeira fica em destaque, com gráfico e variação.',
  current_total: 'total atual',
  current_total_hint: '“Total atual” não depende do período.',
  no_cards: 'Seu perfil não tem acesso a nenhuma informação do painel.',
  section_period: 'Período',
  period_today: 'Hoje',
  period_week: 'Últimos 7 dias',
  period_all: 'Todo o período',
  section_company: 'Empresa',
  follow_company: 'Acompanhar a empresa escolhida no app',
  cancel: 'Cancelar',
  save: 'Salvar widget',
  saving: 'Salvando…',
  retry: 'Tentar de novo',
  load_error: 'Não foi possível carregar as informações do painel.',
  save_error: 'Não foi possível salvar.',
  widget_gone: 'Este widget não está mais na tela inicial.',
  pick_card: 'Escolha ao menos uma informação.',
  pick_company: 'Escolha a empresa.',
};

/** Texts of the native widget, by the key the Kotlin renderer reads (same names as strings.xml). */
const NATIVE_TEXTS = {
  login_title: 'Entre no app para ver o painel',
  login_hint: 'Toque para entrar',
  configure_title: 'Escolha o que este widget mostra',
  configure_hint: 'Toque para configurar',
  refresh: 'Atualizar',
  updating: 'Atualizando…',
  updated: 'Atualizado {time}',
  outdated: 'Desatualizado · {time}',
  offline: 'Sem conexão',
  offline_since: 'Sem conexão · dados de {time}',
  unavailable: 'Indisponível no momento',
  unavailable_since: 'Indisponível agora · dados de {time}',
  card_unavailable: '{title} · indisponível',
  reconfigure: 'Uma informação saiu do painel: reconfigure',
  vs_today: 'vs. ontem',
  vs_week: 'vs. 7 dias antes',
  chart_days: 'Últimos 7 dias',
};

const fill = (text, values = {}) =>
  String(text).replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? match : String(values[name])));

/** Translation of a pt-BR text by the app translator, or the text itself. */
const translateText = (text, translator = typeof global !== 'undefined' ? global.t : undefined) => {
  if (!text || typeof translator?.t !== 'function') return text || '';
  try {
    const cached = translator.getMessageFromBuckets?.(TRANSLATION_STORE, TRANSLATION_TYPE, text);
    if (typeof cached === 'string' && cached.trim()) return cached;
    const translated = translator.t(TRANSLATION_STORE, TRANSLATION_TYPE, text);
    // A missing row may come back reformatted from the key (Title Case, no accents); keep the pt-BR source then.
    if (typeof translated === 'string' && translated.trim() && translated.toLowerCase() !== text.toLowerCase()) return translated;
  } catch (_) {
    // Translator not ready yet: pt-BR.
  }
  return text;
};

/** `widgetText('cards_limit', {max: 4})` → translated text with its placeholders filled. */
const widgetText = (key, values, translator) => fill(translateText(TEXTS[key] || key, translator), values);

/** Translated native texts handed to the widget with the session (placeholders filled natively). */
const nativeWidgetTexts = translator => {
  const texts = {};
  for (const [key, text] of Object.entries(NATIVE_TEXTS)) texts[key] = translateText(text, translator);
  return texts;
};

module.exports = {TRANSLATION_STORE, TRANSLATION_TYPE, TEXTS, NATIVE_TEXTS, fill, translateText, widgetText, nativeWidgetTexts};
